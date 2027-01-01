// 選手生成＆初期ワールド生成エンジン（全世界7リージョン・22種アーキタイプ・身体相関）
import {
  ALL_CLUB_MASTERS,
  ATTR_KEYS,
  type ClubMaster,
  DECLINE_MULT,
  FORMATIONS,
  LEAGUE_CONFIGS,
  POSITION_OVR_WEIGHTS,
  REGION_CONFIG,
  calcInitialReputation,
} from './constants';
import { countPlusSkills, rollGeneratedSkills } from './skills';
import type {
  AptitudeRank,
  AttributeKey,
  Club,
  FormationName,
  GrowthType,
  IndividualFocusId,
  LeagueId,
  Player,
  PlayerAttributes,
  Position,
  Region,
} from './types';

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function randGauss(mean = 0, std = 1): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return mean + std * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function calcOVR(attrs: PlayerAttributes, pos: Position): number {
  const w = POSITION_OVR_WEIGHTS[pos] || POSITION_OVR_WEIGHTS.CMF;
  let sum = 0;
  for (const [k, weight] of Object.entries(w)) {
    sum += (attrs[k as AttributeKey] || 50) * (weight || 0);
  }
  return Math.round(sum * 10) / 10;
}

export function getAptitudeMultiplier(player: Player, pos: Position): number {
  if (player.mainPosition === pos) return 1.0;
  if (pos === 'GK' || player.mainPosition === 'GK') return 0.35;
  const rank = player.positionAptitude[pos];
  if (rank === 'S') return 1.0;
  if (rank === 'A') return 0.96;
  if (rank === 'B') return 0.90;
  if (rank === 'C') return 0.82;
  return 0.72;
}

export function estimateValueEurM(p: Player): number {
  const ovr = calcOVR(p.attributes, p.mainPosition);
  const base = 0.65 * Math.exp(0.185 * (ovr - 60));
  const ageMul =
    p.age <= 22 ? 1.35 : p.age <= 27 ? 1.15 : p.age <= 30 ? 0.85 : p.age <= 33 ? 0.45 : 0.2;
  const paBonus = p.potentialAbility > ovr ? 1 + (p.potentialAbility - ovr) * 0.055 : 1;
  const hgBonus = p.isHomegrown ? 1.15 : 1.0;
  const leftCbBonus = p.preferredFoot === 'L' && (p.mainPosition === 'CB' || p.mainPosition === 'SB') ? 1.12 : 1.0;
  const plusBonus = 1 + countPlusSkills(p.skills) * 0.22;
  return Math.max(0.3, Math.round(base * ageMul * paBonus * hgBonus * leftCbBonus * plusBonus * 10) / 10);
}

export function estimateWageEurM(p: Player): number {
  const ovr = calcOVR(p.attributes, p.mainPosition);
  return Math.max(0.15, Math.round(0.22 * Math.exp(0.145 * (ovr - 60)) * 100) / 100);
}

interface ArchetypeSpec {
  name: string;
  boost: AttributeKey[];
  nerfs: AttributeKey[];
  focus: IndividualFocusId;
  hBoost?: number;
}

const ARCHETYPES: Record<Position, ArchetypeSpec[]> = {
  CF: [
    { name: 'ラインブレイカー', boost: ['speed', 'agility', 'positioning', 'finishing'], nerfs: ['aerial', 'strength'], focus: 'line_breaker' },
    { name: '電柱ポスト', boost: ['strength', 'aerial', 'finishing', 'shortPass'], nerfs: ['speed', 'agility'], focus: 'target_man', hBoost: 7 },
    { name: 'ボックスストライカー', boost: ['finishing', 'positioning', 'composure', 'shotPower'], nerfs: ['longPass', 'crossing'], focus: 'line_breaker' },
    { name: '万能ストライカー', boost: ['finishing', 'speed', 'strength', 'dribbling', 'positioning'], nerfs: [], focus: 'balanced' },
  ],
  WG: [
    { name: '縦突破ウインガー', boost: ['speed', 'agility', 'dribbling', 'crossing'], nerfs: ['tackling', 'aerial'], focus: 'winger_cross' },
    { name: 'カットインFW', boost: ['dribbling', 'finishing', 'shotPower', 'agility'], nerfs: ['tackling', 'interception'], focus: 'line_breaker' },
  ],
  OMF: [
    { name: 'クラシック10', boost: ['vision', 'shortPass', 'longPass', 'setPiece', 'composure'], nerfs: ['speed', 'tackling'], focus: 'playmaker' },
    { name: 'シャドーストライカー', boost: ['positioning', 'finishing', 'dribbling', 'agility'], nerfs: ['longPass', 'tackling'], focus: 'line_breaker' },
  ],
  SM: [
    { name: 'ハードワークSM', boost: ['stamina', 'crossing', 'speed', 'interception'], nerfs: ['finishing'], focus: 'winger_cross' },
    { name: 'テクニカルサイド', boost: ['dribbling', 'shortPass', 'vision', 'crossing'], nerfs: ['strength'], focus: 'playmaker' },
  ],
  CMF: [
    { name: 'ボックス・トゥ・ボックス', boost: ['stamina', 'shortPass', 'tackling', 'positioning', 'strength'], nerfs: [], focus: 'box_to_box' },
    { name: 'レジスタ（配球型）', boost: ['shortPass', 'longPass', 'vision', 'composure', 'setPiece'], nerfs: ['speed', 'strength'], focus: 'playmaker' },
  ],
  DMF: [
    { name: 'ボールハンター', boost: ['tackling', 'interception', 'strength', 'stamina'], nerfs: ['finishing', 'dribbling'], focus: 'ball_hunter' },
    { name: 'アンカー司令塔', boost: ['interception', 'shortPass', 'longPass', 'composure', 'vision'], nerfs: ['speed'], focus: 'buildup_df' },
  ],
  SB: [
    { name: '攻撃的SB', boost: ['speed', 'stamina', 'crossing', 'dribbling'], nerfs: ['aerial'], focus: 'winger_cross' },
    { name: '守備的SB', boost: ['tackling', 'interception', 'strength', 'stamina'], nerfs: ['crossing', 'dribbling'], focus: 'ball_hunter' },
    { name: '偽サイドバック', boost: ['shortPass', 'vision', 'composure', 'interception'], nerfs: ['crossing'], focus: 'buildup_df' },
  ],
  WB: [
    { name: '攻撃的WB', boost: ['speed', 'stamina', 'crossing', 'dribbling'], nerfs: ['aerial'], focus: 'winger_cross' },
    { name: 'バランスWB', boost: ['stamina', 'tackling', 'interception', 'shortPass'], nerfs: ['finishing'], focus: 'box_to_box' },
  ],
  CB: [
    { name: 'エアバトル防波堤', boost: ['aerial', 'strength', 'tackling', 'interception'], nerfs: ['speed', 'agility'], focus: 'stopper_cb', hBoost: 5 },
    { name: 'ビルドアップCB', boost: ['shortPass', 'longPass', 'composure', 'interception'], nerfs: ['strength'], focus: 'buildup_df' },
    { name: 'スピードカバーCB', boost: ['speed', 'agility', 'interception', 'tackling'], nerfs: ['aerial'], focus: 'stopper_cb' },
  ],
  GK: [
    { name: 'ショットストッパー', boost: ['gkSaving', 'gkHandling', 'composure'], nerfs: ['gkKicking'], focus: 'sweeper_gk' },
    { name: 'スイーパーGK', boost: ['gkKicking', 'gkSaving', 'agility', 'shortPass'], nerfs: [], focus: 'sweeper_gk' },
  ],
};

const ADJACENT_POS: Record<Position, Position[]> = {
  CF: ['WG', 'OMF'],
  WG: ['SM', 'CF', 'OMF'],
  OMF: ['CMF', 'WG', 'CF'],
  SM: ['WG', 'WB', 'CMF'],
  CMF: ['DMF', 'OMF', 'SM'],
  DMF: ['CMF', 'CB'],
  SB: ['WB', 'CB', 'SM'],
  WB: ['SB', 'SM', 'WG'],
  CB: ['DMF', 'SB'],
  GK: [],
};

let seqCounter = 1;
export function nextId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${seqCounter++}`;
}

export function createZeroAttrs(): PlayerAttributes {
  const res = {} as PlayerAttributes;
  for (const k of ATTR_KEYS) res[k] = 0;
  return res;
}

export function generatePlayer(opts: {
  clubId: string;
  number: number;
  mainPosition: Position;
  targetOVR: number;
  age: number;
  region: Region;
  forcePA?: number;
  forceHomegrown?: boolean;
  allowRarePlusBoost?: boolean;
  isAcademy?: boolean;
}): Player {
  const { clubId, number, mainPosition, targetOVR, age, region, forcePA, forceHomegrown, allowRarePlusBoost, isAcademy } = opts;
  const regObj = REGION_CONFIG[region];
  const arch = pick(ARCHETYPES[mainPosition]);

  // 身長
  const hMap: Record<Position, [number, number]> = {
    GK: [189, 4], CB: [186.5, 4], CF: [183, 5.8], DMF: [179.5, 4.8], CMF: [179.5, 4.8],
    SB: [177.5, 4.5], WB: [177.5, 4.5], OMF: [176, 5.2], WG: [176, 5.2], SM: [176, 5.2],
  };
  const [hMean, hStd] = hMap[mainPosition];
  const minH = mainPosition === 'GK' ? 180 : mainPosition === 'CB' ? 176 : 162;
  const heightCm = Math.round(clamp(randGauss(hMean + regObj.hOff + (arch.hBoost || 0), hStd), minH, 202));

  const leftProb = mainPosition === 'SB' || mainPosition === 'WB' ? 0.42 : mainPosition === 'CB' ? 0.28 : 0.22;
  const preferredFoot: 'R' | 'L' = Math.random() < leftProb ? 'L' : 'R';
  const weakFoot = clamp(Math.round(randGauss(3.1, 0.85)), 1, 5) as 1 | 2 | 3 | 4 | 5;

  const r = Math.random();
  let growthType: GrowthType =
    r < 0.45 ? 'standard' : r < 0.65 ? 'early' : r < 0.85 ? 'late' : r < 0.95 ? 'persistent' : 'genius';
  if (region === 'EAS' && growthType === 'early' && Math.random() < 0.5) {
    growthType = Math.random() < 0.5 ? 'late' : 'persistent';
  }

  let potentialAbility = forcePA ?? targetOVR;
  if (forcePA === undefined) {
    if (age <= 19) potentialAbility = clamp(Math.round(targetOVR + 10 + Math.random() * 14), targetOVR + 4, 93);
    else if (age <= 22) potentialAbility = clamp(Math.round(targetOVR + 4 + Math.random() * 10), targetOVR + 1, 92);
    else if (age <= 25) potentialAbility = clamp(Math.round(targetOVR + Math.random() * 5), targetOVR, 91);
    else potentialAbility = Math.round(targetOVR);
  }
  if (growthType === 'genius' && potentialAbility < 82) growthType = 'early';

  const attrs = {} as PlayerAttributes;
  const isGK = mainPosition === 'GK';
  for (const k of ATTR_KEYS) {
    if (k.startsWith('gk')) {
      attrs[k] = isGK ? targetOVR : clamp(Math.round(18 + Math.random() * 14), 15, 35);
    } else {
      attrs[k] = isGK ? clamp(Math.round(26 + Math.random() * 18), 20, 52) : targetOVR - 8;
    }
  }
  const weights = POSITION_OVR_WEIGHTS[mainPosition];
  for (const k of Object.keys(weights) as AttributeKey[]) attrs[k] = targetOVR;

  for (const k of arch.boost) attrs[k] += 6 + Math.random() * 5;
  for (const k of arch.nerfs) attrs[k] -= 5 + Math.random() * 5;
  for (const [k, v] of Object.entries(regObj.flavor)) attrs[k as AttributeKey] += v || 0;

  const isOutlier = Math.random() < 0.05;
  const hDiff = heightCm - 180;
  attrs.aerial += hDiff * 0.55;
  attrs.strength += hDiff * 0.4;
  if (!isOutlier) {
    attrs.agility -= hDiff * 0.45;
    attrs.dribbling -= Math.max(0, hDiff) * 0.2;
  }
  for (const k of ATTR_KEYS) attrs[k] = clamp(Math.round(attrs[k] + randGauss(0, 3.2)), 18, 97);

  // 31歳以上ならカテゴリ別衰えを事前反映
  if (age >= 31 && !isGK) {
    const yrs = age - 30;
    for (const k of ATTR_KEYS) {
      if (k.startsWith('gk')) continue;
      const delta = -yrs * 1.4 * DECLINE_MULT[k] + (DECLINE_MULT[k] === 0 ? yrs * 0.6 : 0);
      attrs[k] = clamp(Math.round(attrs[k] + delta), 25, 97);
    }
  }

  // 目標OVRへ収束
  for (let i = 0; i < 6; i++) {
    const diff = targetOVR - calcOVR(attrs, mainPosition);
    if (Math.abs(diff) <= 0.4) break;
    for (const k of Object.keys(weights) as AttributeKey[]) {
      attrs[k] = clamp(Math.round(attrs[k] + diff), 25, 98);
    }
  }

  // サブポジション適性
  const positionAptitude: Partial<Record<Position, AptitudeRank>> = { [mainPosition]: 'S' };
  const adj = ADJACENT_POS[mainPosition];
  if (adj.length > 0) {
    positionAptitude[adj[0]] = 'A';
    if (adj.length > 1 && Math.random() < 0.65) positionAptitude[adj[1]] = 'B';
    if (adj.length > 2 && Math.random() < 0.45) positionAptitude[adj[2]] = 'C';
  }

  let name: string;
  if (regObj.subPools && regObj.subPools.length > 0) {
    const totalW = regObj.subPools.reduce((s, sp) => s + sp.weight, 0);
    let rPick = Math.random() * totalW;
    let pool = regObj.subPools[0];
    for (const sp of regObj.subPools) {
      rPick -= sp.weight;
      if (rPick <= 0) {
        pool = sp;
        break;
      }
    }
    const fName = pick(pool.first);
    const lName = pick(pool.last);
    name = pool.familyFirst ? `${lName}${pool.sep}${fName}` : `${fName}${pool.sep}${lName}`;
  } else {
    const fName = pick(regObj.first);
    const lName = pick(regObj.last);
    name =
      region === 'EAS'
        ? `${lName} ${fName}`
        : region === 'SAM' && Math.random() < 0.35
        ? fName
        : `${fName}・${lName}`;
  }

  const ovr = calcOVR(attrs, mainPosition);
  const finalPa = Math.max(potentialAbility, Math.round(ovr));
  const skills = rollGeneratedSkills({
    mainPosition,
    age,
    ovr,
    potentialAbility: finalPa,
    growthType,
    region,
    attributes: attrs,
    allowRarePlusBoost,
    isAcademy,
  });

  const player: Player = {
    id: nextId('p'),
    clubId,
    number,
    name,
    region,
    isHomegrown: forceHomegrown ?? region === 'ENG',
    age,
    heightCm,
    preferredFoot,
    weakFoot,
    mainPosition,
    positionAptitude,
    archetype: arch.name,
    attributes: attrs,
    seasonStartAttributes: { ...attrs },
    attributeExp: createZeroAttrs(),
    ovr,
    potentialAbility: Math.max(potentialAbility, Math.round(ovr)),
    seasonStartPa: Math.max(potentialAbility, Math.round(ovr)),
    growthType,
    skills,
    injuryProne: clamp(Math.round(randGauss(4.5, 2)), 1, 10),
    professionalism: clamp(Math.round(randGauss(region === 'EAS' ? 7.2 : 5.8, 1.8)), 2, 10),
    fatigue: Math.floor(Math.random() * 12),
    injuryWeeks: 0,
    form: 0,
    chemistry: region === 'ENG' ? 92 + Math.floor(Math.random() * 9) : 68 + Math.floor(Math.random() * 25),
    trainingFocus: arch.focus,
    convertProgress: 0,
    awakened: false,
    awakenedWeeksLeft: 0,
    recentRatings: [],
    wageAnnualEurM: 0,
    contractYearsLeft: 1 + Math.floor(Math.random() * 4),
    seasonApps: 0,
    seasonGoals: 0,
    seasonAssists: 0,
    seasonRatingSum: 0,
    history: [],
  };
  player.wageAnnualEurM = estimateWageEurM(player);
  return player;
}

/** 既存スカッドと重複しない背番号を割り当てる */
export function assignUniqueSquadNumber(clubPlayers: Player[], preferred = 26): number {
  const used = new Set(clubPlayers.map((p) => p.number));
  if (preferred >= 1 && preferred <= 99 && !used.has(preferred)) return preferred;
  for (let n = 26; n <= 99; n++) {
    if (!used.has(n)) return n;
  }
  for (let n = 1; n <= 99; n++) {
    if (!used.has(n)) return n;
  }
  return 99;
}

/** 怪我人を除外し、適性と疲労を考慮した最適スタメン11＋ベンチ7を選出 */
export function autoPickLineup(
  clubPlayers: Player[],
  formation: FormationName
): { lineupIds: string[]; benchIds: string[] } {
  const slots = FORMATIONS[formation];
  const available = clubPlayers.filter((p) => !p.isLoanedOut);
  const healthy = available.filter((p) => p.injuryWeeks === 0);
  const pool = healthy.length >= 11 ? healthy : available;
  const used = new Set<string>();
  const lineupIds: string[] = [];

  for (const reqPos of slots) {
    let best: Player | null = null;
    let bestScore = -1;
    for (const p of pool) {
      if (used.has(p.id)) continue;
      const aptMul = getAptitudeMultiplier(p, reqPos);
      const fatMul = p.fatigue > 75 ? 0.85 : p.fatigue > 55 ? 0.94 : 1.0;
      const sc = p.ovr * aptMul * fatMul;
      if (sc > bestScore) {
        bestScore = sc;
        best = p;
      }
    }
    if (best) {
      used.add(best.id);
      lineupIds.push(best.id);
    }
  }

  const benchIds = pool
    .filter((p) => !used.has(p.id))
    .sort((a, b) => b.ovr - a.ovr)
    .slice(0, 7)
    .map((p) => p.id);

  return { lineupIds, benchIds };
}

/** ユース候補生成（施設Lv1〜5で人数・PA分布向上） */
export function generateYouthBatch(clubId: string, youthLv: number): Player[] {
  const count = 2 + clamp(youthLv, 1, 5); // Lv1:3名 〜 Lv5:7名
  const meanPA = 67 + youthLv * 3;        // Lv1:70 〜 Lv5:82
  const geniusChance = [0.02, 0.02, 0.04, 0.06, 0.09, 0.12][clamp(youthLv, 1, 5)];
  const positions: Position[] = ['GK', 'CB', 'SB', 'DMF', 'CMF', 'OMF', 'WG', 'CF'];
  const list: Player[] = [];
  for (let i = 0; i < count; i++) {
    const pos = pick(positions);
    const pa = clamp(Math.round(randGauss(meanPA, 5.5)), 62, 93);
    const initOvr = clamp(Math.round(pa - 13 - Math.random() * 7), 52, 68);
    const p = generatePlayer({
      clubId,
      number: 30 + i,
      mainPosition: pos,
      targetOVR: initOvr,
      age: Math.random() < 0.6 ? 17 : 18,
      region: 'ENG',
      forcePA: pa,
      forceHomegrown: true,
      isAcademy: true,
    });
    if (Math.random() < geniusChance && p.potentialAbility >= 78) {
      p.growthType = 'genius';
      p.potentialAbility = clamp(p.potentialAbility + 4, 82, 94);
      p.seasonStartPa = p.potentialAbility;
      p.skills = rollGeneratedSkills({
        mainPosition: p.mainPosition,
        age: p.age,
        ovr: p.ovr,
        potentialAbility: p.potentialAbility,
        growthType: p.growthType,
        region: p.region,
        attributes: p.attributes,
        isAcademy: true,
      });
    }
    list.push(p);
  }
  return list;
}

const POS_PLAN_25: Position[] = [
  // 主力帯 (0..12: 13名)
  'GK', 'CB', 'CB', 'SB', 'SB', 'DMF', 'CMF', 'CMF', 'OMF', 'WG', 'WG', 'CF', 'CF',
  // ローテ帯 (13..18: 6名)
  'GK', 'CB', 'WB', 'DMF', 'SM', 'CF',
  // 若手帯 (19..24: 6名)
  'GK', 'CB', 'SB', 'CMF', 'OMF', 'CF',
];

const POS_PLAN_22: Position[] = [
  // 主力帯 (0..12: 13名)
  'GK', 'CB', 'CB', 'SB', 'SB', 'DMF', 'CMF', 'CMF', 'OMF', 'WG', 'WG', 'CF', 'CF',
  // ローテ・控え帯 (13..21: 9名)
  'GK', 'CB', 'SB', 'DMF', 'CMF', 'SM', 'OMF', 'WG', 'CF',
];

const POS_PLAN_20: Position[] = [
  // 主力帯 (0..12: 13名)
  'GK', 'CB', 'CB', 'SB', 'SB', 'DMF', 'CMF', 'CMF', 'OMF', 'WG', 'WG', 'CF', 'CF',
  // 控え帯 (13..19: 7名 — 軽量リーグ用)
  'GK', 'CB', 'SB', 'DMF', 'CMF', 'OMF', 'CF',
];

const HOME_SLOTS_25 = new Set([0, 2, 3, 5, 7, 10, 12, 14, 17, 19, 21, 24]);
const HOME_SLOTS_20 = new Set([0, 2, 3, 5, 7, 10, 12, 14, 17, 19]);

/** ClubMasterからクラブと選手スカッドを生成（初期生成・旧セーブマイグレーション共用） */
export function createClubAndSquadFromMaster(
  m: ClubMaster,
  squadSize: 25 | 22 | 20 = 25
): { club: Club; players: Player[] } {
  const lgCfg = LEAGUE_CONFIGS[m.leagueId];
  const homeRegion: Region = m.homeRegion ?? lgCfg.homeRegion;
  const plan = squadSize === 20 ? POS_PLAN_20 : squadSize === 22 ? POS_PLAN_22 : POS_PLAN_25;
  const homeSlots = squadSize === 20 ? HOME_SLOTS_20 : HOME_SLOTS_25;
  const regWeights: Region[] =
    m.division === 'D1'
      ? [homeRegion, homeRegion, homeRegion, homeRegion, 'WEU', 'WEU', 'SAM', 'SAM', 'EEU', 'AFR', 'EAS', 'NAM']
      : m.division === 'D2'
      ? [homeRegion, homeRegion, homeRegion, homeRegion, homeRegion, homeRegion, 'WEU', 'EEU', 'SAM', 'AFR', 'EAS']
      : [homeRegion, homeRegion, homeRegion, homeRegion, homeRegion, homeRegion, homeRegion, 'WEU', 'EEU', 'AFR'];

  const clubSquad: Player[] = plan.map((pos, idx) => {
    const isStarter = idx < 13;
    const isYouth = squadSize === 25 ? idx >= 19 : idx >= 16;
    const age = isYouth
      ? 17 + Math.floor(Math.random() * 4)
      : isStarter
      ? 22 + Math.floor(Math.random() * 11)
      : 20 + Math.floor(Math.random() * 11);
    const ovrOff = isStarter ? randGauss(0.8, 1.8) : isYouth ? randGauss(-6.5, 2.1) : randGauss(-2.5, 1.6);
    const targetOVR = clamp(Math.round(m.baseOvr + ovrOff), 46, 91);
    const forcePA = isYouth
      ? clamp(Math.round(m.baseOvr + randGauss(1.5, 4.2)), Math.max(targetOVR + 3, 54), Math.min(94, Math.round(m.baseOvr + 11)))
      : undefined;
    const isHomeSlot = homeSlots.has(idx) || ((m.division === 'D3' || m.division === 'D4') && Math.random() < 0.8);
    const region: Region = isHomeSlot ? homeRegion : pick(regWeights);
    const p = generatePlayer({
      clubId: m.id,
      number: idx + 1,
      mainPosition: pos,
      targetOVR,
      age,
      region,
      forcePA,
      forceHomegrown: isHomeSlot,
    });
    if (squadSize === 20) {
      p.chemistry = 82 + Math.floor(Math.random() * 14);
    }
    return p;
  });

  const { lineupIds, benchIds } = autoPickLineup(clubSquad, m.defaultTactics.formation);
  const facBase =
    m.baseOvr >= 82.5
      ? 5
      : m.division === 'D1'
      ? m.baseOvr >= 79 ? 4 : 3
      : m.division === 'D2'
      ? m.baseOvr >= 70.5 ? 2 : 1
      : 1;

  const club: Club = {
    id: m.id,
    name: m.name,
    shortName: m.shortName,
    regionName: m.regionName,
    leagueId: m.leagueId,
    division: m.division,
    reputation: calcInitialReputation(m),
    country: m.country ?? lgCfg.country,
    homeRegion,
    color: m.color,
    accent: m.accent,
    founded: m.founded,
    stadium: m.stadium,
    expectation: m.expectation,
    history: m.history,
    logo: m.logo,
    isCustom: m.isCustom,
    baseOvr: m.baseOvr,
    desc: m.desc,
    budgetEurM: m.budgetEurM,
    tactics: {
      ...m.defaultTactics,
      lineupIds,
      benchIds,
    },
    weeklyTraining: 'balanced',
    facilities: {
      trainingLv: facBase,
      youthLv: facBase,
      scoutLv: facBase,
      stadiumLv: facBase,
    },
    mentoringPairs: [],
  };
  return { club, players: clubSquad };
}

/** 欧州6リーグ・全144クラブ（選択国25名／他5カ国20名）の初期ワールドを生成 */
export function createInitialClubsAndPlayers(
  customClub?: ClubMaster,
  activeLeagueId: LeagueId = customClub?.leagueId ?? 'ENG'
): {
  clubs: Record<string, Club>;
  players: Record<string, Player>;
} {
  const clubs: Record<string, Club> = {};
  const players: Record<string, Player> = {};

  const masters = ALL_CLUB_MASTERS.map((m) => ({ ...m }));
  if (customClub) {
    const targetLeague = customClub.leagueId ?? activeLeagueId;
    const targetDiv = customClub.division;
    const samePool = masters
      .map((m, idx) => ({ m, idx }))
      .filter((x) => x.m.leagueId === targetLeague && x.m.division === targetDiv)
      .sort((a, b) => a.m.baseOvr - b.m.baseOvr);
    if (samePool.length > 0) {
      masters[samePool[0].idx] = { ...customClub, leagueId: targetLeague };
    } else {
      const fbIdx = masters.findIndex((m) => m.leagueId === targetLeague);
      if (fbIdx >= 0) masters[fbIdx] = { ...customClub, leagueId: targetLeague };
    }
  }

  for (const m of masters) {
    const squadSize: 25 | 20 = m.leagueId === activeLeagueId ? 25 : 20;
    const res = createClubAndSquadFromMaster(m, squadSize);
    clubs[res.club.id] = res.club;
    for (const p of res.players) players[p.id] = p;
  }

  return { clubs, players };
}
