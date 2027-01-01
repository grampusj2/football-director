// 世界移籍市場・レンタル武者修行・メガクラブ引き抜きオファー・施設投資エンジン
import { formatMoney,  FACILITY_UPGRADE_COSTS, REGION_UNLOCK_LV } from './constants';
import { calcOVR, clamp, estimateValueEurM, generatePlayer, nextId, pick, randGauss } from './generator';
import { processWeeklyPlayerDevelopment } from './growth';
import type {
  Club,
  ClubFacilities,
  Division,
  DomesticDivision,
  MarketCandidate,
  NewsItem,
  Player,
  Position,
  Region,
  TransferOffer,
} from './types';

export type TransferPriceTone = 'bargain' | 'good' | 'fair' | 'high' | 'overpriced';

export interface TransferPriceEval {
  label: string;
  tone: TransferPriceTone;
  diffPct: number;
}

/** 提示額が推定相場に対して適正か判定する（buy: 獲得側視点 / offer: 売却オファー側視点） */
export function evalTransferPrice(
  priceEurM: number,
  fairValueEurM: number,
  mode: 'buy' | 'offer' = 'buy'
): TransferPriceEval {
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

/** スカウト調査レベルに応じたポテンシャル表示（Lv1/Lv2は選手ID由来の決定論レンジでブレ防止） */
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
  // シードで中心位置をずらし、毎回再描画で数値が揺れないようにする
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

/** スカウト調査レベルに応じた総合力表示（未調査時は選手ID由来の偏りレンジで暗算防止） */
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
  const offset = (seed % 7) - 3; // -3..+3 の非対称オフセット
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

/** スカウト網Lvに応じて全世界の移籍市場候補を生成 */
export function generateTransferMarket(scoutLv: number, clubDiv: DomesticDivision): MarketCandidate[] {
  const unlockedRegions = (Object.keys(REGION_UNLOCK_LV) as Region[]).filter(
    (r) => REGION_UNLOCK_LV[r] <= scoutLv
  );
  const positions: Position[] = ['GK', 'CB', 'SB', 'WB', 'DMF', 'CMF', 'OMF', 'WG', 'CF'];
  const list: MarketCandidate[] = [];

  for (let i = 0; i < 18; i++) {
    const region = pick(unlockedRegions);
    const pos = pick(positions);
    const isYoungGem = i < 6;
    // 1〜2枠は師匠要員にもなる「熟練の名手（29〜33歳）」枠としてレア(金)持ちが出やすい
    const isVeteranMentor = i === 16 || (i === 17 && scoutLv >= 3);
    const isStarSlot = i === 15 && (clubDiv === 'D1' || scoutLv >= 3);
    const age = isYoungGem
      ? 18 + Math.floor(Math.random() * 4)
      : isVeteranMentor
      ? 29 + Math.floor(Math.random() * 5)
      : 22 + Math.floor(Math.random() * 8);
    const baseOvr = clubDiv === 'D1' ? 74 : clubDiv === 'D2' ? 67 : 61;
    const minOvr = clubDiv === 'D3' ? 52 : 58;
    const targetOVR = isStarSlot
      ? clamp(Math.round(randGauss(baseOvr + 6, 2.5)), clubDiv === 'D3' ? 63 : 70, 88)
      : isVeteranMentor
      ? clamp(Math.round(randGauss(baseOvr + 3, 2.5)), clubDiv === 'D3' ? 60 : 67, 83)
      : clamp(Math.round(randGauss(isYoungGem ? baseOvr - 3 : baseOvr + 2, 4.5)), minOvr, 86);
    const forcePA = isYoungGem
      ? clamp(Math.round(targetOVR + 7 + Math.random() * 12), targetOVR + 4, 92)
      : undefined;

    const player = generatePlayer({
      clubId: 'market',
      number: 99,
      mainPosition: pos,
      targetOVR,
      age,
      region,
      forcePA,
      allowRarePlusBoost: (isVeteranMentor && Math.random() < 0.6) || (isStarSlot && Math.random() < 0.5),
    });
    if (isVeteranMentor && player.professionalism < 7) {
      player.professionalism = 7 + Math.floor(Math.random() * 3);
    }
    const askingEurM = Math.max(0.5, Math.round(estimateValueEurM(player) * (0.78 + Math.random() * 0.5) * 10) / 10);
    list.push({
      id: nextId('mkt'),
      player,
      scoutLevel: scoutLv >= 4 ? 2 : 1,
      askingEurM,
      watchlisted: false,
      negotiationStatus: 'none',
    });
  }
  return list.sort((a, b) => b.player.ovr - a.player.ovr);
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
  return combined.sort((a, b) => Number(Boolean(b.watchlisted)) - Number(Boolean(a.watchlisted)) || b.player.ovr - a.player.ovr);
}

/** 移籍市場での値引き交渉判定 */
export function evaluateMarketNegotiation(
  cand: MarketCandidate,
  discountPct: number,
  scoutLv: number
): { outcome: 'accepted' | 'counter' | 'rejected'; finalPriceEurM: number } {
  const fairVal = estimateValueEurM(cand.player);
  const proposed = Math.max(0.4, Math.round(cand.askingEurM * (1 - discountPct / 100) * 10) / 10);
  const ratioToFair = proposed / Math.max(0.5, fairVal);
  // 相場に対して割高な提示額ほど値引きが通りやすく、スカウト網Lvも交渉力に寄与
  const baseSuccess =
    (ratioToFair >= 1.05 ? 0.68 : ratioToFair >= 0.92 ? 0.48 : ratioToFair >= 0.80 ? 0.28 : 0.14) +
    (scoutLv - 1) * 0.05;
  const roll = Math.random();
  if (roll < clamp(baseSuccess, 0.12, 0.85)) {
    return { outcome: 'accepted', finalPriceEurM: proposed };
  }
  if (roll < clamp(baseSuccess + 0.34, 0.35, 0.95)) {
    const mid = Math.max(
      proposed + 0.1,
      Math.round(((cand.askingEurM + proposed) / 2) * 10) / 10
    );
    return { outcome: 'counter', finalPriceEurM: Math.min(cand.askingEurM, mid) };
  }
  return { outcome: 'rejected', finalPriceEurM: cand.askingEurM };
}

const DIVISION_TIER: Record<Division, number> = {
  D3: 1,
  D2: 2,
  D1: 3,
  INTL: 4,
};

/** 他クラブ所属選手の引き抜き想定移籍金を算出 */
export function getRivalTransferFee(p: Player, sellerClub: Club, buyerClub: Club): number {
  const fair = estimateValueEurM(p);
  const gap = DIVISION_TIER[sellerClub.division] - DIVISION_TIER[buyerClub.division];
  const divMul =
    sellerClub.division === 'INTL'
      ? Math.max(1.28, 1.24 + Math.max(0, gap) * 0.08)
      : gap >= 2
      ? 1.42
      : gap === 1
      ? 1.28
      : sellerClub.division === 'D1'
      ? 1.18
      : 1.10;
  const symbolMul = p.skills.includes('クラブの象徴') ? 1.35 : 1.0;
  const youngMul = p.age <= 21 && p.potentialAbility >= 82 ? 1.18 : 1.0;
  return Math.max(0.8, Math.round(fair * divMul * symbolMul * youngMul * 10) / 10);
}

/** 他クラブへの獲得オファー成否を判定 */
export function evaluateRivalTransferBid(opts: {
  player: Player;
  sellerClub: Club;
  buyerClub: Club;
  sellerSquad: Player[];
  offerEurM: number;
  scoutLv: number;
}): { accepted: boolean; reason: string; expectedEurM: number } {
  const { player, sellerClub, buyerClub, sellerSquad, offerEurM, scoutLv } = opts;
  const expectedEurM = getRivalTransferFee(player, sellerClub, buyerClub);
  const minSquad = sellerClub.division === 'INTL' ? 17 : 18;
  if (sellerSquad.length <= minSquad) {
    return { accepted: false, reason: `${sellerClub.name}は選手層が手薄なため放出を断りました。`, expectedEurM };
  }
  if (player.mainPosition === 'GK' && sellerSquad.filter((x) => x.mainPosition === 'GK').length <= 2) {
    return { accepted: false, reason: `${sellerClub.name}は控えGK不足のため交渉を拒否しました。`, expectedEurM };
  }
  const ratio = offerEurM / Math.max(0.5, expectedEurM);
  const isSymbol = player.skills.includes('クラブの象徴');
  const gap = DIVISION_TIER[sellerClub.division] - DIVISION_TIER[buyerClub.division];
  const divGapPen =
    sellerClub.division === 'INTL'
      ? -0.14 - Math.max(0, gap - 1) * 0.10
      : gap >= 2
      ? -0.30
      : gap === 1
      ? -0.18
      : 0.04;
  const chance = clamp(
    (ratio >= 1.14 ? 0.88 : ratio >= 1.0 ? 0.68 : ratio >= 0.9 ? 0.42 : 0.15) +
      (scoutLv - 1) * 0.04 +
      divGapPen -
      (isSymbol ? 0.25 : 0),
    0.05,
    0.95
  );
  if (Math.random() < chance) {
    return { accepted: true, reason: `${sellerClub.name}が移籍オファーを受諾しました！`, expectedEurM };
  }
  return {
    accepted: false,
    reason: isSymbol
      ? `${sellerClub.name}はクラブの象徴である${player.name}の放出を拒否しました（さらなる増額が必要）。`
      : `${sellerClub.name}は条件に納得せずオファーを断りました（目安 ${formatMoney(expectedEurM)} 以上）。`,
    expectedEurM,
  };
}

/** 活躍した自クラブ若手・主力に対する他クラブからの引き抜きオファー抽選 */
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
    (o) => players[o.playerId]?.clubId === playerClubId && !players[o.playerId]?.isLoanedOut
  );
  if (offers.length >= 3 || round < 4 || round > 20) return offers;

  const myClub = clubs[playerClubId];
  const minYoungOvr = myClub.division === 'D3' ? 64 : myClub.division === 'D2' ? 70 : 78;
  const candidates = Object.values(players).filter(
    (p) =>
      p.clubId === playerClubId &&
      !p.isLoanedOut &&
      !offers.some((o) => o.playerId === p.id) &&
      !(p.skills.includes('クラブの象徴') && Math.random() < 0.75) &&
      ((p.age <= 24 && p.ovr >= minYoungOvr) ||
        (p.seasonApps >= 4 && p.seasonRatingSum / p.seasonApps >= 7.15))
  );

  if (candidates.length === 0 || Math.random() > 0.24) return offers;

  const target = pick(candidates);
  const myTier = DIVISION_TIER[myClub.division];
  const buyers = Object.values(clubs).filter((c) => {
    if (c.id === playerClubId) return false;
    const cTier = DIVISION_TIER[c.division];
    if (c.division === 'INTL') return myClub.division === 'D1' && target.ovr >= 78;
    return cTier > myTier || (cTier === myTier && c.budgetEurM > myClub.budgetEurM);
  });
  if (buyers.length === 0) return offers;
  const buyer = pick(buyers);

  const val = estimateValueEurM(target);
  const offerEurM = Math.max(1.0, Math.round(val * (0.9 + Math.random() * 0.55) * 10) / 10);

  const offer: TransferOffer = {
    id: nextId('off'),
    playerId: target.id,
    fromClubId: buyer.id,
    fromClubName: buyer.name,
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
    detail: `${buyer.name} が ${target.name}（${target.age}歳・OVR ${Math.round(target.ovr)}）の獲得を打診してきました。移籍・経営画面で回答できます。`,
  });

  return offers;
}

/** レンタル武者修行中の選手の週間成長＆仮想出場成績を進行 */
export function processLoanedOutPlayersWeekly(opts: {
  players: Record<string, Player>;
  club: Club;
  season: number;
  round: number;
  newsOut: NewsItem[];
}): void {
  const { players, club, season, round, newsOut } = opts;
  for (const p of Object.values(players)) {
    if (p.clubId !== club.id || !p.isLoanedOut) continue;
    // 武者修行先でレギュラー出場（毎節75〜90分出場＋高評価チャンス）
    const rating = clamp(Math.round((6.8 + (p.ovr - 64) * 0.05 + randGauss(0, 0.5)) * 10) / 10, 5.5, 9.2);
    p.loanApps = (p.loanApps || 0) + 1;
    p.loanRatingSum = (p.loanRatingSum || 0) + rating;
    if ((p.mainPosition === 'CF' || p.mainPosition === 'WG' || p.mainPosition === 'OMF') && Math.random() < 0.32) {
      p.loanGoals = (p.loanGoals || 0) + 1;
    }
    const prevChem = p.chemistry;
    const loanClub: Club = {
      ...club,
      weeklyTraining: 'balanced',
    };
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

/** 施設レベルアップ可否と実行 */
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
