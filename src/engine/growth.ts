// 選手成長・衰退・覚醒・コンバート・メンタリング・負傷・引退エンジン
import {
  ATTR_KEYS,
  DECLINE_MULT,
  INDIVIDUAL_FOCUS_LIST,
  POSITION_OVR_WEIGHTS,
  TEAM_TRAINING_LABELS,
} from './constants';
import {
  assignUniqueSquadNumber,
  calcOVR,
  clamp,
  estimateWageEurM,
  generatePlayer,
  nextId,
  pick,
  randGauss,
} from './generator';
import {
  applyInheritedSkill,
  baseSkillName,
  countPlusSkills,
  getInheritableSkillOptions,
  getMentoringInheritRate,
  getSkillDef,
  isPlusSkill,
  normalizeSkills,
  SKILL_DEFS,
  toPlusSkill,
} from './skills';
import type {
  AptitudeRank,
  AttributeKey,
  Club,
  MatchPlayerState,
  NewsItem,
  Player,
  Position,
  Region,
} from './types';

function getDeclineStartAge(p: Player): number {
  const gkOff = p.mainPosition === 'GK' ? 3 : 0;
  const base: Record<Player['growthType'], number> = {
    early: 26,
    standard: 30,
    late: 34,
    persistent: 33,
    genius: 31,
  };
  return base[p.growthType] + gkOff;
}

function getGrowthAgeFactor(p: Player): number {
  const age = p.age;
  switch (p.growthType) {
    case 'early':
      return age <= 21 ? 1.6 : 0.45;
    case 'standard':
      return age <= 24 ? 1.2 : 0.42;
    case 'late':
      return age <= 22 ? 0.6 : age <= 27 ? 1.55 : 0.48;
    case 'persistent':
      return age <= 25 ? 1.05 : 0.45;
    case 'genius':
      return age <= 22 ? 1.8 : 0.50;
  }
}

function upgradeAptitude(rank?: AptitudeRank): AptitudeRank {
  if (!rank) return 'C';
  if (rank === 'C') return 'B';
  if (rank === 'B') return 'A';
  return 'S';
}

/** 1週間（1節）のトレーニング・成長・衰退・コンバート・メンタリングを適用 */
export function processWeeklyPlayerDevelopment(opts: {
  player: Player;
  club: Club;
  playedMinutes: number;
  matchRating?: number;
  season: number;
  round: number;
  isPlayerClub: boolean;
  newsOut: NewsItem[];
}): void {
  const { player: p, club, playedMinutes, matchRating, season, round, isPlayerClub, newsOut } = opts;

  // 負傷回復
  if (p.injuryWeeks > 0) {
    p.injuryWeeks = Math.max(0, p.injuryWeeks - 1);
    p.fatigue = Math.max(0, p.fatigue - 20);
    if (p.injuryWeeks === 0 && isPlayerClub) {
      newsOut.push({
        id: nextId('news'),
        season,
        round,
        category: 'injury',
        title: `${p.name} が負傷から復帰`,
        detail: `全体練習に合流しました。次節から起用可能です。`,
      });
    }
    return;
  }

  // 疲労と適応度・調子の更新
  const trainCfg = TEAM_TRAINING_LABELS[club.weeklyTraining];
  const ironRecovery = p.skills.includes('鉄人') ? 1.2 : 1.0;
  const baseRest = club.weeklyTraining === 'rest' ? 24 : 11;
  const matchFatigue = playedMinutes > 0 ? Math.round((playedMinutes / 90) * 18) : 0;
  p.fatigue = clamp(
    Math.round(p.fatigue + trainCfg.fatigueDelta + matchFatigue - baseRest * ironRecovery),
    0,
    100
  );

  // 連携・適応度上昇（チームプレイヤーは順応が早い）
  if (p.chemistry < 100) {
    const tpBonus = p.skills.includes('チームプレイヤー') ? 2 : 0;
    p.chemistry = Math.min(100, p.chemistry + (playedMinutes > 0 ? 3 : 1) + (club.weeklyTraining === 'tactics' ? 2 : 0) + tpBonus);
  }

  // 調子のランダム揺らぎ（メンタルが高いほど安定）
  if (Math.random() < 0.35) {
    const delta = Math.random() < 0.5 ? 1 : -1;
    p.form = clamp(p.form + delta, -2, 2) as -2 | -1 | 0 | 1 | 2;
  }

  // コンバート進行
  if (p.convertTarget && p.convertTarget !== p.mainPosition) {
    const curRank = p.positionAptitude[p.convertTarget];
    if (curRank !== 'S') {
      p.convertProgress += playedMinutes >= 30 ? 12 : 5;
      if (p.convertProgress >= 100) {
        p.convertProgress -= 100;
        const nextRank = upgradeAptitude(curRank);
        p.positionAptitude[p.convertTarget] = nextRank;
        if (isPlayerClub) {
          newsOut.push({
            id: nextId('news'),
            season,
            round,
            category: 'growth',
            title: `${p.name} のコンバートが進展`,
            detail: `${p.convertTarget} 適性がランク ${nextRank} へ上昇しました。`,
          });
        }
        if (nextRank === 'S') p.convertTarget = undefined;
      }
    }
  }

  // 覚醒モードの残り週減少
  if (p.awakenedWeeksLeft > 0) p.awakenedWeeksLeft--;

  // 覚醒判定（24歳以下、晩成27歳以下、直近3試合平均7.5以上）
  if (!p.awakened && playedMinutes >= 45 && matchRating !== undefined) {
    p.recentRatings = [...p.recentRatings.slice(-2), matchRating];
    const maxAge = p.growthType === 'late' ? 27 : 24;
    if (p.age <= maxAge && p.recentRatings.length === 3) {
      const avg3 = p.recentRatings.reduce((a, b) => a + b, 0) / 3;
      if (avg3 >= 7.45 && Math.random() < (isPlayerClub ? 0.14 : 0.05)) {
        p.awakened = true;
        p.awakenedWeeksLeft = 12;
        const boost = isPlayerClub
          ? 4 + Math.floor(Math.random() * 5)
          : 2 + Math.floor(Math.random() * 4);
        p.potentialAbility = Math.min(95, p.potentialAbility + boost);
        // 覚醒時、所持している通常プレイスタイルがごく稀にレア(金)へ自力進化
        let evolvedPlus = '';
        const silverCands = normalizeSkills(p.skills).filter((s) => !isPlusSkill(s) && getSkillDef(s)?.hasPlus);
        if (silverCands.length > 0 && Math.random() < 0.18) {
          const target = pick(silverCands);
          const plusName = toPlusSkill(target);
          p.skills = normalizeSkills([...p.skills.filter((s) => baseSkillName(s) !== target), plusName]);
          evolvedPlus = plusName;
        }
        if (isPlayerClub) {
          newsOut.push({
            id: nextId('news'),
            season,
            round,
            category: 'growth',
            title: evolvedPlus ? `${p.name} がブレイク覚醒＆「${evolvedPlus}」開眼！` : `${p.name} がブレイク覚醒！`,
            detail: evolvedPlus
              ? `連続好パフォーマンスにより殻を破り、レアスキル「${evolvedPlus}」を会得！飛躍的な成長期に入ります。`
              : `連続好パフォーマンスにより殻を破りました！潜在能力の壁を超え、飛躍的な成長期に入ります。`,
          });
        }
      }
    }
  }

  const decStart = getDeclineStartAge(p);
  const facMul = [1.0, 1.0, 1.12, 1.25, 1.38, 1.50][clamp(club.facilities.trainingLv, 1, 5)];
  const profMul = 0.80 + p.professionalism * 0.04;
  const weights = POSITION_OVR_WEIGHTS[p.mainPosition];

  if (p.age < decStart) {
    // 成長フェーズ
    const gAge = getGrowthAgeFactor(p);
    const gap = p.potentialAbility - p.ovr;
    const paMul = gap >= 12 ? 1.30 : gap >= 5 ? 0.90 : gap >= 1 ? 0.45 : gap > -0.2 ? 0.03 : 0;
    let actMul = playedMinutes >= 60 ? 1.85 : playedMinutes > 0 ? 1.25 : 0.70;
    if (playedMinutes === 0 && p.ovr >= p.potentialAbility * 0.78) actMul = 0.25;
    const ratingMul =
      matchRating === undefined ? 1.0 : matchRating >= 8.0 ? 1.45 : matchRating >= 7.0 ? 1.20 : matchRating >= 6.0 ? 1.0 : 0.82;
    const fatiguePen = p.fatigue > 78 ? 0.50 : 1.0;
    const restPen = club.weeklyTraining === 'rest' ? 0.45 : 1.0;
    const awakeMul = p.awakenedWeeksLeft > 0 ? 1.80 : 1.0;

    // 1シーズン22節なので週あたりの重みを約1.4倍（40週相当の成長テンポに整合）
    const totalPt = 24.0 * gAge * paMul * actMul * ratingMul * facMul * profMul * fatiguePen * restPen * awakeMul;

    const focusKeys = INDIVIDUAL_FOCUS_LIST[p.trainingFocus]?.keys || [];
    const teamKeys = trainCfg.keys;

    // 50%ポジション基本 / 35%個別育成 / 15%チーム練習
    for (const [k, w] of Object.entries(weights)) {
      const ak = k as AttributeKey;
      p.attributeExp[ak] += totalPt * 0.50 * (w || 0) * 3.5;
    }
    if (focusKeys.length > 0) {
      for (const ak of focusKeys) {
        p.attributeExp[ak] += (totalPt * 0.35) / focusKeys.length * 2.2;
      }
    } else {
      for (const [k, w] of Object.entries(weights)) {
        const ak = k as AttributeKey;
        p.attributeExp[ak] += totalPt * 0.35 * (w || 0) * 3.5;
      }
    }
    for (const ak of teamKeys) {
      if (ak.startsWith('gk') && p.mainPosition !== 'GK') continue;
      p.attributeExp[ak] += (totalPt * 0.15) / teamKeys.length * 2.0;
    }

    for (const k of ATTR_KEYS) {
      while (p.attributeExp[k] >= 100) {
        p.attributeExp[k] -= 100;
        p.attributes[k] = Math.min(99, p.attributes[k] + 1);
      }
      p.attributeExp[k] = Math.round(p.attributeExp[k] * 10) / 10;
    }
  } else {
    // 衰退フェーズ（カテゴリ別衰え倍率）
    const overYrs = p.age - decStart + 1;
    const typeDec = p.growthType === 'persistent' ? 0.55 : 1.0;
    const playKeep = playedMinutes > 0 ? 0.75 : 1.25;

    for (const k of ATTR_KEYS) {
      if (k.startsWith('gk') && p.mainPosition !== 'GK') continue;
      const dm = DECLINE_MULT[k];
      if (dm === 0) {
        // メンタル系は出場していれば34歳までごくわずかに伸びることも
        if (p.age <= 34 && playedMinutes > 0 && Math.random() < 0.03) {
          p.attributes[k] = Math.min(98, p.attributes[k] + 1);
        }
        continue;
      }
      const decPt = 7.5 * (1 + overYrs * 0.28) * typeDec * dm * playKeep;
      p.attributeExp[k] -= decPt;
      while (p.attributeExp[k] < 0) {
        p.attributeExp[k] += 100;
        p.attributes[k] = Math.max(30, p.attributes[k] - 1);
      }
      p.attributeExp[k] = Math.round(p.attributeExp[k] * 10) / 10;
    }
  }

  p.ovr = calcOVR(p.attributes, p.mainPosition);
}

/** 試合出場結果（成績・負傷抽選）を選手データへ反映 */
export function applyMatchStatsToPlayers(opts: {
  participants: MatchPlayerState[];
  players: Record<string, Player>;
  season: number;
  round: number;
  isPlayerClub: boolean;
  newsOut: NewsItem[];
  injuryScale?: number;
}): Map<string, { minutes: number; rating: number }> {
  const { participants, players, season, round, isPlayerClub, newsOut, injuryScale = 1.0 } = opts;
  const map = new Map<string, { minutes: number; rating: number }>();

  for (const mp of participants) {
    const p = players[mp.playerId];
    if (!p) continue;
    p.seasonApps += 1;
    p.seasonGoals += mp.goals;
    p.seasonAssists += mp.assists;
    p.seasonRatingSum += mp.rating;
    map.set(p.id, { minutes: mp.minutesPlayed, rating: mp.rating });

    // 負傷判定（injuryProneが高いほど負傷しやすい正しい向きへ修正）
    const fatMul = p.fatigue > 80 ? 4.2 : p.fatigue > 60 ? 2.0 : 1.0;
    const ironMul = p.skills.includes('鉄人') ? 0.5 : 1.0;
    const proneMul = 0.55 + p.injuryProne * 0.09;
    const injProb = 0.008 * fatMul * ironMul * proneMul * injuryScale;

    if (Math.random() < injProb) {
      const sev = Math.random();
      const weeks = sev < 0.65 ? 1 + Math.floor(Math.random() * 2) : sev < 0.92 ? 3 + Math.floor(Math.random() * 3) : 6 + Math.floor(Math.random() * 6);
      p.injuryWeeks = weeks;
      if (weeks >= 6 && Math.random() < 0.30) {
        p.potentialAbility = Math.max(Math.round(p.ovr), p.potentialAbility - 1);
      }
      if (isPlayerClub) {
        newsOut.push({
          id: nextId('news'),
          season,
          round,
          category: 'injury',
          title: `負傷離脱：${p.name}（全治${weeks}節）`,
          detail: `試合中に負傷しました。疲労管理と控え選手の起用が必要です。`,
        });
      }
    }
  }
  return map;
}

/** ミッドウィーク公式戦（カップ・国際）後の疲労・小幅成長・休養回復を反映 */
export function applyMidweekMatchAftermath(opts: {
  club: Club;
  squad: Player[];
  playedMap: Map<string, { minutes: number; rating: number }>;
}): void {
  const { club, squad, playedMap } = opts;
  const facMul = [1.0, 1.0, 1.12, 1.25, 1.38, 1.50][clamp(club.facilities.trainingLv, 1, 5)];
  const weightsCache = POSITION_OVR_WEIGHTS;

  for (const p of squad) {
    if (p.isLoanedOut) continue;
    const info = playedMap.get(p.id);
    if (!info || info.minutes <= 0) {
      // ベンチ・温存メンバーは連戦で休養効果を得られる
      p.fatigue = clamp(Math.round(p.fatigue - 6), 0, 100);
      continue;
    }

    const ironRecovery = p.skills.includes('鉄人') ? 0.85 : 1.0;
    const matchFat = Math.round((info.minutes / 90) * 14 * ironRecovery);
    p.fatigue = clamp(Math.round(p.fatigue + matchFat), 0, 100);
    if (p.chemistry < 100) {
      p.chemistry = Math.min(100, p.chemistry + (p.skills.includes('チームプレイヤー') ? 2 : 1));
    }

    // 成長フェーズの選手のみ小幅の実戦経験値（通常の約0.35倍）
    const decStart = getDeclineStartAge(p);
    if (p.age < decStart && p.injuryWeeks === 0) {
      const gAge = getGrowthAgeFactor(p);
      const gap = p.potentialAbility - p.ovr;
      const paMul = gap >= 12 ? 1.3 : gap >= 5 ? 0.9 : gap >= 1 ? 0.45 : gap > -0.2 ? 0.03 : 0;
      const actMul = info.minutes >= 60 ? 1.5 : 1.0;
      const ratMul = info.rating >= 8.0 ? 1.35 : info.rating >= 7.0 ? 1.15 : info.rating >= 6.0 ? 1.0 : 0.85;
      const profMul = 0.8 + p.professionalism * 0.04;
      const pt = 24.0 * 0.35 * gAge * paMul * actMul * ratMul * facMul * profMul;
      const wMap = weightsCache[p.mainPosition];
      for (const [k, w] of Object.entries(wMap)) {
        const ak = k as AttributeKey;
        p.attributeExp[ak] += pt * 0.7 * (w || 0) * 3.5;
      }
      const focusKeys = INDIVIDUAL_FOCUS_LIST[p.trainingFocus]?.keys || [];
      if (focusKeys.length > 0) {
        for (const ak of focusKeys) {
          p.attributeExp[ak] += ((pt * 0.3) / focusKeys.length) * 2.2;
        }
      }
      for (const k of ATTR_KEYS) {
        while (p.attributeExp[k] >= 100) {
          p.attributeExp[k] -= 100;
          p.attributes[k] = Math.min(99, p.attributes[k] + 1);
        }
        p.attributeExp[k] = Math.round(p.attributeExp[k] * 10) / 10;
      }
      p.ovr = calcOVR(p.attributes, p.mainPosition);
    }
  }
}

/** 軽量リーグ選手向けの年次一括成長・衰退（22節相当・超高速） */
export function applyAnnualLightDevelopment(p: Player, club: Club): void {
  const decStart = getDeclineStartAge(p);
  const apps = Math.max(0, p.seasonApps);
  const playMul = apps >= 14 ? 1.0 : apps >= 6 ? 0.65 : 0.3;
  const profMul = 0.8 + p.professionalism * 0.04;
  const facMul = 0.85 + club.facilities.trainingLv * 0.08;
  const weights = POSITION_OVR_WEIGHTS[p.mainPosition] || POSITION_OVR_WEIGHTS.CMF;

  if (p.age < decStart) {
    const gap = p.potentialAbility - p.ovr;
    if (gap > 0.2) {
      const gAge = getGrowthAgeFactor(p);
      const gain = clamp(gAge * playMul * profMul * facMul * Math.min(gap, 8) * 0.22, 0.2, 4.2);
      const wKeys = Object.keys(weights) as AttributeKey[];
      for (const k of wKeys) {
        const w = weights[k] || 0;
        if (w <= 0) continue;
        p.attributes[k] = clamp(Math.round(p.attributes[k] + gain * (0.75 + Math.random() * 0.5)), 35, 99);
      }
      if (Math.random() < 0.45) {
        p.attributes.stamina = clamp(p.attributes.stamina + 1, 35, 99);
      }
    }
  } else {
    // 衰退期：フィジカル中心に低下、メンタルは維持
    const over = p.age - decStart + 1;
    const drop = Math.max(1, Math.round(over * (p.growthType === 'persistent' ? 0.65 : 0.95)));
    for (const k of ['speed', 'agility', 'stamina', 'strength'] as AttributeKey[]) {
      p.attributes[k] = clamp(p.attributes[k] - Math.max(0, Math.round(drop * (0.6 + Math.random() * 0.7))), 30, 99);
    }
    if (p.age >= decStart + 3) {
      for (const k of ['finishing', 'dribbling', 'tackling'] as AttributeKey[]) {
        if (Math.random() < 0.5) p.attributes[k] = clamp(p.attributes[k] - 1, 35, 99);
      }
    }
  }
  p.ovr = calcOVR(p.attributes, p.mainPosition);
}

/** CPUクラブ補充用の適正バランス選手を生成（所属国・部・固有背番号・明示的forcePA・国際比率） */
export function generateCpuReplacementPlayer(
  club: Club,
  pos: Position,
  existingClubPlayers: Player[]
): Player {
  const homeReg: Region = club.homeRegion ?? (club.leagueId === 'ENG' ? 'ENG' : 'WEU');
  const tierOvr =
    club.division === 'INTL'
      ? clamp(club.baseOvr, 79, 86)
      : club.division === 'D1'
      ? clamp(club.baseOvr, 73, 85)
      : club.division === 'D2'
      ? clamp(club.baseOvr, 65, 73)
      : club.division === 'D3'
      ? clamp(club.baseOvr, 58, 65)
      : clamp(club.baseOvr, 53, 59);
  const isYouthRegen = Math.random() < 0.7;
  const age = isYouthRegen
    ? 18 + Math.floor(Math.random() * 3)
    : 21 + Math.floor(Math.random() * 4);
  const targetOVR = isYouthRegen
    ? clamp(Math.round(tierOvr - 6 + Math.random() * 4), 46, 80)
    : clamp(Math.round(tierOvr - 2 + Math.random() * 3), 49, 86);
  const wkBonus = Math.random() < 0.06 ? 5 : 0;
  const forcePA = clamp(
    Math.round(tierOvr + randGauss(1.0, 4.2) + wkBonus),
    Math.max(targetOVR + 2, 53),
    Math.min(95, Math.round(tierOvr + 12))
  );
  const homeProb = club.division === 'D1' ? 0.45 : club.division === 'D2' ? 0.65 : 0.82;
  const isHome = Math.random() < homeProb;
  const region: Region = isHome ? homeReg : pick(['WEU', 'SAM', 'EEU', 'AFR', 'EAS', 'NAM']);
  const number = assignUniqueSquadNumber(existingClubPlayers, 26);
  return generatePlayer({
    clubId: club.id,
    number,
    mainPosition: pos,
    targetOVR,
    age,
    region,
    forcePA,
    forceHomegrown: isHome,
  });
}

/** 師弟関係の整合性を検証し、退団・引退・レンタル・年齢不適合・重複・上限超過を除去する（純粋処理） */
export function sanitizeMentoringPairs(
  club: Club,
  players: Record<string, Player>
): Club['mentoringPairs'] {
  const seenIds = new Set<string>();
  const seenMentors = new Set<string>();
  const seenMentees = new Set<string>();
  const valid: Club['mentoringPairs'] = [];

  for (const pair of club.mentoringPairs || []) {
    if (!pair || !pair.mentorId || !pair.menteeId) continue;
    if (pair.mentorId === pair.menteeId) continue;
    const mentor = players[pair.mentorId];
    const mentee = players[pair.menteeId];
    if (!mentor || !mentee) continue;
    if (mentor.clubId !== club.id || mentee.clubId !== club.id) continue;
    if (mentor.isLoanedOut || mentee.isLoanedOut) continue;
    if (mentor.age < 28 || mentee.age > 22) continue;
    const pid = pair.id || `${pair.mentorId}_${pair.menteeId}`;
    if (seenIds.has(pid) || seenMentors.has(pair.mentorId) || seenMentees.has(pair.menteeId)) continue;
    seenIds.add(pid);
    seenMentors.add(pair.mentorId);
    seenMentees.add(pair.menteeId);
    valid.push({ ...pair, id: pid });
    if (valid.length >= 3) break;
  }
  return valid;
}

function sameMentoringGroup(a: Position, b: Position): boolean {
  if (a === b) return true;
  const grp = (pos: Position) =>
    pos === 'GK' ? 'GK' : pos === 'CB' || pos === 'SB' || pos === 'WB' ? 'DF' : pos === 'CF' || pos === 'WG' ? 'FW' : 'MF';
  return grp(a) === grp(b);
}

/** メンタリング師弟関係による毎週の成長ブースト・メンタル吸収を適用 */
export function applyWeeklyMentoringBoost(club: Club, players: Record<string, Player>): void {
  const valid = sanitizeMentoringPairs(club, players);
  club.mentoringPairs = valid;
  for (const pair of valid) {
    const m = players[pair.mentorId];
    const y = players[pair.menteeId];
    if (!m || !y || y.isLoanedOut) continue;
    const bonus = (10 + m.professionalism * 1.8) * (sameMentoringGroup(m.mainPosition, y.mainPosition) ? 1.3 : 1.0);
    for (const k of ['composure', 'vision', 'positioning'] as AttributeKey[]) {
      if (m.attributes[k] > y.attributes[k]) y.attributeExp[k] += bonus;
    }
    const wY = POSITION_OVR_WEIGHTS[y.mainPosition] || POSITION_OVR_WEIGHTS.CMF;
    for (const [k, wt] of Object.entries(wY)) {
      y.attributeExp[k as AttributeKey] += bonus * (wt || 0) * 1.4;
    }
    for (const k of ATTR_KEYS) {
      while (y.attributeExp[k] >= 100) {
        y.attributeExp[k] -= 100;
        y.attributes[k] = Math.min(99, y.attributes[k] + 1);
      }
      y.attributeExp[k] = Math.round(y.attributeExp[k] * 10) / 10;
    }
    y.ovr = calcOVR(y.attributes, y.mainPosition);
  }
}

/** シーズン終了時のメンタリング継承・加齢・レア(金)循環・引退・履歴保存処理 */
export function processSeasonEndDevelopment(opts: {
  clubs: Record<string, Club>;
  players: Record<string, Player>;
  season: number;
  playerClubId: string;
  activeLeagueId?: Club['leagueId'];
  newsOut: NewsItem[];
}): void {
  const { clubs, players, season, playerClubId, activeLeagueId, newsOut } = opts;

  // 1. メンタリング継承・進化判定（師弟で増える分は上限なし）
  for (const club of Object.values(clubs)) {
    if (activeLeagueId && club.leagueId !== activeLeagueId) continue;
    club.mentoringPairs = sanitizeMentoringPairs(club, players);
    for (const pair of club.mentoringPairs) {
      const mentor = players[pair.mentorId];
      const mentee = players[pair.menteeId];
      if (!mentor || !mentee) continue;
      if (mentee.professionalism < 9) mentee.professionalism += 1;
      const options = getInheritableSkillOptions(mentor.skills, mentee.skills);
      if (options.length === 0) continue;

      const sameGrp = sameMentoringGroup(mentor.mainPosition, mentee.mainPosition);
      const chosen = pick(options);
      const inheritRate = getMentoringInheritRate(chosen.kind, sameGrp);
      if (Math.random() < inheritRate) {
        const res = applyInheritedSkill(mentee.skills, chosen);
        mentee.skills = res.nextSkills;
        if (club.id === playerClubId) {
          const title = res.upgraded
            ? `師弟進化：${mentee.name} がレアスキル「${res.gainedSkill}」へ昇格`
            : res.directPlus
            ? `師弟開眼：${mentee.name} がレアスキル「${res.gainedSkill}」を継承`
            : `師弟継承：${mentee.name} が「${res.gainedSkill}」を習得`;
          const detail = res.upgraded
            ? `${mentor.name} からの指導により、下位スキル「${chosen.baseName}」が金色のレアスキルへ昇華しました。`
            : res.directPlus
            ? `${mentor.name} からの直接指導により、稀少な金色のレアスキルを受け継ぎました。`
            : `${mentor.name} からのメンタリング指導が実を結びました。`;
          newsOut.push({
            id: nextId('news'),
            season,
            round: 22,
            category: 'growth',
            title,
            detail,
          });
        }
      }
    }
  }

  // 2. 全選手の履歴記録・加齢・レア(金)世代循環・引退判定
  const retiredIds: { id: string; clubId: string; pos: Position; name: string }[] = [];
  for (const p of Object.values(players)) {
    const club = clubs[p.clubId];
    const isMyRelated = p.clubId === playerClubId || p.loanFromClubId === playerClubId;
    const isActiveLeague = !activeLeagueId || !club || club.leagueId === activeLeagueId;
    const avgRating = p.seasonApps > 0 ? Math.round((p.seasonRatingSum / p.seasonApps) * 100) / 100 : 0;
    p.history.push({
      season,
      division: club ? club.division : 'D2',
      leagueId: club?.leagueId,
      clubName: club?.name,
      ovr: p.ovr,
      apps: p.seasonApps,
      goals: p.seasonGoals,
      assists: p.seasonAssists,
      avgRating,
    });
    if (!isMyRelated) {
      const cap = isActiveLeague ? 6 : 4;
      if (p.history.length > cap) p.history = p.history.slice(-cap);
      p.recentRatings = [];
    }

    // 引退判定（34歳〜）
    const retireScore =
      p.age >= 34
        ? (p.age - 33) * 22 + (p.seasonApps < 5 ? 25 : 0) + (p.ovr < 62 ? 20 : 0)
        : 0;
    if (p.age >= 38 || (retireScore > 0 && Math.random() * 100 < retireScore)) {
      retiredIds.push({ id: p.id, clubId: p.clubId, pos: p.mainPosition, name: p.name });
      continue;
    }

    // 次シーズン初期化
    p.age += 1;
    p.fatigue = 0;
    p.injuryWeeks = 0;
    p.seasonApps = 0;
    p.seasonGoals = 0;
    p.seasonAssists = 0;
    p.seasonRatingSum = 0;
    p.recentRatings = [];
    p.seasonStartAttributes = { ...p.attributes };
    p.seasonStartPa = p.potentialAbility;
    p.wageAnnualEurM = estimateWageEurM(p);
    p.contractYearsLeft = Math.max(1, p.contractYearsLeft - 1);

    // レア(金)スキルの世代循環（トップスター層の自然開眼）
    if (p.age >= 22 && p.age <= 29 && countPlusSkills(p.skills) === 0 && p.ovr >= 80) {
      const masteryProb = p.ovr >= 85 ? 0.15 : p.ovr >= 82 ? 0.075 : 0.025;
      if (Math.random() < masteryProb) {
        const norm = normalizeSkills(p.skills);
        const silverCands = norm.filter((s) => !isPlusSkill(s) && getSkillDef(s)?.hasPlus);
        let gained = '';
        if (silverCands.length > 0) {
          const target = pick(silverCands);
          const plusName = toPlusSkill(target);
          p.skills = normalizeSkills([...norm.filter((s) => baseSkillName(s) !== target), plusName]);
          gained = plusName;
        } else if (norm.length < 4) {
          const eligiblePlus = SKILL_DEFS.filter(
            (d) =>
              d.hasPlus &&
              !norm.some((s) => baseSkillName(s) === d.name) &&
              d.gate({ mainPosition: p.mainPosition, age: p.age, attributes: p.attributes })
          );
          if (eligiblePlus.length > 0) {
            const plusName = toPlusSkill(pick(eligiblePlus).name);
            p.skills = normalizeSkills([...norm, plusName]);
            gained = plusName;
          }
        }
        if (gained && p.clubId === playerClubId) {
          newsOut.push({
            id: nextId('news'),
            season: season + 1,
            round: 1,
            category: 'growth',
            title: `ワールドクラス開眼：${p.name} が「${gained}」を会得！`,
            detail: `トップレベルでの活躍を経て、希少なレアスキルを自分のものにしました。`,
          });
        }
      }
    }
  }

  // 引退選手の削除とCPUクラブの適正補充（総選手数・背番号・格・国際性の恒常性維持）
  for (const r of retiredIds) {
    delete players[r.id];
    const club = clubs[r.clubId];
    if (!club) continue;
    club.mentoringPairs = club.mentoringPairs.filter((mp) => mp.mentorId !== r.id && mp.menteeId !== r.id);
    if (r.clubId === playerClubId) {
      newsOut.push({
        id: nextId('news'),
        season,
        round: 22,
        category: 'season',
        title: `現役引退：${r.name}`,
        detail: `長年の貢献を経て今季限りで現役を引退しました。`,
      });
    } else {
      const existing = Object.values(players).filter((p) => p.clubId === club.id);
      const newP = generateCpuReplacementPlayer(club, r.pos, existing);
      players[newP.id] = newP;
    }
  }

  // 23歳到達によるメンタリング自動卒業通知（sanitizeMentoringPairs直前）
  const myClub = clubs[playerClubId];
  if (myClub) {
    for (const pair of myClub.mentoringPairs || []) {
      const m = players[pair.mentorId];
      const y = players[pair.menteeId];
      if (m && y && y.clubId === playerClubId && y.age >= 23) {
        newsOut.push({
          id: nextId('news'),
          season: season + 1,
          round: 1,
          category: 'growth',
          title: `師弟卒業：${y.name} が23歳となりメンタリングを卒業`,
          detail: `${m.name} からの指導期間を修了しました。`,
        });
      }
    }
  }

  for (const club of Object.values(clubs)) {
    club.mentoringPairs = sanitizeMentoringPairs(club, players);
  }
}
