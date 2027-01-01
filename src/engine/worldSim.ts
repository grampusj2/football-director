// 非選択国リーグの軽量シミュレーション・年次成長/昇降格・監督オファー生成エンジン
import { LEAGUE_CONFIGS, LEAGUE_ORDER } from './constants';
import { clamp, nextId, pick, randGauss } from './generator';
import { applyAnnualLightDevelopment, processWeeklyPlayerDevelopment } from './growth';
import type {
  Club,
  DomesticCupState,
  DomesticDivision,
  Fixture,
  InternationalCupState,
  LeagueId,
  LightDivisionState,
  LightLeagueState,
  LightMatchResult,
  ManagerOffer,
  NewsItem,
  Player,
  StandingsRow,
} from './types';

/** リーグ×ディビジョン別の基準名声（長期安定と昇格後のキャッチアップ指標） */
export function getDivisionTargetReputation(leagueId: LeagueId, division: DomesticDivision): number {
  const lgAdj = Math.round(((LEAGUE_CONFIGS[leagueId]?.prestige ?? 90) - 92) * 0.45);
  const base =
    division === 'D1' ? 76 :
    division === 'D2' ? 61 :
    division === 'D3' ? 49 :
    39;
  return clamp(base + lgAdj, 34, 84);
}

/** 昇格先ディビジョンで最低限確保する名声下限 */
export function getPromotedReputationFloor(leagueId: LeagueId, newDiv: DomesticDivision): number {
  const target = getDivisionTargetReputation(leagueId, newDiv);
  return clamp(target - 9, 36, 74);
}

const RANK_BASE_REPUTATION_DELTA = [6, 4, 3, 2, 1, 0, 0, -1, -2, -3, -4, -5];

/** リーグ最終順位に基づくクラブ名声変動を算出（全12順位・格上挑戦ボーナス・高名声減衰込み） */
export function calcLeagueRankReputationDelta(
  club: Club,
  division: DomesticDivision,
  rank: number,
  totalTeams = 12
): number {
  const curRep = club.reputation ?? 60;
  const target = getDivisionTargetReputation(club.leagueId, division);
  const idx =
    totalTeams <= 1
      ? 0
      : clamp(
          Math.round(((rank - 1) / Math.max(1, totalTeams - 1)) * (RANK_BASE_REPUTATION_DELTA.length - 1)),
          0,
          RANK_BASE_REPUTATION_DELTA.length - 1
        );
  let delta = RANK_BASE_REPUTATION_DELTA[idx];

  // ディビジョン基準より名声が低いクラブが上位〜中位で健闘した場合はキャッチアップ加算
  if (curRep <= target - 4) {
    if (rank <= 4) delta += 2;
    else if (rank <= 8) delta += 1;
  }

  // 高名声クラブ（強豪・降格後の残留組）が中位以下に沈んだ場合は期待値未達で追加減衰
  if (curRep >= target + 10) {
    if (rank >= 7) delta -= 3;
    else if (rank >= 5) delta -= 2;
    else if (rank === 4 && curRep >= 88) delta -= 1;
  } else if (division !== 'D1' && curRep >= target + 7 && rank >= 4) {
    delta -= 1;
  }

  // 超名門域（88以上）はプラス幅を緩やかにして99張り付きを防止
  if (curRep >= 92 && delta > 0) {
    delta = rank <= 2 ? Math.max(1, Math.round(delta * 0.45)) : Math.floor(delta * 0.4);
  } else if (curRep >= 88 && delta > 0) {
    delta = Math.max(1, Math.round(delta * 0.6));
  }

  // 下限域（基準-10以下）での過剰崩壊を緩和
  if (curRep <= target - 10 && delta < -3) {
    delta = -3;
  }

  return delta;
}

/** 順位表（12クラブ）全体に順位ベースの名声変動を適用し、クラブID→実増減マップを返す */
export function applyDivisionStandingsReputation(
  standings: StandingsRow[],
  division: DomesticDivision,
  clubs: Record<string, Club>
): Record<string, number> {
  const deltas: Record<string, number> = {};
  const total = standings.length;
  for (let i = 0; i < total; i++) {
    const c = clubs[standings[i].clubId];
    if (!c) continue;
    const before = c.reputation ?? 60;
    const d = calcLeagueRankReputationDelta(c, division, i + 1, total);
    c.reputation = clamp(before + d, 30, 99);
    deltas[c.id] = c.reputation - before;
  }
  return deltas;
}

/** 昇格・降格による名声変動と昇格先ディビジョン下限補正を適用し、実増減を返す */
export function applyPromotionReputation(
  club: Club,
  fromDiv: DomesticDivision,
  toDiv: DomesticDivision
): number {
  const before = club.reputation ?? 60;
  const order: Record<DomesticDivision, number> = { D4: 0, D3: 1, D2: 2, D1: 3 };
  const diff = order[toDiv] - order[fromDiv];
  if (diff > 0) {
    const bonus = toDiv === 'D1' ? 6 : toDiv === 'D2' ? 5 : 4;
    const floor = getPromotedReputationFloor(club.leagueId, toDiv);
    club.reputation = clamp(Math.max(before + bonus, floor), 30, 99);
  } else if (diff < 0) {
    const pen = fromDiv === 'D1' ? -6 : fromDiv === 'D2' ? -5 : -4;
    const target = getDivisionTargetReputation(club.leagueId, toDiv);
    const extraPull = before + pen > target + 12 ? -2 : 0;
    club.reputation = clamp(before + pen + extraPull, 30, 99);
  }
  return club.reputation - before;
}

/** 国内カップ戦・チャンピオンズカップの到達ステージに応じてクラブ名声ボーナスを付与 */
export function applyTournamentReputationBonuses(opts: {
  clubs: Record<string, Club>;
  fixtures: Fixture[];
  season: number;
  cupState?: DomesticCupState;
  intlState?: InternationalCupState;
}): {
  cupDeltas: Record<string, { delta: number; label: string }>;
  intlDeltas: Record<string, { delta: number; label: string }>;
} {
  const { clubs, fixtures, season, cupState, intlState } = opts;
  const cupDeltas: Record<string, { delta: number; label: string }> = {};
  const intlDeltas: Record<string, { delta: number; label: string }> = {};

  if (cupState) {
    const cupSfIds = new Set<string>();
    const cupQfIds = new Set<string>();
    for (const f of fixtures) {
      if (f.season !== season || f.competition !== 'cup') continue;
      if (f.stage === 'SF') {
        cupSfIds.add(f.homeClubId);
        cupSfIds.add(f.awayClubId);
      } else if (f.stage === 'QF') {
        cupQfIds.add(f.homeClubId);
        cupQfIds.add(f.awayClubId);
      }
    }
    const cupAll = new Set<string>([
      ...cupQfIds,
      ...cupSfIds,
      ...(cupState.championId ? [cupState.championId] : []),
      ...(cupState.runnerUpId ? [cupState.runnerUpId] : []),
    ]);
    for (const cid of cupAll) {
      const c = clubs[cid];
      if (!c) continue;
      const before = c.reputation ?? 60;
      const lowerDiv = c.division === 'D2' || c.division === 'D3' || c.division === 'D4';
      let bonus = 0;
      let label = '';
      if (cupState.championId === cid) {
        bonus = 5 + (lowerDiv ? 1 : 0);
        label = `${cupState.name}優勝`;
      } else if (cupState.runnerUpId === cid) {
        bonus = 3 + (lowerDiv ? 1 : 0);
        label = `${cupState.name}準優勝`;
      } else if (cupSfIds.has(cid)) {
        bonus = 2 + (lowerDiv ? 1 : 0);
        label = `${cupState.name}ベスト4`;
      } else if (cupQfIds.has(cid)) {
        bonus = 1;
        label = `${cupState.name}ベスト8`;
      }
      if (bonus > 0) {
        c.reputation = clamp(before + bonus, 30, 99);
        const actual = c.reputation - before;
        if (actual !== 0) cupDeltas[cid] = { delta: actual, label };
      }
    }
  }

  if (intlState) {
    const intlSfIds = new Set<string>();
    const intlQfIds = new Set<string>();
    for (const f of fixtures) {
      if (f.season !== season || f.competition !== 'intl') continue;
      if (f.stage === 'SF') {
        intlSfIds.add(f.homeClubId);
        intlSfIds.add(f.awayClubId);
      } else if (f.stage === 'QF') {
        intlQfIds.add(f.homeClubId);
        intlQfIds.add(f.awayClubId);
      }
    }
    const qualifiers = intlState.qualifierIds ?? intlState.domesticQualifierIds ?? [];
    const intlAll = new Set<string>([
      ...qualifiers,
      ...intlQfIds,
      ...intlSfIds,
      ...(intlState.championId ? [intlState.championId] : []),
      ...(intlState.runnerUpId ? [intlState.runnerUpId] : []),
    ]);
    for (const cid of intlAll) {
      const c = clubs[cid];
      if (!c) continue;
      const before = c.reputation ?? 60;
      let bonus = 0;
      let label = '';
      if (intlState.championId === cid) {
        bonus = 7;
        label = 'チャンピオンズ杯優勝';
      } else if (intlState.runnerUpId === cid) {
        bonus = 4;
        label = 'チャンピオンズ杯準優勝';
      } else if (intlSfIds.has(cid)) {
        bonus = 3;
        label = 'チャンピオンズ杯ベスト4';
      } else if (intlQfIds.has(cid)) {
        bonus = 2;
        label = 'チャンピオンズ杯ベスト8';
      } else if (qualifiers.includes(cid) && before < 85) {
        bonus = 1;
        label = 'チャンピオンズ杯出場';
      }
      if (bonus > 0) {
        c.reputation = clamp(before + bonus, 30, 99);
        const actual = c.reputation - before;
        if (actual !== 0) intlDeltas[cid] = { delta: actual, label };
      }
    }
  }

  return { cupDeltas, intlDeltas };
}

/** 156クラブ×約3,100名をO(N)で高速処理するためのクラブ別選手マップ */
export function groupPlayersByClub(players: Record<string, Player>): Map<string, Player[]> {
  const map = new Map<string, Player[]>();
  for (const p of Object.values(players)) {
    if (p.isAcademy) continue;
    let list = map.get(p.clubId);
    if (!list) {
      list = [];
      map.set(p.clubId, list);
    }
    list.push(p);
  }
  return map;
}

/** 2回戦総当たり（22節×6試合）の軽量スケジュール [homeId, awayId][][] を生成 */
export function generateLightSchedule(clubIds: string[]): [string, string][][] {
  const list = [...clubIds];
  if (list.length < 2) return [];
  if (list.length % 2 === 1) list.push('__BYE__');
  const n = list.length;
  const half = n / 2;
  const firstHalf: [string, string][][] = [];

  for (let r = 0; r < n - 1; r++) {
    const pairs: [string, string][] = [];
    for (let i = 0; i < half; i++) {
      const t1 = list[i];
      const t2 = list[n - 1 - i];
      if (t1 === '__BYE__' || t2 === '__BYE__') continue;
      const swap = (r + i) % 2 === 1;
      pairs.push(swap ? [t2, t1] : [t1, t2]);
    }
    firstHalf.push(pairs);
    const last = list.pop()!;
    list.splice(1, 0, last);
  }

  const secondHalf: [string, string][][] = firstHalf.map((pairs) =>
    pairs.map(([h, a]) => [a, h])
  );
  return [...firstHalf, ...secondHalf];
}

function emptyRow(c: Club): StandingsRow {
  return {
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
  };
}

function sortStandings(rows: StandingsRow[]): void {
  for (const r of rows) r.gd = r.gf - r.ga;
  rows.sort((a, b) => b.points - a.points || b.gd - a.gd || b.gf - a.gf || a.clubName.localeCompare(b.clubName));
}

/** 1つの非選択国リーグの軽量ステートを初期化 */
export function initLightLeague(
  leagueId: LeagueId,
  season: number,
  clubs: Record<string, Club>
): LightLeagueState {
  const cfg = LEAGUE_CONFIGS[leagueId];
  const divisions: Partial<Record<DomesticDivision, LightDivisionState>> = {};
  for (const div of cfg.divisions) {
    const divClubs = Object.values(clubs).filter((c) => c.leagueId === leagueId && c.division === div);
    const standings = divClubs.map(emptyRow);
    sortStandings(standings);
    divisions[div] = {
      division: div,
      standings,
      schedule: generateLightSchedule(divClubs.map((c) => c.id)),
      recentResults: [],
    };
  }
  return { leagueId, season, divisions };
}

/** ポアソン乱数（λ <= 6 の高速生成） */
function samplePoisson(lambda: number): number {
  const l = clamp(lambda, 0.1, 6.0);
  const L = Math.exp(-l);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= Math.random();
  } while (p > L && k < 10);
  return k - 1;
}

function calcClubLightStrength(club: Club, squad: Player[] | undefined): number {
  if (!squad || squad.length === 0) return club.baseOvr;
  const top = [...squad]
    .filter((p) => !p.isLoanedOut)
    .sort((a, b) => b.ovr - a.ovr)
    .slice(0, 11);
  if (top.length === 0) return club.baseOvr;
  return top.reduce((s, p) => s + p.ovr, 0) / top.length;
}

function applyLightPlayerStats(opts: {
  squad: Player[];
  goals: number;
  conceded: number;
  club: Club;
  season: number;
  round: number;
  playerClubId: string;
  newsOut: NewsItem[];
}): void {
  const { squad, goals, conceded, club, season, round, playerClubId, newsOut } = opts;
  const available = squad.filter((p) => !p.isLoanedOut);
  if (available.length === 0) return;
  const sorted = [...available].sort((a, b) => b.ovr - a.ovr);
  // レンタル加入中のプレイヤー若手がいれば優先して先発枠へ入れて実戦経験を積ませる
  const loanedIn = sorted.filter((p) => p.loanFromClubId === playerClubId);
  const others = sorted.filter((p) => p.loanFromClubId !== playerClubId);
  const starters = [...loanedIn, ...others].slice(0, 11);
  const diffBonus = clamp((goals - conceded) * 0.25, -0.7, 0.9);

  for (const p of starters) {
    const rat = clamp(Math.round((6.6 + diffBonus + randGauss(0, 0.45)) * 10) / 10, 5.2, 9.2);
    p.seasonApps += 1;
    p.seasonRatingSum += rat;
    if (p.loanFromClubId === playerClubId) {
      p.loanApps = (p.loanApps || 0) + 1;
      p.loanRatingSum = (p.loanRatingSum || 0) + rat;
      p.fatigue = Math.min(p.fatigue, 42);
      processWeeklyPlayerDevelopment({
        player: p,
        club,
        playedMinutes: 82,
        matchRating: rat,
        season,
        round,
        isPlayerClub: true,
        newsOut,
      });
      p.fatigue = Math.min(p.fatigue, 48);
    }
  }

  // 得点・アシストを攻撃的先発選手へ軽量配分
  const attackers = starters.filter(
    (p) => p.mainPosition === 'CF' || p.mainPosition === 'WG' || p.mainPosition === 'OMF' || p.mainPosition === 'SM'
  );
  const midfielders = starters.filter(
    (p) => p.mainPosition === 'CMF' || p.mainPosition === 'DMF' || p.mainPosition === 'OMF' || p.mainPosition === 'WG' || p.mainPosition === 'SB' || p.mainPosition === 'WB'
  );
  for (let g = 0; g < goals; g++) {
    const scorer = attackers.length > 0 && Math.random() < 0.82 ? pick(attackers) : pick(starters);
    scorer.seasonGoals += 1;
    if (scorer.loanFromClubId === playerClubId) scorer.loanGoals = (scorer.loanGoals || 0) + 1;
    if (Math.random() < 0.72 && midfielders.length > 0) {
      const assister = pick(midfielders);
      if (assister.id !== scorer.id) assister.seasonAssists += 1;
    }
  }
}

/** 非選択5カ国の第 round 節を軽量シミュレーション（レンタル放出中プレイヤー若手は毎節成長） */
export function simulateLightLeaguesRound(opts: {
  lightLeagues: Partial<Record<LeagueId, LightLeagueState>>;
  activeLeagueId: LeagueId;
  clubs: Record<string, Club>;
  players: Record<string, Player>;
  playerClubId: string;
  season: number;
  round: number;
  newsOut: NewsItem[];
}): void {
  const { lightLeagues, activeLeagueId, clubs, players, playerClubId, season, round, newsOut } = opts;
  const byClub = groupPlayersByClub(players);
  const strengthCache = new Map<string, number>();
  const getStr = (c: Club): number => {
    let s = strengthCache.get(c.id);
    if (s === undefined) {
      s = calcClubLightStrength(c, byClub.get(c.id));
      strengthCache.set(c.id, s);
    }
    return s;
  };

  for (const lgId of LEAGUE_ORDER) {
    if (lgId === activeLeagueId) continue;
    const lg = lightLeagues[lgId];
    if (!lg) continue;

    for (const divState of Object.values(lg.divisions)) {
      if (!divState) continue;
      const dayPairs = divState.schedule[round - 1];
      if (!dayPairs) continue;
      const rowMap = new Map<string, StandingsRow>();
      for (const r of divState.standings) rowMap.set(r.clubId, r);

      const results: LightMatchResult[] = [];
      for (const [hId, aId] of dayPairs) {
        const hc = clubs[hId];
        const ac = clubs[aId];
        if (!hc || !ac) continue;
        const diff = (getStr(hc) + 2.4 - getStr(ac)) / 11.5;
        const hg = samplePoisson(1.38 * Math.exp(clamp(diff * 0.55, -0.75, 0.75)));
        const ag = samplePoisson(1.22 * Math.exp(clamp(-diff * 0.55, -0.75, 0.75)));

        const hr = rowMap.get(hId);
        const ar = rowMap.get(aId);
        if (hr && ar) {
          hr.played++;
          ar.played++;
          hr.gf += hg;
          hr.ga += ag;
          ar.gf += ag;
          ar.ga += hg;
          if (hg > ag) {
            hr.won++;
            hr.points += 3;
            ar.lost++;
          } else if (hg < ag) {
            ar.won++;
            ar.points += 3;
            hr.lost++;
          } else {
            hr.drawn++;
            ar.drawn++;
            hr.points += 1;
            ar.points += 1;
          }
        }
        results.push({ round, homeClubId: hId, awayClubId: aId, homeGoals: hg, awayGoals: ag });

        applyLightPlayerStats({
          squad: byClub.get(hId) ?? [],
          goals: hg,
          conceded: ag,
          club: hc,
          season,
          round,
          playerClubId,
          newsOut,
        });
        applyLightPlayerStats({
          squad: byClub.get(aId) ?? [],
          goals: ag,
          conceded: hg,
          club: ac,
          season,
          round,
          playerClubId,
          newsOut,
        });
      }
      sortStandings(divState.standings);
      divState.recentResults = [...results, ...divState.recentResults].slice(0, 12);
    }

    // 第21節終了時に各軽量国の国内カップ王者を戦力加重抽選で確定
    if (round === 21 && !lg.cupChampionId) {
      const lgClubs = Object.values(clubs).filter((c) => c.leagueId === lgId);
      if (lgClubs.length > 0) {
        const weights = lgClubs.map((c) => Math.pow(Math.max(1, getStr(c) - 55), 3.1));
        const total = weights.reduce((s, w) => s + w, 0);
        let rPick = Math.random() * total;
        let winner = lgClubs[0];
        for (let i = 0; i < lgClubs.length; i++) {
          rPick -= weights[i];
          if (rPick <= 0) {
            winner = lgClubs[i];
            break;
          }
        }
        lg.cupChampionId = winner.id;
        lg.cupChampionName = winner.name;
        winner.budgetEurM = Math.round((winner.budgetEurM + 14) * 10) / 10;
        winner.reputation = clamp((winner.reputation ?? 70) + 4, 30, 99);
      }
    }
  }
}

/** シーズン終了時：非選択5カ国の年次一括成長・昇降格・予算/名声調整・次季日程生成 */
export function processLightLeaguesSeasonEnd(opts: {
  lightLeagues: Partial<Record<LeagueId, LightLeagueState>>;
  activeLeagueId: LeagueId;
  clubs: Record<string, Club>;
  players: Record<string, Player>;
  playerClubId: string;
  nextSeason: number;
}): {
  nextLightLeagues: Partial<Record<LeagueId, LightLeagueState>>;
  leagueChampions: Partial<Record<LeagueId, { clubId: string; clubName: string }>>;
} {
  const { lightLeagues, activeLeagueId, clubs, players, playerClubId, nextSeason } = opts;
  const byClub = groupPlayersByClub(players);
  const leagueChampions: Partial<Record<LeagueId, { clubId: string; clubName: string }>> = {};

  for (const lgId of LEAGUE_ORDER) {
    if (lgId === activeLeagueId) continue;
    const lg = lightLeagues[lgId];
    if (!lg) continue;

    // 1. 選手年次一括成長（レンタル中のプレイヤー若手は毎週処理済なのでスキップ）
    for (const c of Object.values(clubs)) {
      if (c.leagueId !== lgId) continue;
      for (const p of byClub.get(c.id) ?? []) {
        if (p.loanFromClubId === playerClubId) continue;
        applyAnnualLightDevelopment(p, c);
      }
    }

    // 2. 全ディビジョン順位ベースの名声増減＆D1王者記録
    const d1Rows = lg.divisions.D1?.standings ?? [];
    const d2Rows = lg.divisions.D2?.standings ?? [];
    const d3Rows = lg.divisions.D3?.standings ?? [];
    const d4Rows = lg.divisions.D4?.standings ?? [];
    if (d1Rows.length > 0) {
      applyDivisionStandingsReputation(d1Rows, 'D1', clubs);
      leagueChampions[lgId] = { clubId: d1Rows[0].clubId, clubName: d1Rows[0].clubName };
      const ch = clubs[d1Rows[0].clubId];
      if (ch) {
        ch.budgetEurM = Math.round((ch.budgetEurM + 25) * 10) / 10;
      }
    }
    if (d2Rows.length > 0) applyDivisionStandingsReputation(d2Rows, 'D2', clubs);
    if (d3Rows.length > 0) applyDivisionStandingsReputation(d3Rows, 'D3', clubs);
    if (d4Rows.length > 0) applyDivisionStandingsReputation(d4Rows, 'D4', clubs);

    // 3. 昇降格（D1 <-> D2、D2 <-> D3、D3 <-> D4 存在時）
    if (d1Rows.length >= 12 && d2Rows.length >= 12) {
      const def = clubs[d1Rows[9].clubId];
      const cha = clubs[d2Rows[2].clubId];
      const poChaWon = def && cha ? Math.random() < clamp(0.45 + (cha.baseOvr - def.baseOvr) * 0.04, 0.2, 0.8) : false;
      const toD2 = [d1Rows[10].clubId, d1Rows[11].clubId, ...(poChaWon ? [d1Rows[9].clubId] : [])];
      const toD1 = [d2Rows[0].clubId, d2Rows[1].clubId, ...(poChaWon ? [d2Rows[2].clubId] : [])];
      for (const id of toD2) {
        if (!clubs[id]) continue;
        clubs[id].division = 'D2';
        clubs[id].budgetEurM = Math.max(14, Math.round(clubs[id].budgetEurM * 0.62 * 10) / 10);
        clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr - 1.1) * 10) / 10, 58, 86);
        applyPromotionReputation(clubs[id], 'D1', 'D2');
      }
      for (const id of toD1) {
        if (!clubs[id]) continue;
        clubs[id].division = 'D1';
        clubs[id].budgetEurM = Math.round((clubs[id].budgetEurM + 48) * 10) / 10;
        clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr + 1.2) * 10) / 10, 58, 86);
        applyPromotionReputation(clubs[id], 'D2', 'D1');
      }
    }

    if (d2Rows.length >= 12 && d3Rows.length >= 12) {
      const def = clubs[d2Rows[9].clubId];
      const cha = clubs[d3Rows[2].clubId];
      const poChaWon = def && cha ? Math.random() < clamp(0.45 + (cha.baseOvr - def.baseOvr) * 0.04, 0.2, 0.8) : false;
      const toD3 = [d2Rows[10].clubId, d2Rows[11].clubId, ...(poChaWon ? [d2Rows[9].clubId] : [])];
      const toD2 = [d3Rows[0].clubId, d3Rows[1].clubId, ...(poChaWon ? [d3Rows[2].clubId] : [])];
      for (const id of toD3) {
        if (!clubs[id]) continue;
        clubs[id].division = 'D3';
        clubs[id].budgetEurM = Math.max(8, Math.round(clubs[id].budgetEurM * 0.68 * 10) / 10);
        clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr - 1.0) * 10) / 10, 53, 86);
        applyPromotionReputation(clubs[id], 'D2', 'D3');
      }
      for (const id of toD2) {
        if (!clubs[id]) continue;
        clubs[id].division = 'D2';
        clubs[id].budgetEurM = Math.round((clubs[id].budgetEurM + 14) * 10) / 10;
        clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr + 1.1) * 10) / 10, 53, 86);
        applyPromotionReputation(clubs[id], 'D3', 'D2');
      }
    }

    if (d3Rows.length >= 12 && d4Rows.length >= 12) {
      const def = clubs[d3Rows[9].clubId];
      const cha = clubs[d4Rows[2].clubId];
      const poChaWon = def && cha ? Math.random() < clamp(0.45 + (cha.baseOvr - def.baseOvr) * 0.04, 0.2, 0.8) : false;
      const toD4 = [d3Rows[10].clubId, d3Rows[11].clubId, ...(poChaWon ? [d3Rows[9].clubId] : [])];
      const toD3 = [d4Rows[0].clubId, d4Rows[1].clubId, ...(poChaWon ? [d4Rows[2].clubId] : [])];
      for (const id of toD4) {
        if (!clubs[id]) continue;
        clubs[id].division = 'D4';
        clubs[id].budgetEurM = Math.max(4, Math.round(clubs[id].budgetEurM * 0.72 * 10) / 10);
        clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr - 0.9) * 10) / 10, 53, 86);
        applyPromotionReputation(clubs[id], 'D3', 'D4');
      }
      for (const id of toD3) {
        if (!clubs[id]) continue;
        clubs[id].division = 'D3';
        clubs[id].budgetEurM = Math.round((clubs[id].budgetEurM + 7) * 10) / 10;
        clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr + 1.0) * 10) / 10, 53, 86);
        applyPromotionReputation(clubs[id], 'D4', 'D3');
      }
    }

    // 4. 軽量リーグ予算安定化
    for (const c of Object.values(clubs)) {
      if (c.leagueId !== lgId) continue;
      if (c.division === 'D1') c.budgetEurM = clamp(c.budgetEurM, 65, 420);
      else if (c.division === 'D2') c.budgetEurM = clamp(c.budgetEurM, 16, 110);
      else if (c.division === 'D3') c.budgetEurM = clamp(c.budgetEurM, 8, 48);
      else c.budgetEurM = clamp(c.budgetEurM, 4, 24);
    }
  }

  const nextLightLeagues: Partial<Record<LeagueId, LightLeagueState>> = {};
  for (const lgId of LEAGUE_ORDER) {
    if (lgId === activeLeagueId) continue;
    nextLightLeagues[lgId] = initLightLeague(lgId, nextSeason, clubs);
  }
  return { nextLightLeagues, leagueChampions };
}

/** 監督評価と直近実績に応じて国内外3〜4クラブからの監督就任オファーを生成 */
export function generateManagerOffers(opts: {
  clubs: Record<string, Club>;
  playerClubId: string;
  activeLeagueId: LeagueId;
  managerReputation: number;
  playerRank: number;
  wonTitle: boolean;
}): ManagerOffer[] {
  const { clubs, playerClubId, activeLeagueId, managerReputation, playerRank, wonTitle } = opts;
  const curClub = clubs[playerClubId];
  if (!curClub) return [];
  const repTarget = clamp(
    Math.round(Math.max(managerReputation, curClub.reputation) + (wonTitle ? 6 : playerRank <= 3 ? 3 : 0)),
    40,
    98
  );

  const pool = Object.values(clubs).filter((c) => {
    if (c.id === playerClubId) return false;
    return c.reputation >= repTarget - 14 && c.reputation <= repTarget + 10;
  });
  if (pool.length === 0) return [];

  const chosen: Club[] = [];
  const usedLeagues = new Set<LeagueId>();
  const usedIds = new Set<string>();

  const pushClub = (c: Club | undefined) => {
    if (!c || usedIds.has(c.id)) return;
    chosen.push(c);
    usedIds.add(c.id);
    usedLeagues.add(c.leagueId);
  };

  // 1. 同国の上位／同格クラブ
  const domCands = pool.filter((c) => c.leagueId === activeLeagueId && c.reputation >= curClub.reputation - 2);
  if (domCands.length > 0) pushClub(pick(domCands));

  // 2. 他国のクラブ（できるだけ異なるリーグから）
  const abroad = [...pool.filter((c) => c.leagueId !== activeLeagueId)].sort(() => Math.random() - 0.5);
  for (const c of abroad) {
    if (chosen.length >= 4) break;
    if (usedLeagues.has(c.leagueId)) continue;
    pushClub(c);
  }
  for (const c of abroad) {
    if (chosen.length >= 4) break;
    pushClub(c);
  }

  return chosen.map((c) => {
    const cfg = LEAGUE_CONFIGS[c.leagueId];
    const divLabel = cfg.divisionLabels[c.division as DomesticDivision] ?? c.division;
    const reason =
      c.reputation > curClub.reputation + 3
        ? '今季の手腕を高く評価し、ステップアップオファーを提示'
        : c.leagueId !== activeLeagueId
        ? `${cfg.name}での新たな挑戦を求めて正式オファー`
        : 'リーグでの安定した実績を評価して招聘を打診';
    return {
      id: nextId('mgr'),
      clubId: c.id,
      clubName: c.name,
      leagueId: c.leagueId,
      division: c.division as DomesticDivision,
      country: c.country ?? cfg.country,
      reputation: c.reputation,
      budgetEurM: c.budgetEurM,
      baseOvr: c.baseOvr,
      expectation: `${divLabel}・${c.expectation ?? '上位挑戦'}`,
      reason,
    };
  });
}
