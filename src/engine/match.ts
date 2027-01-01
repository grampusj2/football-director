// 試合シミュレーションエンジン（10,000試合EPL統計キャリブレーション済み＋連続2Dプレー演出）
import { getFixtureStageLabel } from './competitions';
import { FORMATION_COORDS, FORMATIONS, LEAGUE_CONFIGS, MATCH_PARAMS } from './constants';
import { autoPickLineup, clamp, getAptitudeMultiplier, pick } from './generator';
import { buildHighlightClip, type HighlightPattern } from './highlight';
import { getSkillLevel, getSkillPower, toPlusSkill } from './skills';
import type {
  BallPlayStep,
  Club,
  Coord2D,
  Fixture,
  LiveMatchState,
  LiveMentality,
  MatchEventType,
  MatchPlayerState,
  PenaltyKickRecord,
  Player,
  Position,
  PressIntensity,
  Tactics,
} from './types';

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

function softCap(v: number, knee = 5.5, max = 9.0): number {
  return v <= knee ? v : Math.min(max, knee + (v - knee) * 0.45);
}

export function formatMatchMinute(minute: number, extraTime = false): string {
  if (minute <= 0) return "0'";
  if (extraTime) {
    if (minute <= 120) return `${minute}'`;
    return `120+${minute - 120}'`;
  }
  if (minute <= 90) return `${minute}'`;
  return `90+${minute - 90}'`;
}

export function calcTacticModifier(
  myTac: Tactics,
  oppTac: Tactics,
  mentality: LiveMentality = 'balanced'
): { att: number; mid: number; def: number; stamDrain: number } {
  let att = 0;
  let mid = 0;
  let def = 0;
  let stamDrain = 1.0;

  if (myTac.attack === 'possession') {
    mid += 2.0;
    if (oppTac.line === 'low' || oppTac.press === 'low') att += 1.8;
    if (oppTac.press === 'high') {
      mid -= 1.6;
      def -= 1.2;
    }
  } else if (myTac.attack === 'short_counter') {
    if (oppTac.line === 'high' || oppTac.press === 'high') att += 2.2;
    if (oppTac.line === 'low') att -= 1.5;
  } else if (myTac.attack === 'long_counter') {
    mid -= 1.8;
    if (oppTac.line === 'high') att += 2.6;
    if (oppTac.line === 'low') att -= 1.0;
  }

  if (myTac.build === 'short') {
    mid += 0.9;
    if (oppTac.press === 'high') def -= 0.7;
  } else if (myTac.build === 'direct') {
    att += 0.9;
    mid -= 0.7;
    if (oppTac.press === 'high') att += 0.6;
  }

  if (myTac.press === 'high') {
    mid += 1.5;
    def += 0.8;
    stamDrain *= 1.32;
  }
  if (myTac.press === 'low') {
    mid -= 1.2;
    def += 1.0;
    stamDrain *= 0.78;
  }
  if (myTac.line === 'high') {
    mid += 1.0;
    if (oppTac.attack === 'long_counter') def -= 2.2;
  }
  if (myTac.line === 'low') {
    def += 1.5;
    mid -= 1.0;
  }

  if (mentality === 'attacking') {
    att += 1.9;
    mid += 0.5;
    def -= 1.6;
    stamDrain *= 1.14;
  } else if (mentality === 'defensive') {
    def += 1.9;
    mid -= 0.4;
    att -= 1.5;
    stamDrain *= 0.9;
  }

  return { att, mid, def, stamDrain };
}

export function calcTeamLineRatings(
  xi: MatchPlayerState[],
  myTac: Tactics,
  oppTac: Tactics,
  mentality: LiveMentality = 'balanced',
  isHome = true,
  minute = 45,
  goalDiff = 0
): { att: number; mid: number; def: number; gk: number; stamDrain: number } {
  let attS = 0, attN = 0;
  let midS = 0, midN = 0;
  let defS = 0, defN = 0;
  let gkVal = 70;
  let attSk = 0;
  let midSk = 0;
  let defSk = 0;
  let gkSk = 0;

  const leaderBoost = xi.some((p) => p.skills.includes('リーダーシップ')) ? 0.32 : 0;
  const teamPlayerBoost = Math.min(0.36, xi.filter((p) => p.skills.includes('チームプレイヤー')).length * 0.14);
  const symbolBoost = xi.some((p) => p.skills.includes('クラブの象徴')) ? (isHome ? 0.30 : 0.08) : 0;
  const teamBaseBoost = leaderBoost + teamPlayerBoost + symbolBoost;

  const isClutch = minute >= 70 && Math.abs(goalDiff) <= 1;

  for (const p of xi) {
    const stamMul = p.staminaNow >= 72 ? 1.0 : 0.78 + (p.staminaNow / 72) * 0.22;
    const eff = (p.ovr + teamBaseBoost) * stamMul * p.subBonus;
    const pw = (base: string) => getSkillPower(p.skills, base);

    if (p.slotPos === 'GK') {
      gkVal = eff;
      gkSk += pw('守護神') * 2.1 + pw('1v1接近戦') * 1.9 + pw('クロス対応') * 1.9;
      const far = pw('遠方スロー');
      if (far) {
        gkSk += far * 0.8;
        attSk += far * 0.65;
        midSk += far * 0.5;
      }
    } else if (p.slotPos === 'CB' || p.slotPos === 'SB' || p.slotPos === 'WB') {
      defS += eff;
      defN++;
      defSk +=
        pw('予測') * 1.65 +
        pw('パスカット') * 1.25 +
        pw('ブロック') * 1.65 +
        pw('空中要塞') * 1.75 +
        pw('ブルーザー') * 1.60 +
        pw('容赦なし') * 0.90;
      midSk +=
        pw('予測') * 0.40 +
        pw('パスカット') * 0.80 +
        pw('ブルーザー') * 0.35 +
        pw('ロブの達人') * 0.65 +
        pw('大胆なパス') * 0.30 +
        pw('容赦なし') * 0.65;
      attSk += pw('大胆なパス') * 0.60 + pw('ロブの達人') * 0.45;
      if (myTac.press === 'high') {
        const rel = pw('容赦なし');
        midSk += rel * 0.25;
        defSk += rel * 0.25;
      }
    } else if (p.slotPos === 'DMF' || p.slotPos === 'CMF' || p.slotPos === 'SM' || p.slotPos === 'OMF') {
      midS += eff;
      midN++;
      const rel = pw('容赦なし');
      midSk +=
        pw('鋭いパス') * 0.65 +
        pw('ティキタカ') * 1.05 +
        pw('ロブの達人') * 0.75 +
        pw('大胆なパス') * 0.40 +
        pw('独創') * 0.60 +
        pw('シールド') * 0.95 +
        rel * 0.80 +
        pw('パスカット') * 0.85 +
        (pw('予測') + pw('ブルーザー') + pw('ブロック') + pw('空中要塞')) * 0.35 +
        (pw('テクニカル') + pw('迅速') + pw('トラッパー')) * 0.45;
      attSk +=
        pw('鋭いパス') * 0.55 +
        pw('ティキタカ') * 0.30 +
        pw('ロブの達人') * 0.45 +
        pw('大胆なパス') * 0.70 +
        pw('独創') * 0.60 +
        pw('シールド') * 0.35 +
        (pw('テクニカル') + pw('迅速') + pw('トラッパー')) * 0.65 +
        (pw('高精度') + pw('パワーシュート') + pw('精密ヘディング') + pw('セッター') + pw('ゲームチェンジャー')) * 0.55;
      defSk +=
        rel * 0.70 +
        pw('パスカット') * 0.80 +
        (pw('予測') + pw('ブルーザー') + pw('ブロック') + pw('空中要塞')) * 1.0;
      if (myTac.press === 'high' && rel) {
        midSk += rel * 0.35;
        defSk += rel * 0.30;
      }
      if (isClutch) {
        attSk += pw('ゲームチェンジャー') * 0.55;
      }
    } else {
      attS += eff;
      attN++;
      const rel = pw('容赦なし');
      attSk +=
        pw('高精度') * 0.65 +
        pw('パワーシュート') * 0.70 +
        pw('精密ヘディング') * 0.70 +
        pw('セッター') * 0.65 +
        pw('ゲームチェンジャー') * 0.60 +
        pw('テクニカル') * 0.70 +
        pw('迅速') * 0.75 +
        pw('トラッパー') * 0.70 +
        pw('大胆なパス') * 0.65 +
        (pw('独創') + pw('鋭いパス') + pw('ティキタカ') + pw('シールド') + rel) * 0.50;
      midSk +=
        pw('セッター') * 0.25 +
        pw('テクニカル') * 0.40 +
        pw('迅速') * 0.25 +
        pw('トラッパー') * 0.35 +
        pw('大胆なパス') * 0.40 +
        (pw('独創') + pw('鋭いパス') + pw('ティキタカ') + pw('シールド') + rel) * 0.40;
      if (isClutch) {
        attSk += pw('ゲームチェンジャー') * 0.95;
      }
      if (myTac.press === 'high' && rel) {
        midSk += rel * 0.30;
        defSk += rel * 0.25;
      }
    }
  }

  const tacMod = calcTacticModifier(myTac, oppTac, mentality);
  return {
    att: (attN ? attS / attN : 70) + tacMod.att + softCap(attSk, 5.5, 9.0),
    mid: (midN ? midS / midN : 70) + tacMod.mid + softCap(midSk, 5.5, 9.0),
    def: (defN ? defS / defN : 70) + tacMod.def + softCap(defSk, 5.5, 9.0),
    gk: gkVal + softCap(gkSk, 6.0, 9.5),
    stamDrain: tacMod.stamDrain,
  };
}

function buildMatchSquad(
  club: Club,
  allPlayers: Record<string, Player>
): { xi: MatchPlayerState[]; bench: MatchPlayerState[] } {
  const clubPlayers = Object.values(allPlayers).filter((p) => p.clubId === club.id && !p.isLoanedOut);
  const healthyPlayers = clubPlayers.filter((p) => p.injuryWeeks === 0);
  const slots = FORMATIONS[club.tactics.formation];

  const isHealthyAvailable = (id: string | undefined): id is string => {
    if (!id) return false;
    const p = allPlayers[id];
    return Boolean(p && p.clubId === club.id && p.injuryWeeks === 0 && !p.isLoanedOut);
  };

  let slotLineup: (string | null)[] = slots.map((_, i) => {
    const id = club.tactics.lineupIds[i];
    return isHealthyAvailable(id) ? id : null;
  });

  // 欠けたスロットだけベンチ→残りスカッドから適性最良の選手で穴埋め
  const usedIds = new Set<string>(slotLineup.filter((id): id is string => Boolean(id)));
  if (healthyPlayers.length < 11) {
    const auto = autoPickLineup(clubPlayers, club.tactics.formation);
    slotLineup = slots.map((_, i) => auto.lineupIds[i] ?? null);
    usedIds.clear();
    slotLineup.forEach((id) => { if (id) usedIds.add(id); });
  } else {
    const validBenchFirst = club.tactics.benchIds.filter((id) => isHealthyAvailable(id) && !usedIds.has(id));
    for (let i = 0; i < slots.length; i++) {
      if (slotLineup[i]) continue;
      const reqPos = slots[i];
      const candidates = [
        ...validBenchFirst.filter((id) => !usedIds.has(id)),
        ...healthyPlayers.map((p) => p.id).filter((id) => !usedIds.has(id)),
      ];
      const uniq = Array.from(new Set(candidates));
      let bestId: string | null = null;
      let bestScore = -1;
      for (const cid of uniq) {
        const cp = allPlayers[cid];
        const apt = getAptitudeMultiplier(cp, reqPos);
        const fatMul = cp.fatigue > 75 ? 0.85 : cp.fatigue > 55 ? 0.94 : 1.0;
        const benchBonus = validBenchFirst.includes(cid) ? 0.5 : 0;
        const sc = cp.ovr * apt * fatMul + benchBonus;
        if (sc > bestScore) {
          bestScore = sc;
          bestId = cid;
        }
      }
      if (bestId) {
        slotLineup[i] = bestId;
        usedIds.add(bestId);
      }
    }
  }

  const finalLineupIds = slotLineup.filter((id): id is string => Boolean(id));
  const finalBenchIds: string[] = [];
  for (const id of club.tactics.benchIds) {
    if (finalBenchIds.length >= 7) break;
    if (isHealthyAvailable(id) && !usedIds.has(id)) {
      finalBenchIds.push(id);
      usedIds.add(id);
    }
  }
  if (finalBenchIds.length < 7) {
    const rest = healthyPlayers
      .filter((p) => !usedIds.has(p.id))
      .sort((a, b) => b.ovr - a.ovr);
    for (const p of rest) {
      if (finalBenchIds.length >= 7) break;
      finalBenchIds.push(p.id);
      usedIds.add(p.id);
    }
  }

  const toMP = (p: Player, slotPos: Position): MatchPlayerState => {
    const apt = getAptitudeMultiplier(p, slotPos);
    const formMul = 1 + p.form * 0.025;
    const chemMul = 0.92 + p.chemistry * 0.0008;
    const startStam = clamp(100 - Math.round(p.fatigue * 0.35), 55, 100);
    return {
      playerId: p.id,
      name: p.name,
      number: p.number,
      slotPos,
      mainPosition: p.mainPosition,
      ovr: Math.round(p.ovr * apt * formMul * chemMul * 10) / 10,
      baseOvr: p.ovr,
      positionAptitude: { ...p.positionAptitude },
      staminaNow: startStam,
      subBonus: 1.0,
      skills: [...p.skills],
      attributes: { ...p.attributes },
      rating: 6.2,
      goals: 0,
      assists: 0,
      shots: 0,
      saves: 0,
      minutesPlayed: 0,
      yellowCard: false,
    };
  };

  const xi = finalLineupIds.slice(0, 11).map((id, i) => toMP(allPlayers[id], slots[i]));
  const bench = finalBenchIds.slice(0, 7).map((id) => {
    const p = allPlayers[id];
    return toMP(p, p.mainPosition);
  });

  return { xi, bench };
}

export function createLiveMatch(
  fixture: Fixture,
  clubs: Record<string, Club>,
  players: Record<string, Player>
): LiveMatchState {
  const home = clubs[fixture.homeClubId];
  const away = clubs[fixture.awayClubId];
  const hSq = buildMatchSquad(home, players);
  const aSq = buildMatchSquad(away, players);

  const hCoords: Coord2D[] = FORMATION_COORDS[home.tactics.formation].map(([x, y]) => ({
    x, y, tx: x, ty: y,
  }));
  const aCoords: Coord2D[] = FORMATION_COORDS[away.tactics.formation].map(([x, y]) => ({
    x: 100 - x, y: 100 - y, tx: 100 - x, ty: 100 - y,
  }));

  const addedTime = 2 + Math.floor(Math.random() * 3);
  const addedTimeET = 1 + Math.floor(Math.random() * 2);

  return {
    fixtureId: fixture.id,
    division: fixture.division ?? home.division,
    round: fixture.round,
    competition: fixture.competition ?? 'league',
    stageLabel: getFixtureStageLabel(
      fixture,
      clubs[fixture.homeClubId]?.leagueId
        ? LEAGUE_CONFIGS[clubs[fixture.homeClubId].leagueId]?.cupName
        : undefined
    ),
    isKnockout: Boolean(fixture.isKnockout),
    neutralVenue: Boolean(fixture.neutralVenue),
    extraTime: false,
    addedTimeET,
    penalties: null,
    winnerClubId: undefined,
    homeClubId: home.id,
    awayClubId: away.id,
    homeColor: home.color,
    awayColor: away.color,
    homeName: home.name,
    awayName: away.name,
    hTac: { ...home.tactics },
    aTac: { ...away.tactics },
    hMentality: 'balanced',
    aMentality: 'balanced',
    minute: 0,
    addedTime,
    finished: false,
    hXI: hSq.xi,
    hBench: hSq.bench,
    hSubbedOut: [],
    hSubsLeft: 5,
    aXI: aSq.xi,
    aBench: aSq.bench,
    aSubbedOut: [],
    aSubsLeft: 5,
    hGoals: 0,
    aGoals: 0,
    hShots: 0,
    aShots: 0,
    hOnTarget: 0,
    aOnTarget: 0,
    hXg: 0,
    aXg: 0,
    hPossTicks: 0,
    aPossTicks: 0,
    hCorners: 0,
    aCorners: 0,
    hTackles: 0,
    aTackles: 0,
    hYellows: 0,
    aYellows: 0,
    momentum: 0,
    homeStadiumLv: home.facilities?.stadiumLv ?? 2,
    possSide: 'home',
    carrierIdx: 9,
    carrierName: hSq.xi[9]?.name || '',
    phase: 'kickoff',
    headline: `まもなくキックオフ！ ${home.name} vs ${away.name}`,
    logs: [],
    ball: { x: 50, y: 50, tx: 50, ty: 50, trail: [] },
    playSeq: [],
    activeHighlight: null,
    highlightCount: 0,
    tickStartMs: 0,
    tickDurationMs: 360,
    hCoords,
    aCoords,
    goalFlashUntil: 0,
    goalNetSide: null,
    lastBanner: null,
  };
}

function pushLog(
  M: LiveMatchState,
  type: MatchEventType,
  text: string,
  side?: 'home' | 'away'
): void {
  M.logs.unshift({
    minute: M.minute,
    minuteText: formatMatchMinute(M.minute, Boolean(M.extraTime)),
    side,
    type,
    text,
  });
  M.headline = text;
}

/** 試合中に止めずに戦術姿勢・プレス強度を変更 */
export function applyLiveTactics(
  match: LiveMatchState,
  side: 'home' | 'away',
  patch: { mentality?: LiveMentality; press?: PressIntensity }
): void {
  if (match.finished) return;
  const tac = side === 'home' ? match.hTac : match.aTac;
  const clubName = side === 'home' ? match.homeName : match.awayName;
  const notes: string[] = [];

  if (patch.mentality) {
    if (side === 'home') match.hMentality = patch.mentality;
    else match.aMentality = patch.mentality;
    const lbl =
      patch.mentality === 'attacking'
        ? '攻撃的に前へ出る'
        : patch.mentality === 'defensive'
        ? '守備を固めてブロック重視'
        : 'バランス重視';
    notes.push(`姿勢を「${lbl}」へ`);
  }
  if (patch.press) {
    tac.press = patch.press;
    const lbl =
      patch.press === 'high' ? 'ハイプレス' : patch.press === 'low' ? 'リトリート' : '標準プレス';
    notes.push(`プレスを「${lbl}」へ`);
  }
  if (notes.length > 0 && match.minute > 0) {
    pushLog(match, 'info', `[${clubName} 監督指示] ${notes.join('・')}切り替え。`, side);
  }
}

/** ユーザー監督または自動交代による選手交代 */
export function executeSubstitution(
  match: LiveMatchState,
  side: 'home' | 'away',
  outIdx: number,
  inIdx: number,
  nowMs = 0
): boolean {
  if (match.finished) return false;
  const xi = side === 'home' ? match.hXI : match.aXI;
  const bench = side === 'home' ? match.hBench : match.aBench;
  const subOutArr = side === 'home' ? match.hSubbedOut : match.aSubbedOut;
  const subsLeft = side === 'home' ? match.hSubsLeft : match.aSubsLeft;
  if (subsLeft <= 0 || !xi[outIdx] || !bench[inIdx]) return false;

  const outP = xi[outIdx];
  const inP = bench.splice(inIdx, 1)[0];
  const aptTarget = {
    mainPosition: inP.mainPosition,
    positionAptitude: inP.positionAptitude || { [inP.mainPosition]: 'S' },
  } as Player;
  const prevApt = getAptitudeMultiplier(aptTarget, inP.slotPos);
  const nextApt = getAptitudeMultiplier(aptTarget, outP.slotPos);
  inP.ovr = Math.round(inP.ovr * (nextApt / Math.max(0.01, prevApt)) * 10) / 10;
  inP.slotPos = outP.slotPos;
  inP.subBonus = match.minute >= 55 && inP.skills.includes('スーパーサブ') ? 1.11 : 1.0;

  subOutArr.push(outP);
  xi[outIdx] = inP;
  if (side === 'home') match.hSubsLeft--;
  else match.aSubsLeft--;

  const clubName = side === 'home' ? match.homeName : match.awayName;
  const text = `[${clubName}] 選手交代：${outP.name} → ${inP.name}${inP.subBonus > 1 ? '（スーパーサブ発動）' : ''}`;
  pushLog(match, 'sub', text, side);
  if (nowMs > 0) {
    match.lastBanner = {
      text: `SUB ${inP.name} IN`,
      sub: `${clubName}（OUT: ${outP.name}）`,
      tone: 'sub',
      color: side === 'home' ? match.homeColor : match.awayColor,
      untilMs: nowMs + 1350,
    };
  }
  return true;
}

function trySmartAutoSub(
  M: LiveMatchState,
  side: 'home' | 'away',
  nowMs: number,
  staminaThreshold = 58
): void {
  const xi = side === 'home' ? M.hXI : M.aXI;
  const bench = side === 'home' ? M.hBench : M.aBench;
  const subsLeft = side === 'home' ? M.hSubsLeft : M.aSubsLeft;
  if (subsLeft <= 0 || bench.length === 0) return;

  const tiredList = xi
    .map((p, i) => ({ p, i }))
    .filter((o) => o.p.slotPos !== 'GK')
    .sort((a, b) => a.p.staminaNow - b.p.staminaNow);
  const tired = tiredList[0];
  if (!tired || tired.p.staminaNow > staminaThreshold) return;

  let bestIdx = -1;
  let bestScore = -1;
  bench.forEach((b, idx) => {
    if (b.mainPosition === 'GK') return;
    const apt = getAptitudeMultiplier(
      {
        mainPosition: b.mainPosition,
        positionAptitude: b.positionAptitude || { [b.mainPosition]: 'S' },
      } as Player,
      tired.p.slotPos
    );
    const ssBonus = M.minute >= 55 && b.skills.includes('スーパーサブ') ? 6 : 0;
    const score = b.ovr * apt + ssBonus;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  });
  if (bestIdx >= 0) {
    executeSubstitution(M, side, tired.i, bestIdx, nowMs);
  }
}

function findPlayerIdx(
  xi: MatchPlayerState[],
  positions: Position[],
  excludeIdx?: number
): number {
  const cands: number[] = [];
  for (let i = 0; i < xi.length; i++) {
    if (i === excludeIdx) continue;
    if (positions.includes(xi[i].slotPos)) cands.push(i);
  }
  if (cands.length > 0) return pick(cands);
  const fallback = xi.map((_, i) => i).filter((i) => i !== 0 && i !== excludeIdx);
  return fallback.length ? pick(fallback) : Math.min(0, Math.max(0, xi.length - 1));
}

function findPlayerIdxWeighted(
  xi: MatchPlayerState[],
  positions: Position[],
  prefSkills: string[],
  excludeIdx?: number
): number {
  const cands: { idx: number; w: number }[] = [];
  for (let i = 0; i < xi.length; i++) {
    if (i === excludeIdx) continue;
    if (!positions.includes(xi[i].slotPos)) continue;
    let w = 1.0;
    for (const sk of prefSkills) {
      w += 0.35 * getSkillPower(xi[i].skills, sk);
    }
    cands.push({ idx: i, w });
  }
  if (cands.length === 0) return findPlayerIdx(xi, positions, excludeIdx);
  const total = cands.reduce((s, c) => s + c.w, 0);
  let r = Math.random() * total;
  for (const c of cands) {
    r -= c.w;
    if (r <= 0) return c.idx;
  }
  return cands[cands.length - 1].idx;
}

/** 1分間のティックを進行（連続パスシーケンス＋2D座標更新＋臨場感実況ログ） */
export function stepMatchMinute(
  M: LiveMatchState,
  opts?: {
    userSide?: 'home' | 'away' | null;
    autoSubUser?: boolean;
    nowMs?: number;
    tickDurationMs?: number;
    enableHighlights?: boolean;
    highlightSpeedMul?: number;
  }
): void {
  if (M.finished) return;
  if (M.hXI.length === 0 || M.aXI.length === 0) {
    M.finished = true;
    return;
  }
  M.minute++;
  const userSide = opts?.userSide ?? null;
  const autoSubUser = opts?.autoSubUser ?? false;
  const nowMs = opts?.nowMs ?? 0;
  const tickDurationMs = opts?.tickDurationMs ?? 360;
  const enableHighlights = opts?.enableHighlights ?? nowMs > 0;
  const highlightSpeedMul = opts?.highlightSpeedMul ?? 1.0;
  const addedTime = M.addedTime ?? 3;
  const addedTimeET = M.addedTimeET ?? 2;
  const endMinute = M.extraTime ? 120 + addedTimeET : 90 + addedTime;

  M.tickStartMs = nowMs;
  M.tickDurationMs = tickDurationMs;
  M.activeHighlight = null;

  const hMent = M.hMentality ?? 'balanced';
  const aMent = M.aMentality ?? 'balanced';
  const hR = calcTeamLineRatings(M.hXI, M.hTac, M.aTac, hMent, true, M.minute, M.hGoals - M.aGoals);
  const aR = calcTeamLineRatings(M.aXI, M.aTac, M.hTac, aMent, false, M.minute, M.aGoals - M.hGoals);

  // 毎分の出場時間・スタミナ消費（容赦なし／鉄人で軽減）
  for (const p of M.hXI) {
    p.minutesPlayed++;
    const relLv = getSkillLevel(p.skills, '容赦なし');
    const ironSave = p.skills.includes('鉄人') ? 0.90 : 1.0;
    const save = (relLv === 2 ? 0.58 : relLv === 1 ? 0.78 : 1.0) * ironSave;
    const drain = (0.38 + (100 - p.attributes.stamina) * 0.0055) * hR.stamDrain * save;
    p.staminaNow = Math.max(8, p.staminaNow - (p.slotPos === 'GK' ? drain * 0.25 : drain));
  }
  for (const p of M.aXI) {
    p.minutesPlayed++;
    const relLv = getSkillLevel(p.skills, '容赦なし');
    const ironSave = p.skills.includes('鉄人') ? 0.90 : 1.0;
    const save = (relLv === 2 ? 0.58 : relLv === 1 ? 0.78 : 1.0) * ironSave;
    const drain = (0.38 + (100 - p.attributes.stamina) * 0.0055) * aR.stamDrain * save;
    p.staminaNow = Math.max(8, p.staminaNow - (p.slotPos === 'GK' ? drain * 0.25 : drain));
  }

  // 自動交代（CPUは63/74/82/98/110分、ユーザーも自動交代ONなら62/71/79/84/96/108分で実施）
  if (M.minute === 63 || M.minute === 74 || M.minute === 82 || (M.extraTime && (M.minute === 98 || M.minute === 110))) {
    if ('home' !== userSide) trySmartAutoSub(M, 'home', nowMs, 72);
    if ('away' !== userSide) trySmartAutoSub(M, 'away', nowMs, 72);
  }
  if (
    autoSubUser &&
    userSide &&
    (M.minute === 62 || M.minute === 71 || M.minute === 79 || M.minute === 84 || (M.extraTime && (M.minute === 96 || M.minute === 108)))
  ) {
    trySmartAutoSub(M, userSide, nowMs, M.minute >= 79 ? 64 : 56);
  }

  // モメンタム（わずかに直近の流れを反映＋自然減衰）＋スタジアムLv連動ホーム補正（中立地は0）
  const prevMom = M.momentum ?? 0;
  const momBias = prevMom * 0.012;
  const stadiumBonus = ((M.homeStadiumLv ?? 2) - 2) * 0.18;
  const effHomeBoost = M.neutralVenue ? 0 : MATCH_PARAMS.homeBoost + stadiumBonus;
  const hPossProb = sigmoid(MATCH_PARAMS.midSlope * (hR.mid + effHomeBoost + momBias - aR.mid));
  const isHome = Math.random() < hPossProb;
  const atkSide: 'home' | 'away' = isHome ? 'home' : 'away';
  const defSide: 'home' | 'away' = isHome ? 'away' : 'home';
  M.possSide = atkSide;

  if (isHome) M.hPossTicks++;
  else M.aPossTicks++;

  let nextMom = prevMom * 0.86 + (isHome ? 6 : -6);

  const atkXI = isHome ? M.hXI : M.aXI;
  const defXI = isHome ? M.aXI : M.hXI;
  const atkCoords = isHome ? M.hCoords : M.aCoords;
  const atkR = isHome ? hR : aR;
  const defR = isHome ? aR : hR;
  const atkTac = isHome ? M.hTac : M.aTac;
  const atkName = isHome ? M.homeName : M.awayName;
  const defName = isHome ? M.awayName : M.homeName;
  const atkColor = isHome ? M.homeColor : M.awayColor;
  const homeAdv = isHome ? effHomeBoost : -effHomeBoost;

  // アディショナルタイム込みでも正規時間換算の得点期待値を維持
  const paceScale = M.extraTime ? 30 / (30 + addedTimeET) : 90 / (90 + addedTime);
  const chanceProb =
    MATCH_PARAMS.baseAtk * paceScale * Math.exp(MATCH_PARAMS.attSlope * (atkR.att + homeAdv - defR.def));

  const dir = isHome ? 1 : -1;
  const goalX = isHome ? 99.5 : 0.5;
  const boxX = isHome ? 88 : 12;

  const shooterIdx = findPlayerIdxWeighted(
    atkXI,
    ['CF', 'WG', 'OMF', 'SM'],
    ['高精度', 'パワーシュート', '精密ヘディング', 'セッター', 'ゲームチェンジャー', '迅速', 'トラッパー', 'テクニカル']
  );
  const assisterIdx = findPlayerIdxWeighted(
    atkXI,
    ['OMF', 'WG', 'SM', 'CMF', 'SB', 'WB', 'DMF'],
    ['鋭いパス', 'ティキタカ', '大胆なパス', '独創', 'セッター', 'テクニカル'],
    shooterIdx
  );
  const builderIdx = findPlayerIdxWeighted(
    atkXI,
    ['CB', 'DMF', 'SB', 'CMF'],
    ['ロブの達人', 'ティキタカ', 'シールド', '容赦なし'],
    assisterIdx
  );
  const defenderIdx = findPlayerIdxWeighted(
    defXI,
    ['CB', 'DMF', 'SB', 'WB'],
    ['予測', 'パスカット', 'ブロック', '空中要塞', 'ブルーザー']
  );
  const shooter = atkXI[shooterIdx] || atkXI[0];
  const assister = atkXI[assisterIdx] || atkXI[0];
  const builder = atkXI[builderIdx] || atkXI[0];
  const defender = defXI[defenderIdx] || defXI[0];
  const defGK = defXI[0];

  const seq: BallPlayStep[] = [];
  let eventBallX = isHome ? 46 + Math.random() * 28 : 54 - Math.random() * 28;
  let eventBallY =
    atkTac.route === 'wings'
      ? Math.random() < 0.5 ? 12 + Math.random() * 14 : 74 + Math.random() * 14
      : atkTac.route === 'center'
      ? 35 + Math.random() * 30
      : 18 + Math.random() * 64;
  let focusAtkIdx = assisterIdx;
  let phase: LiveMatchState['phase'] = 'midfield';
  let isCornerSetup = false;
  const wingSign: 1 | -1 = Math.random() < 0.5 ? -1 : 1;
  const cornerY = wingSign < 0 ? 6 : 94;
  let gkDiveY: number | null = null;
  let activeBanner = M.lastBanner && nowMs < M.lastBanner.untilMs ? M.lastBanner : null;

  const triggerHighlight = (
    hlPat: HighlightPattern,
    outcome: 'goal' | 'save' | 'woodwork' | 'miss' | 'tackle' | 'dribble',
    targetGoalYStd: number,
    finalHeadline: string,
    hlBanner?: { text: string; sub?: string; tone: 'goal' | 'save' | 'post' | 'counter' | 'setpiece' | 'card' | 'sub'; color?: string } | null
  ) => {
    if (!enableHighlights || nowMs <= 0) return;
    const clip = buildHighlightClip({
      id: `hl_${M.minute}_${M.highlightCount ?? 0}`,
      minute: M.minute,
      minuteText: formatMatchMinute(M.minute, Boolean(M.extraTime)),
      isHome,
      pattern: hlPat,
      outcome,
      hTac: M.hTac,
      aTac: M.aTac,
      hMent,
      aMent,
      hXI: M.hXI,
      aXI: M.aXI,
      builderIdx,
      assisterIdx,
      shooterIdx,
      defIdx: defenderIdx,
      wingSign,
      targetGoalY: targetGoalYStd,
      nowMs,
      finalHeadline,
      banner: hlBanner ? { ...hlBanner, untilMs: nowMs + 99999 } : null,
    });
    clip.durationMs = Math.max(1400, Math.round(clip.durationMs * highlightSpeedMul));
    M.activeHighlight = clip;
    M.highlightCount = (M.highlightCount ?? 0) + 1;
    // ネタバレ防止のため即時バナーは隠し、クリップ終盤(t>=0.85)で表示
    activeBanner = null;
    M.goalFlashUntil = 0;
  };

  if (M.minute === 1) {
    pushLog(M, 'info', `キックオフ！ ${M.homeName} vs ${M.awayName}${M.neutralVenue ? '（中立地開催）' : ''}`);
  } else if (M.minute === 45) {
    pushLog(M, 'info', `前半終了：${M.homeName} ${M.hGoals} - ${M.aGoals} ${M.awayName}（このまま後半へ）`);
  } else if (M.minute === 46) {
    pushLog(M, 'info', `後半キックオフ！ 残り45分の勝負が始まります。`);
  } else if (M.minute === 90 && !M.extraTime) {
    pushLog(M, 'info', `90分経過！ アディショナルタイムは ${addedTime}分 の表示。`);
  } else if (M.extraTime && M.minute === 105) {
    pushLog(M, 'info', `延長前半終了：${M.homeName} ${M.hGoals} - ${M.aGoals} ${M.awayName}`);
  } else if (M.extraTime && M.minute === 106) {
    pushLog(M, 'info', `延長後半キックオフ！ 決着まで残り15分。`);
  } else if (M.extraTime && M.minute === 120) {
    pushLog(M, 'info', `120分経過！ 延長アディショナルタイムは ${addedTimeET}分。`);
  }

  const isChance = Math.random() < chanceProb;

  if (isChance) {
    const shotQuality = MATCH_PARAMS.baseXg * (0.55 + Math.random() * 0.90);
    const xg = Math.round(shotQuality * 100) / 100;

    // 攻撃パターン分類（戦術＋選手スキル傾向を反映）
    const rollPat = Math.random();
    const atkGK = atkXI[0];
    const hasCounterSkill =
      getSkillLevel(assister.skills, '鋭いパス') > 0 ||
      getSkillLevel(shooter.skills, '迅速') > 0 ||
      getSkillLevel(atkGK?.skills, '遠方スロー') > 0;
    const hasCrossSkill =
      getSkillLevel(assister.skills, '大胆なパス') > 0 ||
      getSkillLevel(shooter.skills, '精密ヘディング') > 0;
    const hasLongSkill = getSkillLevel(shooter.skills, 'パワーシュート') > 0;
    const hasSetSkill = getSkillLevel(shooter.skills, 'セッター') > 0 || getSkillLevel(assister.skills, 'セッター') > 0;

    let pattern: 'cross' | 'counter' | 'combo' | 'longshot' | 'corner' | 'fk' = 'combo';
    if ((shotQuality <= 0.09 && rollPat < 0.6) || (hasLongSkill && shotQuality <= 0.115 && rollPat < 0.50)) pattern = 'longshot';
    else if (rollPat < (hasSetSkill ? 0.18 : 0.13)) pattern = 'corner';
    else if (rollPat < (hasSetSkill ? 0.28 : 0.21)) pattern = 'fk';
    else if (
      atkTac.attack === 'long_counter' ||
      ((atkTac.attack === 'short_counter' || atkTac.build === 'direct' || hasCounterSkill) && rollPat < 0.56)
    ) pattern = 'counter';
    else if (atkTac.route === 'wings' || (hasCrossSkill && rollPat < 0.66) || (atkTac.build === 'direct' && rollPat < 0.60) || rollPat < 0.50) pattern = 'cross';

    // 全29スキル（通常=1.0 / レア(金)=2.8 の非線形パワー）を状況別に反映＋レア発動演出を記録
    let skillBonus = 0;
    let goldAtkTag = '';
    let goldDefTag = '';
    const addAtk = (name: string, lv: 0 | 1 | 2, w: number) => {
      if (!lv) return;
      skillBonus += (lv === 2 ? 2.8 : 1.0) * w;
      if (lv === 2 && !goldAtkTag) goldAtkTag = toPlusSkill(name);
    };
    const addDef = (name: string, lv: 0 | 1 | 2, w: number) => {
      if (!lv) return;
      skillBonus -= (lv === 2 ? 2.8 : 1.0) * w;
      if (lv === 2 && !goldDefTag) goldDefTag = toPlusSkill(name);
    };

    // シュート系
    if (pattern !== 'longshot' && pattern !== 'fk') addAtk('高精度', getSkillLevel(shooter.skills, '高精度'), 5.5);
    if (pattern === 'longshot') addAtk('パワーシュート', getSkillLevel(shooter.skills, 'パワーシュート'), 9.5);
    else addAtk('パワーシュート', getSkillLevel(shooter.skills, 'パワーシュート'), 2.2);
    if (pattern === 'cross' || pattern === 'corner') addAtk('精密ヘディング', getSkillLevel(shooter.skills, '精密ヘディング'), 8.5);
    if (pattern === 'fk' || pattern === 'corner') {
      addAtk('セッター', getSkillLevel(shooter.skills, 'セッター'), 10.5);
      if (pattern === 'corner') addAtk('セッター', getSkillLevel(assister.skills, 'セッター'), 10.5);
    }
    if (M.minute >= 75 && Math.abs(M.hGoals - M.aGoals) <= 1) {
      addAtk('ゲームチェンジャー', getSkillLevel(shooter.skills, 'ゲームチェンジャー'), 9.0);
    } else if (shotQuality >= 0.12) {
      addAtk('ゲームチェンジャー', getSkillLevel(shooter.skills, 'ゲームチェンジャー'), 3.5);
    }

    // パス＆コントロール系（アシスト役・フィニッシャーの崩し）
    if (pattern === 'counter') {
      addAtk('鋭いパス', getSkillLevel(assister.skills, '鋭いパス'), 7.0);
      addAtk('迅速', getSkillLevel(shooter.skills, '迅速'), 6.5);
      addAtk('遠方スロー', getSkillLevel(atkGK?.skills, '遠方スロー'), 5.5);
      addAtk('独創', getSkillLevel(assister.skills, '独創'), 6.5);
      addAtk('トラッパー', getSkillLevel(shooter.skills, 'トラッパー'), 5.0);
    }
    if (pattern === 'cross' || pattern === 'corner') {
      addAtk('大胆なパス', getSkillLevel(assister.skills, '大胆なパス'), 7.5);
      addAtk('迅速', getSkillLevel(shooter.skills, '迅速'), 2.5);
      addAtk('トラッパー', getSkillLevel(shooter.skills, 'トラッパー'), 5.0);
      addAtk('テクニカル', getSkillLevel(shooter.skills, 'テクニカル'), 5.0);
    }
    if (pattern === 'combo') {
      addAtk('鋭いパス', getSkillLevel(assister.skills, '鋭いパス'), 2.5);
      addAtk('ティキタカ', getSkillLevel(assister.skills, 'ティキタカ'), 5.5);
      addAtk('独創', getSkillLevel(assister.skills, '独創'), 6.5);
      addAtk('トラッパー', getSkillLevel(shooter.skills, 'トラッパー'), 5.0);
      addAtk('テクニカル', getSkillLevel(shooter.skills, 'テクニカル'), 5.0);
    }
    if (pattern === 'counter' || pattern === 'cross') {
      addAtk('ロブの達人', getSkillLevel(builder.skills, 'ロブの達人'), 6.5);
    } else {
      addAtk('ロブの達人', getSkillLevel(builder.skills, 'ロブの達人'), 3.5);
    }
    if (pattern !== 'fk' && pattern !== 'corner') {
      addAtk('シールド', getSkillLevel(shooter.skills, 'シールド'), 4.5);
    }

    // 守備＆GK系
    addDef('ブロック', getSkillLevel(defender?.skills, 'ブロック'), 6.0);
    if (pattern === 'cross' || pattern === 'corner') {
      addDef('空中要塞', getSkillLevel(defender?.skills, '空中要塞'), 8.5);
      addDef('クロス対応', getSkillLevel(defGK?.skills, 'クロス対応'), 9.0);
    } else {
      addDef('空中要塞', getSkillLevel(defender?.skills, '空中要塞'), 2.0);
      addDef('クロス対応', getSkillLevel(defGK?.skills, 'クロス対応'), 1.8);
    }
    if (pattern === 'counter' || shotQuality > 0.12) {
      addDef('1v1接近戦', getSkillLevel(defGK?.skills, '1v1接近戦'), 8.0);
    } else {
      addDef('1v1接近戦', getSkillLevel(defGK?.skills, '1v1接近戦'), 2.0);
    }
    if (pattern === 'longshot' || pattern === 'fk') {
      addDef('守護神', getSkillLevel(defGK?.skills, '守護神'), 8.5);
    } else {
      addDef('守護神', getSkillLevel(defGK?.skills, '守護神'), 5.0);
    }
    addDef('予測', getSkillLevel(defender?.skills, '予測'), 4.5);
    addDef('ブルーザー', getSkillLevel(defender?.skills, 'ブルーザー'), 4.2);
    addDef('パスカット', getSkillLevel(defender?.skills, 'パスカット'), 4.2);

    const goalProb = Math.min(
      0.65,
      shotQuality * Math.exp(MATCH_PARAMS.gkSlope * (atkR.att + skillBonus + homeAdv * 0.4 - defR.gk))
    );
    const isGoal = Math.random() < goalProb;
    const isOnTarget = isGoal || Math.random() < 0.42;
    const isWoodwork = !isGoal && !isOnTarget && Math.random() < 0.18;

    const hlPat: HighlightPattern =
      pattern === 'cross'
        ? 'wing_cross'
        : pattern === 'combo'
        ? 'center_combo'
        : pattern;

    if (pattern === 'corner') {
      if (isHome) M.hCorners = (M.hCorners ?? 0) + 1;
      else M.aCorners = (M.aCorners ?? 0) + 1;
      isCornerSetup = true;
      phase = 'setpiece';
    } else if (pattern === 'fk') {
      phase = 'setpiece';
    } else if (pattern === 'counter') {
      phase = 'counter';
    } else if (pattern === 'cross') {
      phase = 'wing';
    } else {
      phase = 'chance';
    }

    if (isHome) {
      M.hShots++;
      M.hXg += xg;
      if (isOnTarget) M.hOnTarget++;
    } else {
      M.aShots++;
      M.aXg += xg;
      if (isOnTarget) M.aOnTarget++;
    }
    shooter.shots++;
    nextMom += isHome ? 16 : -16;

    const shotStartX =
      pattern === 'longshot'
        ? isHome ? 74 + Math.random() * 6 : 26 - Math.random() * 6
        : isHome ? 86 + Math.random() * 7 : 14 - Math.random() * 7;
    const shotStartY = 34 + Math.random() * 32;
    const targetGoalY = isGoal
      ? 43 + Math.random() * 14
      : isWoodwork
      ? Math.random() < 0.5 ? 41.5 : 58.5
      : isOnTarget
      ? 44 + Math.random() * 12
      : Math.random() < 0.5 ? 31 + Math.random() * 6 : 63 + Math.random() * 6;
    gkDiveY = clamp(targetGoalY, 41, 59);

    const pBuild = atkCoords[builderIdx] || { x: 50 - dir * 16, y: 50 };
    const pAst = atkCoords[assisterIdx] || { x: 50 + dir * 10, y: 50 };
    if (pattern === 'corner') {
      const cX = isHome ? 97 : 3;
      seq.push({ x: cX, y: cornerY, kind: 'pass', side: atkSide, playerIdx: assisterIdx, playerName: assister.name });
      seq.push({ x: shotStartX, y: shotStartY, loft: 16, kind: 'cross', side: atkSide, playerIdx: shooterIdx, playerName: shooter.name });
    } else if (pattern === 'fk') {
      const fkX = isHome ? 74 : 26;
      const fkY = 30 + Math.random() * 40;
      seq.push({ x: fkX, y: fkY, kind: 'pass', side: atkSide, playerIdx: shooterIdx, playerName: shooter.name });
    } else if (pattern === 'cross') {
      const wingY = wingSign < 0 ? 11 : 89;
      seq.push({ x: pBuild.x, y: pBuild.y, kind: 'pass', side: atkSide, playerIdx: builderIdx, playerName: builder.name });
      seq.push({ x: isHome ? 78 : 22, y: wingY, kind: 'dribble', side: atkSide, playerIdx: assisterIdx, playerName: assister.name });
      seq.push({ x: isHome ? 89 : 11, y: wingY, kind: 'cross', side: atkSide, playerIdx: assisterIdx, playerName: assister.name });
      seq.push({ x: shotStartX, y: shotStartY, loft: 14, kind: 'cross', side: atkSide, playerIdx: shooterIdx, playerName: shooter.name });
    } else if (pattern === 'counter') {
      const startX = isHome ? 32 : 68;
      seq.push({ x: startX, y: 42 + Math.random() * 16, kind: 'pass', side: atkSide, playerIdx: builderIdx, playerName: builder.name });
      seq.push({ x: isHome ? 64 : 36, y: 36 + Math.random() * 28, loft: 10, kind: 'pass', side: atkSide, playerIdx: assisterIdx, playerName: assister.name });
      seq.push({ x: shotStartX, y: shotStartY, kind: 'dribble', side: atkSide, playerIdx: shooterIdx, playerName: shooter.name });
    } else {
      seq.push({ x: pBuild.x, y: pBuild.y, kind: 'pass', side: atkSide, playerIdx: builderIdx, playerName: builder.name });
      seq.push({ x: pAst.x, y: pAst.y, kind: 'pass', side: atkSide, playerIdx: assisterIdx, playerName: assister.name });
      seq.push({ x: shotStartX, y: shotStartY, kind: 'pass', side: atkSide, playerIdx: shooterIdx, playerName: shooter.name });
    }

    focusAtkIdx = shooterIdx;

    if (isGoal) {
      phase = 'goal';
      if (isHome) M.hGoals++;
      else M.aGoals++;
      shooter.goals++;
      shooter.rating = Math.min(9.9, shooter.rating + 1.15);
      const hasAssist = assister.playerId !== shooter.playerId && pattern !== 'fk';
      if (hasAssist) {
        assister.assists++;
        assister.rating = Math.min(9.5, assister.rating + 0.55);
      }
      defGK.rating = Math.max(4.5, defGK.rating - 0.35);
      nextMom += isHome ? 28 : -28;
      M.goalFlashUntil = nowMs + 1450;
      M.goalNetSide = defSide;

      seq.push({
        x: isHome ? 100.5 : -0.5,
        y: targetGoalY,
        loft: pattern === 'longshot' || pattern === 'fk' ? 9 : 4,
        kind: 'shot',
        side: atkSide,
        playerIdx: shooterIdx,
        playerName: shooter.name,
      });
      eventBallX = isHome ? 99 : 1;
      eventBallY = targetGoalY;

      const isLateDrama = M.minute >= 85 && Math.abs(M.hGoals - M.aGoals) <= 1;
      const dramaPrefix = M.minute > 90
        ? '劇的アディショナルタイム弾!! '
        : isLateDrama
        ? '土壇場の決勝級ゴール!! '
        : '';
      const goldTag = goldAtkTag ? `【${goldAtkTag}】` : '';
      const goalText =
        pattern === 'corner'
          ? `${dramaPrefix}${goldTag}GOAL!! [${atkName}] ${assister.name}のコーナーキックに${shooter.name}が頭で叩き込んだ！`
          : pattern === 'fk'
          ? `${dramaPrefix}${goldTag}GOAL!! [${atkName}] ${shooter.name}の直接フリーキックが鮮やかにネットへ突き刺さる！`
          : pattern === 'cross'
          ? `${dramaPrefix}${goldTag}GOAL!! [${atkName}] ${assister.name}のピンポイントクロスに${shooter.name}が合わせてゴール！`
          : pattern === 'counter'
          ? `${dramaPrefix}${goldTag}GOAL!! [${atkName}] 電光石火のカウンター！${assister.name}のスルーパスから${shooter.name}が冷静に流し込んだ！`
          : pattern === 'longshot'
          ? `${dramaPrefix}${goldTag}GOAL!! [${atkName}] ${shooter.name}がエリア外から豪快なミドルシュートを突き刺した！`
          : `${dramaPrefix}${goldTag}GOAL!! [${atkName}] 華麗なパスワーク！${assister.name}のラストパスから${shooter.name}が決めた！`;

      pushLog(M, 'goal', goalText, atkSide);
      const gBanner = {
        text: `GOAL!! ${shooter.name}`,
        sub: goldAtkTag
          ? `${goldAtkTag} 発動｜${hasAssist ? `${atkName}（A：${assister.name}）` : atkName}`
          : hasAssist
          ? `${atkName}（アシスト：${assister.name}）`
          : atkName,
        tone: 'goal' as const,
        color: atkColor,
      };
      if (nowMs > 0) {
        activeBanner = { ...gBanner, untilMs: nowMs + 1500 };
        triggerHighlight(hlPat, 'goal', targetGoalY, goalText, gBanner);
      }
    } else if (isOnTarget) {
      defGK.saves++;
      defGK.rating = Math.min(9.6, defGK.rating + 0.34);
      shooter.rating = Math.min(9.2, shooter.rating + 0.12);
      const gkX = isHome ? 95.5 : 4.5;
      const reboundX = isHome ? 84 : 16;
      const reboundY = targetGoalY < 50 ? 22 : 78;
      seq.push({ x: gkX, y: targetGoalY, loft: 5, kind: 'shot', side: atkSide, playerIdx: shooterIdx, playerName: shooter.name });
      seq.push({ x: reboundX, y: reboundY, loft: 8, kind: 'save', side: defSide, playerIdx: 0, playerName: defGK.name });
      eventBallX = reboundX;
      eventBallY = reboundY;

      if (xg >= 0.09 || pattern === 'counter' || pattern === 'fk' || pattern === 'corner') {
        const gDefPrefix = goldDefTag ? `【${goldDefTag}】` : '';
        const saveText =
          pattern === 'fk'
            ? `${gDefPrefix}スーパーセーブ！${shooter.name}の直接FKをGK ${defGK.name}が指先で弾き出す！`
            : pattern === 'counter'
            ? `${gDefPrefix}1対1を阻止！抜け出した${shooter.name}のシュートをGK ${defGK.name}が身体を張って防ぐ！`
            : `${gDefPrefix}ビッグセーブ！${shooter.name}の強烈なシュートをGK ${defGK.name}が横っ飛びでセーブ！`;
        pushLog(M, 'save', saveText, defSide);
        const sBanner = {
          text: `BIG SAVE! ${defGK.name}`,
          sub: goldDefTag ? `${goldDefTag} 発動｜${shooter.name}の決定機を阻止` : `${shooter.name}の決定機を阻止`,
          tone: 'save' as const,
          color: defSide === 'home' ? M.homeColor : M.awayColor,
        };
        if (nowMs > 0) {
          activeBanner = { ...sBanner, untilMs: nowMs + 1150 };
          triggerHighlight(hlPat, 'save', targetGoalY, saveText, sBanner);
        }
      } else {
        M.headline = `${shooter.name}のシュートはGK ${defGK.name}が確実にキャッチ。`;
      }
    } else if (isWoodwork) {
      const postX = isHome ? 98.5 : 1.5;
      const bounceX = isHome ? 82 : 18;
      const bounceY = targetGoalY < 50 ? 26 : 74;
      seq.push({ x: postX, y: targetGoalY, loft: 6, kind: 'shot', side: atkSide, playerIdx: shooterIdx, playerName: shooter.name });
      seq.push({ x: bounceX, y: bounceY, loft: 9, kind: 'woodwork', side: defSide, playerIdx: defenderIdx, playerName: defender.name });
      eventBallX = bounceX;
      eventBallY = bounceY;
      shooter.rating = Math.min(9.0, shooter.rating + 0.1);
      const postText = `ポスト直撃!! ${shooter.name}の渾身のシュートは惜しくも枠に嫌われた！`;
      pushLog(M, 'woodwork', postText, atkSide);
      const pBanner = {
        text: `POST!! 惜しい！`,
        sub: `${shooter.name}のシュートが枠を直撃`,
        tone: 'post' as const,
        color: atkColor,
      };
      if (nowMs > 0) {
        activeBanner = { ...pBanner, untilMs: nowMs + 1150 };
        triggerHighlight(hlPat, 'woodwork', targetGoalY, postText, pBanner);
      }
    } else {
      seq.push({ x: goalX, y: targetGoalY, loft: 7, kind: 'shot', side: atkSide, playerIdx: shooterIdx, playerName: shooter.name });
      eventBallX = isHome ? 96 : 4;
      eventBallY = targetGoalY;
      if (xg >= 0.13) {
        const missText =
          Math.random() < 0.45
            ? `決死のブロック！${shooter.name}のシュートコースに${defender.name}がスライディングで立ちはだかる！`
            : `惜しい！${shooter.name}の決定的なシュートはわずかに枠の外へ逸れた。`;
        pushLog(M, 'miss', missText, atkSide);
        triggerHighlight(hlPat, 'miss', targetGoalY, missText, null);
      } else {
        M.headline = `${atkName}の${shooter.name}が狙うもシュートは枠を捉えきれず。`;
      }
    }

    M.ball.trail = seq.map((s) => ({ x: s.x, y: s.y }));
  } else {
    // 非シュート分の攻防シーケンス（ドリブル対決ハイライト・タックル・警告・ビルドアップ）
    const p1 = atkCoords[builderIdx] || { x: 50 - dir * 18, y: 50 };
    const p2 = atkCoords[assisterIdx] || { x: 50, y: 50 };
    const evRoll = Math.random();

    if (evRoll < 0.14) {
      phase = 'midfield';
      if (defSide === 'home') M.hTackles = (M.hTackles ?? 0) + 1;
      else M.aTackles = (M.aTackles ?? 0) + 1;
      defender.rating = Math.min(8.9, defender.rating + 0.12);
      nextMom += defSide === 'home' ? 10 : -10;
      const tX = clamp(p2.x + dir * 10, 18, 82);
      const tY = clamp(p2.y + (Math.random() - 0.5) * 14, 14, 86);
      seq.push({ x: p1.x, y: p1.y, kind: 'pass', side: atkSide, playerIdx: builderIdx, playerName: builder.name });
      seq.push({ x: tX, y: tY, kind: 'dribble', side: defSide, playerIdx: defenderIdx, playerName: defender.name });
      eventBallX = tX;
      eventBallY = tY;
      focusAtkIdx = defenderIdx;
      M.possSide = defSide;
      if (Math.random() < 0.45) {
        const tText = `ナイスカット！${defName}の${defender.name}が鋭い読みで${assister.name}のドリブルを止め切る！`;
        pushLog(M, 'tackle', tText, defSide);
        if (evRoll < 0.032) {
          triggerHighlight('dribble_duel', 'tackle', 50, tText, null);
        }
      } else {
        M.headline = `${defName}の${defender.name}が中盤で鋭くインターセプト。`;
      }
    } else if (evRoll < 0.165 && !defender.yellowCard && M.minute >= 12) {
      defender.yellowCard = true;
      defender.rating = Math.max(5.0, defender.rating - 0.25);
      if (defSide === 'home') M.hYellows = (M.hYellows ?? 0) + 1;
      else M.aYellows = (M.aYellows ?? 0) + 1;
      const fX = clamp(p2.x + dir * 8, 22, 78);
      const fY = clamp(p2.y, 16, 84);
      seq.push({ x: p1.x, y: p1.y, kind: 'pass', side: atkSide, playerIdx: builderIdx, playerName: builder.name });
      seq.push({ x: fX, y: fY, kind: 'dribble', side: atkSide, playerIdx: assisterIdx, playerName: assister.name });
      eventBallX = fX;
      eventBallY = fY;
      pushLog(
        M,
        'card',
        `警告：${defName}の${defender.name}が${assister.name}の突破をファウルで止めイエローカード。`,
        defSide
      );
      if (nowMs > 0) {
        activeBanner = {
          text: `YELLOW CARD`,
          sub: `${defName} ${defender.name}`,
          tone: 'card',
          color: '#eab308',
          untilMs: nowMs + 1100,
        };
      }
    } else if (evRoll < 0.34) {
      phase = 'wing';
      const wY = wingSign < 0 ? 13 : 87;
      const wX1 = isHome ? 54 + Math.random() * 14 : 46 - Math.random() * 14;
      const wX2 = isHome ? Math.min(86, wX1 + 16) : Math.max(14, wX1 - 16);
      seq.push({ x: p1.x, y: p1.y, kind: 'pass', side: atkSide, playerIdx: builderIdx, playerName: builder.name });
      seq.push({ x: wX1, y: wY, kind: 'pass', side: atkSide, playerIdx: assisterIdx, playerName: assister.name });
      seq.push({ x: wX2, y: wY + (wY < 50 ? 6 : -6), kind: 'dribble', side: atkSide, playerIdx: assisterIdx, playerName: assister.name });
      eventBallX = wX2;
      eventBallY = wY;
      assister.rating = Math.min(8.6, assister.rating + 0.06);
      if (Math.random() < 0.25) {
        const dText = `${atkName}の${assister.name}がサイドを鋭いドリブルで切り裂き相手DFを押し下げる！`;
        pushLog(M, 'play', dText, atkSide);
        if (evRoll < 0.19) {
          triggerHighlight('dribble_duel', 'dribble', 50, dText, null);
        }
      } else {
        M.headline = `${atkName}がサイドから攻撃を展開、${assister.name}が仕掛ける。`;
      }
    } else {
      phase = Math.random() < 0.35 ? 'buildup' : 'midfield';
      const p3 = atkCoords[shooterIdx] || { x: eventBallX, y: eventBallY };
      seq.push({ x: p1.x, y: p1.y, kind: 'pass', side: atkSide, playerIdx: builderIdx, playerName: builder.name });
      seq.push({ x: p2.x, y: p2.y, kind: 'pass', side: atkSide, playerIdx: assisterIdx, playerName: assister.name });
      seq.push({
        x: clamp((p2.x + p3.x) / 2 + dir * 6, 16, 84),
        y: clamp((p2.y + p3.y) / 2 + (Math.random() - 0.5) * 14, 14, 86),
        kind: 'pass',
        side: atkSide,
        playerIdx: shooterIdx,
        playerName: shooter.name,
      });
      eventBallX = seq[seq.length - 1].x;
      eventBallY = seq[seq.length - 1].y;
      if (Math.random() < 0.1) {
        assister.rating = Math.min(8.5, assister.rating + 0.06);
        pushLog(M, 'play', `${atkName}の${assister.name}が中盤でテンポを作り、${shooter.name}へ縦パスを差し込む。`, atkSide);
      } else {
        M.headline = `${atkName}がボールを保持し、${builder.name}から${assister.name}へ繋いで好機を窺う。`;
      }
    }

    M.ball.trail = seq.map((s) => ({ x: s.x, y: s.y }));
  }

  M.momentum = clamp(Math.round(nextMom), -100, 100);
  M.phase = phase;
  M.playSeq = seq;
  M.lastBanner = activeBanner;
  const lastStep = seq[seq.length - 1];
  M.carrierIdx = lastStep?.playerIdx ?? focusAtkIdx;
  M.carrierName = lastStep?.playerName ?? atkXI[focusAtkIdx]?.name ?? '';

  // 2D座標ターゲット更新（攻撃の押し上げ・飛び出し・守備の寄せ・CK集結をリアルに反映）
  M.ball.tx = eventBallX;
  M.ball.ty = eventBallY;

  const updateTeamTargets = (
    coords: Coord2D[],
    xi: MatchPlayerState[],
    tac: Tactics,
    ment: LiveMentality,
    isHomeSide: boolean
  ) => {
    const base = FORMATION_COORDS[tac.formation];
    const mentShift = ment === 'attacking' ? 7 : ment === 'defensive' ? -7 : 0;
    const lineShift = (tac.line === 'high' ? 8 : tac.line === 'low' ? -8 : 0) + mentShift;
    const widthScale = tac.route === 'wings' ? 1.12 : tac.route === 'center' ? 0.86 : 1.0;
    const teamIsAtk = (isHomeSide && M.possSide === 'home') || (!isHomeSide && M.possSide === 'away');
    const sideDir = isHomeSide ? 1 : -1;

    // 守備側でボールに一番近いフィールド選手2名を見つけてプレスさせる
    let pressIdx1 = -1;
    let pressIdx2 = -1;
    if (!teamIsAtk) {
      const dists = coords
        .map((c, idx) => ({ idx, d: Math.hypot(c.x - M.ball.tx, c.y - M.ball.ty) }))
        .filter((o) => o.idx > 0)
        .sort((a, b) => a.d - b.d);
      pressIdx1 = dists[0]?.idx ?? -1;
      pressIdx2 = dists[1]?.idx ?? -1;
    }

    for (let i = 0; i < 11; i++) {
      let bx0 = isHomeSide ? base[i][0] : 100 - base[i][0];
      let by0 = isHomeSide ? base[i][1] : 100 - base[i][1];

      if (i === 0) {
        // GK：シュート時はダイブ位置へ
        bx0 = isHomeSide
          ? clamp(5 + (M.ball.tx - 50) * 0.08, 3, 13)
          : clamp(95 + (M.ball.tx - 50) * 0.08, 87, 97);
        if (!teamIsAtk && gkDiveY !== null) {
          by0 = gkDiveY;
        } else {
          by0 = clamp(50 + (M.ball.ty - 50) * 0.22, 37, 63);
        }
      } else if (isCornerSetup) {
        // コーナーキック時のPA内集結
        const slot = xi[i]?.slotPos;
        if (teamIsAtk) {
          if (i === assisterIdx) {
            bx0 = isHomeSide ? 97 : 3;
            by0 = cornerY;
          } else if (slot === 'CF' || slot === 'CB' || slot === 'WG' || slot === 'OMF') {
            bx0 = boxX + (Math.random() - 0.5) * 6;
            by0 = 36 + Math.random() * 28;
          } else {
            bx0 = isHomeSide ? 68 : 32;
            by0 = 30 + (i % 4) * 14;
          }
        } else {
          if (slot === 'CF') {
            bx0 = isHomeSide ? 36 : 64;
            by0 = 48;
          } else {
            bx0 = (isHomeSide ? 11 : 89) + (Math.random() - 0.5) * 7;
            by0 = 34 + Math.random() * 32;
          }
        }
      } else {
        const atkPush = teamIsAtk ? sideDir * 6 : -sideDir * 4;
        bx0 += sideDir * lineShift + atkPush + (M.ball.tx - 50) * 0.36;
        by0 = 50 + (by0 - 50) * widthScale + (M.ball.ty - 50) * 0.28;

        // ボール保持者やフィニッシャーはボール位置へ連動
        if (teamIsAtk && i === M.carrierIdx) {
          bx0 = M.ball.tx - sideDir * 1.5;
          by0 = M.ball.ty;
        } else if (teamIsAtk && (xi[i]?.slotPos === 'CF' || xi[i]?.slotPos === 'WG')) {
          bx0 += sideDir * (phase === 'counter' ? 10 : 5);
        } else if (!teamIsAtk && i === pressIdx1) {
          bx0 = bx0 + (M.ball.tx - bx0) * 0.62;
          by0 = by0 + (M.ball.ty - by0) * 0.62;
        } else if (!teamIsAtk && i === pressIdx2) {
          bx0 = bx0 + (M.ball.tx - bx0) * 0.34;
          by0 = by0 + (M.ball.ty - by0) * 0.34;
        }

        bx0 += (Math.random() - 0.5) * 3.5;
        by0 += (Math.random() - 0.5) * 3.5;
      }

      coords[i].tx = clamp(bx0, 4, 96);
      coords[i].ty = clamp(by0, 6, 94);
    }
  };

  updateTeamTargets(M.hCoords, M.hXI, M.hTac, hMent, true);
  updateTeamTargets(M.aCoords, M.aXI, M.aTac, aMent, false);

  if (M.minute >= endMinute) {
    if (M.isKnockout && M.hGoals === M.aGoals && !M.extraTime) {
      M.extraTime = true;
      M.minute = 90;
      M.hSubsLeft += 1;
      M.aSubsLeft += 1;
      pushLog(
        M,
        'info',
        `90分終了で同点（${M.hGoals}-${M.aGoals}）！前後半15分の延長戦へ突入します（交代枠+1）。`
      );
      return;
    }

    if (M.isKnockout && M.hGoals === M.aGoals && M.extraTime) {
      resolvePenaltyShootout(M);
      M.finished = true;
      return;
    }

    M.finished = true;
    if (M.hGoals > M.aGoals) M.winnerClubId = M.homeClubId;
    else if (M.aGoals > M.hGoals) M.winnerClubId = M.awayClubId;
    pushLog(
      M,
      'ft',
      `${M.extraTime ? '延長戦終了' : '試合終了'}のホイッスル！ ${M.homeName} ${M.hGoals} - ${M.aGoals} ${M.awayName}`
    );
  }
}

function getPenaltyTakers(xi: MatchPlayerState[]): MatchPlayerState[] {
  const score = (p: MatchPlayerState) => {
    const base =
      p.attributes.setPiece * 0.45 +
      p.attributes.finishing * 0.35 +
      p.attributes.composure * 0.20;
    const sk =
      getSkillPower(p.skills, 'セッター') * 2.5 +
      getSkillPower(p.skills, '高精度') * 2.2 +
      getSkillPower(p.skills, 'ゲームチェンジャー') * 2.5;
    return base + sk - (p.slotPos === 'GK' ? 18 : 0);
  };
  return [...xi].sort((a, b) => score(b) - score(a));
}

function getPenaltyKeeperRating(xi: MatchPlayerState[]): number {
  const gk = xi[0];
  if (!gk) return 60;
  return (
    gk.attributes.gkSaving * 0.6 +
    gk.attributes.composure * 0.4 +
    getSkillPower(gk.skills, '守護神') * 2.8 +
    getSkillPower(gk.skills, '1v1接近戦') * 2.2
  );
}

function resolvePenaltyShootout(M: LiveMatchState): void {
  const hTakers = getPenaltyTakers(M.hXI);
  const aTakers = getPenaltyTakers(M.aXI);
  const hKeeper = getPenaltyKeeperRating(M.hXI);
  const aKeeper = getPenaltyKeeperRating(M.aXI);

  const kickProb = (taker: MatchPlayerState, oppKeeper: number) => {
    const atk =
      taker.attributes.setPiece * 0.4 +
      taker.attributes.finishing * 0.35 +
      taker.attributes.composure * 0.25 +
      getSkillPower(taker.skills, 'セッター') * 1.8 +
      getSkillPower(taker.skills, '高精度') * 1.5 +
      getSkillPower(taker.skills, 'ゲームチェンジャー') * 1.8;
    return clamp(0.77 + (atk - oppKeeper) * 0.004, 0.62, 0.90);
  };

  let homeScore = 0;
  let awayScore = 0;
  const kicks: PenaltyKickRecord[] = [];

  for (let round = 1; round <= 20; round++) {
    const hTaker = hTakers[(round - 1) % hTakers.length];
    const hScored = Math.random() < kickProb(hTaker, aKeeper);
    if (hScored) homeScore++;
    kicks.push({ side: 'home', takerName: hTaker.name, scored: hScored, round });

    // 先攻5本目以内の早期決着判定（後攻が残り全部決めても届かない場合）
    if (round <= 5) {
      const aLeftBefore = 5 - (round - 1);
      const hLeftAfter = 5 - round;
      if (homeScore > awayScore + aLeftBefore) break;
      if (awayScore > homeScore + hLeftAfter) break;
    }

    const aTaker = aTakers[(round - 1) % aTakers.length];
    const aScored = Math.random() < kickProb(aTaker, hKeeper);
    if (aScored) awayScore++;
    kicks.push({ side: 'away', takerName: aTaker.name, scored: aScored, round });

    if (round <= 5) {
      const left = 5 - round;
      if (homeScore > awayScore + left || awayScore > homeScore + left) break;
    } else if (homeScore !== awayScore) {
      break;
    }
  }

  // 万一20巡同点時の最終強制決着
  if (homeScore === awayScore) {
    if (Math.random() < 0.5) {
      homeScore++;
      kicks.push({ side: 'home', takerName: hTakers[0].name, scored: true, round: 21 });
    } else {
      awayScore++;
      kicks.push({ side: 'away', takerName: aTakers[0].name, scored: true, round: 21 });
    }
  }

  M.penalties = { homeScore, awayScore, kicks };
  M.winnerClubId = homeScore > awayScore ? M.homeClubId : M.awayClubId;
  const winName = homeScore > awayScore ? M.homeName : M.awayName;
  pushLog(
    M,
    'pk',
    `PK戦決着！ ${M.homeName} ${homeScore} - ${awayScore} ${M.awayName}（勝者：${winName}）`
  );
  pushLog(
    M,
    'ft',
    `試合終了：${M.homeName} ${M.hGoals}-${M.aGoals} ${M.awayName}（PK ${homeScore}-${awayScore}）`
  );
}

/** 試合を最後まで一括シミュレート（CPU対戦・スキップ用） */
export function simulateFixtureFast(
  fixture: Fixture,
  clubs: Record<string, Club>,
  players: Record<string, Player>
): LiveMatchState {
  const match = createLiveMatch(fixture, clubs, players);
  while (!match.finished) {
    stepMatchMinute(match, { userSide: null, nowMs: 0 });
  }
  return match;
}
