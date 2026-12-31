// 世界移籍市場・レンタル武者修行・メガクラブ引き抜きオファー・施設投資エンジン
import { formatMoney,  FACILITY_UPGRADE_COSTS, REGION_UNLOCK_LV } from './constants';
import { calcOVR, clamp, estimateValueEurM, generatePlayer, nextId, pick, randGauss } from './generator';
import { processWeeklyPlayerDevelopment } from './growth';
import type {
  Club,
  ClubFacilities,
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

/** スカウト網Lvに応じて全世界の移籍市場候補を生成 */
export function generateTransferMarket(scoutLv: number, clubDiv: 'D1' | 'D2'): MarketCandidate[] {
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
    const baseOvr = clubDiv === 'D1' ? 74 : 67;
    const targetOVR = isStarSlot
      ? clamp(Math.round(randGauss(baseOvr + 6, 2.5)), 70, 88)
      : isVeteranMentor
      ? clamp(Math.round(randGauss(baseOvr + 3, 2.5)), 67, 83)
      : clamp(Math.round(randGauss(isYoungGem ? baseOvr - 3 : baseOvr + 2, 4.5)), 58, 86);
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
    });
  }
  return list.sort((a, b) => b.player.ovr - a.player.ovr);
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
  const candidates = Object.values(players).filter(
    (p) =>
      p.clubId === playerClubId &&
      !p.isLoanedOut &&
      !offers.some((o) => o.playerId === p.id) &&
      !(p.skills.includes('クラブの象徴') && Math.random() < 0.75) &&
      ((p.age <= 24 && p.ovr >= (myClub.division === 'D2' ? 70 : 78)) ||
        (p.seasonApps >= 4 && p.seasonRatingSum / p.seasonApps >= 7.15))
  );

  if (candidates.length === 0 || Math.random() > 0.24) return offers;

  const target = pick(candidates);
  const buyers = Object.values(clubs).filter(
    (c) => c.id !== playerClubId && (c.division === 'D1' || c.budgetEurM > myClub.budgetEurM)
  );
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
