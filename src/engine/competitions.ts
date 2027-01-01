// 各国国内カップ戦・国際大会（チャンピオンズカップ）進行エンジン
import { formatMoney, LEAGUE_CONFIGS, LEAGUE_ORDER } from './constants';
import { nextId } from './generator';
import type {
  Club,
  CupStage,
  DomesticCupState,
  Fixture,
  GameState,
  InternationalCupState,
  IntlGroup,
  IntlStage,
  LeagueId,
  LightLeagueState,
  NewsItem,
  PendingMidweekEvent,
  StandingsRow,
} from './types';

export const DOMESTIC_CUP_NAME = 'ロイヤルカップ';
export const INTL_CUP_NAME = 'チャンピオンズカップ';

/** リーグ戦の節消化後に差し込まれるミッドウィーク大会日程 */
export const MIDWEEK_SCHEDULE: Record<number, PendingMidweekEvent> = {
  2:  { competition: 'cup',  stage: 'R1',  anchorRound: 2 },
  4:  { competition: 'intl', stage: 'GS1', anchorRound: 4 },
  6:  { competition: 'cup',  stage: 'R32', anchorRound: 6 },
  8:  { competition: 'intl', stage: 'GS2', anchorRound: 8 },
  10: { competition: 'cup',  stage: 'R16', anchorRound: 10 },
  12: { competition: 'intl', stage: 'GS3', anchorRound: 12 },
  14: { competition: 'cup',  stage: 'QF',  anchorRound: 14 },
  16: { competition: 'intl', stage: 'QF',  anchorRound: 16 },
  18: { competition: 'cup',  stage: 'SF',  anchorRound: 18 },
  19: { competition: 'intl', stage: 'SF',  anchorRound: 19 },
  21: { competition: 'cup',  stage: 'F',   anchorRound: 21 },
  22: { competition: 'intl', stage: 'F',   anchorRound: 22 },
};

export const CUP_STAGE_ORDER: CupStage[] = ['R1', 'R32', 'R16', 'QF', 'SF', 'F'];
export const INTL_STAGE_ORDER: IntlStage[] = ['GS1', 'GS2', 'GS3', 'QF', 'SF', 'F'];

export const CUP_STAGE_LABELS: Record<CupStage, string> = {
  R1: '1回戦',
  R32: '2回戦（ベスト32）',
  R16: '3回戦（ベスト16）',
  QF: '準々決勝',
  SF: '準決勝',
  F: '決勝',
};

export const INTL_STAGE_LABELS: Record<IntlStage, string> = {
  GS1: 'グループリーグ第1節',
  GS2: 'グループリーグ第2節',
  GS3: 'グループリーグ第3節',
  QF: '準々決勝',
  SF: '準決勝',
  F: '決勝',
};

const CUP_STAGE_ANCHOR: Record<CupStage, number> = {
  R1: 2,
  R32: 6,
  R16: 10,
  QF: 14,
  SF: 18,
  F: 21,
};

const INTL_STAGE_ANCHOR: Record<IntlStage, number> = {
  GS1: 4,
  GS2: 8,
  GS3: 12,
  QF: 16,
  SF: 19,
  F: 22,
};

const CUP_WIN_PRIZE: Record<CupStage, number> = {
  R1: 0.8,
  R32: 1.5,
  R16: 3.0,
  QF: 6.0,
  SF: 10.0,
  F: 22.0,
};

const CUP_RUNNER_UP_PRIZE = 8.0;

const INTL_QUALIFY_BONUS = 15.0;
const INTL_GS_WIN_PRIZE = 3.5;
const INTL_GS_DRAW_PRIZE = 1.2;
const INTL_ROUND_PRIZE: Record<'QF' | 'SF' | 'F', number> = {
  QF: 8.0,
  SF: 12.0,
  F: 16.0,
};
const INTL_WIN_PRIZE = 35.0;
const INTL_RUNNER_UP_PRIZE = 10.0;

const DIV_RANK_WEIGHT: Record<Club['division'], number> = {
  D4: 0,
  D3: 1,
  D2: 2,
  D1: 3,
  INTL: 4,
};

function shuffle<T>(arr: readonly T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function getFixtureWinnerId(f: Fixture): string {
  if (f.winnerClubId) return f.winnerClubId;
  const hg = f.homeGoals ?? 0;
  const ag = f.awayGoals ?? 0;
  if (hg !== ag) return hg > ag ? f.homeClubId : f.awayClubId;
  const hp = f.homePenalties ?? 0;
  const ap = f.awayPenalties ?? 0;
  return hp >= ap ? f.homeClubId : f.awayClubId;
}

export function getFixtureStageLabel(f: Fixture, cupName = DOMESTIC_CUP_NAME): string {
  if (f.competition === 'cup' && f.stage) {
    return `${cupName} ${CUP_STAGE_LABELS[f.stage as CupStage] ?? f.stage}`;
  }
  if (f.competition === 'intl' && f.stage) {
    const grp = f.groupName ? `（グループ${f.groupName}）` : '';
    return `${INTL_CUP_NAME} ${INTL_STAGE_LABELS[f.stage as IntlStage] ?? f.stage}${grp}`;
  }
  return `${f.division ?? 'D1'} リーグ 第${f.round}節`;
}

export function getPendingEventLabel(ev: PendingMidweekEvent, cupName = DOMESTIC_CUP_NAME): string {
  if (ev.competition === 'cup') {
    return `${cupName} ${CUP_STAGE_LABELS[ev.stage as CupStage] ?? ev.stage}`;
  }
  return `${INTL_CUP_NAME} ${INTL_STAGE_LABELS[ev.stage as IntlStage] ?? ev.stage}`;
}

/** ユーザーが次に戦う公式戦Fixture（ミッドウィークのカップ/国際戦を優先）を取得 */
export function getNextUserFixture(game: GameState): Fixture | undefined {
  if (game.pendingEvent) {
    const ev = game.pendingEvent;
    return game.fixtures.find(
      (f) =>
        f.season === game.season &&
        !f.played &&
        f.competition === ev.competition &&
        f.stage === ev.stage &&
        (f.homeClubId === game.playerClubId || f.awayClubId === game.playerClubId)
    );
  }
  if (game.round > 22) return undefined;
  return game.fixtures.find(
    (f) =>
      f.season === game.season &&
      !f.played &&
      (!f.competition || f.competition === 'league') &&
      f.round === game.round &&
      (f.homeClubId === game.playerClubId || f.awayClubId === game.playerClubId)
  );
}

/** 国内カップ戦（選択国の全クラブ参加：48/36/24/12クラブ対応）を初期化 */
export function initDomesticCup(
  season: number,
  clubs: Record<string, Club>,
  leagueId: LeagueId = 'ENG'
): { cupState: DomesticCupState; fixtures: Fixture[] } {
  const cfg = LEAGUE_CONFIGS[leagueId];
  const cupName = cfg.cupName;
  const domestic = Object.values(clubs).filter((c) => c.leagueId === leagueId);
  let stageOrder: CupStage[];
  let r1Clubs: Club[] = [];
  let byeClubIds: string[] = [];

  if (domestic.length >= 42) {
    // 48クラブ（ENG 4部制）：D1全12＋D2上位4＝16シードがR32登場、残り32クラブ（D4全12＋D3全12＋D2下位8）がR1（16試合）
    stageOrder = ['R1', 'R32', 'R16', 'QF', 'SF', 'F'];
    const d1Clubs = domestic.filter((c) => c.division === 'D1');
    const d2Sorted = [...domestic.filter((c) => c.division === 'D2')].sort((a, b) => b.baseOvr - a.baseOvr);
    const seedCount = Math.max(0, 64 - domestic.length); // 48 -> 16シード
    const seeds = [...d1Clubs, ...d2Sorted].slice(0, seedCount);
    const seedSet = new Set(seeds.map((c) => c.id));
    byeClubIds = seeds.map((c) => c.id);
    r1Clubs = shuffle(domestic.filter((c) => !seedSet.has(c.id)));
  } else if (domestic.length >= 30) {
    // 36クラブ：D3の8クラブがR1、残り28がR32シード
    stageOrder = ['R1', 'R32', 'R16', 'QF', 'SF', 'F'];
    const d3Clubs = shuffle(domestic.filter((c) => c.division === 'D3'));
    r1Clubs = d3Clubs.slice(0, 8);
    const r1Set = new Set(r1Clubs.map((c) => c.id));
    byeClubIds = domestic.filter((c) => !r1Set.has(c.id)).map((c) => c.id);
  } else if (domestic.length >= 18) {
    // 24クラブ（ESP/GER/ITA/FRA）：D2全12＋D1下位4＝16クラブがR1、D1上位8がR16シード
    stageOrder = ['R1', 'R16', 'QF', 'SF', 'F'];
    const d1Sorted = [...domestic.filter((c) => c.division === 'D1')].sort((a, b) => b.baseOvr - a.baseOvr);
    const seeds = d1Sorted.slice(0, 8);
    const seedSet = new Set(seeds.map((c) => c.id));
    byeClubIds = seeds.map((c) => c.id);
    r1Clubs = shuffle(domestic.filter((c) => !seedSet.has(c.id)));
  } else {
    // 12クラブ（EUR）：下位8クラブがR1、上位4がQFシード
    stageOrder = ['R1', 'QF', 'SF', 'F'];
    const sorted = [...domestic].sort((a, b) => b.baseOvr - a.baseOvr);
    const seeds = sorted.slice(0, 4);
    const seedSet = new Set(seeds.map((c) => c.id));
    byeClubIds = seeds.map((c) => c.id);
    r1Clubs = shuffle(domestic.filter((c) => !seedSet.has(c.id)));
  }

  const fixtures: Fixture[] = [];
  for (let i = 0; i + 1 < r1Clubs.length; i += 2) {
    const h = r1Clubs[i];
    const a = r1Clubs[i + 1];
    // 格下側をホーム
    const ht = DIV_RANK_WEIGHT[h.division];
    const at = DIV_RANK_WEIGHT[a.division];
    const home = ht > at ? a : h;
    const away = ht > at ? h : a;
    fixtures.push({
      id: `s${season}_cup_R1_${i / 2}`,
      season,
      competition: 'cup',
      stage: 'R1',
      round: CUP_STAGE_ANCHOR.R1,
      homeClubId: home.id,
      awayClubId: away.id,
      played: false,
      isKnockout: true,
      neutralVenue: false,
    });
  }

  return {
    cupState: {
      season,
      name: cupName,
      leagueId,
      stageOrder,
      byeClubIds,
      activeClubIds: domestic.map((c) => c.id),
      currentStage: 'R1',
    },
    fixtures,
  };
}

function buildCupPairings(
  season: number,
  stage: Exclude<CupStage, 'R1'>,
  clubIds: string[],
  clubs: Record<string, Club>
): Fixture[] {
  const sorted = [...clubIds].sort((a, b) => {
    const ca = clubs[a];
    const cb = clubs[b];
    if (!ca || !cb) return 0;
    return DIV_RANK_WEIGHT[cb.division] - DIV_RANK_WEIGHT[ca.division] || cb.baseOvr - ca.baseOvr;
  });

  const pairs: [string, string][] = [];
  if (stage === 'R32' || (stage === 'R16' && sorted.length === 16)) {
    const half = Math.floor(sorted.length / 2);
    const potTop = shuffle(sorted.slice(0, half));
    const potLow = shuffle(sorted.slice(half));
    for (let i = 0; i < Math.min(potTop.length, potLow.length); i++) {
      pairs.push([potTop[i], potLow[i]]);
    }
  } else {
    const mixed = shuffle(sorted);
    for (let i = 0; i + 1 < mixed.length; i += 2) {
      pairs.push([mixed[i], mixed[i + 1]]);
    }
  }

  return pairs.map(([id1, id2], idx) => {
    if (stage === 'F') {
      return {
        id: `s${season}_cup_F_${idx}`,
        season,
        competition: 'cup',
        stage: 'F',
        round: CUP_STAGE_ANCHOR.F,
        homeClubId: id1,
        awayClubId: id2,
        played: false,
        isKnockout: true,
        neutralVenue: true,
      };
    }
    const c1 = clubs[id1];
    const c2 = clubs[id2];
    const t1 = c1 ? DIV_RANK_WEIGHT[c1.division] : 2;
    const t2 = c2 ? DIV_RANK_WEIGHT[c2.division] : 2;
    let homeId = id1;
    let awayId = id2;
    if (t1 > t2) {
      homeId = id2;
      awayId = id1;
    } else if (t1 === t2 && Math.random() < 0.5) {
      homeId = id2;
      awayId = id1;
    }
    return {
      id: `s${season}_cup_${stage}_${idx}`,
      season,
      competition: 'cup',
      stage,
      round: CUP_STAGE_ANCHOR[stage],
      homeClubId: homeId,
      awayClubId: awayId,
      played: false,
      isKnockout: true,
      neutralVenue: false,
    };
  });
}

/** 国内カップ戦の1ステージ終了後に賞金付与・次ステージ組合せを生成 */
export function advanceDomesticCupAfterStage(opts: {
  cupState: DomesticCupState;
  stage: CupStage;
  stageFixtures: Fixture[];
  clubs: Record<string, Club>;
  playerClubId: string;
  newsOut: NewsItem[];
}): { cupState: DomesticCupState; newFixtures: Fixture[] } {
  const { stage, stageFixtures, clubs, playerClubId, newsOut } = opts;
  const cupState: DomesticCupState = structuredClone(opts.cupState);
  const season = cupState.season;
  const cupName = cupState.name || DOMESTIC_CUP_NAME;
  if (stageFixtures.length === 0) {
    return { cupState, newFixtures: [] };
  }
  const winners: string[] = [];
  const winPrize = CUP_WIN_PRIZE[stage];

  for (const f of stageFixtures) {
    const winId = getFixtureWinnerId(f);
    const loseId = winId === f.homeClubId ? f.awayClubId : f.homeClubId;
    winners.push(winId);
    const wClub = clubs[winId];
    if (wClub) {
      wClub.budgetEurM = Math.round((wClub.budgetEurM + winPrize) * 10) / 10;
    }

    if (stage === 'F') {
      const lClub = clubs[loseId];
      if (lClub) {
        lClub.budgetEurM = Math.round((lClub.budgetEurM + CUP_RUNNER_UP_PRIZE) * 10) / 10;
      }
      cupState.currentStage = 'DONE';
      cupState.championId = winId;
      cupState.championName = wClub?.name ?? winId;
      cupState.runnerUpId = loseId;
      cupState.runnerUpName = lClub?.name ?? loseId;
      cupState.activeClubIds = [winId];
      newsOut.push({
        id: nextId('news'),
        season,
        round: CUP_STAGE_ANCHOR.F,
        category: 'season',
        title: `${cupName}決勝：${wClub?.name ?? winId} が王座奪取！`,
        detail: `${f.homeGoals}-${f.awayGoals}${
          f.homePenalties !== undefined ? `（PK ${f.homePenalties}-${f.awayPenalties}）` : f.extraTime ? '（延長）' : ''
        } で ${lClub?.name ?? loseId} を下し、優勝賞金 ${formatMoney(winPrize)} を獲得しました。`,
      });
    } else if (winId === playerClubId) {
      newsOut.push({
        id: nextId('news'),
        season,
        round: CUP_STAGE_ANCHOR[stage],
        category: 'match',
        title: `${cupName} ${CUP_STAGE_LABELS[stage]}突破！`,
        detail: `勝利賞金 ${formatMoney(winPrize)} を獲得し、次ラウンドへ進出しました。`,
      });
    } else if (loseId === playerClubId) {
      newsOut.push({
        id: nextId('news'),
        season,
        round: CUP_STAGE_ANCHOR[stage],
        category: 'match',
        title: `${cupName} ${CUP_STAGE_LABELS[stage]}敗退`,
        detail: `惜しくも敗退。リーグ戦に集中して巻き返しましょう。`,
      });
    }
  }

  if (stage === 'F') {
    return { cupState, newFixtures: [] };
  }

  const order = cupState.stageOrder && cupState.stageOrder.length > 0 ? cupState.stageOrder : CUP_STAGE_ORDER;
  const nextIdx = order.indexOf(stage) + 1;
  const nextStage = (order[nextIdx] ?? 'F') as Exclude<CupStage, 'R1'>;
  const nextParticipants = stage === 'R1' ? [...cupState.byeClubIds, ...winners] : winners;
  cupState.currentStage = nextStage;
  cupState.activeClubIds = nextParticipants;

  const newFixtures = buildCupPairings(season, nextStage, nextParticipants, clubs);
  return { cupState, newFixtures };
}

/** 互換用：Season 1 用にENG上位クラブを選出 */
export function selectInitialIntlQualifiers(clubs: Record<string, Club>): string[] {
  return selectIntlQualifiersFromWorld({ clubs });
}

/** 欧州6リーグの実際のD1最終順位（初回はbaseOvr順）から国際大会16クラブを選出（ENG3/ESP3/GER3/ITA3/FRA2/EUR2） */
export function selectIntlQualifiersFromWorld(opts: {
  clubs: Record<string, Club>;
  activeLeagueId?: LeagueId;
  activeD1Standings?: StandingsRow[];
  lightLeagues?: Partial<Record<LeagueId, LightLeagueState>>;
}): string[] {
  const { clubs, activeLeagueId, activeD1Standings, lightLeagues } = opts;
  const picked: string[] = [];
  for (const lgId of LEAGUE_ORDER) {
    const slots = LEAGUE_CONFIGS[lgId].intlSlots;
    let ids: string[] = [];
    if (activeLeagueId === lgId && activeD1Standings && activeD1Standings.length > 0) {
      ids = activeD1Standings.slice(0, slots).map((r) => r.clubId);
    } else if (lightLeagues?.[lgId]?.divisions?.D1?.standings?.length) {
      ids = lightLeagues[lgId]!.divisions.D1!.standings.slice(0, slots).map((r) => r.clubId);
    } else {
      ids = Object.values(clubs)
        .filter((c) => c.leagueId === lgId && c.division === 'D1')
        .sort((a, b) => b.baseOvr - a.baseOvr || b.reputation - a.reputation)
        .slice(0, slots)
        .map((c) => c.id);
    }
    picked.push(...ids);
  }
  return Array.from(new Set(picked)).slice(0, 16);
}

/** 国際大会（全6リーグ代表16クラブ・4グループ×4・同国回避抽選）を初期化しGS1〜GS3を生成 */
export function initInternationalCup(
  season: number,
  qualifierIds: string[],
  clubs: Record<string, Club>
): { intlState: InternationalCupState; fixtures: Fixture[] } {
  const valid = qualifierIds.filter((id) => Boolean(clubs[id])).slice(0, 16);
  // 名声＋OVR順で4ポット（各4クラブ）に分割
  const sorted = [...valid].sort((a, b) => {
    const ca = clubs[a];
    const cb = clubs[b];
    return (cb.baseOvr * 0.7 + cb.reputation * 0.3) - (ca.baseOvr * 0.7 + ca.reputation * 0.3);
  });
  const groupNames: ('A' | 'B' | 'C' | 'D')[] = ['A', 'B', 'C', 'D'];
  const groups: IntlGroup[] = groupNames.map((name) => ({ name, clubIds: [] }));

  for (let p = 0; p < 4; p++) {
    const pot = shuffle(sorted.slice(p * 4, p * 4 + 4));
    for (const cid of pot) {
      const lg = clubs[cid]?.leagueId;
      // 同じポットからまだ入っておらず、同国クラブがいないグループを優先
      const cands = groups.filter((g) => g.clubIds.length === p);
      const noSameLg = cands.filter((g) => !g.clubIds.some((id) => clubs[id]?.leagueId === lg));
      const target = noSameLg.length > 0 ? noSameLg[0] : cands[0] ?? groups[0];
      target.clubIds.push(cid);
    }
  }

  for (const id of valid) {
    const c = clubs[id];
    if (c) c.budgetEurM = Math.round((c.budgetEurM + INTL_QUALIFY_BONUS) * 10) / 10;
  }

  const fixtures: Fixture[] = [];
  for (const grp of groups) {
    const [c0, c1, c2, c3] = grp.clubIds;
    if (!c0 || !c1 || !c2 || !c3) continue;
    const schedule: { stage: 'GS1' | 'GS2' | 'GS3'; pairs: [string, string][] }[] = [
      { stage: 'GS1', pairs: [[c0, c1], [c2, c3]] },
      { stage: 'GS2', pairs: [[c1, c2], [c3, c0]] },
      { stage: 'GS3', pairs: [[c1, c3], [c0, c2]] },
    ];
    for (const day of schedule) {
      day.pairs.forEach(([h, a], idx) => {
        fixtures.push({
          id: `s${season}_intl_${day.stage}_${grp.name}_${idx}`,
          season,
          competition: 'intl',
          stage: day.stage,
          groupName: grp.name,
          round: INTL_STAGE_ANCHOR[day.stage],
          homeClubId: h,
          awayClubId: a,
          played: false,
          isKnockout: false,
          neutralVenue: false,
        });
      });
    }
  }

  return {
    intlState: {
      season,
      name: INTL_CUP_NAME,
      domesticQualifierIds: valid,
      qualifierIds: valid,
      groups,
      currentStage: 'GS1',
    },
    fixtures,
  };
}

/** 国際大会グループリーグの順位表を算出 */
export function computeIntlGroupStandings(
  group: IntlGroup,
  clubs: Record<string, Club>,
  fixtures: Fixture[],
  season: number
): StandingsRow[] {
  const map = new Map<string, StandingsRow>();
  for (const cid of group.clubIds) {
    const c = clubs[cid];
    if (!c) continue;
    map.set(cid, {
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
    if (f.season !== season || f.competition !== 'intl' || f.groupName !== group.name || !f.played) continue;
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

/** 国際大会の1ステージ終了後に賞金付与・次ステージ生成 */
export function advanceInternationalCupAfterStage(opts: {
  intlState: InternationalCupState;
  stage: IntlStage;
  stageFixtures: Fixture[];
  allFixtures: Fixture[];
  clubs: Record<string, Club>;
  playerClubId: string;
  newsOut: NewsItem[];
}): { intlState: InternationalCupState; newFixtures: Fixture[] } {
  const { stage, stageFixtures, allFixtures, clubs, playerClubId, newsOut } = opts;
  const intlState: InternationalCupState = structuredClone(opts.intlState);
  const season = intlState.season;

  if (stage === 'GS1' || stage === 'GS2' || stage === 'GS3') {
    for (const f of stageFixtures) {
      const hg = f.homeGoals ?? 0;
      const ag = f.awayGoals ?? 0;
      const hc = clubs[f.homeClubId];
      const ac = clubs[f.awayClubId];
      if (hg > ag) {
        if (hc) hc.budgetEurM = Math.round((hc.budgetEurM + INTL_GS_WIN_PRIZE) * 10) / 10;
      } else if (ag > hg) {
        if (ac) ac.budgetEurM = Math.round((ac.budgetEurM + INTL_GS_WIN_PRIZE) * 10) / 10;
      } else {
        if (hc) hc.budgetEurM = Math.round((hc.budgetEurM + INTL_GS_DRAW_PRIZE) * 10) / 10;
        if (ac) ac.budgetEurM = Math.round((ac.budgetEurM + INTL_GS_DRAW_PRIZE) * 10) / 10;
      }
    }

    if (stage === 'GS1') {
      intlState.currentStage = 'GS2';
      return { intlState, newFixtures: [] };
    }
    if (stage === 'GS2') {
      intlState.currentStage = 'GS3';
      return { intlState, newFixtures: [] };
    }

    // GS3完了 → 各グループ上位2チーム（8クラブ）で準々決勝ドロー
    const standingsMap = new Map<string, StandingsRow[]>();
    for (const g of intlState.groups) {
      standingsMap.set(g.name, computeIntlGroupStandings(g, clubs, allFixtures, season));
    }
    const a1 = standingsMap.get('A')?.[0]?.clubId;
    const a2 = standingsMap.get('A')?.[1]?.clubId;
    const b1 = standingsMap.get('B')?.[0]?.clubId;
    const b2 = standingsMap.get('B')?.[1]?.clubId;
    const c1 = standingsMap.get('C')?.[0]?.clubId;
    const c2 = standingsMap.get('C')?.[1]?.clubId;
    const d1 = standingsMap.get('D')?.[0]?.clubId;
    const d2 = standingsMap.get('D')?.[1]?.clubId;

    const qfPairs = [
      [a1, b2],
      [c1, d2],
      [b1, a2],
      [d1, c2],
    ].filter((p): p is [string, string] => Boolean(p[0] && p[1]));

    const newFixtures: Fixture[] = qfPairs.map(([h, a], idx) => {
      if (clubs[h]) clubs[h].budgetEurM = Math.round((clubs[h].budgetEurM + INTL_ROUND_PRIZE.QF) * 10) / 10;
      if (clubs[a]) clubs[a].budgetEurM = Math.round((clubs[a].budgetEurM + INTL_ROUND_PRIZE.QF) * 10) / 10;
      return {
        id: `s${season}_intl_QF_${idx}`,
        season,
        competition: 'intl',
        stage: 'QF',
        round: INTL_STAGE_ANCHOR.QF,
        homeClubId: h,
        awayClubId: a,
        played: false,
        isKnockout: true,
        neutralVenue: false,
      };
    });

    const qualifiedSet = new Set(qfPairs.flat());
    if (intlState.domesticQualifierIds.includes(playerClubId)) {
      if (qualifiedSet.has(playerClubId)) {
        newsOut.push({
          id: nextId('news'),
          season,
          round: INTL_STAGE_ANCHOR.GS3,
          category: 'match',
          title: `${INTL_CUP_NAME} 決勝トーナメント（ベスト8）進出！`,
          detail: `グループリーグを突破し、進出賞金 ${formatMoney(INTL_ROUND_PRIZE.QF)} を獲得しました。`,
        });
      } else {
        newsOut.push({
          id: nextId('news'),
          season,
          round: INTL_STAGE_ANCHOR.GS3,
          category: 'match',
          title: `${INTL_CUP_NAME} グループリーグ敗退`,
          detail: `世界の強豪の壁は厚かった。来季の再挑戦を目指しましょう。`,
        });
      }
    }

    intlState.currentStage = 'QF';
    return { intlState, newFixtures };
  }

  // ノックアウトステージ（QF / SF / F）
  const winners: string[] = [];
  for (const f of stageFixtures) {
    const winId = getFixtureWinnerId(f);
    const loseId = winId === f.homeClubId ? f.awayClubId : f.homeClubId;
    winners.push(winId);
    const wClub = clubs[winId];
    const lClub = clubs[loseId];

    if (stage === 'F') {
      if (wClub) wClub.budgetEurM = Math.round((wClub.budgetEurM + INTL_WIN_PRIZE) * 10) / 10;
      if (lClub) lClub.budgetEurM = Math.round((lClub.budgetEurM + INTL_RUNNER_UP_PRIZE) * 10) / 10;
      intlState.currentStage = 'DONE';
      intlState.championId = winId;
      intlState.championName = wClub?.name ?? winId;
      intlState.runnerUpId = loseId;
      intlState.runnerUpName = lClub?.name ?? loseId;
      newsOut.push({
        id: nextId('news'),
        season,
        round: INTL_STAGE_ANCHOR.F,
        category: 'season',
        title: `${INTL_CUP_NAME}決勝：${wClub?.name ?? winId} が欧州王者に！`,
        detail: `${f.homeGoals}-${f.awayGoals}${
          f.homePenalties !== undefined ? `（PK ${f.homePenalties}-${f.awayPenalties}）` : f.extraTime ? '（延長）' : ''
        } で ${lClub?.name ?? loseId} を破り、賞金 ${formatMoney(INTL_WIN_PRIZE)} を手にしました。`,
      });
    } else {
      const nextPrize = stage === 'QF' ? INTL_ROUND_PRIZE.SF : INTL_ROUND_PRIZE.F;
      if (wClub) wClub.budgetEurM = Math.round((wClub.budgetEurM + nextPrize) * 10) / 10;
      if (winId === playerClubId) {
        newsOut.push({
          id: nextId('news'),
          season,
          round: INTL_STAGE_ANCHOR[stage],
          category: 'match',
          title: `${INTL_CUP_NAME} ${INTL_STAGE_LABELS[stage]}勝利！`,
          detail: `進出賞金 ${formatMoney(nextPrize)} を獲得し、${stage === 'QF' ? '準決勝' : '決勝'}へ駒を進めました！`,
        });
      } else if (loseId === playerClubId) {
        newsOut.push({
          id: nextId('news'),
          season,
          round: INTL_STAGE_ANCHOR[stage],
          category: 'match',
          title: `${INTL_CUP_NAME} ${INTL_STAGE_LABELS[stage]}敗退`,
          detail: `欧州の舞台での激闘はここで終了しました。`,
        });
      }
    }
  }

  if (stage === 'F') {
    return { intlState, newFixtures: [] };
  }

  const nextStage: 'SF' | 'F' = stage === 'QF' ? 'SF' : 'F';
  const newFixtures: Fixture[] = [];
  for (let i = 0; i + 1 < winners.length; i += 2) {
    newFixtures.push({
      id: `s${season}_intl_${nextStage}_${i / 2}`,
      season,
      competition: 'intl',
      stage: nextStage,
      round: INTL_STAGE_ANCHOR[nextStage],
      homeClubId: winners[i],
      awayClubId: winners[i + 1],
      played: false,
      isKnockout: true,
      neutralVenue: nextStage === 'F',
    });
  }
  intlState.currentStage = nextStage;
  return { intlState, newFixtures };
}

/** クラブの今シーズン国内カップ戦状況ラベル */
export function getClubCupStatusLabel(game: GameState, clubId: string): string {
  const cup = game.cupState;
  if (!cup) return '-';
  if (cup.championId === clubId) return '優勝';
  if (cup.runnerUpId === clubId) return '準優勝';
  const myFx = game.fixtures
    .filter(
      (f) =>
        f.season === game.season &&
        f.competition === 'cup' &&
        (f.homeClubId === clubId || f.awayClubId === clubId)
    )
    .sort((a, b) => CUP_STAGE_ORDER.indexOf(a.stage as CupStage) - CUP_STAGE_ORDER.indexOf(b.stage as CupStage));
  if (myFx.length === 0) {
    return cup.byeClubIds.includes(clubId) ? 'シード待機' : '-';
  }
  const latest = myFx[myFx.length - 1];
  const stLabel = CUP_STAGE_LABELS[latest.stage as CupStage] ?? String(latest.stage);
  if (!latest.played) return `${stLabel}進出`;
  const won = getFixtureWinnerId(latest) === clubId;
  return won ? `${stLabel}突破` : `${stLabel}敗退`;
}

/** クラブの今シーズン国際大会状況ラベル */
export function getClubIntlStatusLabel(game: GameState, clubId: string): string {
  const intl = game.intlState;
  const qualifiers = intl?.qualifierIds ?? intl?.domesticQualifierIds ?? [];
  if (!intl || !qualifiers.includes(clubId)) return '不参加';
  if (intl.championId === clubId) return '優勝';
  if (intl.runnerUpId === clubId) return '準優勝';
  const koFx = game.fixtures
    .filter(
      (f) =>
        f.season === game.season &&
        f.competition === 'intl' &&
        (f.stage === 'QF' || f.stage === 'SF' || f.stage === 'F') &&
        (f.homeClubId === clubId || f.awayClubId === clubId)
    )
    .sort((a, b) => INTL_STAGE_ORDER.indexOf(a.stage as IntlStage) - INTL_STAGE_ORDER.indexOf(b.stage as IntlStage));
  if (koFx.length > 0) {
    const latest = koFx[koFx.length - 1];
    const stLabel = INTL_STAGE_LABELS[latest.stage as IntlStage] ?? String(latest.stage);
    if (!latest.played) return `${stLabel}進出`;
    return getFixtureWinnerId(latest) === clubId ? `${stLabel}突破` : `${stLabel}敗退`;
  }
  const grp = intl.groups.find((g) => g.clubIds.includes(clubId));
  if (grp) {
    const rows = computeIntlGroupStandings(grp, game.clubs, game.fixtures, game.season);
    const rank = rows.findIndex((r) => r.clubId === clubId) + 1;
    const gsDone = ['QF', 'SF', 'F', 'DONE'].includes(intl.currentStage);
    if (gsDone && rank > 2) return `GL敗退（組${grp.name} ${rank}位）`;
    return `グループ${grp.name} ${rank > 0 ? `${rank}位` : ''}`.trim();
  }
  return '出場中';
}
