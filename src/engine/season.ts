import { formatMoney } from "./constants";
// リーグ日程・順位表・週進行・高速オート進行・昇降格・シーズン遷移エンジン
import { createInitialAcademySquad, processSeasonEndAcademy, processWeeklyAcademy } from './academy';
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
  Division,
  Fixture,
  GameState,
  LiveMatchState,
  NewsItem,
  Player,
  Position,
  StandingsRow,
} from './types';

/** 12クラブの2回戦総当たり（22節）日程を生成（サークル法） */
export function generateDoubleRoundRobin(
  season: number,
  division: Division,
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
    division,
    round: f.round + (n - 1),
    homeClubId: f.awayClubId,
    awayClubId: f.homeClubId,
    played: false,
  }));

  return [...firstHalf, ...secondHalf];
}

/** 順位表の算出 */
export function computeStandings(
  division: Division,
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
    if (!f.played || f.season !== season || f.division !== division) continue;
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

/** 新規ゲームワールド生成 */
export function createNewGame(playerClubId: string, customClub?: import('./constants').ClubMaster): GameState {
  const effectiveClubId = customClub ? customClub.id : playerClubId;
  const { clubs, players } = createInitialClubsAndPlayers(customClub);
  const d1Ids = Object.values(clubs).filter((c) => c.division === 'D1').map((c) => c.id);
  const d2Ids = Object.values(clubs).filter((c) => c.division === 'D2').map((c) => c.id);
  const fixtures = [
    ...generateDoubleRoundRobin(1, 'D1', d1Ids),
    ...generateDoubleRoundRobin(1, 'D2', d2Ids),
  ];

  const myClub = clubs[effectiveClubId];
  const academyPlayers = createInitialAcademySquad(myClub);
  const transferMarket = generateTransferMarket(myClub.facilities.scoutLv, myClub.division);

  return {
    version: 2,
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
        detail: `${myClub.isCustom ? '新設クラブとして歴史の1ページ目を刻む' : ''}${myClub.division}リーグ全22節が開幕。アカデミー（U-18在籍${academyPlayers.length}名）と戦術育成で頂点を目指しましょう。`,
      },
    ],
    archives: [],
    currentRoundPlayed: false,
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

/** 1節分の全試合反映＋週間トレーニング＆アカデミー＆レンタル＆オファー処理 */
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

  const round = prevState.round;
  const season = prevState.season;
  const playedMap = new Map<string, { minutes: number; rating: number }>();

  const registerMatch = (m: LiveMatchState) => {
    const fx = fixtures.find((f) => f.id === m.fixtureId);
    if (fx) {
      fx.played = true;
      fx.homeGoals = m.hGoals;
      fx.awayGoals = m.aGoals;
      fx.homeXg = Math.round(m.hXg * 100) / 100;
      fx.awayXg = Math.round(m.aXg * 100) / 100;
    }

    const hPart = [...m.hXI, ...m.hSubbedOut];
    const aPart = [...m.aXI, ...m.aSubbedOut];
    const hMap = applyMatchStatsToPlayers({
      participants: hPart,
      players,
      season,
      round,
      isPlayerClub: m.homeClubId === prevState.playerClubId,
      newsOut,
    });
    const aMap = applyMatchStatsToPlayers({
      participants: aPart,
      players,
      season,
      round,
      isPlayerClub: m.awayClubId === prevState.playerClubId,
      newsOut,
    });
    hMap.forEach((v, k) => playedMap.set(k, v));
    aMap.forEach((v, k) => playedMap.set(k, v));
  };

  // 1. ユーザー試合を登録
  registerMatch(completedUserMatch);

  // ホーム試合なら入場料収入を予算へ加算（スタジアムLv連動）
  const myClub = clubs[prevState.playerClubId];
  if (completedUserMatch.homeClubId === myClub.id) {
    const gateEurM =
      (myClub.division === 'D1' ? 1.4 : 0.55) * (0.85 + myClub.facilities.stadiumLv * 0.25);
    myClub.budgetEurM = Math.round((myClub.budgetEurM + gateEurM) * 10) / 10;
  }

  // 2. 今節のその他11試合を一括シミュレート
  const otherFixtures = fixtures.filter(
    (f) => f.season === season && f.round === round && !f.played
  );
  for (const fx of otherFixtures) {
    const sim = simulateFixtureFast(fx, clubs, players);
    registerMatch(sim);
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

  // 4.5. 自クラブのメンタリング師弟関係（毎週の成長ブースト・メンタル吸収）
  applyWeeklyMentoringBoost(myClub, players);

  // 5. 自クラブU-18アカデミー（スカウト発掘・U-18リーグ＆週間育成）を進行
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
          generateTransferMarket(myClub.facilities.scoutLv, myClub.division)
        )
      : prevState.transferMarket;

  // 7. CPUクラブは次節の最適スタメンへ自動更新
  for (const c of Object.values(clubs)) {
    if (c.id === prevState.playerClubId) continue;
    const squad = Object.values(players).filter((p) => p.clubId === c.id);
    const { lineupIds, benchIds } = autoPickLineup(squad, c.tactics.formation);
    c.tactics.lineupIds = lineupIds;
    c.tactics.benchIds = benchIds;
  }

  const nextRound = round + 1;
  const isSeasonOver = nextRound > 22;
  let youthCandidates = prevState.youthCandidates;

  if (isSeasonOver) {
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

/** 高速オート進行（1節 / 5節 / シーズン終了まで一括スキップ＋成長ダイジェスト生成） */
export function autoSimulateRounds(prevState: GameState, maxRounds: number): GameState {
  if (prevState.round > 22) return prevState;
  const myClubId = prevState.playerClubId;
  const div = prevState.clubs[myClubId].division;
  const fromRound = prevState.round;
  const rankBefore =
    computeStandings(div, prevState.clubs, prevState.fixtures, prevState.season).findIndex(
      (r) => r.clubId === myClubId
    ) + 1;

  // スキップ前の自クラブ＆アカデミー選手のOVRスナップショット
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
  let roundsDone = 0;
  const prevNewsIds = new Set(prevState.news.map((n) => n.id));

  while (cur.round <= 22 && roundsDone < maxRounds) {
    // 自動ローテーションON時は怪我・疲労を考慮した最適スタメンへ自動調整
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

    const myFx = cur.fixtures.find(
      (f) =>
        f.season === cur.season &&
        f.round === cur.round &&
        (f.homeClubId === myClubId || f.awayClubId === myClubId)
    );
    if (!myFx) break;

    const myMatch = simulateFixtureFast(myFx, cur.clubs, cur.players);
    const isHome = myMatch.homeClubId === myClubId;
    const myG = isHome ? myMatch.hGoals : myMatch.aGoals;
    const oppG = isHome ? myMatch.aGoals : myMatch.hGoals;
    gf += myG;
    ga += oppG;
    if (myG > oppG) won++;
    else if (myG === oppG) drawn++;
    else lost++;

    cur = commitRoundResults(cur, myMatch);
    roundsDone++;
  }

  const toRound = Math.min(22, cur.round - 1);
  const rankAfter =
    computeStandings(div, cur.clubs, cur.fixtures, cur.season).findIndex((r) => r.clubId === myClubId) + 1;

  // 伸び幅Top5（トップ＋アカデミー横断）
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
    .filter((n) => !prevNewsIds.has(n.id) && (n.category === 'growth' || n.category === 'transfer' || n.category === 'academy' || n.category === 'injury'))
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
    seasonFinished: cur.round > 22,
  };

  return {
    ...cur,
    lastAutoDigest: digest,
  };
}

/** シーズン終了処理（昇降格・賞金/放映権精算・レンタル帰還・加齢/引退・U-18加齢・次シーズン開始） */
export function startNextSeason(
  prevState: GameState,
  promotedYouthIds: string[]
): GameState {
  if (prevState.round <= 22) return prevState;
  const clubs: Record<string, Club> = structuredClone(prevState.clubs);
  const players: Record<string, Player> = structuredClone(prevState.players);
  const newsOut: NewsItem[] = [];
  const season = prevState.season;

  const d1Table = computeStandings('D1', clubs, prevState.fixtures, season);
  const d2Table = computeStandings('D2', clubs, prevState.fixtures, season);

  const myClubBefore = clubs[prevState.playerClubId];
  const myTable = myClubBefore.division === 'D1' ? d1Table : d2Table;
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
    playerDivision: myClubBefore.division,
    playerRank: myRank,
    topScorerName: topScorer ? topScorer.name : '-',
    topScorerGoals: topScorer ? topScorer.seasonGoals : 0,
  };

  // 順位賞金＆放映権料精算（自クラブ）
  const myClub = clubs[prevState.playerClubId];
  const tvAndPrize =
    myClub.division === 'D1'
      ? Math.round((85 + (13 - myRank) * 4.5) * 10) / 10
      : Math.round((16 + (13 - myRank) * 1.4) * 10) / 10;
  const totalWages = Object.values(players)
    .filter((p) => p.clubId === myClub.id && !p.isLoanedOut)
    .reduce((s, p) => s + p.wageAnnualEurM, 0);
  const facUpkeep =
    (myClub.facilities.trainingLv + myClub.facilities.youthLv + myClub.facilities.scoutLv + myClub.facilities.stadiumLv) * 1.2;
  const netProfit = Math.round((tvAndPrize - totalWages * 0.55 - facUpkeep) * 10) / 10;
  myClub.budgetEurM = Math.max(8, Math.round((myClub.budgetEurM + netProfit) * 10) / 10);

  // 昇降格処理（入替戦D1 10位 vs D2 3位＋クラブ格baseOvr緩やか追従）
  const relegatedIds = [d1Table[10].clubId, d1Table[11].clubId];
  const promotedIds = [d2Table[0].clubId, d2Table[1].clubId];
  const poChallenger = clubs[d2Table[2].clubId];
  const poDefender = clubs[d1Table[9].clubId];
  const poChallengerWon = Math.random() < 0.45;
  if (poChallengerWon) {
    relegatedIds.push(poDefender.id);
    promotedIds.push(poChallenger.id);
  }

  for (const id of relegatedIds) {
    clubs[id].division = 'D2';
    const curB = clubs[id].budgetEurM;
    clubs[id].budgetEurM = Math.round(Math.min(curB, Math.max(8, Math.round(curB * 0.55 * 10) / 10)) * 10) / 10;
    clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr - 0.8) * 10) / 10, 65, 85);
  }
  for (const id of promotedIds) {
    clubs[id].division = 'D1';
    clubs[id].budgetEurM = Math.round((clubs[id].budgetEurM + 65) * 10) / 10;
    clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr + 0.8) * 10) / 10, 65, 85);
  }

  newsOut.push({
    id: nextId('news'),
    season: season + 1,
    round: 1,
    category: 'season',
    title: `年次決算：放映権・賞金 ${formatMoney(tvAndPrize)}（純増減 ${formatMoney(netProfit, true)}）`,
    detail: `昇降格精算後の次シーズン強化予算は ${formatMoney(myClub.budgetEurM)} です。`,
  });

  if (prevState.playerClubId === poChallenger.id || prevState.playerClubId === poDefender.id) {
    const isChallenger = prevState.playerClubId === poChallenger.id;
    const wonPo = isChallenger ? poChallengerWon : !poChallengerWon;
    newsOut.push({
      id: nextId('news'),
      season: season + 1,
      round: 1,
      category: 'season',
      title: wonPo
        ? isChallenger
          ? `昇格プレーオフ制覇！${poDefender.name}を下しD1昇格！`
          : `入替戦勝利！${poChallenger.name}を退けD1残留決定！`
        : isChallenger
        ? `昇格プレーオフ惜敗…${poDefender.name}に阻まれD2残留`
        : `入替戦敗退…${poChallenger.name}に敗れD2降格`,
      detail: `D1 10位 ${poDefender.name} vs D2 3位 ${poChallenger.name} の入替戦結果が確定しました。`,
    });
  }

  if (promotedIds.includes(prevState.playerClubId)) {
    newsOut.push({
      id: nextId('news'),
      season: season + 1,
      round: 1,
      category: 'season',
      title: `悲願のD1（プレミア）昇格＆放映権ボーナス ${formatMoney(65, true)}！`,
      detail: `予算が ${formatMoney(clubs[prevState.playerClubId].budgetEurM)} へ大幅増額されました！`,
    });
  } else if (relegatedIds.includes(prevState.playerClubId)) {
    newsOut.push({
      id: nextId('news'),
      season: season + 1,
      round: 1,
      category: 'season',
      title: `D2降格…再建して1年での復帰を目指そう`,
      detail: `降格に伴う放映権縮小により強化予算は ${formatMoney(clubs[prevState.playerClubId].budgetEurM)} へ調整されました。`,
    });
  }

  // レンタル武者修行の選手を帰還させる
  for (const p of Object.values(players)) {
    if (p.clubId === prevState.playerClubId && p.isLoanedOut) {
      const avg = p.loanApps ? (p.loanRatingSum! / p.loanApps).toFixed(2) : '-';
      newsOut.push({
        id: nextId('news'),
        season: season + 1,
        round: 1,
        category: 'growth',
        title: `レンタル帰還：${p.name}（OVR ${Math.round(p.ovr)}）`,
        detail: `武者修行先で ${p.loanApps || 0}試合 ${p.loanGoals || 0}G（平均評価 ${avg}）の経験を積んで戻りました！`,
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

  // オフシーズン特別昇格候補の選択昇格
  for (const yId of promotedYouthIds) {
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

  // 全クラブの最低人数・GK安全網＆CPUクラブ上限27名トリミング
  const fillPositions: Position[] = ['CB', 'SB', 'CMF', 'DMF', 'WG', 'CF'];
  for (const c of Object.values(clubs)) {
    const tierOvr = c.division === 'D1' ? clamp(c.baseOvr, 74, 85) : clamp(c.baseOvr, 65, 73);
    let clubPs = Object.values(players).filter((p) => p.clubId === c.id && !p.isLoanedOut);

    // GK 0名防止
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
            targetOVR: clamp(Math.round(tierOvr - 8), 54, 68),
            age: 18,
            region: 'ENG',
            forcePA: clamp(Math.round(tierOvr), 64, 82),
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

    // 最低人数保証（自クラブ16名 / CPU 24名）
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
          targetOVR: clamp(Math.round(tierOvr - 9), 52, 66),
          age: 17 + Math.floor(Math.random() * 2),
          region: 'ENG',
          forcePA: clamp(Math.round(tierOvr - 1 + Math.random() * 5), 62, 82),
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
      while (clubPs.length < 24) {
        const pos = [...fillPositions].sort(
          (a, b) =>
            clubPs.filter((p) => p.mainPosition === a).length -
            clubPs.filter((p) => p.mainPosition === b).length
        )[0];
        const cp = generateCpuReplacementPlayer(c, pos, clubPs);
        players[cp.id] = cp;
        clubPs.push(cp);
      }
      // CPU上限27名トリミング（GK最低2名維持）
      if (clubPs.length > 27) {
        const sorted = [...clubPs].sort((a, b) => a.ovr - b.ovr || b.age - a.age);
        let gkCount = clubPs.filter((p) => p.mainPosition === 'GK').length;
        let total = clubPs.length;
        for (const p of sorted) {
          if (total <= 26) break;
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
  const nextFixtures = [
    ...generateDoubleRoundRobin(nextSeason, 'D1', d1Ids),
    ...generateDoubleRoundRobin(nextSeason, 'D2', d2Ids),
  ];

  // 新シーズン移籍市場リフレッシュ（注目リストは維持）
  const nextMarket = mergeMarketWithWatchlist(
    prevState.transferMarket,
    generateTransferMarket(myClub.facilities.scoutLv, myClub.division)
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
    season: nextSeason,
    round: 1,
    clubs,
    players,
    fixtures: nextFixtures,
    news: [
      {
        id: nextId('news'),
        season: nextSeason,
        round: 1,
        category: 'season' as const,
        title: `シーズン${nextSeason} 開幕！（前回D1王者：${archive.d1ChampionName}）`,
        detail: `新たな全22節の戦いがスタートします。`,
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
