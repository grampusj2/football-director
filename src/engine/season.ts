// リーグ日程・順位表・週進行・階層化シミュレーション・移籍ウィンドウ・昇降格・監督移籍エンジン
import { createInitialAcademySquad, processSeasonEndAcademy, processWeeklyAcademy } from './academy';
import {
  advanceDomesticCupAfterStage,
  advanceInternationalCupAfterStage,
  getClubCupStatusLabel,
  getClubIntlStatusLabel,
  getNextUserFixture,
  initDomesticCup,
  initInternationalCup,
  MIDWEEK_SCHEDULE,
  selectIntlQualifiersFromWorld,
} from './competitions';
import { formatMoney, LEAGUE_CONFIGS, LEAGUE_ORDER } from './constants';
import {
  assignUniqueSquadNumber,
  autoPickLineup,
  clamp,
  createInitialClubsAndPlayers,
  estimateWageEurM,
  generatePlayer,
  generateYouthBatch,
  nextId,
} from './generator';
import {
  applyMatchStatsToPlayers,
  applyMidweekMatchAftermath,
  applyWeeklyMentoringBoost,
  generateCpuReplacementPlayer,
  processSeasonEndDevelopment,
  processWeeklyPlayerDevelopment,
} from './growth';
import { simulateFixtureFast } from './match';
import {
  executePendingTransfers,
  generateTransferMarket,
  maybeGenerateIncomingOffers,
  mergeMarketWithWatchlist,
  processCpuTransferWindow,
  processLoanedOutPlayersWeekly,
} from './transfer';
import {
  applyDivisionStandingsReputation,
  applyPromotionReputation,
  applyTournamentReputationBonuses,
  generateManagerOffers,
  groupPlayersByClub,
  initLightLeague,
  processLightLeaguesSeasonEnd,
  simulateLightLeaguesRound,
} from './worldSim';
import type {
  AutoSimDigest,
  Club,
  CupStage,
  DomesticDivision,
  Fixture,
  GameState,
  IntlStage,
  LeagueId,
  LightLeagueState,
  LiveMatchState,
  ManagerHistoryEntry,
  ManagerOffer,
  NewsItem,
  PendingMidweekEvent,
  PendingTransfer,
  Player,
  Position,
  StandingsRow,
  TransferRecord,
} from './types';

/** 12クラブの2回戦総当たり（22節）日程を生成（サークル法） */
export function generateDoubleRoundRobin(
  season: number,
  division: DomesticDivision,
  clubIds: string[]
): Fixture[] {
  const list = [...clubIds];
  const n = list.length;
  const half = n / 2;
  const firstHalf: Fixture[] = [];

  for (let r = 0; r < n - 1; r++) {
    const round = r + 1;
    for (let i = 0; i < half; i++) {
      const t1 = list[i];
      const t2 = list[n - 1 - i];
      const swap = (r + i) % 2 === 1;
      firstHalf.push({
        id: `s${season}_${division}_r${round}_${i}`,
        season,
        competition: 'league',
        division,
        round,
        homeClubId: swap ? t2 : t1,
        awayClubId: swap ? t1 : t2,
        played: false,
      });
    }
    const last = list.pop()!;
    list.splice(1, 0, last);
  }

  const secondHalf: Fixture[] = firstHalf.map((f, idx) => ({
    id: `s${season}_${division}_r${f.round + (n - 1)}_${idx % half}`,
    season,
    competition: 'league',
    division,
    round: f.round + (n - 1),
    homeClubId: f.awayClubId,
    awayClubId: f.homeClubId,
    played: false,
  }));

  return [...firstHalf, ...secondHalf];
}

/** 順位表の算出（選択国のリーグ戦のみ集計） */
export function computeStandings(
  division: DomesticDivision,
  clubs: Record<string, Club>,
  fixtures: Fixture[],
  season: number,
  leagueId?: LeagueId
): StandingsRow[] {
  let targetLeague = leagueId;
  if (!targetLeague) {
    const sample = fixtures.find(
      (f) => f.season === season && (!f.competition || f.competition === 'league') && f.division === division
    );
    targetLeague = sample ? clubs[sample.homeClubId]?.leagueId : 'ENG';
  }
  const map = new Map<string, StandingsRow>();
  for (const c of Object.values(clubs)) {
    if (c.division !== division) continue;
    if (targetLeague && c.leagueId !== targetLeague) continue;
    map.set(c.id, {
      clubId: c.id,
      clubName: c.name,
      color: c.color,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      gf: 0,
      ga: 0,
      gd: 0,
      points: 0,
    });
  }

  for (const f of fixtures) {
    if (
      !f.played ||
      f.season !== season ||
      (f.competition && f.competition !== 'league') ||
      f.division !== division
    ) {
      continue;
    }
    const h = map.get(f.homeClubId);
    const a = map.get(f.awayClubId);
    if (!h || !a || f.homeGoals === undefined || f.awayGoals === undefined) continue;

    h.played++;
    a.played++;
    h.gf += f.homeGoals;
    h.ga += f.awayGoals;
    a.gf += f.awayGoals;
    a.ga += f.homeGoals;

    if (f.homeGoals > f.awayGoals) {
      h.won++;
      h.points += 3;
      a.lost++;
    } else if (f.homeGoals < f.awayGoals) {
      a.won++;
      a.points += 3;
      h.lost++;
    } else {
      h.drawn++;
      a.drawn++;
      h.points += 1;
      a.points += 1;
    }
  }

  const rows = [...map.values()];
  for (const r of rows) r.gd = r.gf - r.ga;
  rows.sort((a, b) => b.points - a.points || b.gd - a.gd || b.gf - a.gf || a.clubName.localeCompare(b.clubName));
  return rows;
}

/** 試合結果をFixtureと選手統計へ反映 */
function recordMatchOutcome(opts: {
  m: LiveMatchState;
  fixtures: Fixture[];
  players: Record<string, Player>;
  season: number;
  round: number;
  playerClubId: string;
  newsOut: NewsItem[];
  injuryScale?: number;
  playedMap: Map<string, { minutes: number; rating: number }>;
}): void {
  const { m, fixtures, players, season, round, playerClubId, newsOut, injuryScale = 1.0, playedMap } = opts;
  const fx = fixtures.find((f) => f.id === m.fixtureId);
  if (fx) {
    fx.played = true;
    fx.homeGoals = m.hGoals;
    fx.awayGoals = m.aGoals;
    fx.homeXg = Math.round(m.hXg * 100) / 100;
    fx.awayXg = Math.round(m.aXg * 100) / 100;
    fx.extraTime = Boolean(m.extraTime);
    if (m.penalties) {
      fx.homePenalties = m.penalties.homeScore;
      fx.awayPenalties = m.penalties.awayScore;
    }
    fx.winnerClubId = m.winnerClubId;
  }

  const hPart = [...m.hXI, ...m.hSubbedOut];
  const aPart = [...m.aXI, ...m.aSubbedOut];
  const hMap = applyMatchStatsToPlayers({
    participants: hPart,
    players,
    season,
    round,
    isPlayerClub: m.homeClubId === playerClubId,
    newsOut,
    injuryScale,
  });
  const aMap = applyMatchStatsToPlayers({
    participants: aPart,
    players,
    season,
    round,
    isPlayerClub: m.awayClubId === playerClubId,
    newsOut,
    injuryScale,
  });
  hMap.forEach((v, k) => playedMap.set(k, v));
  aMap.forEach((v, k) => playedMap.set(k, v));
}

/** ミッドウィーク（国内カップ / 国際大会）の1ステージを完了し次ステージを追加 */
export function resolveMidweekStage(opts: {
  slot: PendingMidweekEvent;
  completedUserMatch?: LiveMatchState;
  clubs: Record<string, Club>;
  players: Record<string, Player>;
  fixtures: Fixture[];
  cupState: GameState['cupState'];
  intlState: GameState['intlState'];
  season: number;
  playerClubId: string;
  newsOut: NewsItem[];
}): { cupState: GameState['cupState']; intlState: GameState['intlState'] } {
  const { slot, completedUserMatch, clubs, players, fixtures, season, playerClubId, newsOut } = opts;
  const midweekPlayedMap = new Map<string, { minutes: number; rating: number }>();
  const stageFixtures = fixtures.filter(
    (f) => f.season === season && f.competition === slot.competition && f.stage === slot.stage
  );
  if (stageFixtures.length === 0) {
    return { cupState: opts.cupState, intlState: opts.intlState };
  }
  const participantClubIds = new Set<string>();

  if (completedUserMatch) {
    participantClubIds.add(completedUserMatch.homeClubId);
    participantClubIds.add(completedUserMatch.awayClubId);
    recordMatchOutcome({
      m: completedUserMatch,
      fixtures,
      players,
      season,
      round: slot.anchorRound,
      playerClubId,
      newsOut,
      injuryScale: 0.7,
      playedMap: midweekPlayedMap,
    });
    const myClub = clubs[playerClubId];
    if (myClub && (completedUserMatch.homeClubId === playerClubId || completedUserMatch.neutralVenue)) {
      const baseGate = slot.competition === 'intl' ? 1.8 : 0.45;
      const mult = completedUserMatch.neutralVenue ? 1.35 : 0.85 + myClub.facilities.stadiumLv * 0.25;
      myClub.budgetEurM = Math.round((myClub.budgetEurM + baseGate * mult) * 10) / 10;
    }
  }

  for (const fx of stageFixtures) {
    participantClubIds.add(fx.homeClubId);
    participantClubIds.add(fx.awayClubId);
    if (fx.played) continue;
    const sim = simulateFixtureFast(fx, clubs, players);
    recordMatchOutcome({
      m: sim,
      fixtures,
      players,
      season,
      round: slot.anchorRound,
      playerClubId,
      newsOut,
      injuryScale: 0.7,
      playedMap: midweekPlayedMap,
    });
  }

  const byClub = groupPlayersByClub(players);
  for (const cid of participantClubIds) {
    const c = clubs[cid];
    if (!c) continue;
    applyMidweekMatchAftermath({ club: c, squad: byClub.get(cid) ?? [], playedMap: midweekPlayedMap });
  }

  let nextCup = opts.cupState;
  let nextIntl = opts.intlState;
  if (slot.competition === 'cup') {
    const adv = advanceDomesticCupAfterStage({
      cupState: opts.cupState,
      stage: slot.stage as CupStage,
      stageFixtures,
      clubs,
      playerClubId,
      newsOut,
    });
    nextCup = adv.cupState;
    fixtures.push(...adv.newFixtures);
  } else {
    const adv = advanceInternationalCupAfterStage({
      intlState: opts.intlState,
      stage: slot.stage as IntlStage,
      stageFixtures,
      allFixtures: fixtures,
      clubs,
      playerClubId,
      newsOut,
    });
    nextIntl = adv.intlState;
    fixtures.push(...adv.newFixtures);
  }

  return { cupState: nextCup, intlState: nextIntl };
}

function buildActiveLeagueFixtures(season: number, activeLeagueId: LeagueId, clubs: Record<string, Club>): Fixture[] {
  const cfg = LEAGUE_CONFIGS[activeLeagueId];
  const out: Fixture[] = [];
  for (const div of cfg.divisions) {
    const ids = Object.values(clubs)
      .filter((c) => c.leagueId === activeLeagueId && c.division === div)
      .map((c) => c.id);
    if (ids.length >= 2) {
      out.push(...generateDoubleRoundRobin(season, div, ids));
    }
  }
  return out;
}

function finalizeSeasonEndState(opts: {
  clubs: Record<string, Club>;
  fixtures: Fixture[];
  season: number;
  activeLeagueId: LeagueId;
  playerClubId: string;
  cupState: GameState['cupState'];
  intlState: GameState['intlState'];
  managerReputation: number;
  newsOut: NewsItem[];
}): { youthCandidates: Player[]; managerOffers: ManagerOffer[] } {
  const { clubs, fixtures, season, activeLeagueId, playerClubId, cupState, intlState, managerReputation, newsOut } = opts;
  const myClub = clubs[playerClubId];
  const myDiv: DomesticDivision = myClub.division === 'INTL' ? 'D1' : myClub.division;
  const myTable = computeStandings(myDiv, clubs, fixtures, season, activeLeagueId);
  const myRank = Math.max(1, myTable.findIndex((r) => r.clubId === playerClubId) + 1);
  const wonTitle = myRank === 1 || cupState.championId === playerClubId || intlState.championId === playerClubId;
  const youthCandidates = generateYouthBatch(myClub.id, myClub.facilities.youthLv);
  const managerOffers = generateManagerOffers({
    clubs,
    playerClubId,
    activeLeagueId,
    managerReputation,
    playerRank: myRank,
    wonTitle,
  });
  newsOut.push({
    id: nextId('news'),
    season,
    round: 22,
    category: 'youth',
    title: `シーズン${season}全日程終了！最終結果確定`,
    detail: `順位賞金・昇降格・特別昇格候補・監督就任オファーを確認して次シーズンへ進みましょう。`,
  });
  return { youthCandidates, managerOffers };
}

function runWinterWindowIfNeeded(opts: {
  prevRound: number;
  nextRound: number;
  nextPendingEvent: PendingMidweekEvent | null;
  clubs: Record<string, Club>;
  players: Record<string, Player>;
  pendingTransfers: PendingTransfer[];
  transferLog: TransferRecord[];
  season: number;
  playerClubId: string;
  prevMarket: GameState['transferMarket'];
  newsOut: NewsItem[];
}): {
  pendingTransfers: PendingTransfer[];
  transferMarket: GameState['transferMarket'];
} {
  const { prevRound, nextRound, nextPendingEvent, clubs, players, transferLog, season, playerClubId, prevMarket, newsOut } = opts;
  let pendingTransfers = opts.pendingTransfers;
  let transferMarket = prevMarket;
  if (prevRound < 11 && nextRound >= 11 && !nextPendingEvent) {
    const myClub = clubs[playerClubId];
    const myDomDiv: DomesticDivision = myClub.division === 'INTL' ? 'D1' : myClub.division;
    pendingTransfers = executePendingTransfers({
      pendingTransfers,
      targetWindow: 'winter',
      clubs,
      players,
      transferLog,
      season,
      round: nextRound,
      playerClubId,
      newsOut,
    });
    processCpuTransferWindow({
      window: 'winter',
      clubs,
      players,
      playerClubId,
      pendingTransfers,
      transferLog,
      season,
      round: nextRound,
      newsOut,
    });
    transferMarket = mergeMarketWithWatchlist(
      prevMarket,
      generateTransferMarket(myClub.facilities.scoutLv, myDomDiv)
    );
    newsOut.push({
      id: nextId('news'),
      season,
      round: nextRound,
      category: 'transfer',
      title: '冬の移籍ウィンドウが開幕！（第11〜14節）',
      detail: '即時補強・レンタル獲得が可能です。事前合意済みの選手も合流しました。',
    });
  }
  return { pendingTransfers, transferMarket };
}

/** 新規ゲームワールド生成（欧州6リーグ・全144クラブ：選択国フル＋他5カ国軽量） */
export function createNewGame(
  playerClubId: string,
  customClub?: import('./constants').ClubMaster
): GameState {
  const effectiveClubId = customClub ? customClub.id : playerClubId;
  const master = customClub ?? undefined;
  const tempClubs = createInitialClubsAndPlayers(master, master?.leagueId);
  // 指定されたplayerClubIdの実際のleagueIdを特定（ENG以外から開始された場合に25名構成へ揃える）
  const detectedLeague: LeagueId =
    master?.leagueId ?? tempClubs.clubs[effectiveClubId]?.leagueId ?? 'ENG';
  const { clubs, players } =
    detectedLeague === (master?.leagueId ?? 'ENG')
      ? tempClubs
      : createInitialClubsAndPlayers(master, detectedLeague);

  const cupInit = initDomesticCup(1, clubs, detectedLeague);
  const lightLeagues: Partial<Record<LeagueId, LightLeagueState>> = {};
  for (const lgId of LEAGUE_ORDER) {
    if (lgId === detectedLeague) continue;
    lightLeagues[lgId] = initLightLeague(lgId, 1, clubs);
  }
  const intlQualifiers = selectIntlQualifiersFromWorld({ clubs, activeLeagueId: detectedLeague, lightLeagues });
  const intlInit = initInternationalCup(1, intlQualifiers, clubs);

  const fixtures: Fixture[] = [
    ...buildActiveLeagueFixtures(1, detectedLeague, clubs),
    ...cupInit.fixtures,
    ...intlInit.fixtures,
  ];

  const myClub = clubs[effectiveClubId];
  const lgCfg = LEAGUE_CONFIGS[detectedLeague];
  const academyPlayers = createInitialAcademySquad(myClub);
  const myDomDiv: DomesticDivision = myClub.division === 'INTL' ? 'D1' : myClub.division;
  const transferMarket = generateTransferMarket(myClub.facilities.scoutLv, myDomDiv);

  return {
    version: 5,
    season: 1,
    round: 1,
    activeLeagueId: detectedLeague,
    playerClubId: effectiveClubId,
    clubs,
    players,
    fixtures,
    lightLeagues,
    news: [
      {
        id: nextId('news'),
        season: 1,
        round: 1,
        category: 'season',
        title: `${myClub.name}（${lgCfg.name}）監督に就任！`,
        detail: `${myClub.isCustom ? '新設クラブとして歴史の1ページ目を刻む。' : ''}${lgCfg.divisionLabels[myDomDiv] ?? myDomDiv}全22節・${lgCfg.cupName}・チャンピオンズカップの頂点を目指しましょう。`,
      },
    ],
    archives: [],
    currentRoundPlayed: false,
    cupState: cupInit.cupState,
    intlState: intlInit.intlState,
    pendingEvent: null,
    youthCandidates: [],
    academyFocus: 'balanced',
    academyPlayers,
    academyMissions: [],
    academyProspects: [],
    transferMarket,
    incomingOffers: [],
    pendingTransfers: [],
    transferLog: [],
    freeScoutsLeft: myClub.facilities.scoutLv,
    clubScoutLevels: {},
    managerReputation: clamp(Math.round(myClub.reputation - 4), 32, 90),
    managerOffers: [],
    managerHistory: [],
    autoRotateOnSim: true,
    lastAutoDigest: null,
  };
}

/** 1試合（リーグ節 または ミッドウィークのカップ/国際戦）反映＋軽量5リーグ進行＋育成処理 */
export function commitRoundResults(
  prevState: GameState,
  completedUserMatch: LiveMatchState
): GameState {
  const userFx = prevState.fixtures.find((f) => f.id === completedUserMatch.fixtureId);
  if (!userFx || userFx.played) return prevState;

  const clubs: Record<string, Club> = structuredClone(prevState.clubs);
  const players: Record<string, Player> = structuredClone(prevState.players);
  const fixtures: Fixture[] = structuredClone(prevState.fixtures);
  const lightLeagues: Partial<Record<LeagueId, LightLeagueState>> = structuredClone(prevState.lightLeagues ?? {});
  let pendingTransfers: PendingTransfer[] = structuredClone(prevState.pendingTransfers ?? []);
  const transferLog: TransferRecord[] = structuredClone(prevState.transferLog ?? []);
  const newsOut: NewsItem[] = [];
  const season = prevState.season;
  const activeLeagueId = prevState.activeLeagueId ?? clubs[prevState.playerClubId]?.leagueId ?? 'ENG';
  const myClub = clubs[prevState.playerClubId];

  let nextCupState = prevState.cupState;
  let nextIntlState = prevState.intlState;
  let nextPendingEvent: PendingMidweekEvent | null = null;
  let nextRound = prevState.round;
  let youthCandidates = prevState.youthCandidates;
  let managerOffers = prevState.managerOffers ?? [];
  let transferMarket = prevState.transferMarket;

  // ========== 分岐A: ミッドウィーク（国内カップ / 国際大会） ==========
  if (prevState.pendingEvent) {
    const slot = prevState.pendingEvent;
    const resolved = resolveMidweekStage({
      slot,
      completedUserMatch,
      clubs,
      players,
      fixtures,
      cupState: prevState.cupState,
      intlState: prevState.intlState,
      season,
      playerClubId: prevState.playerClubId,
      newsOut,
    });
    nextCupState = resolved.cupState;
    nextIntlState = resolved.intlState;

    const byClub = groupPlayersByClub(players);
    for (const c of Object.values(clubs)) {
      if (c.id === prevState.playerClubId || c.leagueId !== activeLeagueId) continue;
      const { lineupIds, benchIds } = autoPickLineup(byClub.get(c.id) ?? [], c.tactics.formation);
      c.tactics.lineupIds = lineupIds;
      c.tactics.benchIds = benchIds;
    }

    nextPendingEvent = null;
    nextRound = slot.anchorRound + 1;

    const winRes = runWinterWindowIfNeeded({
      prevRound: prevState.round,
      nextRound,
      nextPendingEvent,
      clubs,
      players,
      pendingTransfers,
      transferLog,
      season,
      playerClubId: prevState.playerClubId,
      prevMarket: transferMarket,
      newsOut,
    });
    pendingTransfers = winRes.pendingTransfers;
    transferMarket = winRes.transferMarket;

    if (nextRound > 22) {
      const fin = finalizeSeasonEndState({
        clubs,
        fixtures,
        season,
        activeLeagueId,
        playerClubId: prevState.playerClubId,
        cupState: nextCupState,
        intlState: nextIntlState,
        managerReputation: prevState.managerReputation ?? 50,
        newsOut,
      });
      youthCandidates = fin.youthCandidates;
      managerOffers = fin.managerOffers;
    }

    return {
      ...prevState,
      round: nextRound,
      clubs,
      players,
      fixtures,
      lightLeagues,
      cupState: nextCupState,
      intlState: nextIntlState,
      pendingEvent: nextPendingEvent,
      news: [...newsOut, ...prevState.news].slice(0, 60),
      currentRoundPlayed: false,
      youthCandidates,
      managerOffers,
      transferMarket,
      pendingTransfers,
      transferLog: transferLog.slice(0, 120),
    };
  }

  // ========== 分岐B: 通常リーグ戦 ==========
  const round = prevState.round;
  const playedMap = new Map<string, { minutes: number; rating: number }>();

  // 1. ユーザー試合を登録
  recordMatchOutcome({
    m: completedUserMatch,
    fixtures,
    players,
    season,
    round,
    playerClubId: prevState.playerClubId,
    newsOut,
    playedMap,
  });

  if (completedUserMatch.homeClubId === myClub.id) {
    const baseGate = myClub.division === 'D1' ? 1.4 : myClub.division === 'D2' ? 0.55 : 0.28;
    const gateEurM = baseGate * (0.85 + myClub.facilities.stadiumLv * 0.25);
    myClub.budgetEurM = Math.round((myClub.budgetEurM + gateEurM) * 10) / 10;
  }

  // 2. 今節の選択国その他リーグ戦を一括シミュレート
  const otherFixtures = fixtures.filter(
    (f) =>
      f.season === season &&
      (!f.competition || f.competition === 'league') &&
      f.round === round &&
      !f.played
  );
  for (const fx of otherFixtures) {
    const sim = simulateFixtureFast(fx, clubs, players);
    recordMatchOutcome({
      m: sim,
      fixtures,
      players,
      season,
      round,
      playerClubId: prevState.playerClubId,
      newsOut,
      playedMap,
    });
  }

  // 2.5 非選択5カ国を軽量シミュレート（レンタル放出若手は毎節実戦成長！）
  simulateLightLeaguesRound({
    lightLeagues,
    activeLeagueId,
    clubs,
    players,
    playerClubId: prevState.playerClubId,
    season,
    round,
    newsOut,
  });

  // 3. 選択国の全選手（フル管理）の週間育成・成長・衰え・疲労回復
  const byClub = groupPlayersByClub(players);
  for (const c of Object.values(clubs)) {
    if (c.leagueId !== activeLeagueId) continue;
    for (const p of byClub.get(c.id) ?? []) {
      if (p.isLoanedOut) continue;
      const playInfo = playedMap.get(p.id);
      processWeeklyPlayerDevelopment({
        player: p,
        club: c,
        playedMinutes: playInfo?.minutes ?? 0,
        matchRating: playInfo?.rating,
        season,
        round,
        isPlayerClub: c.id === prevState.playerClubId,
        newsOut,
      });
    }
  }

  // 4. 互換：旧レンタル武者修行選手
  processLoanedOutPlayersWeekly({
    players,
    club: myClub,
    season,
    round,
    newsOut,
  });

  // 4.5. 自クラブのメンタリング師弟関係
  applyWeeklyMentoringBoost(myClub, players);

  // 5. 自クラブU-18アカデミー
  const academyRes = processWeeklyAcademy({
    club: myClub,
    academyFocus: prevState.academyFocus,
    academyPlayers: prevState.academyPlayers,
    academyMissions: prevState.academyMissions,
    academyProspects: prevState.academyProspects,
    season,
    round,
    newsOut,
  });

  // 6. 他クラブからの引き抜きオファー抽選
  const incomingOffers = maybeGenerateIncomingOffers({
    clubs,
    players,
    playerClubId: prevState.playerClubId,
    existingOffers: prevState.incomingOffers.filter((o) => {
      const target = players[o.playerId];
      return target && target.clubId === prevState.playerClubId && !target.isLoanedOut && !target.loanFromClubId;
    }),
    season,
    round,
    newsOut,
  });

  // 7. ミッドウィーク大会（国内カップ・国際大会）の判定（存在しないステージは安全スキップ）
  const slot = MIDWEEK_SCHEDULE[round];
  if (slot) {
    const stageFixtures = fixtures.filter(
      (f) => f.season === season && !f.played && f.competition === slot.competition && f.stage === slot.stage
    );
    if (stageFixtures.length > 0) {
      const userHasMidweekMatch = stageFixtures.some(
        (f) => f.homeClubId === prevState.playerClubId || f.awayClubId === prevState.playerClubId
      );
      if (userHasMidweekMatch) {
        nextPendingEvent = slot;
        nextRound = round;
      } else {
        const resolved = resolveMidweekStage({
          slot,
          clubs,
          players,
          fixtures,
          cupState: prevState.cupState,
          intlState: prevState.intlState,
          season,
          playerClubId: prevState.playerClubId,
          newsOut,
        });
        nextCupState = resolved.cupState;
        nextIntlState = resolved.intlState;
        nextPendingEvent = null;
        nextRound = round + 1;
      }
    } else {
      nextPendingEvent = null;
      nextRound = round + 1;
    }
  } else {
    nextPendingEvent = null;
    nextRound = round + 1;
  }

  // 7.5 冬移籍ウィンドウ開幕処理（事前合意執行＋CPU間移籍＋世界市場更新）
  const winRes = runWinterWindowIfNeeded({
    prevRound: round,
    nextRound,
    nextPendingEvent,
    clubs,
    players,
    pendingTransfers,
    transferLog,
    season,
    playerClubId: prevState.playerClubId,
    prevMarket: transferMarket,
    newsOut,
  });
  pendingTransfers = winRes.pendingTransfers;
  transferMarket = winRes.transferMarket;

  // 8. 選択国CPUクラブは次戦の最適スタメンへ自動更新
  for (const c of Object.values(clubs)) {
    if (c.id === prevState.playerClubId || c.leagueId !== activeLeagueId) continue;
    const { lineupIds, benchIds } = autoPickLineup(byClub.get(c.id) ?? [], c.tactics.formation);
    c.tactics.lineupIds = lineupIds;
    c.tactics.benchIds = benchIds;
  }

  if (nextRound > 22 && !nextPendingEvent) {
    const fin = finalizeSeasonEndState({
      clubs,
      fixtures,
      season,
      activeLeagueId,
      playerClubId: prevState.playerClubId,
      cupState: nextCupState,
      intlState: nextIntlState,
      managerReputation: prevState.managerReputation ?? 50,
      newsOut,
    });
    youthCandidates = fin.youthCandidates;
    managerOffers = fin.managerOffers;
  }

  return {
    ...prevState,
    round: nextRound,
    clubs,
    players,
    fixtures,
    lightLeagues,
    cupState: nextCupState,
    intlState: nextIntlState,
    pendingEvent: nextPendingEvent,
    news: [...newsOut, ...prevState.news].slice(0, 60),
    currentRoundPlayed: false,
    youthCandidates,
    academyPlayers: academyRes.academyPlayers,
    academyMissions: academyRes.academyMissions,
    academyProspects: academyRes.academyProspects,
    transferMarket,
    incomingOffers,
    pendingTransfers,
    transferLog: transferLog.slice(0, 120),
    managerOffers,
    freeScoutsLeft: myClub.facilities.scoutLv,
  };
}

/** 高速オート進行（1試合 / 5試合 / シーズン終了まで一括スキップ＋成長ダイジェスト生成） */
export function autoSimulateRounds(prevState: GameState, maxSteps: number): GameState {
  if (prevState.round > 22 && !prevState.pendingEvent) return prevState;
  const myClubId = prevState.playerClubId;
  const activeLeagueId = prevState.activeLeagueId ?? prevState.clubs[myClubId].leagueId;
  const rawDiv = prevState.clubs[myClubId].division;
  const div: DomesticDivision = rawDiv === 'INTL' ? 'D1' : rawDiv;
  const fromRound = prevState.round;
  const rankBefore =
    computeStandings(div, prevState.clubs, prevState.fixtures, prevState.season, activeLeagueId).findIndex(
      (r) => r.clubId === myClubId
    ) + 1;

  const ovrBeforeMap = new Map<string, { name: string; pos: Player['mainPosition']; ovr: number; isAcademy?: boolean }>();
  for (const p of Object.values(prevState.players)) {
    if (p.clubId === myClubId || p.loanFromClubId === myClubId) {
      ovrBeforeMap.set(p.id, { name: p.name, pos: p.mainPosition, ovr: p.ovr });
    }
  }
  for (const ap of prevState.academyPlayers) {
    ovrBeforeMap.set(ap.id, { name: ap.name, pos: ap.mainPosition, ovr: ap.ovr, isAcademy: true });
  }

  let cur = prevState;
  let won = 0, drawn = 0, lost = 0, gf = 0, ga = 0;
  let stepsDone = 0;
  const prevNewsIds = new Set(prevState.news.map((n) => n.id));

  while ((cur.round <= 22 || cur.pendingEvent !== null) && stepsDone < maxSteps) {
    if (cur.autoRotateOnSim) {
      const myClub = cur.clubs[myClubId];
      const squad = Object.values(cur.players).filter((p) => p.clubId === myClubId && !p.isAcademy);
      const { lineupIds, benchIds } = autoPickLineup(squad, myClub.tactics.formation);
      cur = {
        ...cur,
        clubs: {
          ...cur.clubs,
          [myClubId]: {
            ...myClub,
            tactics: { ...myClub.tactics, lineupIds, benchIds },
          },
        },
      };
    }

    const myFx = getNextUserFixture(cur);
    if (!myFx) break;

    const myMatch = simulateFixtureFast(myFx, cur.clubs, cur.players);
    const isHome = myMatch.homeClubId === myClubId;
    const myG = isHome ? myMatch.hGoals : myMatch.aGoals;
    const oppG = isHome ? myMatch.aGoals : myMatch.hGoals;
    gf += myG;
    ga += oppG;
    if (myMatch.winnerClubId) {
      if (myMatch.winnerClubId === myClubId) won++;
      else lost++;
    } else if (myG > oppG) won++;
    else if (myG === oppG) drawn++;
    else lost++;

    cur = commitRoundResults(cur, myMatch);
    stepsDone++;
  }

  const seasonFinished = cur.round > 22 && !cur.pendingEvent;
  const toRound = Math.min(22, cur.pendingEvent ? cur.round : Math.max(fromRound, cur.round - 1));
  const rankAfter =
    computeStandings(div, cur.clubs, cur.fixtures, cur.season, activeLeagueId).findIndex((r) => r.clubId === myClubId) + 1;

  const growers: AutoSimDigest['topGrowers'] = [];
  for (const p of Object.values(cur.players)) {
    if (p.clubId !== myClubId && p.loanFromClubId !== myClubId) continue;
    const b = ovrBeforeMap.get(p.id);
    if (b && p.ovr - b.ovr >= 0.4) {
      growers.push({ id: p.id, name: p.name, pos: p.mainPosition, ovrBefore: b.ovr, ovrAfter: p.ovr });
    }
  }
  for (const ap of cur.academyPlayers) {
    const b = ovrBeforeMap.get(ap.id);
    if (b && ap.ovr - b.ovr >= 0.4) {
      growers.push({ id: ap.id, name: ap.name, pos: ap.mainPosition, ovrBefore: b.ovr, ovrAfter: ap.ovr, isAcademy: true });
    }
  }
  growers.sort((a, b) => (b.ovrAfter - b.ovrBefore) - (a.ovrAfter - a.ovrBefore));

  const newHighlights = cur.news
    .filter((n) => !prevNewsIds.has(n.id))
    .slice(0, 6)
    .map((n) => n.title);

  const digest: AutoSimDigest = {
    season: prevState.season,
    fromRound,
    toRound,
    won,
    drawn,
    lost,
    gf,
    ga,
    rankBefore,
    rankAfter,
    topGrowers: growers.slice(0, 5),
    highlights: newHighlights,
    seasonFinished,
  };

  return {
    ...cur,
    lastAutoDigest: digest,
  };
}

/** シーズン終了処理（多部昇降格・他5国軽量更新・レンタル帰還・夏ウィンドウ・監督移籍・国際大会16枠選出） */
export function startNextSeason(
  prevState: GameState,
  promotedYouthIds: string[],
  targetManagerClubId?: string
): GameState {
  if (prevState.round <= 22 || prevState.pendingEvent !== null) return prevState;
  const clubs: Record<string, Club> = structuredClone(prevState.clubs);
  const players: Record<string, Player> = structuredClone(prevState.players);
  let pendingTransfers: PendingTransfer[] = structuredClone(prevState.pendingTransfers ?? []);
  const transferLog: TransferRecord[] = structuredClone(prevState.transferLog ?? []);
  const newsOut: NewsItem[] = [];
  const season = prevState.season;
  const oldLeagueId: LeagueId = prevState.activeLeagueId ?? clubs[prevState.playerClubId]?.leagueId ?? 'ENG';
  const oldLeagueCfg = LEAGUE_CONFIGS[oldLeagueId];
  const nextSeason = season + 1;

  // 1. 選択国の最終順位表
  const d1Table = computeStandings('D1', clubs, prevState.fixtures, season, oldLeagueId);
  const d2Table = oldLeagueCfg.divisions.includes('D2')
    ? computeStandings('D2', clubs, prevState.fixtures, season, oldLeagueId)
    : [];
  const d3Table = oldLeagueCfg.divisions.includes('D3')
    ? computeStandings('D3', clubs, prevState.fixtures, season, oldLeagueId)
    : [];
  const d4Table = oldLeagueCfg.divisions.includes('D4')
    ? computeStandings('D4', clubs, prevState.fixtures, season, oldLeagueId)
    : [];

  const myClubBefore = clubs[prevState.playerClubId];
  const myDomDivBefore: DomesticDivision = myClubBefore.division === 'INTL' ? 'D1' : myClubBefore.division;
  const myTable =
    myDomDivBefore === 'D1'
      ? d1Table
      : myDomDivBefore === 'D2'
      ? d2Table
      : myDomDivBefore === 'D3'
      ? d3Table
      : d4Table;
  const myRank = Math.max(1, myTable.findIndex((r) => r.clubId === prevState.playerClubId) + 1);

  const d1ClubIdSet = new Set(d1Table.map((r) => r.clubId));
  const d1Scorers = Object.values(players).filter((p) => d1ClubIdSet.has(p.clubId));
  const topScorer = (d1Scorers.length ? d1Scorers : Object.values(players)).sort(
    (a, b) => b.seasonGoals - a.seasonGoals || b.seasonAssists - a.seasonAssists
  )[0];

  // 2. 国際大会の翌季出場16クラブを「昇降格・軽量更新前の最終順位」から選出！
  const nextIntlQualifiers = selectIntlQualifiersFromWorld({
    clubs,
    activeLeagueId: oldLeagueId,
    activeD1Standings: d1Table,
    lightLeagues: prevState.lightLeagues,
  });

  // 3. タイトル集計・クラブ名声の順位＆大会ボーナス適用・監督経歴記録
  const myClub = clubs[prevState.playerClubId];
  const myClubRepBefore = myClub.reputation ?? 60;
  const titlesWon: string[] = [];
  if (myRank === 1) titlesWon.push(`${oldLeagueCfg.divisionLabels[myDomDivBefore] ?? myDomDivBefore}優勝`);
  if (prevState.cupState?.championId === prevState.playerClubId) titlesWon.push(`${prevState.cupState.name}優勝`);
  if (prevState.intlState?.championId === prevState.playerClubId) titlesWon.push('チャンピオンズカップ優勝');

  const d1RepDeltas = applyDivisionStandingsReputation(d1Table, 'D1', clubs);
  const d2RepDeltas = applyDivisionStandingsReputation(d2Table, 'D2', clubs);
  const d3RepDeltas = applyDivisionStandingsReputation(d3Table, 'D3', clubs);
  const d4RepDeltas = applyDivisionStandingsReputation(d4Table, 'D4', clubs);
  const myRankRepDelta =
    myDomDivBefore === 'D1'
      ? (d1RepDeltas[prevState.playerClubId] ?? 0)
      : myDomDivBefore === 'D2'
      ? (d2RepDeltas[prevState.playerClubId] ?? 0)
      : myDomDivBefore === 'D3'
      ? (d3RepDeltas[prevState.playerClubId] ?? 0)
      : (d4RepDeltas[prevState.playerClubId] ?? 0);

  const { cupDeltas, intlDeltas } = applyTournamentReputationBonuses({
    clubs,
    fixtures: prevState.fixtures,
    season,
    cupState: prevState.cupState,
    intlState: prevState.intlState,
  });
  const myCupRep = cupDeltas[prevState.playerClubId];
  const myIntlRep = intlDeltas[prevState.playerClubId];

  const managerHistory: ManagerHistoryEntry[] = [
    {
      season,
      clubId: prevState.playerClubId,
      clubName: myClubBefore.name,
      leagueId: oldLeagueId,
      division: myDomDivBefore,
      rank: myRank,
      titles: titlesWon,
    },
    ...(prevState.managerHistory ?? []),
  ].slice(0, 40);

  // 4. 年次決算（自クラブ：レンタル放出中は免除、レンタル加入中は負担）
  const tvAndPrize =
    myClub.division === 'D1'
      ? Math.round((85 + (13 - myRank) * 4.5) * 10) / 10
      : myClub.division === 'D2'
      ? Math.round((16 + (13 - myRank) * 1.4) * 10) / 10
      : myClub.division === 'D3'
      ? Math.round((7 + (13 - myRank) * 0.7) * 10) / 10
      : Math.round((4.2 + (13 - myRank) * 0.45) * 10) / 10;
  const totalWages = Object.values(players)
    .filter((p) => p.clubId === myClub.id && !p.isLoanedOut)
    .reduce((s, p) => s + p.wageAnnualEurM, 0);
  const facUpkeep =
    (myClub.facilities.trainingLv + myClub.facilities.youthLv + myClub.facilities.scoutLv + myClub.facilities.stadiumLv) * 1.2;
  const netProfit = Math.round((tvAndPrize - totalWages * 0.55 - facUpkeep) * 10) / 10;
  myClub.budgetEurM = Math.max(4, Math.round((myClub.budgetEurM + netProfit) * 10) / 10);

  // 5. 選択国の昇降格＆プレーオフ実試合
  const d1ToD2: string[] = [];
  const d2ToD1: string[] = [];
  const d2ToD3: string[] = [];
  const d3ToD2: string[] = [];
  const d3ToD4: string[] = [];
  const d4ToD3: string[] = [];

  if (d1Table.length >= 12 && d2Table.length >= 12) {
    const po12Defender = clubs[d1Table[9].clubId];
    const po12Challenger = clubs[d2Table[2].clubId];
    const po12Match = simulateFixtureFast(
      {
        id: `s${season}_po12`,
        season,
        competition: 'league',
        round: 23,
        homeClubId: po12Defender.id,
        awayClubId: po12Challenger.id,
        played: false,
        isKnockout: true,
        neutralVenue: true,
      },
      clubs,
      players
    );
    const po12ChallengerWon = po12Match.winnerClubId === po12Challenger.id;
    const po12ScoreTxt = `${po12Match.hGoals}-${po12Match.aGoals}${
      po12Match.penalties
        ? `（PK ${po12Match.penalties.homeScore}-${po12Match.penalties.awayScore}）`
        : po12Match.extraTime
        ? '（延長）'
        : ''
    }`;
    d1ToD2.push(d1Table[10].clubId, d1Table[11].clubId);
    d2ToD1.push(d2Table[0].clubId, d2Table[1].clubId);
    if (po12ChallengerWon) {
      d1ToD2.push(po12Defender.id);
      d2ToD1.push(po12Challenger.id);
    }
    if (prevState.playerClubId === po12Challenger.id || prevState.playerClubId === po12Defender.id) {
      const isCh = prevState.playerClubId === po12Challenger.id;
      const won = isCh ? po12ChallengerWon : !po12ChallengerWon;
      newsOut.push({
        id: nextId('news'),
        season: nextSeason,
        round: 1,
        category: 'season',
        title: won
          ? isCh
            ? `D1昇格プレーオフ制覇！${po12Defender.name}に ${po12ScoreTxt} で勝利`
            : `D1入替戦勝利！${po12Challenger.name}を ${po12ScoreTxt} で退け残留`
          : isCh
          ? `D1昇格プレーオフ惜敗…${po12Defender.name}に ${po12ScoreTxt} で敗退`
          : `D1入替戦敗退…${po12Challenger.name}に ${po12ScoreTxt} で降格`,
        detail: `D1 10位 ${po12Defender.name} vs D2 3位 ${po12Challenger.name} の中立地一発勝負。`,
      });
    }
  }

  if (d2Table.length >= 12 && d3Table.length >= 12) {
    const po23Defender = clubs[d2Table[9].clubId];
    const po23Challenger = clubs[d3Table[2].clubId];
    const po23Match = simulateFixtureFast(
      {
        id: `s${season}_po23`,
        season,
        competition: 'league',
        round: 23,
        homeClubId: po23Defender.id,
        awayClubId: po23Challenger.id,
        played: false,
        isKnockout: true,
        neutralVenue: true,
      },
      clubs,
      players
    );
    const po23ChallengerWon = po23Match.winnerClubId === po23Challenger.id;
    const po23ScoreTxt = `${po23Match.hGoals}-${po23Match.aGoals}${
      po23Match.penalties
        ? `（PK ${po23Match.penalties.homeScore}-${po23Match.penalties.awayScore}）`
        : po23Match.extraTime
        ? '（延長）'
        : ''
    }`;
    d2ToD3.push(d2Table[10].clubId, d2Table[11].clubId);
    d3ToD2.push(d3Table[0].clubId, d3Table[1].clubId);
    if (po23ChallengerWon) {
      d2ToD3.push(po23Defender.id);
      d3ToD2.push(po23Challenger.id);
    }
    if (prevState.playerClubId === po23Challenger.id || prevState.playerClubId === po23Defender.id) {
      const isCh = prevState.playerClubId === po23Challenger.id;
      const won = isCh ? po23ChallengerWon : !po23ChallengerWon;
      newsOut.push({
        id: nextId('news'),
        season: nextSeason,
        round: 1,
        category: 'season',
        title: won
          ? isCh
            ? `D2昇格プレーオフ制覇！${po23Defender.name}に ${po23ScoreTxt} で勝利`
            : `D2入替戦勝利！${po23Challenger.name}を ${po23ScoreTxt} で退け残留`
          : isCh
          ? `D2昇格プレーオフ惜敗…${po23Defender.name}に ${po23ScoreTxt} で敗退`
          : `D2入替戦敗退…${po23Challenger.name}に ${po23ScoreTxt} で降格`,
        detail: `D2 10位 ${po23Defender.name} vs D3 3位 ${po23Challenger.name} の中立地一発勝負。`,
      });
    }
  }

  if (d3Table.length >= 12 && d4Table.length >= 12) {
    const po34Defender = clubs[d3Table[9].clubId];
    const po34Challenger = clubs[d4Table[2].clubId];
    const po34Match = simulateFixtureFast(
      {
        id: `s${season}_po34`,
        season,
        competition: 'league',
        round: 23,
        homeClubId: po34Defender.id,
        awayClubId: po34Challenger.id,
        played: false,
        isKnockout: true,
        neutralVenue: true,
      },
      clubs,
      players
    );
    const po34ChallengerWon = po34Match.winnerClubId === po34Challenger.id;
    const po34ScoreTxt = `${po34Match.hGoals}-${po34Match.aGoals}${
      po34Match.penalties
        ? `（PK ${po34Match.penalties.homeScore}-${po34Match.penalties.awayScore}）`
        : po34Match.extraTime
        ? '（延長）'
        : ''
    }`;
    d3ToD4.push(d3Table[10].clubId, d3Table[11].clubId);
    d4ToD3.push(d4Table[0].clubId, d4Table[1].clubId);
    if (po34ChallengerWon) {
      d3ToD4.push(po34Defender.id);
      d4ToD3.push(po34Challenger.id);
    }
    if (prevState.playerClubId === po34Challenger.id || prevState.playerClubId === po34Defender.id) {
      const isCh = prevState.playerClubId === po34Challenger.id;
      const won = isCh ? po34ChallengerWon : !po34ChallengerWon;
      newsOut.push({
        id: nextId('news'),
        season: nextSeason,
        round: 1,
        category: 'season',
        title: won
          ? isCh
            ? `D3昇格プレーオフ制覇！${po34Defender.name}に ${po34ScoreTxt} で勝利`
            : `D3入替戦勝利！${po34Challenger.name}を ${po34ScoreTxt} で退け残留`
          : isCh
          ? `D3昇格プレーオフ惜敗…${po34Defender.name}に ${po34ScoreTxt} で敗退`
          : `D3入替戦敗退…${po34Challenger.name}に ${po34ScoreTxt} で降格`,
        detail: `D3 10位 ${po34Defender.name} vs D4 3位 ${po34Challenger.name} の中立地一発勝負。`,
      });
    }
  }

  let myPromoRepDelta = 0;
  let myPromoLabel = '';
  let myPromoted = false;
  let myRelegated = false;

  for (const id of d1ToD2) {
    clubs[id].division = 'D2';
    clubs[id].budgetEurM = Math.max(8, Math.round(clubs[id].budgetEurM * 0.55 * 10) / 10);
    clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr - 1.1) * 10) / 10, 53, 86);
    const d = applyPromotionReputation(clubs[id], 'D1', 'D2');
    if (id === prevState.playerClubId) {
      myPromoRepDelta = d;
      myPromoLabel = 'D2降格';
      myRelegated = true;
    }
  }
  for (const id of d2ToD1) {
    clubs[id].division = 'D1';
    clubs[id].budgetEurM = Math.round((clubs[id].budgetEurM + 65) * 10) / 10;
    clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr + 1.2) * 10) / 10, 53, 86);
    const d = applyPromotionReputation(clubs[id], 'D2', 'D1');
    if (id === prevState.playerClubId) {
      myPromoRepDelta = d;
      myPromoLabel = 'D1昇格';
      myPromoted = true;
    }
  }
  for (const id of d2ToD3) {
    clubs[id].division = 'D3';
    clubs[id].budgetEurM = Math.max(6, Math.round(clubs[id].budgetEurM * 0.65 * 10) / 10);
    clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr - 1.0) * 10) / 10, 53, 86);
    const d = applyPromotionReputation(clubs[id], 'D2', 'D3');
    if (id === prevState.playerClubId) {
      myPromoRepDelta = d;
      myPromoLabel = 'D3降格';
      myRelegated = true;
    }
  }
  for (const id of d3ToD2) {
    clubs[id].division = 'D2';
    clubs[id].budgetEurM = Math.round((clubs[id].budgetEurM + 14) * 10) / 10;
    clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr + 1.1) * 10) / 10, 53, 86);
    const d = applyPromotionReputation(clubs[id], 'D3', 'D2');
    if (id === prevState.playerClubId) {
      myPromoRepDelta = d;
      myPromoLabel = 'D2昇格';
      myPromoted = true;
    }
  }
  for (const id of d3ToD4) {
    clubs[id].division = 'D4';
    clubs[id].budgetEurM = Math.max(4, Math.round(clubs[id].budgetEurM * 0.72 * 10) / 10);
    clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr - 0.9) * 10) / 10, 53, 86);
    const d = applyPromotionReputation(clubs[id], 'D3', 'D4');
    if (id === prevState.playerClubId) {
      myPromoRepDelta = d;
      myPromoLabel = 'D4降格';
      myRelegated = true;
    }
  }
  for (const id of d4ToD3) {
    clubs[id].division = 'D3';
    clubs[id].budgetEurM = Math.round((clubs[id].budgetEurM + 7) * 10) / 10;
    clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr + 1.0) * 10) / 10, 53, 86);
    const d = applyPromotionReputation(clubs[id], 'D4', 'D3');
    if (id === prevState.playerClubId) {
      myPromoRepDelta = d;
      myPromoLabel = 'D3昇格';
      myPromoted = true;
    }
  }

  // 自クラブの基準OVRを実スカッド上位15名の平均へ緩やかに同期（昇格後の役割判定を適正化）
  const myActiveTop15 = Object.values(players)
    .filter((p) => p.clubId === myClub.id && !p.isAcademy && !p.isLoanedOut)
    .sort((a, b) => b.ovr - a.ovr)
    .slice(0, 15);
  if (myActiveTop15.length >= 11) {
    const squadAvg = myActiveTop15.reduce((s, p) => s + p.ovr, 0) / myActiveTop15.length;
    myClub.baseOvr = clamp(Math.round((myClub.baseOvr * 0.5 + squadAvg * 0.5) * 10) / 10, 53, 86);
  }

  // 監督評価更新（順位・昇降格・国内カップ・チャンピオンズ杯成績を反映）
  const mgrRankDelta =
    myRank === 1 ? 5 : myRank === 2 ? 3 : myRank === 3 ? 2 : myRank <= 5 ? 1 : myRank >= 11 ? -3 : myRank >= 9 ? -1 : 0;
  const mgrPromoDelta = myPromoted ? 3 : myRelegated ? -4 : 0;
  const mgrCupDelta = myCupRep ? Math.max(1, Math.round(myCupRep.delta * 0.8)) : 0;
  const mgrIntlDelta = myIntlRep ? Math.max(1, Math.round(myIntlRep.delta * 0.9)) : 0;
  const nextManagerRep = clamp(
    (prevState.managerReputation ?? 50) + mgrRankDelta + mgrPromoDelta + mgrCupDelta + mgrIntlDelta,
    30,
    99
  );

  for (const c of Object.values(clubs)) {
    if (c.id === prevState.playerClubId || c.leagueId !== oldLeagueId) continue;
    if (c.division === 'D1') c.budgetEurM = clamp(c.budgetEurM, 75, 420);
    else if (c.division === 'D2') c.budgetEurM = clamp(c.budgetEurM, 16, 120);
    else if (c.division === 'D3') c.budgetEurM = clamp(c.budgetEurM, 8, 50);
    else c.budgetEurM = clamp(c.budgetEurM, 4, 24);
  }

  // 6. 非選択5カ国の年次成長・昇降格・王者集計・次季軽量日程
  const lightEnd = processLightLeaguesSeasonEnd({
    lightLeagues: prevState.lightLeagues ?? {},
    activeLeagueId: oldLeagueId,
    clubs,
    players,
    playerClubId: prevState.playerClubId,
    nextSeason,
  });
  const leagueChampions = {
    [oldLeagueId]: { clubId: d1Table[0].clubId, clubName: d1Table[0].clubName },
    ...lightEnd.leagueChampions,
  };

  const archive = {
    season,
    leagueId: oldLeagueId,
    d1ChampionId: d1Table[0].clubId,
    d1ChampionName: d1Table[0].clubName,
    d2ChampionId: d2Table[0]?.clubId ?? d1Table[0].clubId,
    d2ChampionName: d2Table[0]?.clubName ?? '-',
    d3ChampionId: d3Table[0]?.clubId,
    d3ChampionName: d3Table[0]?.clubName,
    d4ChampionId: d4Table[0]?.clubId,
    d4ChampionName: d4Table[0]?.clubName,
    cupChampionId: prevState.cupState?.championId,
    cupChampionName: prevState.cupState?.championName,
    intlChampionId: prevState.intlState?.championId,
    intlChampionName: prevState.intlState?.championName,
    leagueChampions,
    playerDivision: myDomDivBefore,
    playerRank: myRank,
    playerCupResult: getClubCupStatusLabel(prevState, prevState.playerClubId),
    playerIntlResult: getClubIntlStatusLabel(prevState, prevState.playerClubId),
    topScorerName: topScorer ? topScorer.name : '-',
    topScorerGoals: topScorer ? topScorer.seasonGoals : 0,
  };

  const myClubRepAfter = myClub.reputation;
  const myClubRepTotal = myClubRepAfter - myClubRepBefore;
  const divLabelBefore = oldLeagueCfg.divisionLabels[myDomDivBefore] ?? myDomDivBefore;
  const repParts: string[] = [
    `${divLabelBefore} ${myRank}位 (${myRankRepDelta > 0 ? `+${myRankRepDelta}` : myRankRepDelta === 0 ? '±0' : `${myRankRepDelta}`})`,
  ];
  if (myPromoLabel && myPromoRepDelta !== 0) {
    repParts.push(`${myPromoLabel} (${myPromoRepDelta > 0 ? `+${myPromoRepDelta}` : `${myPromoRepDelta}`})`);
  }
  if (myCupRep) repParts.push(`${myCupRep.label} (+${myCupRep.delta})`);
  if (myIntlRep) repParts.push(`${myIntlRep.label} (+${myIntlRep.delta})`);
  newsOut.push({
    id: nextId('news'),
    season: nextSeason,
    round: 1,
    category: 'season',
    title:
      myClubRepTotal === 0
        ? `クラブ名声維持：${myClubRepAfter}（変動なし）`
        : `クラブ名声変動：${myClubRepBefore} → ${myClubRepAfter}（${myClubRepTotal > 0 ? `+${myClubRepTotal}` : myClubRepTotal}）`,
    detail: `内訳：${repParts.join(' / ')}。移籍市場での関心度・獲得交渉力に反映されます。`,
  });

  newsOut.push({
    id: nextId('news'),
    season: nextSeason,
    round: 1,
    category: 'season',
    title: `年次決算：放映権・賞金 ${formatMoney(tvAndPrize)}（純増減 ${formatMoney(netProfit, true)}）`,
    detail: `昇降格精算後の強化予算は ${formatMoney(myClub.budgetEurM)} です。`,
  });

  if (d2ToD1.includes(prevState.playerClubId)) {
    newsOut.push({ id: nextId('news'), season: nextSeason, round: 1, category: 'season', title: `D1昇格＆放映権ボーナス ${formatMoney(65, true)}！`, detail: `予算が ${formatMoney(clubs[prevState.playerClubId].budgetEurM)} へ増額されました。` });
  } else if (d3ToD2.includes(prevState.playerClubId)) {
    newsOut.push({ id: nextId('news'), season: nextSeason, round: 1, category: 'season', title: `D2昇格＆昇格ボーナス ${formatMoney(14, true)}！`, detail: `予算が ${formatMoney(clubs[prevState.playerClubId].budgetEurM)} へ増額されました。` });
  } else if (d4ToD3.includes(prevState.playerClubId)) {
    newsOut.push({ id: nextId('news'), season: nextSeason, round: 1, category: 'season', title: `D3昇格＆昇格ボーナス ${formatMoney(7, true)}！`, detail: `予算が ${formatMoney(clubs[prevState.playerClubId].budgetEurM)} へ増額されました。` });
  } else if (d1ToD2.includes(prevState.playerClubId)) {
    newsOut.push({ id: nextId('news'), season: nextSeason, round: 1, category: 'season', title: `D2降格…1年での復帰を目指しましょう`, detail: `強化予算は ${formatMoney(clubs[prevState.playerClubId].budgetEurM)} へ調整されました。` });
  } else if (d2ToD3.includes(prevState.playerClubId)) {
    newsOut.push({ id: nextId('news'), season: nextSeason, round: 1, category: 'season', title: `D3降格…チームを立て直して巻き返しましょう`, detail: `強化予算は ${formatMoney(clubs[prevState.playerClubId].budgetEurM)} へ調整されました。` });
  } else if (d3ToD4.includes(prevState.playerClubId)) {
    newsOut.push({ id: nextId('news'), season: nextSeason, round: 1, category: 'season', title: `D4降格…立て直して3部復帰を目指しましょう`, detail: `強化予算は ${formatMoney(clubs[prevState.playerClubId].budgetEurM)} へ調整されました。` });
  }

  // 7. 旧互換レンタル武者修行の成績統合（履歴保存前）
  for (const p of Object.values(players)) {
    if (p.clubId === prevState.playerClubId && p.isLoanedOut && !p.loanFromClubId) {
      const lApps = p.loanApps || 0;
      const lGoals = p.loanGoals || 0;
      const lRatingSum = p.loanRatingSum || 0;
      const avg = lApps ? (lRatingSum / lApps).toFixed(2) : '-';
      p.seasonApps += lApps;
      p.seasonGoals += lGoals;
      p.seasonRatingSum += lRatingSum;
      newsOut.push({
        id: nextId('news'),
        season: nextSeason,
        round: 1,
        category: 'growth',
        title: `レンタル帰還：${p.name}（OVR ${Math.round(p.ovr)}）`,
        detail: `武者修行先で ${lApps}試合 ${lGoals}G（平均評価 ${avg}）を積んで戻りました！`,
      });
      p.isLoanedOut = false;
      p.loanClubName = undefined;
      p.loanApps = 0;
      p.loanGoals = 0;
      p.loanRatingSum = 0;
    }
  }

  // 8. 全選手の履歴記録・加齢・引退・補充（選択国フル履歴6件、軽量国4件へ圧縮）
  processSeasonEndDevelopment({
    clubs,
    players,
    season,
    playerClubId: prevState.playerClubId,
    activeLeagueId: oldLeagueId,
    newsOut,
  });

  // 9. クラブ間レンタル（loanFromClubId）の帰還処理（履歴保存後！）
  for (const p of Object.values(players)) {
    if (!p.loanFromClubId) continue;
    const owner = clubs[p.loanFromClubId];
    const lender = clubs[p.clubId];
    if (!owner) {
      p.loanFromClubId = undefined;
      p.loanBuyOptionEurM = undefined;
      continue;
    }
    const wasMine = p.loanFromClubId === prevState.playerClubId || p.clubId === prevState.playerClubId;
    const ownerSq = Object.values(players).filter((x) => x.clubId === owner.id && !x.isAcademy);
    p.clubId = owner.id;
    p.number = assignUniqueSquadNumber(ownerSq, p.number);
    if (wasMine) {
      newsOut.push({
        id: nextId('news'),
        season: nextSeason,
        round: 1,
        category: 'transfer',
        title:
          owner.id === prevState.playerClubId
            ? `レンタル帰還：${p.name}（OVR ${Math.round(p.ovr)}）`
            : `レンタル期間満了：${p.name} が ${owner.name} へ帰還`,
        detail: `${lender?.name ?? '貸出先'} でのレンタル期間を終えて保有元へ復帰しました。`,
      });
    }
    p.loanFromClubId = undefined;
    p.loanBuyOptionEurM = undefined;
    p.isLoanedOut = false;
    p.loanClubName = undefined;
    p.loanApps = 0;
    p.loanGoals = 0;
    p.loanRatingSum = 0;
  }

  // 10. アカデミー加齢＆特別昇格候補
  let nextAcademyPlayers = processSeasonEndAcademy({
    academyPlayers: prevState.academyPlayers,
    season,
    newsOut,
  });
  let myCountNow = Object.values(players).filter((p) => p.clubId === prevState.playerClubId).length;
  for (const yId of promotedYouthIds) {
    if (myCountNow >= 40) break;
    const yp = prevState.youthCandidates.find((y) => y.id === yId);
    if (yp) {
      const existing = Object.values(players).filter((p) => p.clubId === prevState.playerClubId);
      const cloned = structuredClone(yp);
      cloned.clubId = prevState.playerClubId;
      cloned.isAcademy = false;
      cloned.scoutReveal = 3;
      cloned.isHomegrown = true;
      cloned.isLoanedOut = false;
      cloned.number = assignUniqueSquadNumber(existing, cloned.number);
      cloned.seasonStartAttributes = { ...cloned.attributes };
      cloned.seasonStartPa = cloned.potentialAbility;
      cloned.wageAnnualEurM = estimateWageEurM(cloned);
      cloned.contractYearsLeft = 3;
      players[cloned.id] = cloned;
      myCountNow++;
    }
  }

  // 11. 夏移籍ウィンドウの事前合意執行＆CPU間移籍（国内・リーグ間）
  pendingTransfers = executePendingTransfers({
    pendingTransfers,
    targetWindow: 'summer',
    clubs,
    players,
    transferLog,
    season: nextSeason,
    round: 1,
    playerClubId: prevState.playerClubId,
    newsOut,
  });

  // 12. 監督移籍の判定（対象クラブが他クラブであれば就任切替）
  let nextPlayerClubId = prevState.playerClubId;
  let nextActiveLeagueId: LeagueId = oldLeagueId;
  let nextLightLeagues = lightEnd.nextLightLeagues;
  let nextAcademyMissions = prevState.academyMissions;
  let nextAcademyProspects = prevState.academyProspects;

  if (targetManagerClubId && targetManagerClubId !== prevState.playerClubId && clubs[targetManagerClubId]) {
    const newClub = clubs[targetManagerClubId];
    const newLeagueId = newClub.leagueId;
    // 旧クラブ宛の未執行事前合意があれば返金クリア
    pendingTransfers = pendingTransfers.filter((pt) => {
      if (pt.toClubId === prevState.playerClubId && clubs[pt.toClubId]) {
        clubs[pt.toClubId].budgetEurM = Math.round((clubs[pt.toClubId].budgetEurM + pt.feeEurM) * 10) / 10;
        return false;
      }
      return true;
    });
    nextPlayerClubId = newClub.id;
    nextActiveLeagueId = newLeagueId;
    if (newLeagueId !== oldLeagueId) {
      nextLightLeagues[oldLeagueId] = initLightLeague(oldLeagueId, nextSeason, clubs);
      delete nextLightLeagues[newLeagueId];
    }
    nextAcademyPlayers = createInitialAcademySquad(newClub);
    nextAcademyMissions = [];
    nextAcademyProspects = [];
    newsOut.unshift({
      id: nextId('news'),
      season: nextSeason,
      round: 1,
      category: 'season',
      title: `電撃移籍！${newClub.name}（${LEAGUE_CONFIGS[newLeagueId].name}）の監督に就任`,
      detail: `新天地 ${newClub.name} で新たな挑戦が始まります。`,
    });
  }

  // CPU間・夏移籍ウィンドウ（新プレイヤー関与クラブ除外）
  processCpuTransferWindow({
    window: 'summer',
    clubs,
    players,
    playerClubId: nextPlayerClubId,
    pendingTransfers,
    transferLog,
    season: nextSeason,
    round: 1,
    newsOut,
  });

  // 13. 全156クラブの最低人数・GK安全網＆上限トリミング（O(N)）
  const fillPositions: Position[] = ['CB', 'SB', 'CMF', 'DMF', 'WG', 'CF'];
  const byClubFinal = groupPlayersByClub(players);
  for (const c of Object.values(clubs)) {
    const tierOvr =
      c.division === 'D1'
        ? clamp(c.baseOvr, 73, 85)
        : c.division === 'D2'
        ? clamp(c.baseOvr, 65, 73)
        : c.division === 'D3'
        ? clamp(c.baseOvr, 58, 65)
        : clamp(c.baseOvr, 53, 59);
    const clubPs = byClubFinal.get(c.id) ?? [];

    if (clubPs.filter((p) => p.mainPosition === 'GK').length === 0) {
      if (c.id === nextPlayerClubId) {
        const emGk = generatePlayer({
          clubId: c.id,
          number: assignUniqueSquadNumber(clubPs, 1),
          mainPosition: 'GK',
          targetOVR: clamp(Math.round(tierOvr - 8), 48, 68),
          age: 18,
          region: c.homeRegion ?? 'ENG',
          forcePA: clamp(Math.round(tierOvr), 60, 82),
          forceHomegrown: true,
        });
        players[emGk.id] = emGk;
        clubPs.push(emGk);
      } else {
        const cpuGk = generateCpuReplacementPlayer(c, 'GK', clubPs);
        players[cpuGk.id] = cpuGk;
        clubPs.push(cpuGk);
      }
    }

    if (c.id === nextPlayerClubId && clubPs.length < 16) {
      const need = 16 - clubPs.length;
      for (let i = 0; i < need; i++) {
        const pos = [...fillPositions].sort(
          (a, b) => clubPs.filter((p) => p.mainPosition === a).length - clubPs.filter((p) => p.mainPosition === b).length
        )[0];
        const em = generatePlayer({
          clubId: c.id,
          number: assignUniqueSquadNumber(clubPs, 26),
          mainPosition: pos,
          targetOVR: clamp(Math.round(tierOvr - 9), 48, 66),
          age: 17 + Math.floor(Math.random() * 2),
          region: c.homeRegion ?? 'ENG',
          forcePA: clamp(Math.round(tierOvr + 2), 58, 82),
          forceHomegrown: true,
        });
        players[em.id] = em;
        clubPs.push(em);
      }
    } else if (c.id !== nextPlayerClubId) {
      const isFullLg = c.leagueId === nextActiveLeagueId;
      const minTarget = isFullLg ? 23 : 19;
      const maxCap = isFullLg ? 26 : 22;
      const trimTo = isFullLg ? 25 : 20;
      while (clubPs.length < minTarget) {
        const pos = [...fillPositions].sort(
          (a, b) => clubPs.filter((p) => p.mainPosition === a).length - clubPs.filter((p) => p.mainPosition === b).length
        )[0];
        const cp = generateCpuReplacementPlayer(c, pos, clubPs);
        players[cp.id] = cp;
        clubPs.push(cp);
      }
      if (clubPs.length > maxCap) {
        const sorted = [...clubPs].sort((a, b) => a.ovr - b.ovr || b.age - a.age);
        let gkCount = clubPs.filter((p) => p.mainPosition === 'GK').length;
        let total = clubPs.length;
        for (const p of sorted) {
          if (total <= trimTo) break;
          if (p.loanFromClubId) continue;
          if (p.mainPosition === 'GK' && gkCount <= 2) continue;
          delete players[p.id];
          if (p.mainPosition === 'GK') gkCount--;
          total--;
        }
      }
    }
  }

  // 14. 次シーズンの選択国日程・カップ・国際大会16クラブ生成
  const nextCup = initDomesticCup(nextSeason, clubs, nextActiveLeagueId);
  const nextIntl = initInternationalCup(nextSeason, nextIntlQualifiers, clubs);

  if (nextIntlQualifiers.includes(nextPlayerClubId)) {
    newsOut.push({
      id: nextId('news'),
      season: nextSeason,
      round: 1,
      category: 'season',
      title: `チャンピオンズカップ出場権獲得＆ボーナス ${formatMoney(15, true)}！`,
      detail: `欧州トップ16クラブの頂上決戦への参戦が決定しました。`,
    });
  }

  const nextFixtures: Fixture[] = [
    ...buildActiveLeagueFixtures(nextSeason, nextActiveLeagueId, clubs),
    ...nextCup.fixtures,
    ...nextIntl.fixtures,
  ];

  const activeClubNow = clubs[nextPlayerClubId];
  const myDomDivNext: DomesticDivision = activeClubNow.division === 'INTL' ? 'D1' : activeClubNow.division;
  const nextMarket =
    nextPlayerClubId !== prevState.playerClubId
      ? generateTransferMarket(activeClubNow.facilities.scoutLv, myDomDivNext)
      : mergeMarketWithWatchlist(
          prevState.transferMarket,
          generateTransferMarket(activeClubNow.facilities.scoutLv, myDomDivNext)
        );
  const nextClubScoutLevels: Record<string, 1 | 2 | 3> = {};
  for (const [pid, lv] of Object.entries(prevState.clubScoutLevels || {})) {
    if (players[pid] && players[pid].clubId !== nextPlayerClubId) {
      nextClubScoutLevels[pid] = lv;
    }
  }

  const byClubPick = groupPlayersByClub(players);
  for (const c of Object.values(clubs)) {
    if (c.leagueId !== nextActiveLeagueId) continue;
    const squad = byClubPick.get(c.id) ?? [];
    const { lineupIds, benchIds } = autoPickLineup(squad, c.tactics.formation);
    if (
      c.id !== nextPlayerClubId ||
      nextPlayerClubId !== prevState.playerClubId ||
      c.tactics.lineupIds.length < 11 ||
      c.tactics.lineupIds.some((id) => !players[id] || players[id].clubId !== c.id || players[id].isLoanedOut) ||
      c.tactics.benchIds.some((id) => !players[id] || players[id].clubId !== c.id || players[id].isLoanedOut)
    ) {
      c.tactics.lineupIds = lineupIds;
      c.tactics.benchIds = benchIds;
    }
  }

  return {
    ...prevState,
    version: 5,
    season: nextSeason,
    round: 1,
    activeLeagueId: nextActiveLeagueId,
    playerClubId: nextPlayerClubId,
    clubs,
    players,
    fixtures: nextFixtures,
    lightLeagues: nextLightLeagues,
    cupState: nextCup.cupState,
    intlState: nextIntl.intlState,
    pendingEvent: null,
    news: [
      {
        id: nextId('news'),
        season: nextSeason,
        round: 1,
        category: 'season' as const,
        title: `シーズン${nextSeason} 開幕！（${LEAGUE_CONFIGS[nextActiveLeagueId].name}）`,
        detail: `新たな全22節のリーグ戦・${nextCup.cupState.name}・チャンピオンズカップが開幕します。`,
      },
      ...newsOut,
      ...prevState.news,
    ].slice(0, 60),
    archives: [archive, ...prevState.archives],
    currentRoundPlayed: false,
    youthCandidates: [],
    academyPlayers: nextAcademyPlayers,
    academyMissions: nextAcademyMissions,
    academyProspects: nextAcademyProspects,
    transferMarket: nextMarket,
    incomingOffers: [],
    pendingTransfers,
    transferLog: transferLog.slice(0, 120),
    freeScoutsLeft: activeClubNow.facilities.scoutLv,
    clubScoutLevels: nextClubScoutLevels,
    managerReputation: nextManagerRep,
    managerOffers: [],
    managerHistory,
    lastAutoDigest: null,
  };
}
