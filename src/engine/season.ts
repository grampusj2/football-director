import { formatMoney } from "./constants";
// リーグ日程・順位表・週進行・高速オート進行・カップ/国際大会・3部昇降格・シーズン遷移エンジン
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
  selectInitialIntlQualifiers,
} from './competitions';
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
  generateTransferMarket,
  maybeGenerateIncomingOffers,
  mergeMarketWithWatchlist,
  processLoanedOutPlayersWeekly,
} from './transfer';
import type {
  AutoSimDigest,
  Club,
  CupStage,
  DomesticDivision,
  Fixture,
  GameState,
  IntlStage,
  LiveMatchState,
  NewsItem,
  PendingMidweekEvent,
  Player,
  Position,
  StandingsRow,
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

/** 順位表の算出（リーグ戦のみ集計） */
export function computeStandings(
  division: DomesticDivision,
  clubs: Record<string, Club>,
  fixtures: Fixture[],
  season: number
): StandingsRow[] {
  const map = new Map<string, StandingsRow>();
  for (const c of Object.values(clubs)) {
    if (c.division !== division) continue;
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
    if (
      myClub &&
      (completedUserMatch.homeClubId === playerClubId || completedUserMatch.neutralVenue)
    ) {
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

  // 出場したクラブの選手へ疲労・小幅成長、温存選手へ休養回復を適用
  for (const cid of participantClubIds) {
    const c = clubs[cid];
    if (!c) continue;
    const squad = Object.values(players).filter((p) => p.clubId === cid);
    applyMidweekMatchAftermath({ club: c, squad, playedMap: midweekPlayedMap });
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

/** 新規ゲームワールド生成（国内36クラブ3部制＋海外強豪12クラブ＋カップ＆国際大会） */
export function createNewGame(
  playerClubId: string,
  customClub?: import('./constants').ClubMaster
): GameState {
  const effectiveClubId = customClub ? customClub.id : playerClubId;
  const { clubs, players } = createInitialClubsAndPlayers(customClub);
  const d1Ids = Object.values(clubs).filter((c) => c.division === 'D1').map((c) => c.id);
  const d2Ids = Object.values(clubs).filter((c) => c.division === 'D2').map((c) => c.id);
  const d3Ids = Object.values(clubs).filter((c) => c.division === 'D3').map((c) => c.id);

  const cupInit = initDomesticCup(1, clubs);
  const intlInit = initInternationalCup(1, selectInitialIntlQualifiers(clubs), clubs);
  const fixtures: Fixture[] = [
    ...generateDoubleRoundRobin(1, 'D1', d1Ids),
    ...generateDoubleRoundRobin(1, 'D2', d2Ids),
    ...generateDoubleRoundRobin(1, 'D3', d3Ids),
    ...cupInit.fixtures,
    ...intlInit.fixtures,
  ];

  const myClub = clubs[effectiveClubId];
  const academyPlayers = createInitialAcademySquad(myClub);
  const myDomDiv: DomesticDivision = myClub.division === 'INTL' ? 'D1' : myClub.division;
  const transferMarket = generateTransferMarket(myClub.facilities.scoutLv, myDomDiv);

  return {
    version: 3,
    season: 1,
    round: 1,
    playerClubId: effectiveClubId,
    clubs,
    players,
    fixtures,
    news: [
      {
        id: nextId('news'),
        season: 1,
        round: 1,
        category: 'season',
        title: `${myClub.name} 監督に就任！`,
        detail: `${myClub.isCustom ? '新設クラブとして歴史の1ページ目を刻む' : ''}${myClub.division}リーグ全22節が開幕。国内3部・ロイヤルカップ・チャンピオンズカップの頂点を目指しましょう。`,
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
    freeScoutsLeft: myClub.facilities.scoutLv,
    clubScoutLevels: {},
    autoRotateOnSim: true,
    lastAutoDigest: null,
  };
}

/** 1試合（リーグ節 または ミッドウィークのカップ/国際戦）反映＋育成処理 */
export function commitRoundResults(
  prevState: GameState,
  completedUserMatch: LiveMatchState
): GameState {
  const userFx = prevState.fixtures.find((f) => f.id === completedUserMatch.fixtureId);
  if (!userFx || userFx.played) return prevState;

  const clubs: Record<string, Club> = structuredClone(prevState.clubs);
  const players: Record<string, Player> = structuredClone(prevState.players);
  const fixtures: Fixture[] = structuredClone(prevState.fixtures);
  const newsOut: NewsItem[] = [];
  const season = prevState.season;
  const myClub = clubs[prevState.playerClubId];
  const myDomDiv: DomesticDivision = myClub.division === 'INTL' ? 'D1' : myClub.division;

  let nextCupState = prevState.cupState;
  let nextIntlState = prevState.intlState;
  let nextPendingEvent: PendingMidweekEvent | null = null;
  let nextRound = prevState.round;
  let youthCandidates = prevState.youthCandidates;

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

    // CPUクラブの最適スタメン更新
    for (const c of Object.values(clubs)) {
      if (c.id === prevState.playerClubId) continue;
      const squad = Object.values(players).filter((p) => p.clubId === c.id);
      const { lineupIds, benchIds } = autoPickLineup(squad, c.tactics.formation);
      c.tactics.lineupIds = lineupIds;
      c.tactics.benchIds = benchIds;
    }

    nextPendingEvent = null;
    nextRound = slot.anchorRound + 1;

    if (nextRound > 22) {
      youthCandidates = generateYouthBatch(myClub.id, myClub.facilities.youthLv);
      newsOut.push({
        id: nextId('news'),
        season,
        round: 22,
        category: 'youth',
        title: `シーズン${season}全日程が終了！最終結果確定`,
        detail: `シーズン終了です。順位賞金・昇降格・カップ結果を確認して次シーズンへ進みましょう。`,
      });
    }

    return {
      ...prevState,
      round: nextRound,
      clubs,
      players,
      fixtures,
      cupState: nextCupState,
      intlState: nextIntlState,
      pendingEvent: nextPendingEvent,
      news: [...newsOut, ...prevState.news].slice(0, 80),
      currentRoundPlayed: false,
      youthCandidates,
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

  // ホーム試合なら入場料収入を予算へ加算（3部対応＋スタジアムLv連動）
  if (completedUserMatch.homeClubId === myClub.id) {
    const baseGate =
      myClub.division === 'D1' ? 1.4 : myClub.division === 'D2' ? 0.55 : 0.28;
    const gateEurM = baseGate * (0.85 + myClub.facilities.stadiumLv * 0.25);
    myClub.budgetEurM = Math.round((myClub.budgetEurM + gateEurM) * 10) / 10;
  }

  // 2. 今節のその他リーグ全試合を一括シミュレート（D1/D2/D3計17試合）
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

  // 海外強豪クラブ(INTL)は国内リーグに出ないため、仮想の各国リーグ出場を与えて長期衰えを防止
  for (const c of Object.values(clubs)) {
    if (c.division !== 'INTL') continue;
    for (const pid of c.tactics.lineupIds) {
      if (!playedMap.has(pid)) {
        playedMap.set(pid, { minutes: 75, rating: 6.9 });
      }
    }
  }

  // 3. 全クラブ全選手（レンタル放出除く）の週間育成・成長・衰え・疲労回復
  for (const p of Object.values(players)) {
    if (p.isLoanedOut) continue;
    const club = clubs[p.clubId];
    if (!club) continue;
    const playInfo = playedMap.get(p.id);
    processWeeklyPlayerDevelopment({
      player: p,
      club,
      playedMinutes: playInfo?.minutes ?? 0,
      matchRating: playInfo?.rating,
      season,
      round,
      isPlayerClub: club.id === prevState.playerClubId,
      newsOut,
    });
  }

  // 4. 自クラブのレンタル武者修行選手を進行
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

  // 6. 他クラブからの引き抜きオファー抽選＆冬ウィンドウ（第12節）での市場リフレッシュ
  const incomingOffers = maybeGenerateIncomingOffers({
    clubs,
    players,
    playerClubId: prevState.playerClubId,
    existingOffers: prevState.incomingOffers.filter((o) => {
      const target = players[o.playerId];
      return target && target.clubId === prevState.playerClubId && !target.isLoanedOut;
    }),
    season,
    round,
    newsOut,
  });
  const transferMarket =
    round === 11
      ? mergeMarketWithWatchlist(
          prevState.transferMarket,
          generateTransferMarket(myClub.facilities.scoutLv, myDomDiv)
        )
      : prevState.transferMarket;

  // 7. ミッドウィーク大会（国内カップ・国際大会）の判定
  const slot = MIDWEEK_SCHEDULE[round];
  if (slot) {
    const userHasMidweekMatch = fixtures.some(
      (f) =>
        f.season === season &&
        !f.played &&
        f.competition === slot.competition &&
        f.stage === slot.stage &&
        (f.homeClubId === prevState.playerClubId || f.awayClubId === prevState.playerClubId)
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

  // 8. CPUクラブは次戦の最適スタメンへ自動更新
  for (const c of Object.values(clubs)) {
    if (c.id === prevState.playerClubId) continue;
    const squad = Object.values(players).filter((p) => p.clubId === c.id);
    const { lineupIds, benchIds } = autoPickLineup(squad, c.tactics.formation);
    c.tactics.lineupIds = lineupIds;
    c.tactics.benchIds = benchIds;
  }

  if (nextRound > 22 && !nextPendingEvent) {
    youthCandidates = generateYouthBatch(myClub.id, myClub.facilities.youthLv);
    newsOut.push({
      id: nextId('news'),
      season,
      round: 22,
      category: 'youth',
      title: `シーズン${season}全22節が終了！最終順位確定`,
      detail: `シーズン終了です。順位賞金・昇降格・アカデミー昇格を確認して次シーズンへ進みましょう。`,
    });
  }

  return {
    ...prevState,
    round: nextRound,
    clubs,
    players,
    fixtures,
    cupState: nextCupState,
    intlState: nextIntlState,
    pendingEvent: nextPendingEvent,
    news: [...newsOut, ...prevState.news].slice(0, 80),
    currentRoundPlayed: false,
    youthCandidates,
    academyPlayers: academyRes.academyPlayers,
    academyMissions: academyRes.academyMissions,
    academyProspects: academyRes.academyProspects,
    transferMarket,
    incomingOffers,
    freeScoutsLeft: myClub.facilities.scoutLv,
  };
}

/** 高速オート進行（1試合 / 5試合 / シーズン終了まで一括スキップ＋成長ダイジェスト生成） */
export function autoSimulateRounds(prevState: GameState, maxSteps: number): GameState {
  if (prevState.round > 22 && !prevState.pendingEvent) return prevState;
  const myClubId = prevState.playerClubId;
  const rawDiv = prevState.clubs[myClubId].division;
  const div: DomesticDivision = rawDiv === 'INTL' ? 'D1' : rawDiv;
  const fromRound = prevState.round;
  const rankBefore =
    computeStandings(div, prevState.clubs, prevState.fixtures, prevState.season).findIndex(
      (r) => r.clubId === myClubId
    ) + 1;

  const ovrBeforeMap = new Map<string, { name: string; pos: Player['mainPosition']; ovr: number; isAcademy?: boolean }>();
  for (const p of Object.values(prevState.players)) {
    if (p.clubId === myClubId) {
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
      const squad = Object.values(cur.players).filter((p) => p.clubId === myClubId);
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
    computeStandings(div, cur.clubs, cur.fixtures, cur.season).findIndex((r) => r.clubId === myClubId) + 1;

  const growers: AutoSimDigest['topGrowers'] = [];
  for (const p of Object.values(cur.players)) {
    if (p.clubId !== myClubId) continue;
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
    .filter(
      (n) =>
        !prevNewsIds.has(n.id) &&
        (n.category === 'growth' ||
          n.category === 'transfer' ||
          n.category === 'academy' ||
          n.category === 'injury' ||
          n.category === 'match' ||
          n.category === 'season')
    )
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

/** シーズン終了処理（3部昇降格・入替戦実試合・賞金精算・レンタル履歴統合・カップ/国際新シーズン） */
export function startNextSeason(
  prevState: GameState,
  promotedYouthIds: string[]
): GameState {
  if (prevState.round <= 22 || prevState.pendingEvent !== null) return prevState;
  const clubs: Record<string, Club> = structuredClone(prevState.clubs);
  const players: Record<string, Player> = structuredClone(prevState.players);
  const newsOut: NewsItem[] = [];
  const season = prevState.season;

  const d1Table = computeStandings('D1', clubs, prevState.fixtures, season);
  const d2Table = computeStandings('D2', clubs, prevState.fixtures, season);
  const d3Table = computeStandings('D3', clubs, prevState.fixtures, season);

  const myClubBefore = clubs[prevState.playerClubId];
  const myDomDivBefore: DomesticDivision = myClubBefore.division === 'INTL' ? 'D1' : myClubBefore.division;
  const myTable = myDomDivBefore === 'D1' ? d1Table : myDomDivBefore === 'D2' ? d2Table : d3Table;
  const myRank = myTable.findIndex((r) => r.clubId === prevState.playerClubId) + 1;

  const d1ClubIdSet = new Set(d1Table.map((r) => r.clubId));
  const d1Scorers = Object.values(players).filter((p) => d1ClubIdSet.has(p.clubId));
  const topScorer = (d1Scorers.length ? d1Scorers : Object.values(players)).sort(
    (a, b) => b.seasonGoals - a.seasonGoals || b.seasonAssists - a.seasonAssists
  )[0];

  const archive = {
    season,
    d1ChampionId: d1Table[0].clubId,
    d1ChampionName: d1Table[0].clubName,
    d2ChampionId: d2Table[0].clubId,
    d2ChampionName: d2Table[0].clubName,
    d3ChampionId: d3Table[0]?.clubId,
    d3ChampionName: d3Table[0]?.clubName,
    cupChampionId: prevState.cupState?.championId,
    cupChampionName: prevState.cupState?.championName,
    intlChampionId: prevState.intlState?.championId,
    intlChampionName: prevState.intlState?.championName,
    playerDivision: myDomDivBefore,
    playerRank: myRank,
    playerCupResult: getClubCupStatusLabel(prevState, prevState.playerClubId),
    playerIntlResult: getClubIntlStatusLabel(prevState, prevState.playerClubId),
    topScorerName: topScorer ? topScorer.name : '-',
    topScorerGoals: topScorer ? topScorer.seasonGoals : 0,
  };

  // 順位賞金＆放映権料精算（自クラブ）
  const myClub = clubs[prevState.playerClubId];
  const tvAndPrize =
    myClub.division === 'D1'
      ? Math.round((85 + (13 - myRank) * 4.5) * 10) / 10
      : myClub.division === 'D2'
      ? Math.round((16 + (13 - myRank) * 1.4) * 10) / 10
      : Math.round((7 + (13 - myRank) * 0.7) * 10) / 10;
  const totalWages = Object.values(players)
    .filter((p) => p.clubId === myClub.id && !p.isLoanedOut)
    .reduce((s, p) => s + p.wageAnnualEurM, 0);
  const facUpkeep =
    (myClub.facilities.trainingLv + myClub.facilities.youthLv + myClub.facilities.scoutLv + myClub.facilities.stadiumLv) * 1.2;
  const netProfit = Math.round((tvAndPrize - totalWages * 0.55 - facUpkeep) * 10) / 10;
  myClub.budgetEurM = Math.max(6, Math.round((myClub.budgetEurM + netProfit) * 10) / 10);

  // ===== 3部昇降格＆実力ベース入替戦 =====
  // 1) D1 <-> D2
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

  const d1ToD2 = [d1Table[10].clubId, d1Table[11].clubId];
  const d2ToD1 = [d2Table[0].clubId, d2Table[1].clubId];
  if (po12ChallengerWon) {
    d1ToD2.push(po12Defender.id);
    d2ToD1.push(po12Challenger.id);
  }

  // 2) D2 <-> D3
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

  const d2ToD3 = [d2Table[10].clubId, d2Table[11].clubId];
  const d3ToD2 = [d3Table[0].clubId, d3Table[1].clubId];
  if (po23ChallengerWon) {
    d2ToD3.push(po23Defender.id);
    d3ToD2.push(po23Challenger.id);
  }

  for (const id of d1ToD2) {
    clubs[id].division = 'D2';
    const curB = clubs[id].budgetEurM;
    clubs[id].budgetEurM = Math.max(8, Math.round(Math.min(curB, curB * 0.55) * 10) / 10);
    clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr - 0.8) * 10) / 10, 58, 86);
  }
  for (const id of d2ToD1) {
    clubs[id].division = 'D1';
    clubs[id].budgetEurM = Math.round((clubs[id].budgetEurM + 65) * 10) / 10;
    clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr + 0.8) * 10) / 10, 58, 86);
  }
  for (const id of d2ToD3) {
    clubs[id].division = 'D3';
    const curB = clubs[id].budgetEurM;
    clubs[id].budgetEurM = Math.max(6, Math.round(Math.min(curB, curB * 0.65) * 10) / 10);
    clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr - 0.8) * 10) / 10, 58, 86);
  }
  for (const id of d3ToD2) {
    clubs[id].division = 'D2';
    clubs[id].budgetEurM = Math.round((clubs[id].budgetEurM + 14) * 10) / 10;
    clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr + 0.8) * 10) / 10, 58, 86);
  }

  // CPUクラブの予算安定化（極端な枯渇・肥大化防止）
  for (const c of Object.values(clubs)) {
    if (c.id === prevState.playerClubId) continue;
    if (c.division === 'INTL') c.budgetEurM = clamp(c.budgetEurM, 140, 480);
    else if (c.division === 'D1') c.budgetEurM = clamp(c.budgetEurM, 80, 400);
    else if (c.division === 'D2') c.budgetEurM = clamp(c.budgetEurM, 16, 120);
    else c.budgetEurM = clamp(c.budgetEurM, 8, 50);
  }

  newsOut.push({
    id: nextId('news'),
    season: season + 1,
    round: 1,
    category: 'season',
    title: `年次決算：放映権・賞金 ${formatMoney(tvAndPrize)}（純増減 ${formatMoney(netProfit, true)}）`,
    detail: `昇降格精算後の次シーズン強化予算は ${formatMoney(myClub.budgetEurM)} です。`,
  });

  if (prevState.playerClubId === po12Challenger.id || prevState.playerClubId === po12Defender.id) {
    const isCh = prevState.playerClubId === po12Challenger.id;
    const won = isCh ? po12ChallengerWon : !po12ChallengerWon;
    newsOut.push({
      id: nextId('news'),
      season: season + 1,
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
  if (prevState.playerClubId === po23Challenger.id || prevState.playerClubId === po23Defender.id) {
    const isCh = prevState.playerClubId === po23Challenger.id;
    const won = isCh ? po23ChallengerWon : !po23ChallengerWon;
    newsOut.push({
      id: nextId('news'),
      season: season + 1,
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

  if (d2ToD1.includes(prevState.playerClubId)) {
    newsOut.push({
      id: nextId('news'),
      season: season + 1,
      round: 1,
      category: 'season',
      title: `D1（プレミア）昇格＆放映権ボーナス ${formatMoney(65, true)}！`,
      detail: `予算が ${formatMoney(clubs[prevState.playerClubId].budgetEurM)} へ大幅増額されました。`,
    });
  } else if (d3ToD2.includes(prevState.playerClubId)) {
    newsOut.push({
      id: nextId('news'),
      season: season + 1,
      round: 1,
      category: 'season',
      title: `D2（チャンピオンシップ）昇格＆昇格ボーナス ${formatMoney(14, true)}！`,
      detail: `予算が ${formatMoney(clubs[prevState.playerClubId].budgetEurM)} へ増額されました。次はD1昇格を目指しましょう。`,
    });
  } else if (d1ToD2.includes(prevState.playerClubId)) {
    newsOut.push({
      id: nextId('news'),
      season: season + 1,
      round: 1,
      category: 'season',
      title: `D2降格…再建して1年での復帰を目指そう`,
      detail: `強化予算は ${formatMoney(clubs[prevState.playerClubId].budgetEurM)} へ調整されました。`,
    });
  } else if (d2ToD3.includes(prevState.playerClubId)) {
    newsOut.push({
      id: nextId('news'),
      season: season + 1,
      round: 1,
      category: 'season',
      title: `D3降格…チームを立て直して巻き返そう`,
      detail: `強化予算は ${formatMoney(clubs[prevState.playerClubId].budgetEurM)} へ調整されました。`,
    });
  }

  // レンタル武者修行の選手を帰還させる（成績をseason側へ統合してから履歴保存へ回す）
  for (const p of Object.values(players)) {
    if (p.clubId === prevState.playerClubId && p.isLoanedOut) {
      const lApps = p.loanApps || 0;
      const lGoals = p.loanGoals || 0;
      const lRatingSum = p.loanRatingSum || 0;
      const avg = lApps ? (lRatingSum / lApps).toFixed(2) : '-';
      p.seasonApps += lApps;
      p.seasonGoals += lGoals;
      p.seasonRatingSum += lRatingSum;
      newsOut.push({
        id: nextId('news'),
        season: season + 1,
        round: 1,
        category: 'growth',
        title: `レンタル帰還：${p.name}（OVR ${Math.round(p.ovr)}）`,
        detail: `武者修行先で ${lApps}試合 ${lGoals}G（平均評価 ${avg}）の経験を積んで戻りました！`,
      });
      p.isLoanedOut = false;
      p.loanClubName = undefined;
      p.loanApps = 0;
      p.loanGoals = 0;
      p.loanRatingSum = 0;
    }
  }

  // 選手加齢・引退・履歴保存
  processSeasonEndDevelopment({
    clubs,
    players,
    season,
    playerClubId: prevState.playerClubId,
    newsOut,
  });

  // アカデミーU-18の加齢＆19歳自動卒業
  const nextAcademyPlayers = processSeasonEndAcademy({
    academyPlayers: prevState.academyPlayers,
    season,
    newsOut,
  });

  // オフシーズン特別昇格候補の選択昇格（トップ上限40名ガード付き）
  let myCountNow = Object.values(players).filter((p) => p.clubId === prevState.playerClubId).length;
  for (const yId of promotedYouthIds) {
    if (myCountNow >= 40) {
      newsOut.push({
        id: nextId('news'),
        season: season + 1,
        round: 1,
        category: 'youth',
        title: `特別昇格上限：登録人数40名のため一部候補の昇格を見送りました`,
        detail: `不要選手の整理後に改めて補強・昇格をご検討ください。`,
      });
      break;
    }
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
      newsOut.push({
        id: nextId('news'),
        season: season + 1,
        round: 1,
        category: 'youth',
        title: `ユース昇格：${cloned.name}（#${cloned.number} ${cloned.mainPosition}・${cloned.age}歳）`,
        detail: `トップチームとプロ契約を締結しました（HG枠対象）。`,
      });
    }
  }

  // 全クラブの最低人数・GK安全網＆上限トリミング（INTLは20〜24名・国内CPUは24〜27名）
  const fillPositions: Position[] = ['CB', 'SB', 'CMF', 'DMF', 'WG', 'CF'];
  for (const c of Object.values(clubs)) {
    const tierOvr =
      c.division === 'INTL'
        ? clamp(c.baseOvr, 79, 86)
        : c.division === 'D1'
        ? clamp(c.baseOvr, 74, 85)
        : c.division === 'D2'
        ? clamp(c.baseOvr, 65, 73)
        : clamp(c.baseOvr, 58, 65);
    let clubPs = Object.values(players).filter((p) => p.clubId === c.id && !p.isLoanedOut);

    if (clubPs.filter((p) => p.mainPosition === 'GK').length === 0) {
      if (c.id === prevState.playerClubId) {
        const acGkIdx = nextAcademyPlayers
          .map((ap, i) => ({ ap, i }))
          .filter((x) => x.ap.mainPosition === 'GK')
          .sort((a, b) => b.ap.potentialAbility - a.ap.potentialAbility)[0];
        if (acGkIdx) {
          const promoted = structuredClone(acGkIdx.ap);
          promoted.isAcademy = false;
          promoted.scoutReveal = 3;
          promoted.clubId = c.id;
          promoted.isHomegrown = true;
          promoted.isLoanedOut = false;
          promoted.number = assignUniqueSquadNumber(clubPs, promoted.number);
          promoted.seasonStartAttributes = { ...promoted.attributes };
          promoted.seasonStartPa = promoted.potentialAbility;
          promoted.wageAnnualEurM = estimateWageEurM(promoted);
          promoted.contractYearsLeft = 3;
          players[promoted.id] = promoted;
          nextAcademyPlayers.splice(acGkIdx.i, 1);
          newsOut.push({
            id: nextId('news'),
            season: season + 1,
            round: 1,
            category: 'youth',
            title: `緊急GK昇格：${promoted.name} をトップ登録`,
            detail: `トップチームにGKが不在のためU-18アカデミーから自動昇格しました。`,
          });
        } else {
          const emGk = generatePlayer({
            clubId: c.id,
            number: assignUniqueSquadNumber(clubPs, 1),
            mainPosition: 'GK',
            targetOVR: clamp(Math.round(tierOvr - 8), 48, 68),
            age: 18,
            region: 'ENG',
            forcePA: clamp(Math.round(tierOvr), 60, 82),
            forceHomegrown: true,
          });
          players[emGk.id] = emGk;
          newsOut.push({
            id: nextId('news'),
            season: season + 1,
            round: 1,
            category: 'youth',
            title: `緊急GK招集：${emGk.name} をリザーブから登録`,
            detail: `トップチームにGKが不在のため下部組織から緊急招集しました。`,
          });
        }
      } else {
        const cpuGk = generateCpuReplacementPlayer(c, 'GK', clubPs);
        players[cpuGk.id] = cpuGk;
      }
      clubPs = Object.values(players).filter((p) => p.clubId === c.id && !p.isLoanedOut);
    }

    if (c.id === prevState.playerClubId && clubPs.length < 16) {
      const need = 16 - clubPs.length;
      for (let i = 0; i < need; i++) {
        const pos = [...fillPositions].sort(
          (a, b) =>
            clubPs.filter((p) => p.mainPosition === a).length -
            clubPs.filter((p) => p.mainPosition === b).length
        )[0];
        const em = generatePlayer({
          clubId: c.id,
          number: assignUniqueSquadNumber(clubPs, 26),
          mainPosition: pos,
          targetOVR: clamp(Math.round(tierOvr - 9), 48, 66),
          age: 17 + Math.floor(Math.random() * 2),
          region: 'ENG',
          forcePA: clamp(Math.round(tierOvr - 1 + Math.random() * 5), 58, 82),
          forceHomegrown: true,
        });
        players[em.id] = em;
        clubPs.push(em);
      }
      newsOut.push({
        id: nextId('news'),
        season: season + 1,
        round: 1,
        category: 'youth',
        title: `緊急トップ招集：人数不足のためリザーブから${need}名を登録`,
        detail: `登録最低人数（16名）を確保するため下部組織から補充しました。`,
      });
    } else if (c.id !== prevState.playerClubId) {
      const minTarget = c.division === 'INTL' ? 21 : 24;
      const maxCap = c.division === 'INTL' ? 24 : 27;
      const trimTo = c.division === 'INTL' ? 22 : 26;
      while (clubPs.length < minTarget) {
        const pos = [...fillPositions].sort(
          (a, b) =>
            clubPs.filter((p) => p.mainPosition === a).length -
            clubPs.filter((p) => p.mainPosition === b).length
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
          if (p.mainPosition === 'GK' && gkCount <= 2) continue;
          delete players[p.id];
          if (p.mainPosition === 'GK') gkCount--;
          total--;
        }
      }
    }
  }

  const nextSeason = season + 1;
  const d1Ids = Object.values(clubs).filter((c) => c.division === 'D1').map((c) => c.id);
  const d2Ids = Object.values(clubs).filter((c) => c.division === 'D2').map((c) => c.id);
  const d3Ids = Object.values(clubs).filter((c) => c.division === 'D3').map((c) => c.id);

  // 昨季D1上位4クラブが次シーズンの国際大会（チャンピオンズカップ）へ出場
  const nextIntlQualifiers = d1Table.slice(0, 4).map((r) => r.clubId);
  const nextCup = initDomesticCup(nextSeason, clubs);
  const nextIntl = initInternationalCup(nextSeason, nextIntlQualifiers, clubs);

  if (nextIntlQualifiers.includes(prevState.playerClubId)) {
    newsOut.push({
      id: nextId('news'),
      season: nextSeason,
      round: 1,
      category: 'season',
      title: `チャンピオンズカップ出場権獲得＆ボーナス ${formatMoney(15, true)}！`,
      detail: `昨季D1トップ4入りを果たし、今季の欧州頂上決戦への参戦が決まりました。`,
    });
  }

  const nextFixtures: Fixture[] = [
    ...generateDoubleRoundRobin(nextSeason, 'D1', d1Ids),
    ...generateDoubleRoundRobin(nextSeason, 'D2', d2Ids),
    ...generateDoubleRoundRobin(nextSeason, 'D3', d3Ids),
    ...nextCup.fixtures,
    ...nextIntl.fixtures,
  ];

  const myDomDivNext: DomesticDivision = myClub.division === 'INTL' ? 'D1' : myClub.division;
  const nextMarket = mergeMarketWithWatchlist(
    prevState.transferMarket,
    generateTransferMarket(myClub.facilities.scoutLv, myDomDivNext)
  );
  const nextClubScoutLevels: Record<string, 1 | 2 | 3> = {};
  for (const [pid, lv] of Object.entries(prevState.clubScoutLevels || {})) {
    if (players[pid] && players[pid].clubId !== prevState.playerClubId) {
      nextClubScoutLevels[pid] = lv;
    }
  }

  for (const c of Object.values(clubs)) {
    const squad = Object.values(players).filter((p) => p.clubId === c.id);
    const { lineupIds, benchIds } = autoPickLineup(squad, c.tactics.formation);
    if (
      c.id !== prevState.playerClubId ||
      c.tactics.lineupIds.length < 11 ||
      c.tactics.lineupIds.some((id) => !players[id]) ||
      c.tactics.benchIds.some((id) => !players[id])
    ) {
      c.tactics.lineupIds = lineupIds;
      c.tactics.benchIds = benchIds;
    }
  }

  return {
    ...prevState,
    version: 3,
    season: nextSeason,
    round: 1,
    clubs,
    players,
    fixtures: nextFixtures,
    cupState: nextCup.cupState,
    intlState: nextIntl.intlState,
    pendingEvent: null,
    news: [
      {
        id: nextId('news'),
        season: nextSeason,
        round: 1,
        category: 'season' as const,
        title: `シーズン${nextSeason} 開幕！（前回D1王者：${archive.d1ChampionName}）`,
        detail: `新たな全22節のリーグ戦・国内カップ・国際大会が開幕します。`,
      },
      ...newsOut,
      ...prevState.news,
    ].slice(0, 80),
    archives: [archive, ...prevState.archives],
    currentRoundPlayed: false,
    youthCandidates: [],
    academyPlayers: nextAcademyPlayers,
    transferMarket: nextMarket,
    incomingOffers: [],
    freeScoutsLeft: myClub.facilities.scoutLv,
    clubScoutLevels: nextClubScoutLevels,
    lastAutoDigest: null,
  };
}
