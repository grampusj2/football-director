// 非選択国リーグの軽量シミュレーション・年次成長/昇降格・監督オファー生成エンジン
import { LEAGUE_CONFIGS, LEAGUE_ORDER } from './constants';
import { clamp, nextId, pick, randGauss } from './generator';
import { applyAnnualLightDevelopment, processWeeklyPlayerDevelopment } from './growth';
import type {
  Club,
  DomesticDivision,
  LeagueId,
  LightDivisionState,
  LightLeagueState,
  LightMatchResult,
  ManagerOffer,
  NewsItem,
  Player,
  StandingsRow,
} from './types';

/** 144クラブ×約3,000名をO(N)で高速処理するためのクラブ別選手マップ */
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
        winner.reputation = clamp((winner.reputation ?? 70) + 1, 30, 99);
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

    // 2. D1王者記録
    const d1Rows = lg.divisions.D1?.standings ?? [];
    if (d1Rows.length > 0) {
      leagueChampions[lgId] = { clubId: d1Rows[0].clubId, clubName: d1Rows[0].clubName };
      const ch = clubs[d1Rows[0].clubId];
      if (ch) {
        ch.budgetEurM = Math.round((ch.budgetEurM + 25) * 10) / 10;
        ch.reputation = clamp((ch.reputation ?? 75) + 1, 30, 99);
      }
    }

    // 3. 昇降格（D1 <-> D2、D2 <-> D3 存在時）
    const d2Rows = lg.divisions.D2?.standings ?? [];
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
        clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr - 0.8) * 10) / 10, 58, 86);
        clubs[id].reputation = clamp((clubs[id].reputation ?? 70) - 2, 30, 99);
      }
      for (const id of toD1) {
        if (!clubs[id]) continue;
        clubs[id].division = 'D1';
        clubs[id].budgetEurM = Math.round((clubs[id].budgetEurM + 48) * 10) / 10;
        clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr + 0.8) * 10) / 10, 58, 86);
        clubs[id].reputation = clamp((clubs[id].reputation ?? 65) + 3, 30, 99);
      }
    }

    const d3Rows = lg.divisions.D3?.standings ?? [];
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
        clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr - 0.7) * 10) / 10, 53, 86);
        clubs[id].reputation = clamp((clubs[id].reputation ?? 55) - 2, 30, 99);
      }
      for (const id of toD2) {
        if (!clubs[id]) continue;
        clubs[id].division = 'D2';
        clubs[id].budgetEurM = Math.round((clubs[id].budgetEurM + 14) * 10) / 10;
        clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr + 0.7) * 10) / 10, 53, 86);
        clubs[id].reputation = clamp((clubs[id].reputation ?? 48) + 2, 30, 99);
      }
    }

    const d4Rows = lg.divisions.D4?.standings ?? [];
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
        clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr - 0.7) * 10) / 10, 53, 86);
        clubs[id].reputation = clamp((clubs[id].reputation ?? 44) - 2, 30, 99);
      }
      for (const id of toD3) {
        if (!clubs[id]) continue;
        clubs[id].division = 'D3';
        clubs[id].budgetEurM = Math.round((clubs[id].budgetEurM + 7) * 10) / 10;
        clubs[id].baseOvr = clamp(Math.round((clubs[id].baseOvr + 0.7) * 10) / 10, 53, 86);
        clubs[id].reputation = clamp((clubs[id].reputation ?? 38) + 2, 30, 99);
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
