// 移籍ウィンドウ・2段階交渉・クラブ間レンタル・CPU間移籍・世界移籍市場（縮小版+フリー）・施設投資エンジン
import { formatMoney, FACILITY_UPGRADE_COSTS, LEAGUE_CONFIGS, REGION_UNLOCK_LV } from './constants';
import { assignUniqueSquadNumber, autoPickLineup, calcOVR, clamp, estimateValueEurM, estimateWageEurM, generatePlayer, nextId, pick, randGauss } from './generator';
import { processWeeklyPlayerDevelopment } from './growth';
import { groupPlayersByClub } from './worldSim';
import type {
  Club,
  ClubFacilities,
  Division,
  DomesticDivision,
  MarketCandidate,
  NewsItem,
  PendingMidweekEvent,
  PendingTransfer,
  Player,
  Position,
  Region,
  SquadRole,
  TransferOffer,
  TransferRecord,
  TransferWindowStatus,
  WageTier,
} from './types';

export type TransferPriceTone = 'bargain' | 'good' | 'fair' | 'high' | 'overpriced';

export interface TransferPriceEval {
  label: string;
  tone: TransferPriceTone;
  diffPct: number;
}

export const WAGE_TIER_MULT: Record<WageTier, number> = {
  low: 0.85,
  standard: 1.0,
  high: 1.2,
  super: 1.45,
};

export const WAGE_TIER_LABELS: Record<WageTier, string> = {
  low: '控えめ (-15%)',
  standard: '標準提示',
  high: '好条件 (+20%)',
  super: '破格 (+45%)',
};

export const SQUAD_ROLE_LABELS: Record<SquadRole, string> = {
  key: '主力約束',
  rotation: 'ローテーション',
  prospect: '将来枠',
};

/** 移籍ウィンドウ状態の判定（夏：オフシーズン〜第4節 / 冬：第11〜14節 / それ以外は閉鎖） */
export function getTransferWindowStatus(
  round: number,
  pendingEvent: PendingMidweekEvent | null = null
): TransferWindowStatus {
  if ((round >= 23 && !pendingEvent) || round <= 4) return 'summer';
  if (round >= 11 && round <= 14) return 'winter';
  return 'closed';
}

export function getNextTransferWindow(round: number): 'winter' | 'summer' {
  return round >= 5 && round <= 10 ? 'winter' : 'summer';
}

export function getTransferWindowLabel(status: TransferWindowStatus): string {
  if (status === 'summer') return '夏移籍期間（開放中）';
  if (status === 'winter') return '冬移籍期間（開放中）';
  return '移籍期間外（事前合意のみ）';
}

/** 提示額が推定相場に対して適正か判定する（buy: 獲得側視点 / offer: 売却オファー側視点） */
export function evalTransferPrice(
  priceEurM: number,
  fairValueEurM: number,
  mode: 'buy' | 'offer' = 'buy'
): TransferPriceEval {
  if (mode === 'buy' && priceEurM <= 0) {
    return { label: 'フリー(0円)', tone: 'bargain', diffPct: -100 };
  }
  const base = Math.max(0.1, fairValueEurM);
  const ratio = priceEurM / base;
  const diffPct = Math.round((ratio - 1) * 100);

  if (mode === 'buy') {
    if (ratio <= 0.88) return { label: '超割安', tone: 'bargain', diffPct };
    if (ratio <= 0.96) return { label: '割安', tone: 'good', diffPct };
    if (ratio <= 1.08) return { label: '適正価格', tone: 'fair', diffPct };
    if (ratio <= 1.18) return { label: 'やや割高', tone: 'high', diffPct };
    return { label: '割高', tone: 'overpriced', diffPct };
  }

  if (ratio >= 1.25) return { label: '超高額・売り時', tone: 'bargain', diffPct };
  if (ratio >= 1.08) return { label: '好条件', tone: 'good', diffPct };
  if (ratio >= 0.95) return { label: '適正価格', tone: 'fair', diffPct };
  return { label: '安め', tone: 'overpriced', diffPct };
}

export type PaRank = 'S' | 'A' | 'B' | 'C' | 'D';

export function getPaRank(pa: number): PaRank {
  if (pa >= 86) return 'S';
  if (pa >= 80) return 'A';
  if (pa >= 74) return 'B';
  if (pa >= 68) return 'C';
  return 'D';
}

function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export interface ScoutedPaInfo {
  exact: boolean;
  pa: number;
  min: number;
  max: number;
  rank: PaRank;
  text: string;
  showGrowth: boolean;
}

export function getScoutedPaInfo(
  p: Pick<Player, 'id' | 'name' | 'potentialAbility'>,
  scoutLevel = 3
): ScoutedPaInfo {
  const pa = Math.round(p.potentialAbility);
  const rank = getPaRank(pa);
  if (scoutLevel >= 3) {
    return { exact: true, pa, min: pa, max: pa, rank, text: `潜在 ${pa}`, showGrowth: true };
  }
  const seed = hashStr(p.id || p.name);
  const width = scoutLevel === 2 ? 2 : 4;
  const offset = (seed % (width * 2 + 1)) - width;
  const center = pa + Math.round(offset * 0.5);
  const min = clamp(center - width, 50, pa);
  const max = clamp(center + width, pa, 99);
  return {
    exact: false,
    pa,
    min,
    max,
    rank,
    text: `推定 ${min}〜${max}`,
    showGrowth: false,
  };
}

export interface ScoutedOvrInfo {
  exact: boolean;
  ovr: number;
  min: number;
  max: number;
  text: string;
}

export function getScoutedOvrInfo(
  p: Pick<Player, 'id' | 'name' | 'ovr'>,
  scoutLevel = 3
): ScoutedOvrInfo {
  const ovr = Math.round(p.ovr);
  if (scoutLevel >= 2) {
    return { exact: true, ovr, min: ovr, max: ovr, text: `総合 ${ovr}` };
  }
  const seed = hashStr(`ovr_${p.id || p.name}`);
  const width = 4;
  const offset = (seed % 7) - 3;
  const center = ovr + offset;
  const min = clamp(center - width, 45, ovr);
  const max = clamp(center + width, ovr, 96);
  return {
    exact: false,
    ovr,
    min,
    max,
    text: `推定 ${min}〜${max}`,
  };
}

/** 縮小版「世界移籍市場（10名枠：未収録国の逸材8＋契約満了フリー2）」を生成 */
export function generateTransferMarket(scoutLv: number, clubDiv: DomesticDivision): MarketCandidate[] {
  const nonEuro: Region[] = ['SAM', 'EEU', 'NAM', 'AFR', 'EAS'];
  const unlockedNonEuro = nonEuro.filter((r) => REGION_UNLOCK_LV[r] <= scoutLv);
  const regionPool: Region[] = unlockedNonEuro.length > 0 ? unlockedNonEuro : ['ENG', 'WEU'];
  const positions: Position[] = ['GK', 'CB', 'SB', 'WB', 'DMF', 'CMF', 'OMF', 'WG', 'CF'];
  const list: MarketCandidate[] = [];

  for (let i = 0; i < 10; i++) {
    const isFreeAgent = i >= 8;
    const isYoungGem = i < 4;
    const isVeteranMentor = i === 7 || i === 9;
    const region = i === 8 && scoutLv <= 1 ? 'ENG' : pick(regionPool);
    const pos = pick(positions);
    const age = isYoungGem
      ? 18 + Math.floor(Math.random() * 4)
      : isVeteranMentor
      ? 28 + Math.floor(Math.random() * 5)
      : 22 + Math.floor(Math.random() * 7);
    const baseOvr = clubDiv === 'D1' ? 74 : clubDiv === 'D2' ? 67 : clubDiv === 'D3' ? 61 : 56;
    const minOvr = clubDiv === 'D4' ? 48 : clubDiv === 'D3' ? 52 : 58;
    const targetOVR = isFreeAgent
      ? clamp(Math.round(randGauss(baseOvr - 1, 3.8)), minOvr, 82)
      : isVeteranMentor
      ? clamp(Math.round(randGauss(baseOvr + 2, 2.5)), clubDiv === 'D4' ? 54 : clubDiv === 'D3' ? 60 : 66, 83)
      : clamp(Math.round(randGauss(isYoungGem ? baseOvr - 2 : baseOvr + 1, 4.2)), minOvr, 85);
    const forcePA = isYoungGem
      ? clamp(Math.round(targetOVR + 7 + Math.random() * 12), targetOVR + 4, 92)
      : undefined;

    const player = generatePlayer({
      clubId: isFreeAgent ? 'free' : 'market',
      number: 99,
      mainPosition: pos,
      targetOVR,
      age,
      region,
      forcePA,
      allowRarePlusBoost: isVeteranMentor && Math.random() < 0.45,
    });
    if (isVeteranMentor && player.professionalism < 7) {
      player.professionalism = 7 + Math.floor(Math.random() * 3);
    }
    const askingEurM = isFreeAgent
      ? 0
      : Math.max(0.5, Math.round(estimateValueEurM(player) * (0.76 + Math.random() * 0.45) * 10) / 10);
    list.push({
      id: nextId('mkt'),
      player,
      scoutLevel: scoutLv >= 4 ? 2 : 1,
      askingEurM,
      isFreeAgent,
      watchlisted: false,
      negotiationStatus: 'none',
    });
  }
  return list.sort((a, b) => Number(Boolean(b.isFreeAgent)) - Number(Boolean(a.isFreeAgent)) || b.player.ovr - a.player.ovr);
}

/** 市場リフレッシュ時に注目リスト（watchlisted）入り選手を最大6名まで引き継ぐ */
export function mergeMarketWithWatchlist(
  prevMarket: MarketCandidate[],
  freshMarket: MarketCandidate[]
): MarketCandidate[] {
  const kept = (prevMarket || [])
    .filter((c) => c.watchlisted)
    .slice(0, 6)
    .map((c) => ({ ...c, negotiationStatus: 'none' as const, counterEurM: undefined }));
  const keptIds = new Set(kept.map((c) => c.player.id));
  const combined = [...kept, ...freshMarket.filter((c) => !keptIds.has(c.player.id))];
  return combined.sort(
    (a, b) =>
      Number(Boolean(b.watchlisted)) - Number(Boolean(a.watchlisted)) ||
      Number(Boolean(b.isFreeAgent)) - Number(Boolean(a.isFreeAgent)) ||
      b.player.ovr - a.player.ovr
  );
}

/** 移籍市場での値引き交渉判定（互換＋フリー選手除外） */
export function evaluateMarketNegotiation(
  cand: MarketCandidate,
  discountPct: number,
  scoutLv: number
): { outcome: 'accepted' | 'counter' | 'rejected'; finalPriceEurM: number } {
  if (cand.isFreeAgent || cand.askingEurM <= 0) {
    return { outcome: 'accepted', finalPriceEurM: 0 };
  }
  const fairVal = estimateValueEurM(cand.player);
  const proposed = Math.max(0.4, Math.round(cand.askingEurM * (1 - discountPct / 100) * 10) / 10);
  const ratioToFair = proposed / Math.max(0.5, fairVal);
  const baseSuccess =
    (ratioToFair >= 1.05 ? 0.68 : ratioToFair >= 0.92 ? 0.48 : ratioToFair >= 0.80 ? 0.28 : 0.14) +
    (scoutLv - 1) * 0.05;
  const roll = Math.random();
  if (roll < clamp(baseSuccess, 0.12, 0.85)) {
    return { outcome: 'accepted', finalPriceEurM: proposed };
  }
  if (roll < clamp(baseSuccess + 0.34, 0.35, 0.95)) {
    const mid = Math.max(proposed + 0.1, Math.round(((cand.askingEurM + proposed) / 2) * 10) / 10);
    return { outcome: 'counter', finalPriceEurM: Math.min(cand.askingEurM, mid) };
  }
  return { outcome: 'rejected', finalPriceEurM: cand.askingEurM };
}

const DIVISION_TIER: Record<Division, number> = {
  D4: 0,
  D3: 1,
  D2: 2,
  D1: 3,
  INTL: 4,
};

function getClubPrestigeScore(club: Club): number {
  const lg = LEAGUE_CONFIGS[club.leagueId]?.prestige ?? 90;
  return (club.reputation ?? 60) * 0.8 + lg * 0.2;
}

/** 選手自身の移籍関心度（名声差・リーグ格差・年齢・役割・象徴特性）を算出 */
export function getPlayerTransferInterest(
  player: Player,
  sellerClub: Club,
  buyerClub: Club
): {
  score: number;
  level: 'high' | 'medium' | 'low' | 'none';
  label: string;
  desiredWageEurM: number;
  preferredRole: SquadRole;
  note: string;
} {
  const repDiff = getClubPrestigeScore(buyerClub) - getClubPrestigeScore(sellerClub);
  const divStep = DIVISION_TIER[buyerClub.division] - DIVISION_TIER[sellerClub.division];
  const isSymbol = player.skills.includes('クラブの象徴');
  const ageBonus = player.age <= 22 ? 8 : player.age >= 30 ? 10 : 0;
  const benchBonus = player.seasonApps === 0 ? 4 : player.seasonApps <= 3 ? 6 : 0;
  const sameDiv = sellerClub.leagueId === buyerClub.leagueId && sellerClub.division === buyerClub.division;
  const divBonus =
    divStep > 0 ? Math.min(12, divStep * 6) : divStep < 0 ? Math.max(-18, divStep * 6) : sameDiv ? 4 : 0;
  const base = 56 + repDiff * 1.2 + divBonus + ageBonus + benchBonus - (isSymbol ? 22 : 0);
  const score = clamp(Math.round(base), 5, 99);

  const desiredRole: SquadRole =
    player.ovr >= buyerClub.baseOvr - 1
      ? 'key'
      : player.age <= 21
      ? 'prospect'
      : 'rotation';
  const baseWage = Math.max(0.15, estimateWageEurM(player));
  const movePremium = repDiff < -10 ? 1.25 : repDiff < 0 ? 1.12 : repDiff > 12 ? 0.96 : 1.04;
  const desiredWageEurM = Math.max(0.15, Math.round(baseWage * movePremium * 100) / 100);

  if (score >= 70) {
    return {
      score,
      level: 'high',
      label: '移籍に前向き',
      desiredWageEurM,
      preferredRole: desiredRole,
      note: repDiff >= 8 ? 'ステップアップを強く希望しています。' : '新天地での挑戦に関心を示しています。',
    };
  }
  if (score >= 48) {
    return {
      score,
      level: 'medium',
      label: '条件次第で検討',
      desiredWageEurM,
      preferredRole: desiredRole,
      note: '年俸や起用役割の条件が合えば合意可能です。',
    };
  }
  if (score >= 28) {
    return {
      score,
      level: 'low',
      label: 'やや消極的',
      desiredWageEurM,
      preferredRole: desiredRole,
      note: isSymbol ? '現クラブへの愛着が強く破格条件が必要です。' : '格下への移籍に迷いがあります。好条件なら動きます。',
    };
  }
  return {
    score,
    level: 'none',
    label: '関心なし',
    desiredWageEurM,
    preferredRole: desiredRole,
    note: 'クラブの格差が大きく、現時点では移籍を望んでいません。',
  };
}

/** 他クラブ所属選手の引き抜き想定移籍金を算出 */
export function getRivalTransferFee(p: Player, sellerClub: Club, buyerClub: Club): number {
  const fair = estimateValueEurM(p);
  const gap = DIVISION_TIER[sellerClub.division] - DIVISION_TIER[buyerClub.division];
  const repGap = (sellerClub.reputation ?? 60) - (buyerClub.reputation ?? 60);
  const lgMul =
    sellerClub.leagueId === 'ENG' ? 1.12
    : sellerClub.leagueId === 'ESP' || sellerClub.leagueId === 'GER' || sellerClub.leagueId === 'ITA' ? 1.04
    : sellerClub.leagueId === 'EUR' ? 0.90
    : 0.98;
  const gapMul = gap >= 2 ? 1.38 : gap === 1 ? 1.22 : gap === 0 ? 1.08 : 0.98;
  const repMul = clamp(1 + repGap * 0.004, 0.92, 1.28);
  const symbolMul = p.skills.includes('クラブの象徴') ? 1.32 : 1.0;
  const youngMul = p.age <= 21 && p.potentialAbility >= 82 ? 1.18 : 1.0;
  return Math.max(0.8, Math.round(fair * lgMul * gapMul * repMul * symbolMul * youngMul * 10) / 10);
}

/** 互換用：シンプルな他クラブオファー判定 */
export function evaluateRivalTransferBid(opts: {
  player: Player;
  sellerClub: Club;
  buyerClub: Club;
  sellerSquad: Player[];
  offerEurM: number;
  scoutLv: number;
}): { accepted: boolean; reason: string; expectedEurM: number } {
  const res = evaluateClubTransferOffer(opts);
  return { accepted: res.outcome === 'accepted', reason: res.reason, expectedEurM: res.expectedEurM };
}

/** 2段階交渉 Step 1：クラブ間移籍金交渉（即時合意／カウンター／拒否） */
export function evaluateClubTransferOffer(opts: {
  player: Player;
  sellerClub: Club;
  buyerClub: Club;
  sellerSquad: Player[];
  offerEurM: number;
  scoutLv: number;
}): {
  outcome: 'accepted' | 'counter' | 'rejected';
  agreedFeeEurM: number;
  counterFeeEurM?: number;
  reason: string;
  expectedEurM: number;
} {
  const { player, sellerClub, buyerClub, sellerSquad, offerEurM, scoutLv } = opts;
  const expectedEurM = getRivalTransferFee(player, sellerClub, buyerClub);
  const activeSq = sellerSquad.filter((x) => !x.isAcademy && !x.isLoanedOut);
  const minSquad = sellerClub.leagueId === buyerClub.leagueId ? 18 : 16;
  if (activeSq.length <= minSquad) {
    return {
      outcome: 'rejected',
      agreedFeeEurM: 0,
      reason: `${sellerClub.name}は選手層が手薄なため放出を断りました。`,
      expectedEurM,
    };
  }
  if (player.mainPosition === 'GK' && activeSq.filter((x) => x.mainPosition === 'GK').length <= 2) {
    return {
      outcome: 'rejected',
      agreedFeeEurM: 0,
      reason: `${sellerClub.name}は控えGK不足のため交渉を拒否しました。`,
      expectedEurM,
    };
  }
  const ratio = offerEurM / Math.max(0.5, expectedEurM);
  const isSymbol = player.skills.includes('クラブの象徴');
  const repGap = (sellerClub.reputation ?? 60) - (buyerClub.reputation ?? 60);
  const repPen = repGap > 12 ? -0.18 : repGap > 4 ? -0.08 : 0.04;
  const chance = clamp(
    (ratio >= 1.15 ? 0.90 : ratio >= 1.0 ? 0.72 : ratio >= 0.88 ? 0.44 : 0.14) +
      (scoutLv - 1) * 0.04 +
      repPen -
      (isSymbol ? 0.22 : 0),
    0.05,
    0.96
  );

  const roll = Math.random();
  if (roll < chance) {
    return {
      outcome: 'accepted',
      agreedFeeEurM: Math.round(offerEurM * 10) / 10,
      reason: `${sellerClub.name}が移籍金 ${formatMoney(offerEurM)} でクラブ間合意しました！個人交渉へ進めます。`,
      expectedEurM,
    };
  }
  if (ratio >= 0.78 && roll < Math.min(0.95, chance + 0.36)) {
    const counter = Math.max(
      Math.round((offerEurM + 0.2) * 10) / 10,
      Math.round(expectedEurM * (isSymbol ? 1.15 : 1.04) * 10) / 10
    );
    return {
      outcome: 'counter',
      agreedFeeEurM: 0,
      counterFeeEurM: counter,
      reason: `${sellerClub.name}からカウンター提示：${formatMoney(counter)} なら放出に応じます。`,
      expectedEurM,
    };
  }
  return {
    outcome: 'rejected',
    agreedFeeEurM: 0,
    reason: isSymbol
      ? `${sellerClub.name}はクラブの象徴である${player.name}の放出を拒否しました。`
      : `${sellerClub.name}は提示額に納得せず交渉を打ち切りました（目安 ${formatMoney(expectedEurM)}）。`,
    expectedEurM,
  };
}

/** 2段階交渉 Step 2：個人条件交渉（年俸ランク × 起用役割） */
export function evaluatePersonalTerms(opts: {
  player: Player;
  sellerClub: Club;
  buyerClub: Club;
  wageTier: WageTier;
  squadRole: SquadRole;
  isFreeAgent?: boolean;
}): {
  accepted: boolean;
  agreedWageEurM: number;
  reason: string;
} {
  const { player, sellerClub, buyerClub, wageTier, squadRole, isFreeAgent = false } = opts;
  const interest = isFreeAgent
    ? {
        score: 76,
        level: 'high' as const,
        desiredWageEurM: Math.max(0.15, Math.round(estimateWageEurM(player) * 1.05 * 100) / 100),
        preferredRole: (player.ovr >= buyerClub.baseOvr ? 'key' : 'rotation') as SquadRole,
      }
    : getPlayerTransferInterest(player, sellerClub, buyerClub);

  const offeredWage = Math.max(0.12, Math.round(interest.desiredWageEurM * WAGE_TIER_MULT[wageTier] * 100) / 100);
  const roleOrder: Record<SquadRole, number> = { prospect: 1, rotation: 2, key: 3 };
  const roleDiff = roleOrder[squadRole] - roleOrder[interest.preferredRole];
  const roleBonus = roleDiff >= 1 ? 14 : roleDiff === 0 ? 4 : -18;
  const wageBonus = wageTier === 'super' ? 32 : wageTier === 'high' ? 16 : wageTier === 'standard' ? 2 : -22;

  const score = interest.score + roleBonus + wageBonus;
  if (interest.score < 22 && wageTier !== 'super') {
    return {
      accepted: false,
      agreedWageEurM: 0,
      reason: `${player.name}はクラブの格差を理由に加入を辞退しました（破格年俸が必要）。`,
    };
  }
  if (score >= 52) {
    return {
      accepted: true,
      agreedWageEurM: offeredWage,
      reason: `${player.name}が年俸 ${formatMoney(offeredWage)}・${SQUAD_ROLE_LABELS[squadRole]} で個人合意しました！`,
    };
  }
  return {
    accepted: false,
    agreedWageEurM: 0,
    reason:
      roleDiff < 0
        ? `${player.name}は起用役割（${SQUAD_ROLE_LABELS[interest.preferredRole]}相当を希望）に不満を示し交渉決裂しました。`
        : `${player.name}は提示年俸 ${formatMoney(offeredWage)} に納得せず断りました（希望目安 ${formatMoney(interest.desiredWageEurM)}）。`,
  };
}

/** クラブ間レンタル放出先の候補（国内外4〜5クラブ）を選定 */
export function findLoanOutDestinations(
  player: Player,
  ownerClub: Club,
  clubs: Record<string, Club>,
  players: Record<string, Player>
): Club[] {
  const byClub = groupPlayersByClub(players);
  const candidates = Object.values(clubs).filter((c) => {
    if (c.id === ownerClub.id) return false;
    const sq = byClub.get(c.id) ?? [];
    if (sq.length >= 26) return false;
    // 選手が試合に出られる戦力帯（クラブ基準OVRより高すぎず低すぎない）
    const diff = player.ovr - c.baseOvr;
    return diff >= -6 && diff <= 8 && c.baseOvr <= ownerClub.baseOvr + 1;
  });
  const pool = candidates.length > 0
    ? candidates
    : Object.values(clubs).filter((c) => c.id !== ownerClub.id && (c.division === 'D2' || c.division === 'D3' || c.division === 'D4'));

  const domestic = pool.filter((c) => c.leagueId === ownerClub.leagueId);
  const abroad = pool.filter((c) => c.leagueId !== ownerClub.leagueId);
  const result: Club[] = [];
  const used = new Set<string>();
  const add = (c: Club | undefined) => {
    if (!c || used.has(c.id)) return;
    result.push(c);
    used.add(c.id);
  };
  domestic.sort((a, b) => Math.abs(player.ovr - a.baseOvr) - Math.abs(player.ovr - b.baseOvr));
  abroad.sort((a, b) => Math.abs(player.ovr - a.baseOvr) - Math.abs(player.ovr - b.baseOvr));
  add(domestic[0]);
  add(domestic[1]);
  add(abroad[0]);
  add(abroad[1]);
  add(abroad[2] ?? domestic[2]);
  return result.slice(0, 5);
}

/** 買取オプション付きレンタル獲得（他クラブの24歳以下または控え選手） */
export function evaluateLoanInOffer(opts: {
  player: Player;
  sellerClub: Club;
  buyerClub: Club;
  sellerSquad: Player[];
}): {
  accepted: boolean;
  loanFeeEurM: number;
  buyOptionEurM: number;
  reason: string;
} {
  const { player, sellerClub, buyerClub, sellerSquad } = opts;
  const fair = estimateValueEurM(player);
  const loanFeeEurM = Math.max(0.3, Math.round(fair * 0.14 * 10) / 10);
  const buyOptionEurM = Math.max(1.0, Math.round(fair * 1.15 * 10) / 10);
  const activeSq = sellerSquad.filter((x) => !x.isAcademy && !x.isLoanedOut);
  if (activeSq.length <= 16) {
    return { accepted: false, loanFeeEurM, buyOptionEurM, reason: `${sellerClub.name}は人数不足でレンタル放出を断りました。` };
  }
  if (player.mainPosition === 'GK' && activeSq.filter((x) => x.mainPosition === 'GK').length <= 2) {
    return { accepted: false, loanFeeEurM, buyOptionEurM, reason: `${sellerClub.name}は控えGK不足のため放出できません。` };
  }
  if (player.skills.includes('クラブの象徴')) {
    return { accepted: false, loanFeeEurM, buyOptionEurM, reason: `${sellerClub.name}はクラブの象徴のレンタル放出を拒否しました。` };
  }
  const isStarter = player.ovr >= sellerClub.baseOvr + 1;
  const youngBonus = player.age <= 22 ? 0.30 : player.age <= 24 ? 0.12 : -0.25;
  const repBonus = buyerClub.reputation >= sellerClub.reputation - 8 ? 0.12 : -0.10;
  const chance = clamp(0.62 + youngBonus + repBonus - (isStarter ? 0.32 : 0), 0.12, 0.94);
  if (Math.random() < chance) {
    return {
      accepted: true,
      loanFeeEurM,
      buyOptionEurM,
      reason: `${sellerClub.name}がレンタル放出（レンタル料 ${formatMoney(loanFeeEurM)}／買取OP ${formatMoney(buyOptionEurM)}）を承諾しました！`,
    };
  }
  return {
    accepted: false,
    loanFeeEurM,
    buyOptionEurM,
    reason: isStarter
      ? `${sellerClub.name}は主力の${player.name}をレンタル放出する意思がありません。`
      : `${sellerClub.name}は条件面からレンタル合意を見送りました。`,
  };
}

/** 事前合意（pendingTransfers）を冬/夏ウィンドウ開幕時に執行する */
export function executePendingTransfers(opts: {
  pendingTransfers: PendingTransfer[];
  targetWindow: 'winter' | 'summer';
  clubs: Record<string, Club>;
  players: Record<string, Player>;
  transferLog: TransferRecord[];
  season: number;
  round: number;
  playerClubId: string;
  newsOut: NewsItem[];
}): PendingTransfer[] {
  const { pendingTransfers, targetWindow, clubs, players, transferLog, season, round, playerClubId, newsOut } = opts;
  const remaining: PendingTransfer[] = [];

  for (const pt of pendingTransfers) {
    if (pt.targetWindow !== targetWindow) {
      remaining.push(pt);
      continue;
    }
    const buyer = clubs[pt.toClubId];
    const seller = clubs[pt.fromClubId];
    if (!buyer) continue;
    const buyerSq = Object.values(players).filter((p) => p.clubId === buyer.id && !p.isAcademy);

    if (buyerSq.length >= 40) {
      buyer.budgetEurM = Math.round((buyer.budgetEurM + pt.feeEurM) * 10) / 10;
      if (pt.toClubId === playerClubId) {
        newsOut.push({
          id: nextId('news'),
          season,
          round,
          category: 'transfer',
          title: `事前合意破棄：${pt.playerName}（登録上限40名）`,
          detail: `登録枠が空いていなかったため移籍が取り消され、${formatMoney(pt.feeEurM)} が返金されました。`,
        });
      }
      continue;
    }

    if (pt.kind === 'market_buy' && pt.marketCandidate) {
      const p = structuredClone(pt.marketCandidate.player);
      p.clubId = buyer.id;
      p.wageAnnualEurM = pt.wageEurM;
      p.squadRole = pt.squadRole;
      p.number = assignUniqueSquadNumber(buyerSq, p.number);
      p.seasonStartAttributes = { ...p.attributes };
      p.seasonStartPa = p.potentialAbility;
      players[p.id] = p;
      transferLog.unshift({
        id: nextId('tr'),
        season,
        round,
        window: targetWindow,
        kind: pt.marketCandidate.isFreeAgent ? 'free' : 'permanent',
        playerId: p.id,
        playerName: p.name,
        pos: p.mainPosition,
        age: p.age,
        ovr: Math.round(p.ovr),
        fromClubId: pt.fromClubId,
        fromClubName: pt.fromClubName,
        toClubId: buyer.id,
        toClubName: buyer.name,
        toLeagueId: buyer.leagueId,
        feeEurM: pt.feeEurM,
      });
      if (pt.toClubId === playerClubId) {
        newsOut.push({
          id: nextId('news'),
          season,
          round,
          category: 'transfer',
          title: `正式加入：${p.name}（事前合意完了）`,
          detail: `移籍ウィンドウ開幕に伴い #${p.number} としてチームへ合流しました！`,
        });
      }
      continue;
    }

    const p = players[pt.playerId];
    if (!p || p.clubId !== pt.fromClubId) {
      buyer.budgetEurM = Math.round((buyer.budgetEurM + pt.feeEurM) * 10) / 10;
      if (pt.toClubId === playerClubId) {
        newsOut.push({
          id: nextId('news'),
          season,
          round,
          category: 'transfer',
          title: `事前合意取消：${pt.playerName}`,
          detail: `対象選手の所属が変更されたため合意が取り消され、${formatMoney(pt.feeEurM)} が返金されました。`,
        });
      }
      continue;
    }

    if (seller) {
      seller.budgetEurM = Math.round((seller.budgetEurM + pt.feeEurM) * 10) / 10;
      seller.mentoringPairs = seller.mentoringPairs.filter((mp) => mp.mentorId !== p.id && mp.menteeId !== p.id);
    }

    if (pt.kind === 'loan_in') {
      p.loanFromClubId = pt.fromClubId;
      p.loanBuyOptionEurM = pt.buyOptionEurM;
      p.isLoanedOut = false;
      p.clubId = buyer.id;
      p.number = assignUniqueSquadNumber(buyerSq, p.number);
    } else {
      p.loanFromClubId = undefined;
      p.loanBuyOptionEurM = undefined;
      p.isLoanedOut = false;
      p.clubId = buyer.id;
      p.wageAnnualEurM = pt.wageEurM;
      p.squadRole = pt.squadRole;
      p.number = assignUniqueSquadNumber(buyerSq, p.number);
    }

    if (seller) {
      const sSq = Object.values(players).filter((x) => x.clubId === seller.id && !x.isAcademy);
      const picked = autoPickLineup(sSq, seller.tactics.formation);
      seller.tactics.lineupIds = picked.lineupIds;
      seller.tactics.benchIds = picked.benchIds;
    }

    transferLog.unshift({
      id: nextId('tr'),
      season,
      round,
      window: targetWindow,
      kind: pt.kind === 'loan_in' ? 'loan' : 'permanent',
      playerId: p.id,
      playerName: p.name,
      pos: p.mainPosition,
      age: p.age,
      ovr: Math.round(p.ovr),
      fromClubId: pt.fromClubId,
      fromClubName: seller?.name ?? pt.fromClubName,
      fromLeagueId: seller?.leagueId,
      toClubId: buyer.id,
      toClubName: buyer.name,
      toLeagueId: buyer.leagueId,
      feeEurM: pt.feeEurM,
    });
    if (pt.toClubId === playerClubId) {
      newsOut.push({
        id: nextId('news'),
        season,
        round,
        category: 'transfer',
        title: pt.kind === 'loan_in' ? `レンタル合流：${p.name}` : `正式加入：${p.name}（事前合意完了）`,
        detail: `${seller?.name ?? pt.fromClubName} から #${p.number} として加入しました！`,
      });
    }
  }
  return remaining;
}

/** 夏・冬ウィンドウでのCPUクラブ間移籍（国内＋リーグ間・各クラブ上限あり） */
export function processCpuTransferWindow(opts: {
  window: 'summer' | 'winter';
  clubs: Record<string, Club>;
  players: Record<string, Player>;
  playerClubId: string;
  pendingTransfers: PendingTransfer[];
  transferLog: TransferRecord[];
  season: number;
  round: number;
  newsOut: NewsItem[];
}): void {
  const { window, clubs, players, playerClubId, pendingTransfers, transferLog, season, round, newsOut } = opts;
  const targetDeals = window === 'summer' ? 24 : 14;
  const byClub = groupPlayersByClub(players);
  const blockedIds = new Set(pendingTransfers.map((pt) => pt.playerId));
  const soldCount = new Map<string, number>();
  const boughtCount = new Map<string, number>();
  const clubList = Object.values(clubs).filter((c) => c.id !== playerClubId);
  if (clubList.length < 2) return;

  const majorDeals: TransferRecord[] = [];
  let done = 0;
  let attempts = 0;

  while (done < targetDeals && attempts < targetDeals * 8) {
    attempts++;
    const buyer = pick(clubList);
    if ((boughtCount.get(buyer.id) ?? 0) >= 2) continue;
    const bSq = byClub.get(buyer.id) ?? [];
    if (bSq.length >= 26) continue;
    if (buyer.budgetEurM < 3) continue;

    // 買い手より少し下〜同格の他クラブを探す（リーグ間移籍が多めになるよう調整）
    const cross = Math.random() < 0.58;
    const sellers = clubList.filter((c) => {
      if (c.id === buyer.id) return false;
      if (cross && c.leagueId === buyer.leagueId) return false;
      if ((soldCount.get(c.id) ?? 0) >= 2) return false;
      const sq = byClub.get(c.id) ?? [];
      if (sq.length <= 18) return false;
      return c.baseOvr <= buyer.baseOvr + 2.5 && c.baseOvr >= buyer.baseOvr - 12;
    });
    if (sellers.length === 0) continue;
    const seller = pick(sellers);
    const sSq = (byClub.get(seller.id) ?? []).filter(
      (p) =>
        !p.loanFromClubId &&
        !p.isLoanedOut &&
        !blockedIds.has(p.id) &&
        !p.skills.includes('クラブの象徴') &&
        p.age >= 19 &&
        p.age <= 30
    );
    const fit = sSq.filter((p) => {
      if (p.mainPosition === 'GK' && (byClub.get(seller.id) ?? []).filter((x) => x.mainPosition === 'GK').length <= 2) {
        return false;
      }
      return p.ovr >= buyer.baseOvr - 4 && p.ovr <= buyer.baseOvr + 6;
    });
    if (fit.length === 0) continue;

    const target = pick(fit);
    const fee = getRivalTransferFee(target, seller, buyer);
    if (fee > buyer.budgetEurM * 0.72) continue;

    // 実行
    buyer.budgetEurM = Math.round((buyer.budgetEurM - fee) * 10) / 10;
    seller.budgetEurM = Math.round((seller.budgetEurM + fee) * 10) / 10;
    const sArr = byClub.get(seller.id);
    if (sArr) {
      const idx = sArr.findIndex((x) => x.id === target.id);
      if (idx >= 0) sArr.splice(idx, 1);
    }
    target.clubId = buyer.id;
    target.number = assignUniqueSquadNumber(bSq, target.number);
    target.wageAnnualEurM = estimateWageEurM(target);
    bSq.push(target);
    seller.mentoringPairs = seller.mentoringPairs.filter((mp) => mp.mentorId !== target.id && mp.menteeId !== target.id);
    blockedIds.add(target.id);

    const rec: TransferRecord = {
      id: nextId('tr'),
      season,
      round,
      window,
      kind: 'permanent',
      playerId: target.id,
      playerName: target.name,
      pos: target.mainPosition,
      age: target.age,
      ovr: Math.round(target.ovr),
      fromClubId: seller.id,
      fromClubName: seller.name,
      fromLeagueId: seller.leagueId,
      toClubId: buyer.id,
      toClubName: buyer.name,
      toLeagueId: buyer.leagueId,
      feeEurM: fee,
    };
    transferLog.unshift(rec);
    majorDeals.push(rec);
    soldCount.set(seller.id, (soldCount.get(seller.id) ?? 0) + 1);
    boughtCount.set(buyer.id, (boughtCount.get(buyer.id) ?? 0) + 1);
    done++;
  }

  // 上位3〜4件の高額移籍をニュースへ掲載
  const topNews = majorDeals.sort((a, b) => b.feeEurM - a.feeEurM).slice(0, 3);
  for (const d of topNews) {
    newsOut.push({
      id: nextId('news'),
      season,
      round,
      category: 'transfer',
      title: `大型移籍：${d.playerName} が ${d.toClubName} へ（${formatMoney(d.feeEurM)}）`,
      detail: `${d.fromClubName}（${d.fromLeagueId ?? ''}）→ ${d.toClubName}（${d.toLeagueId ?? ''}）へ${window === 'summer' ? '夏' : '冬'}の完全移籍が成立。`,
    });
  }

  // 移籍履歴は最新120件に維持して容量膨張を防止
  if (transferLog.length > 120) {
    transferLog.length = 120;
  }
}

/** 活躍した自クラブ選手に対する国内外他クラブからの引き抜きオファー抽選 */
export function maybeGenerateIncomingOffers(opts: {
  clubs: Record<string, Club>;
  players: Record<string, Player>;
  playerClubId: string;
  existingOffers: TransferOffer[];
  season: number;
  round: number;
  newsOut: NewsItem[];
}): TransferOffer[] {
  const { clubs, players, playerClubId, season, round, newsOut } = opts;
  const offers = opts.existingOffers.filter(
    (o) => players[o.playerId]?.clubId === playerClubId && !players[o.playerId]?.isLoanedOut && !players[o.playerId]?.loanFromClubId
  );
  if (offers.length >= 3 || round < 4 || round > 20) return offers;
  // ウィンドウ閉鎖中はオファー頻度を抑制
  const win = getTransferWindowStatus(round);
  if (win === 'closed' && Math.random() > 0.35) return offers;

  const myClub = clubs[playerClubId];
  const minYoungOvr =
    myClub.division === 'D4' ? 59 : myClub.division === 'D3' ? 64 : myClub.division === 'D2' ? 70 : 77;
  const candidates = Object.values(players).filter(
    (p) =>
      p.clubId === playerClubId &&
      !p.isLoanedOut &&
      !p.loanFromClubId &&
      !offers.some((o) => o.playerId === p.id) &&
      !(p.skills.includes('クラブの象徴') && Math.random() < 0.78) &&
      ((p.age <= 24 && p.ovr >= minYoungOvr) ||
        (p.seasonApps >= 4 && p.seasonRatingSum / p.seasonApps >= 7.15))
  );

  if (candidates.length === 0 || Math.random() > 0.24) return offers;

  const target = pick(candidates);
  const myPres = getClubPrestigeScore(myClub);
  const buyers = Object.values(clubs).filter((c) => {
    if (c.id === playerClubId) return false;
    return getClubPrestigeScore(c) >= myPres - 2 && c.budgetEurM >= Math.max(2, estimateValueEurM(target) * 0.8);
  });
  if (buyers.length === 0) return offers;
  const buyer = pick(buyers);

  const val = estimateValueEurM(target);
  const offerEurM = Math.max(1.0, Math.round(val * (0.92 + Math.random() * 0.5) * 10) / 10);

  const offer: TransferOffer = {
    id: nextId('off'),
    playerId: target.id,
    fromClubId: buyer.id,
    fromClubName: `${buyer.name}（${LEAGUE_CONFIGS[buyer.leagueId]?.name ?? buyer.country ?? ''}）`,
    offerEurM,
    roundCreated: round,
  };
  offers.unshift(offer);

  newsOut.push({
    id: nextId('news'),
    season,
    round,
    category: 'transfer',
    title: `移籍オファー到着：${target.name} に ${formatMoney(offerEurM)}！`,
    detail: `${offer.fromClubName} が ${target.name}（${target.age}歳・OVR ${Math.round(target.ovr)}）の獲得を打診してきました。`,
  });

  return offers;
}

/** 互換用：旧レンタル武者修行選手の週間成長＆仮想出場成績 */
export function processLoanedOutPlayersWeekly(opts: {
  players: Record<string, Player>;
  club: Club;
  season: number;
  round: number;
  newsOut: NewsItem[];
}): void {
  const { players, club, season, round, newsOut } = opts;
  for (const p of Object.values(players)) {
    if (p.clubId !== club.id || !p.isLoanedOut || p.loanFromClubId) continue;
    const rating = clamp(Math.round((6.8 + (p.ovr - 64) * 0.05 + randGauss(0, 0.5)) * 10) / 10, 5.5, 9.2);
    p.loanApps = (p.loanApps || 0) + 1;
    p.loanRatingSum = (p.loanRatingSum || 0) + rating;
    if ((p.mainPosition === 'CF' || p.mainPosition === 'WG' || p.mainPosition === 'OMF') && Math.random() < 0.32) {
      p.loanGoals = (p.loanGoals || 0) + 1;
    }
    const prevChem = p.chemistry;
    const loanClub: Club = { ...club, weeklyTraining: 'balanced' };
    p.fatigue = Math.min(p.fatigue, 42);
    processWeeklyPlayerDevelopment({
      player: p,
      club: loanClub,
      playedMinutes: 85,
      matchRating: rating,
      season,
      round,
      isPlayerClub: true,
      newsOut,
    });
    p.fatigue = Math.min(p.fatigue, 48);
    p.chemistry = prevChem;
    p.ovr = calcOVR(p.attributes, p.mainPosition);
  }
}

export function getFacilityUpgradeCost(currentLv: number): number | null {
  if (currentLv >= 5) return null;
  return FACILITY_UPGRADE_COSTS[currentLv] ?? null;
}

export function upgradeClubFacility(
  club: Club,
  key: keyof ClubFacilities
): { ok: boolean; cost: number; error?: string } {
  const cur = club.facilities[key];
  const cost = getFacilityUpgradeCost(cur);
  if (cost === null) return { ok: false, cost: 0, error: 'すでに最高レベル（Lv.5）です。' };
  if (club.budgetEurM < cost) return { ok: false, cost, error: `予算が不足しています（必要: ${formatMoney(cost)}）。` };
  club.budgetEurM = Math.round((club.budgetEurM - cost) * 10) / 10;
  club.facilities[key] = cur + 1;
  return { ok: true, cost };
}
