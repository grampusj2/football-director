import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  Coins,
  Globe,
  Handshake,
  Info,
  Plane,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  GROWTH_TYPE_LABELS,
  LEAGUE_CONFIGS,
  LEAGUE_ORDER,
  REGION_CONFIG,
  REGION_UNLOCK_LV,
  formatMoney,
} from '../engine/constants';
import { estimateValueEurM } from '../engine/generator';
import { isPlusSkill, normalizeSkills } from '../engine/skills';
import {
  type PaRank,
  SQUAD_ROLE_LABELS,
  WAGE_TIER_LABELS,
  evalTransferPrice,
  findLoanOutDestinations,
  getFacilityUpgradeCost,
  getPaRank,
  getPlayerTransferInterest,
  getRivalTransferFee,
  getScoutedOvrInfo,
  getScoutedPaInfo,
  getTransferWindowLabel,
  getTransferWindowStatus,
} from '../engine/transfer';
import type {
  ClubFacilities,
  DomesticDivision,
  LeagueId,
  Region,
  SquadRole,
  WageTier,
} from '../engine/types';
import { useGameStore } from '../store/gameStore';
import { SkillBadge } from './SkillBadge';

type PosFilter = 'ALL' | 'GK' | 'DF' | 'MF' | 'FW';
type AgeFilter = 'ALL' | 'U21' | 'PRIME' | 'VET';
type MarketSort = 'ovr' | 'price_asc' | 'price_desc' | 'age_asc' | 'bargain';
type RivalSort = 'ovr' | 'age_asc' | 'goals' | 'fee_asc';

function posGroup(pos: string): Exclude<PosFilter, 'ALL'> {
  if (pos === 'GK') return 'GK';
  if (pos === 'CB' || pos === 'SB' || pos === 'WB') return 'DF';
  if (pos === 'DMF' || pos === 'CMF' || pos === 'SM' || pos === 'OMF') return 'MF';
  return 'FW';
}

function matchAge(age: number, f: AgeFilter): boolean {
  if (f === 'U21') return age <= 21;
  if (f === 'PRIME') return age >= 22 && age <= 27;
  if (f === 'VET') return age >= 28;
  return true;
}

function priceBadgeCls(ev: ReturnType<typeof evalTransferPrice>): string {
  switch (ev.tone) {
    case 'bargain':
      return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
    case 'good':
      return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
    case 'fair':
      return 'bg-slate-800 text-slate-300 border-slate-700';
    case 'high':
      return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
    default:
      return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
  }
}

function paRankBadgeCls(rank: PaRank): string {
  switch (rank) {
    case 'S':
      return 'bg-amber-500/25 text-amber-300 border-amber-400/50';
    case 'A':
      return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
    case 'B':
      return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
    case 'C':
      return 'bg-slate-700/60 text-slate-200 border-slate-600';
    default:
      return 'bg-slate-800 text-slate-400 border-slate-700';
  }
}

const PaBadge: React.FC<{ rank: PaRank }> = ({ rank }) => (
  <span className={`inline-block px-1.5 py-0.2 rounded border text-[10px] font-black ${paRankBadgeCls(rank)}`}>
    {rank}
  </span>
);

interface NegotiationModalState {
  mode: 'rival' | 'free';
  playerId: string;
  candidateId?: string;
  step: 1 | 2;
  agreedFeeEurM: number;
  counterFeeEurM?: number;
  statusMsg?: string;
  statusTone?: 'ok' | 'err' | 'info';
  rejected?: boolean;
  wageTier: WageTier;
  squadRole: SquadRole;
}

export const TransferView: React.FC = () => {
  const {
    game,
    scoutMarketCandidate,
    scoutMarketBatch,
    toggleMarketWatchlist,
    negotiateMarketCandidate,
    buyMarketCandidate,
    buyFreeMarketPlayer,
    refreshTransferMarket,
    scoutClubPlayer,
    submitClubTransferOffer,
    submitPersonalTerms,
    requestLoanIn,
    exerciseLoanBuyOption,
    loanOutToClub,
    respondTransferOffer,
    sellOwnPlayerQuick,
    upgradeFacility,
    setSelectedPlayerId,
  } = useGameStore();

  const [marketTab, setMarketTab] = useState<'rival' | 'world' | 'history'>('rival');

  // 世界移籍市場フィルタ
  const [regionFilter, setRegionFilter] = useState<'ALL' | Region>('ALL');
  const [posFilter, setPosFilter] = useState<PosFilter>('ALL');
  const [ageFilter, setAgeFilter] = useState<AgeFilter>('ALL');
  const [rareOnly, setRareOnly] = useState(false);
  const [watchOnly, setWatchOnly] = useState(false);
  const [marketSort, setMarketSort] = useState<MarketSort>('ovr');

  // 他クラブ検索フィルタ（全143クラブ）
  const [rivalQuery, setRivalQuery] = useState('');
  const [rivalLeague, setRivalLeague] = useState<'ALL' | LeagueId>('ALL');
  const [rivalDiv, setRivalDiv] = useState<'ALL' | DomesticDivision>('ALL');
  const [rivalPos, setRivalPos] = useState<PosFilter>('ALL');
  const [rivalAge, setRivalAge] = useState<AgeFilter>('ALL');
  const [rivalRareOnly, setRivalRareOnly] = useState(false);
  const [rivalScoutedOnly, setRivalScoutedOnly] = useState(false);
  const [rivalSort, setRivalSort] = useState<RivalSort>('ovr');

  // 2段階交渉モーダル・レンタル放出先選択モーダル
  const [negModal, setNegModal] = useState<NegotiationModalState | null>(null);
  const [loanPickerPlayerId, setLoanPickerPlayerId] = useState<string | null>(null);

  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmSellId, setConfirmSellId] = useState<string | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    };
  }, []);

  const club = game ? game.clubs[game.playerClubId] : null;
  const freeScoutsLeft = game && club ? (game.freeScoutsLeft ?? club.facilities.scoutLv) : 0;

  const estSortOvr = (p: Parameters<typeof getScoutedOvrInfo>[0], lv: number) => {
    const info = getScoutedOvrInfo(p, lv);
    return info.exact ? info.ovr : (info.min + info.max) / 2;
  };

  const filteredMarket = useMemo(() => {
    if (!game) return [];
    const base = game.transferMarket.filter((c) => {
      const p = c.player;
      if (regionFilter !== 'ALL' && p.region !== regionFilter) return false;
      if (posFilter !== 'ALL' && posGroup(p.mainPosition) !== posFilter) return false;
      if (!matchAge(p.age, ageFilter)) return false;
      if (rareOnly && !normalizeSkills(p.skills).some(isPlusSkill)) return false;
      if (watchOnly && !c.watchlisted) return false;
      return true;
    });
    return [...base].sort((a, b) => {
      if (a.watchlisted !== b.watchlisted) return a.watchlisted ? -1 : 1;
      if (Boolean(a.isFreeAgent) !== Boolean(b.isFreeAgent)) return a.isFreeAgent ? -1 : 1;
      const ovrA = estSortOvr(a.player, a.scoutLevel);
      const ovrB = estSortOvr(b.player, b.scoutLevel);
      switch (marketSort) {
        case 'price_asc':
          return a.askingEurM - b.askingEurM;
        case 'price_desc':
          return b.askingEurM - a.askingEurM;
        case 'age_asc':
          return a.player.age - b.player.age || ovrB - ovrA;
        case 'bargain': {
          const rA = a.isFreeAgent ? 0 : a.scoutLevel >= 2 ? a.askingEurM / Math.max(0.5, estimateValueEurM(a.player)) : 99;
          const rB = b.isFreeAgent ? 0 : b.scoutLevel >= 2 ? b.askingEurM / Math.max(0.5, estimateValueEurM(b.player)) : 99;
          return rA - rB || ovrB - ovrA;
        }
        case 'ovr':
        default:
          return ovrB - ovrA;
      }
    });
  }, [game, regionFilter, posFilter, ageFilter, rareOnly, watchOnly, marketSort]);

  const filteredRivals = useMemo(() => {
    if (!game || !club) return [];
    const q = rivalQuery.trim().toLowerCase();
    const baseLv: 1 | 2 | 3 = club.facilities.scoutLv >= 5 ? 2 : 1;
    const list = Object.values(game.players).filter((p) => {
      if (p.clubId === club.id || p.isLoanedOut || p.loanFromClubId === club.id) return false;
      const sc = game.clubs[p.clubId];
      if (!sc) return false;
      if (rivalLeague !== 'ALL' && sc.leagueId !== rivalLeague) return false;
      if (rivalDiv !== 'ALL' && sc.division !== rivalDiv) return false;
      if (rivalPos !== 'ALL' && posGroup(p.mainPosition) !== rivalPos) return false;
      if (!matchAge(p.age, rivalAge)) return false;
      if (rivalRareOnly && !normalizeSkills(p.skills).some(isPlusSkill)) return false;
      const lv = game.clubScoutLevels?.[p.id] ?? baseLv;
      if (rivalScoutedOnly && lv < 2) return false;
      if (q && !p.name.toLowerCase().includes(q) && !sc.name.toLowerCase().includes(q)) return false;
      return true;
    });
    return list.sort((a, b) => {
      const scA = game.clubs[a.clubId];
      const scB = game.clubs[b.clubId];
      const lvA = game.clubScoutLevels?.[a.id] ?? baseLv;
      const lvB = game.clubScoutLevels?.[b.id] ?? baseLv;
      const ovrA = estSortOvr(a, lvA);
      const ovrB = estSortOvr(b, lvB);
      switch (rivalSort) {
        case 'age_asc':
          return a.age - b.age || ovrB - ovrA;
        case 'goals':
          return b.seasonGoals - a.seasonGoals || b.seasonAssists - a.seasonAssists || ovrB - ovrA;
        case 'fee_asc':
          return (scA ? getRivalTransferFee(a, scA, club) : 999) - (scB ? getRivalTransferFee(b, scB, club) : 999);
        case 'ovr':
        default:
          return ovrB - ovrA;
      }
    });
  }, [game, club, rivalQuery, rivalLeague, rivalDiv, rivalPos, rivalAge, rivalRareOnly, rivalScoutedOnly, rivalSort]);

  if (!game || !club) return null;

  const winStatus = getTransferWindowStatus(game.round, game.pendingEvent);
  const mySquad = Object.values(game.players)
    .filter((p) => p.clubId === club.id)
    .sort((a, b) => a.age - b.age || b.ovr - a.ovr);
  const loanedOutSquad = Object.values(game.players)
    .filter((p) => p.loanFromClubId === club.id && p.clubId !== club.id)
    .sort((a, b) => b.ovr - a.ovr);
  const pendingDeals = game.pendingTransfers ?? [];
  const otherClubCount = Math.max(0, Object.keys(game.clubs).length - 1);

  const flash = (type: 'ok' | 'err', text: string) => {
    setMsg({ type, text });
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => {
      setMsg(null);
      flashTimerRef.current = null;
    }, 4500);
  };

  const watchCount = game.transferMarket.filter((c) => c.watchlisted).length;
  const unscoutedVisibleCount = filteredMarket.filter((c) => c.scoutLevel < 3).length;

  const facilitiesMeta: { key: keyof ClubFacilities; name: string; effect: string }[] = [
    { key: 'trainingLv', name: '練習施設', effect: 'トップ選手の週間成長スピードが向上' },
    { key: 'youthLv', name: 'アカデミー施設', effect: 'U-18の育成力と有望な原石・逸材の発掘力が向上' },
    { key: 'scoutLv', name: 'スカウト網', effect: '海外地域の開放・毎節の無料調査枠増加・交渉力と調査精度が向上' },
    { key: 'stadiumLv', name: 'スタジアム・商業', effect: 'ホーム入場料収入とホーム戦の勢いが向上' },
  ];

  const openRivalNegModal = (playerId: string) => {
    const p = game.players[playerId];
    const sc = p ? game.clubs[p.clubId] : undefined;
    if (!p || !sc) return;
    const interest = getPlayerTransferInterest(p, sc, club);
    setNegModal({
      mode: 'rival',
      playerId,
      step: 1,
      agreedFeeEurM: 0,
      wageTier: 'standard',
      squadRole: interest.preferredRole,
    });
  };

  const openFreeNegModal = (candidateId: string) => {
    const cand = game.transferMarket.find((c) => c.id === candidateId);
    if (!cand) return;
    const preferredRole: SquadRole = cand.player.ovr >= club.baseOvr ? 'key' : 'rotation';
    setNegModal({
      mode: 'free',
      playerId: cand.player.id,
      candidateId,
      step: 2,
      agreedFeeEurM: 0,
      wageTier: 'standard',
      squadRole: preferredRole,
    });
  };

  const negPlayer = negModal
    ? negModal.mode === 'free'
      ? game.transferMarket.find((c) => c.id === negModal.candidateId)?.player
      : game.players[negModal.playerId]
    : undefined;
  const negSeller = negModal && negModal.mode === 'rival' && negPlayer ? game.clubs[negPlayer.clubId] : undefined;
  const negInterest = negPlayer && negSeller ? getPlayerTransferInterest(negPlayer, negSeller, club) : undefined;
  const negBaseFee = negPlayer && negSeller ? getRivalTransferFee(negPlayer, negSeller, club) : 0;

  const loanPickerPlayer = loanPickerPlayerId ? game.players[loanPickerPlayerId] : undefined;
  const loanDestinations = loanPickerPlayer
    ? findLoanOutDestinations(loanPickerPlayer, club, game.clubs, game.players)
    : [];

  return (
    <div className="space-y-4 text-xs">
      {msg && (
        <div
          className={`p-3 rounded-xl border font-semibold ${
            msg.type === 'ok'
              ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
              : 'bg-rose-500/15 border-rose-400/50 text-rose-300'
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* 移籍ウィンドウ状態 ＆ 事前合意中 */}
      <div
        className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2 ${
          winStatus === 'summer'
            ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
            : winStatus === 'winter'
            ? 'bg-sky-500/10 border-sky-500/35 text-sky-200'
            : 'bg-slate-900 border-slate-700 text-slate-300'
        }`}
      >
        <div className="flex items-center gap-2">
          <CalendarClock className="w-4 h-4 shrink-0" />
          <span className="font-bold">{getTransferWindowLabel(winStatus)}</span>
          <span className="text-[11px] opacity-80">
            （夏：オフ〜第4節 ／ 冬：第11〜14節 ／ 期間外の合意は次ウィンドウ開幕時に自動加入）
          </span>
        </div>
        <div className="font-mono font-bold text-white">強化予算：{formatMoney(club.budgetEurM)}</div>
      </div>

      {pendingDeals.length > 0 && (
        <div className="bg-sky-500/10 border border-sky-400/40 rounded-xl p-3.5 space-y-2">
          <div className="font-bold text-sky-300">事前合意済み（次回ウィンドウ加入予定：{pendingDeals.length}件）</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {pendingDeals.map((d) => (
              <div key={d.id} className="p-2.5 rounded-lg bg-slate-900 border border-slate-700 space-y-0.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white">{d.playerName}</span>
                  <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[10px] font-mono">
                    {d.targetWindow === 'winter' ? '冬加入' : '夏加入'}
                  </span>
                </div>
                <div className="text-slate-400 text-[11px]">
                  {d.fromClubName} → 自クラブ（{d.kind === 'loan_in' ? 'レンタル' : formatMoney(d.feeEurM)}）
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 受信中の移籍引き抜きオファー */}
      {game.incomingOffers.length > 0 && (
        <div className="bg-amber-500/10 border border-amber-400/40 rounded-xl p-4 space-y-2.5">
          <div className="font-bold text-amber-300 flex items-center gap-1.5 text-sm">
            <Coins className="w-4 h-4" />
            他クラブからの獲得オファー（{game.incomingOffers.length}件）
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {game.incomingOffers.map((off) => {
              const p = game.players[off.playerId];
              if (!p || p.clubId !== club.id || p.isLoanedOut || p.loanFromClubId) return null;
              const fairVal = estimateValueEurM(p);
              const ev = evalTransferPrice(off.offerEurM, fairVal, 'offer');
              const pa = Math.round(p.potentialAbility);
              const rank = getPaRank(pa);
              return (
                <div key={off.id} className="p-3 rounded-lg bg-slate-900 border border-slate-700 flex items-center justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        onClick={() => setSelectedPlayerId(p.id)}
                        className="font-bold text-white hover:text-emerald-400 hover:underline cursor-pointer"
                      >
                        {p.name}
                      </button>
                      <span className="text-slate-400 font-mono">
                        ({p.mainPosition}・{p.age}歳・総合{Math.round(p.ovr)})
                      </span>
                      <PaBadge rank={rank} />
                      <span className="font-mono text-[11px] text-amber-300">潜在{pa}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-slate-400">
                      <span>打診：<b className="text-slate-200">{off.fromClubName}</b></span>
                      <span>／ 提示額 <b className="text-emerald-400 font-mono text-sm">{formatMoney(off.offerEurM)}</b></span>
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${priceBadgeCls(ev)}`}>{ev.label}</span>
                    </div>
                  </div>
                  <div className="flex gap-1.5 shrink-0">
                    <button
                      onClick={() => respondTransferOffer(off.id, false)}
                      className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                    >
                      拒否
                    </button>
                    <button
                      onClick={() => {
                        const res = respondTransferOffer(off.id, true);
                        if (res.ok) flash('ok', `${p.name} を ${formatMoney(off.offerEurM)} で売却しました！`);
                        else flash('err', res.error || '売却できませんでした。');
                      }}
                      className="px-3 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold cursor-pointer"
                    >
                      売却する
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* クラブ経営・4種施設投資 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
          <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
            <Building2 className="w-4 h-4 text-sky-400" />
            クラブ経営・施設投資
          </h2>
          <div className="font-mono text-sm font-black text-emerald-400">
            強化予算残高：{formatMoney(club.budgetEurM)}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {facilitiesMeta.map((f) => {
            const lv = club.facilities[f.key];
            const cost = getFacilityUpgradeCost(lv);
            return (
              <div key={f.key} className="p-3 rounded-lg bg-slate-950/80 border border-slate-800 flex flex-col justify-between gap-2">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">{f.name}</span>
                    <span className="font-mono font-bold text-sky-400">Lv.{lv} / 5</span>
                  </div>
                  <p className="text-slate-400 mt-1 leading-snug">{f.effect}</p>
                </div>
                {cost !== null ? (
                  <button
                    onClick={() => {
                      const res = upgradeFacility(f.key);
                      if (res.ok) flash('ok', `${f.name} が Lv.${lv + 1} に強化されました！`);
                      else flash('err', res.error || '強化失敗');
                    }}
                    className="w-full py-1.5 rounded-lg bg-slate-800 hover:bg-emerald-500 hover:text-slate-950 border border-slate-700 font-bold transition cursor-pointer"
                  >
                    Lv.{lv + 1}へ投資（{formatMoney(cost)}）
                  </button>
                ) : (
                  <div className="text-center py-1 rounded bg-amber-500/15 text-amber-300 font-bold">MAX Lv.5</div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* メイン：他クラブ検索 / 世界移籍市場 / 移籍履歴 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 gap-0.5">
              <button
                onClick={() => setMarketTab('rival')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-bold cursor-pointer transition ${
                  marketTab === 'rival' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                他クラブ選手検索（全{otherClubCount}クラブ）
              </button>
              <button
                onClick={() => setMarketTab('world')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-bold cursor-pointer transition ${
                  marketTab === 'world' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                世界移籍市場（{game.transferMarket.length}名）
              </button>
              <button
                onClick={() => setMarketTab('history')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-bold cursor-pointer transition ${
                  marketTab === 'history' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                移籍履歴 ({game.transferLog?.length ?? 0})
              </button>
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-200 font-mono font-bold">
              <Search className="w-3.5 h-3.5 text-sky-400" />
              無料調査枠：{freeScoutsLeft} / {club.facilities.scoutLv}回
            </span>
          </div>

          {marketTab === 'world' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                disabled={unscoutedVisibleCount === 0}
                onClick={() => {
                  const res = scoutMarketBatch(filteredMarket.map((c) => c.id));
                  if (res.ok) {
                    const costTxt = res.costEurM > 0 ? `・追加費 ${formatMoney(res.costEurM)}` : '（すべて無料枠）';
                    flash('ok', `${res.count}名の調査を進めました（無料枠 ${res.freeUsed}回使用${costTxt}）`);
                  } else {
                    flash('err', res.error || '一括調査できませんでした');
                  }
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-200 font-semibold disabled:opacity-40 cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                一括調査 ({unscoutedVisibleCount})
              </button>
              <button
                onClick={() => {
                  const res = refreshTransferMarket();
                  if (res.ok) flash('ok', '移籍市場のリストを更新しました（注目選手は維持・8,000万円）');
                  else flash('err', res.error || '市場更新に失敗しました');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                市場更新 (8,000万円)
              </button>
            </div>
          )}
        </div>

        {/* ---- 他クラブ選手検索タブ ---- */}
        {marketTab === 'rival' && (
          <>
            <p className="text-slate-400">
              欧州6リーグ・全{otherClubCount}クラブの所属選手を検索できます。完全移籍は<b>①クラブ間移籍金交渉 → ②個人条件交渉（年俸・役割）</b>の2段階方式。若手・控え選手は<b>買取OP付きレンタル獲得</b>も打診可能です。
            </p>
            <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={rivalQuery}
                  onChange={(e) => setRivalQuery(e.target.value)}
                  placeholder="選手名・クラブ名で検索"
                  className="pl-8 pr-2.5 py-1 rounded-md bg-slate-900 border border-slate-700 text-slate-100 w-44"
                />
              </div>
              <select
                value={rivalLeague}
                onChange={(e) => setRivalLeague(e.target.value as 'ALL' | LeagueId)}
                className="bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-slate-200"
              >
                <option value="ALL">全6リーグ</option>
                {LEAGUE_ORDER.map((lgId) => (
                  <option key={lgId} value={lgId}>
                    {LEAGUE_CONFIGS[lgId].name} ({LEAGUE_CONFIGS[lgId].shortName})
                  </option>
                ))}
              </select>
              <select
                value={rivalDiv}
                onChange={(e) => setRivalDiv(e.target.value as 'ALL' | DomesticDivision)}
                className="bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-slate-200"
              >
                <option value="ALL">全部</option>
                <option value="D1">1部（D1）</option>
                <option value="D2">2部（D2）</option>
                <option value="D3">3部（D3）</option>
                <option value="D4">4部（D4）</option>
              </select>
              <div className="inline-flex rounded-md bg-slate-900 border border-slate-800 p-0.5 gap-0.5">
                {(['ALL', 'GK', 'DF', 'MF', 'FW'] as PosFilter[]).map((pf) => (
                  <button
                    key={pf}
                    onClick={() => setRivalPos(pf)}
                    className={`px-2 py-1 rounded font-mono font-bold cursor-pointer ${
                      rivalPos === pf ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {pf === 'ALL' ? '全位置' : pf}
                  </button>
                ))}
              </div>
              <select
                value={rivalAge}
                onChange={(e) => setRivalAge(e.target.value as AgeFilter)}
                className="bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-slate-200"
              >
                <option value="ALL">全年齢</option>
                <option value="U21">若手（〜21歳）</option>
                <option value="PRIME">中堅（22〜27歳）</option>
                <option value="VET">ベテラン（28歳〜）</option>
              </select>
              <button
                onClick={() => setRivalRareOnly((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border font-semibold cursor-pointer ${
                  rivalRareOnly
                    ? 'bg-amber-500/20 border-amber-400/70 text-amber-200'
                    : 'bg-slate-900 border-slate-700 text-slate-300'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                レアのみ
              </button>
              <button
                onClick={() => setRivalScoutedOnly((v) => !v)}
                className={`px-2.5 py-1 rounded-md border font-semibold cursor-pointer ${
                  rivalScoutedOnly
                    ? 'bg-sky-500/20 border-sky-400/70 text-sky-200'
                    : 'bg-slate-900 border-slate-700 text-slate-300'
                }`}
              >
                調査済のみ
              </button>
              <div className="ml-auto flex items-center gap-1.5">
                <span className="text-slate-400">該当 {filteredRivals.length}名</span>
                <select
                  value={rivalSort}
                  onChange={(e) => setRivalSort(e.target.value as RivalSort)}
                  className="bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-slate-200"
                >
                  <option value="ovr">実力順</option>
                  <option value="age_asc">若い順</option>
                  <option value="goals">今季得点順</option>
                  <option value="fee_asc">移籍金安い順</option>
                </select>
              </div>
            </div>

            <table className="w-full text-left border-collapse min-w-[920px]">
              <thead>
                <tr className="text-slate-400 border-b border-slate-800">
                  <th className="py-2 px-1.5">Pos</th>
                  <th className="py-2 px-1.5">選手名</th>
                  <th className="py-2 px-1.5">所属クラブ</th>
                  <th className="py-2 px-1.5">総合力</th>
                  <th className="py-2 px-1.5">ポテンシャル</th>
                  <th className="py-2 px-1.5">今季成績 / スキル</th>
                  <th className="py-2 px-1.5 text-right">移籍金目安</th>
                  <th className="py-2 px-1.5 text-right">調査・交渉</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredRivals.slice(0, 35).map((p) => {
                  const sc = game.clubs[p.clubId];
                  const baseLv: 1 | 2 | 3 = club.facilities.scoutLv >= 5 ? 2 : 1;
                  const sLv = game.clubScoutLevels?.[p.id] ?? baseLv;
                  const ovrInfo = getScoutedOvrInfo(p, sLv);
                  const paInfo = getScoutedPaInfo(p, sLv);
                  const sks = normalizeSkills(p.skills);
                  const hasGold = sks.some(isPlusSkill);
                  const estFee = sc ? getRivalTransferFee(p, sc, club) : estimateValueEurM(p);
                  const interest = sc ? getPlayerTransferInterest(p, sc, club) : null;
                  const canLoanIn = p.age <= 24 || p.seasonApps <= 3;
                  return (
                    <tr key={p.id} className={`hover:bg-slate-800/40 ${hasGold ? 'bg-amber-500/[0.04]' : ''}`}>
                      <td className="py-2 px-1.5 font-mono font-bold text-emerald-400">{p.mainPosition}</td>
                      <td className="py-2 px-1.5 whitespace-nowrap">
                        <button
                          onClick={() => setSelectedPlayerId(p.id)}
                          className="font-bold text-slate-100 hover:text-emerald-400 hover:underline cursor-pointer"
                        >
                          {p.name}
                        </button>
                        <span className="ml-1.5 text-slate-400 font-mono">{p.age}歳</span>
                        <span className="ml-1 px-1 rounded bg-slate-800 text-slate-400 font-mono text-[9px]">Lv.{sLv}</span>
                      </td>
                      <td className="py-2 px-1.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full" style={{ background: sc?.color }} />
                          <span className="text-slate-200">{sc?.name}</span>
                          <span className="font-mono text-[10px] text-slate-500">
                            ({sc?.leagueId}・{sc?.division})
                          </span>
                        </span>
                        {interest && (
                          <div className="text-[10px] text-slate-400">
                            関心:{' '}
                            <span
                              className={
                                interest.level === 'high'
                                  ? 'text-emerald-400'
                                  : interest.level === 'medium'
                                  ? 'text-sky-300'
                                  : interest.level === 'low'
                                  ? 'text-amber-300'
                                  : 'text-rose-400'
                              }
                            >
                              {interest.label}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-1.5 font-mono whitespace-nowrap">
                        <span className={ovrInfo.exact ? 'font-bold text-white' : 'text-slate-400'}>{ovrInfo.text}</span>
                      </td>
                      <td className="py-2 px-1.5 font-mono whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <PaBadge rank={paInfo.rank} />
                          <span className={paInfo.exact ? 'text-amber-300 font-bold' : 'text-slate-300'}>{paInfo.text}</span>
                        </div>
                        {paInfo.showGrowth && (
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {GROWTH_TYPE_LABELS[p.growthType]}・意識{p.professionalism}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-1.5">
                        <div className="font-mono text-[11px] text-slate-400">
                          {p.seasonApps}試 {p.seasonGoals}G {p.seasonAssists}A
                        </div>
                        {sks.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-0.5">
                            {sks.slice(0, 3).map((sk) => (
                              <SkillBadge key={sk} skill={sk} compact />
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-1.5 text-right font-mono whitespace-nowrap">
                        <b className="text-emerald-400">{formatMoney(estFee)}</b>
                        <div className="text-[10px] text-slate-500">
                          {sLv >= 2 ? `相場 ${formatMoney(estimateValueEurM(p))}` : '推定目安'}
                        </div>
                      </td>
                      <td className="py-2 px-1.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {sLv < 3 && (
                            <button
                              onClick={() => {
                                const res = scoutClubPlayer(p.id);
                                if (!res.ok) flash('err', res.error || '調査に失敗しました');
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-300 cursor-pointer"
                            >
                              <Search className="w-3 h-3" />
                              {sLv === 2 ? '精密' : '調査'}
                            </button>
                          )}
                          <button
                            onClick={() => openRivalNegModal(p.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold cursor-pointer"
                          >
                            <Handshake className="w-3 h-3" />
                            交渉
                          </button>
                          {canLoanIn && (
                            <button
                              onClick={() => {
                                const res = requestLoanIn(p.id);
                                if (!res.ok) flash('err', res.error || 'レンタル打診に失敗しました');
                                else flash(res.accepted ? 'ok' : 'err', res.message || '');
                              }}
                              title="買取オプション付きでレンタル獲得を打診"
                              className="px-2 py-1 rounded bg-indigo-500/20 hover:bg-indigo-500/35 border border-indigo-400/40 text-indigo-200 font-semibold cursor-pointer"
                            >
                              借入
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filteredRivals.length > 35 && (
              <div className="text-center text-[11px] text-slate-500 pt-1">
                上位35名を表示中（全{filteredRivals.length}名）— 国・部・位置などで絞り込めます
              </div>
            )}
          </>
        )}

        {/* ---- 世界移籍市場タブ（10名・フリー2名含む） ---- */}
        {marketTab === 'world' && (
          <>
            <p className="text-slate-400">
              未収録地域（南米・東欧・アフリカ・北中米・アジアなど）からの逸材と<b>移籍金ゼロのフリー選手</b>計10名を掲載。フリー選手は年俸と起用役割の個人交渉のみで加入できます。
            </p>
            <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
              <div className="inline-flex rounded-md bg-slate-900 border border-slate-800 p-0.5 gap-0.5">
                {(['ALL', 'GK', 'DF', 'MF', 'FW'] as PosFilter[]).map((pf) => (
                  <button
                    key={pf}
                    onClick={() => setPosFilter(pf)}
                    className={`px-2 py-1 rounded font-mono font-bold cursor-pointer ${
                      posFilter === pf ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {pf === 'ALL' ? '全位置' : pf}
                  </button>
                ))}
              </div>
              <select
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value as 'ALL' | Region)}
                className="bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-slate-200"
              >
                <option value="ALL">全開放地域</option>
                {(Object.keys(REGION_UNLOCK_LV) as Region[])
                  .filter((r) => REGION_UNLOCK_LV[r] <= club.facilities.scoutLv)
                  .map((r) => (
                    <option key={r} value={r}>{REGION_CONFIG[r].name}</option>
                  ))}
              </select>
              <select
                value={ageFilter}
                onChange={(e) => setAgeFilter(e.target.value as AgeFilter)}
                className="bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-slate-200"
              >
                <option value="ALL">全年齢</option>
                <option value="U21">若手（〜21歳）</option>
                <option value="PRIME">中堅（22〜27歳）</option>
                <option value="VET">ベテラン（28歳〜）</option>
              </select>
              <button
                onClick={() => setRareOnly((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border font-semibold cursor-pointer ${
                  rareOnly
                    ? 'bg-amber-500/20 border-amber-400/70 text-amber-200'
                    : 'bg-slate-900 border-slate-700 text-slate-300'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                レアのみ
              </button>
              <button
                onClick={() => setWatchOnly((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border font-semibold cursor-pointer ${
                  watchOnly
                    ? 'bg-amber-500/20 border-amber-400/70 text-amber-200'
                    : 'bg-slate-900 border-slate-700 text-slate-300'
                }`}
              >
                <Star className={`w-3 h-3 ${watchOnly ? 'fill-amber-300' : ''}`} />
                注目 ({watchCount})
              </button>
              <div className="ml-auto flex items-center gap-1.5">
                <select
                  value={marketSort}
                  onChange={(e) => setMarketSort(e.target.value as MarketSort)}
                  className="bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-slate-200"
                >
                  <option value="ovr">総合力順</option>
                  <option value="price_asc">安い順</option>
                  <option value="price_desc">高い順</option>
                  <option value="age_asc">若い順</option>
                  <option value="bargain">お買い得順</option>
                </select>
              </div>
            </div>

            <table className="w-full text-left border-collapse min-w-[900px]">
              <thead>
                <tr className="text-slate-400 border-b border-slate-800">
                  <th className="py-2 px-1 w-7 text-center">★</th>
                  <th className="py-2 px-1.5">Pos</th>
                  <th className="py-2 px-1.5">選手名</th>
                  <th className="py-2 px-1.5">地域 / 年齢</th>
                  <th className="py-2 px-1.5">総合力</th>
                  <th className="py-2 px-1.5">ポテンシャル</th>
                  <th className="py-2 px-1.5">特徴 / スキル</th>
                  <th className="py-2 px-1.5 text-right">移籍金</th>
                  <th className="py-2 px-1.5 text-right">調査・獲得</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredMarket.map((c) => {
                  const p = c.player;
                  const fairVal = estimateValueEurM(p);
                  const priceEv = c.scoutLevel >= 2 ? evalTransferPrice(c.askingEurM, fairVal, 'buy') : null;
                  const ovrInfo = getScoutedOvrInfo(p, c.scoutLevel);
                  const paInfo = getScoutedPaInfo(p, c.scoutLevel);
                  const sks = normalizeSkills(p.skills);
                  const hasGold = sks.some(isPlusSkill);
                  return (
                    <tr key={c.id} className={`hover:bg-slate-800/40 ${hasGold ? 'bg-amber-500/[0.04]' : ''}`}>
                      <td className="py-2 px-1 text-center">
                        <button onClick={() => toggleMarketWatchlist(c.id)} className="p-1 rounded hover:bg-slate-800 cursor-pointer">
                          <Star className={`w-3.5 h-3.5 ${c.watchlisted ? 'text-amber-400 fill-amber-400' : 'text-slate-600'}`} />
                        </button>
                      </td>
                      <td className="py-2 px-1.5 font-mono font-bold text-emerald-400">{p.mainPosition}</td>
                      <td className="py-2 px-1.5 whitespace-nowrap">
                        <button
                          onClick={() => setSelectedPlayerId(p.id)}
                          className="font-bold text-slate-100 hover:text-emerald-400 hover:underline cursor-pointer"
                        >
                          {p.name}
                        </button>
                        {c.isFreeAgent && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 text-[10px] font-bold">
                            フリー
                          </span>
                        )}
                        <span className="ml-1 px-1 rounded bg-slate-800 text-slate-400 font-mono text-[9px]">Lv.{c.scoutLevel}</span>
                      </td>
                      <td className="py-2 px-1.5 text-slate-300 font-mono whitespace-nowrap">
                        {REGION_CONFIG[p.region].name} / {p.age}歳 / {p.heightCm}cm
                      </td>
                      <td className="py-2 px-1.5 font-mono whitespace-nowrap">
                        <span className={ovrInfo.exact ? 'font-bold text-white' : 'text-slate-400'}>{ovrInfo.text}</span>
                      </td>
                      <td className="py-2 px-1.5 font-mono whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <PaBadge rank={paInfo.rank} />
                          <span className={paInfo.exact ? 'text-amber-300 font-bold' : 'text-slate-300'}>{paInfo.text}</span>
                        </div>
                        {paInfo.showGrowth && (
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {GROWTH_TYPE_LABELS[p.growthType]}・意識{p.professionalism}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-1.5">
                        <div className="text-slate-400 text-[11px] whitespace-nowrap">{p.archetype}</div>
                        {sks.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-0.5">
                            {sks.slice(0, 3).map((sk) => (
                              <SkillBadge key={sk} skill={sk} compact />
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-1.5 text-right font-mono whitespace-nowrap">
                        {c.isFreeAgent ? (
                          <span className="font-bold text-indigo-300">0円（フリー）</span>
                        ) : (
                          <>
                            <div className="inline-flex items-center gap-1.5 justify-end">
                              {priceEv && (
                                <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${priceBadgeCls(priceEv)}`}>
                                  {priceEv.label}
                                </span>
                              )}
                              <b className="text-emerald-400 text-sm">{formatMoney(c.askingEurM)}</b>
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {c.scoutLevel >= 2 ? `相場 ${formatMoney(fairVal)}` : '要調査'}
                            </div>
                          </>
                        )}
                      </td>
                      <td className="py-2 px-1.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {c.scoutLevel < 3 && (
                            <button
                              onClick={() => {
                                const res = scoutMarketCandidate(c.id);
                                if (!res.ok) flash('err', res.error || '調査失敗');
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-300 cursor-pointer"
                            >
                              <Search className="w-3 h-3" />
                              {c.scoutLevel === 2 ? '精密' : '調査'}
                            </button>
                          )}
                          {c.isFreeAgent ? (
                            <button
                              onClick={() => openFreeNegModal(c.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-indigo-400 hover:bg-indigo-300 text-slate-950 font-bold cursor-pointer"
                            >
                              <Handshake className="w-3 h-3" />
                              個人交渉
                            </button>
                          ) : (
                            <>
                              {c.negotiationStatus === 'counter' && c.counterEurM ? (
                                <button
                                  onClick={() => {
                                    const res = buyMarketCandidate(c.id, c.counterEurM);
                                    if (res.ok) {
                                      flash(
                                        'ok',
                                        winStatus === 'closed'
                                          ? `${p.name} と ${formatMoney(c.counterEurM!)} で事前合意しました（次ウィンドウ加入）`
                                          : `${p.name} を ${formatMoney(c.counterEurM!)} で獲得しました！`
                                      );
                                    } else flash('err', res.error || '獲得失敗');
                                  }}
                                  className="px-2 py-1 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold cursor-pointer"
                                >
                                  {formatMoney(c.counterEurM)}合意
                                </button>
                              ) : c.negotiationStatus !== 'rejected' ? (
                                <button
                                  onClick={() => {
                                    const res = negotiateMarketCandidate(c.id, 12);
                                    if (!res.ok) flash('err', res.error || '交渉失敗');
                                    else flash(res.outcome === 'rejected' ? 'err' : 'ok', res.message || '');
                                  }}
                                  className="px-2 py-1 rounded bg-slate-800 hover:bg-amber-500/20 border border-slate-700 text-amber-200 cursor-pointer"
                                >
                                  値引交渉
                                </button>
                              ) : (
                                <span className="px-1.5 py-1 text-[10px] text-slate-500">決裂</span>
                              )}
                              <button
                                onClick={() => {
                                  const res = buyMarketCandidate(c.id);
                                  if (res.ok) {
                                    flash(
                                      'ok',
                                      winStatus === 'closed'
                                        ? `${p.name} と事前合意しました（次ウィンドウ加入）`
                                        : `${p.name} を完全移籍で獲得しました！`
                                    );
                                  } else flash('err', res.error || '獲得失敗');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold cursor-pointer"
                              >
                                <UserPlus className="w-3 h-3" />
                                {winStatus === 'closed' ? '事前合意' : '獲得'}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}

        {/* ---- 移籍履歴タブ ---- */}
        {marketTab === 'history' && (
          <div className="space-y-2">
            {(game.transferLog ?? []).length === 0 ? (
              <div className="py-8 text-center text-slate-500">まだ成立した移籍記録はありません。</div>
            ) : (
              <table className="w-full text-left border-collapse min-w-[680px]">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-800">
                    <th className="py-1.5 px-1.5">時期</th>
                    <th className="py-1.5 px-1.5">種別</th>
                    <th className="py-1.5 px-1.5">選手</th>
                    <th className="py-1.5 px-1.5">移籍元</th>
                    <th className="py-1.5 px-1.5">移籍先</th>
                    <th className="py-1.5 px-1.5 text-right">金額</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {(game.transferLog ?? []).map((tr) => {
                    const isMine = tr.fromClubId === club.id || tr.toClubId === club.id;
                    return (
                      <tr key={tr.id} className={isMine ? 'bg-emerald-500/10' : 'hover:bg-slate-800/40'}>
                        <td className="py-1.5 px-1.5 font-mono text-slate-400 whitespace-nowrap">
                          S{tr.season} {tr.window === 'summer' ? '夏' : '冬'}
                        </td>
                        <td className="py-1.5 px-1.5 whitespace-nowrap">
                          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 text-[10px]">
                            {tr.kind === 'permanent' ? '完全' : tr.kind === 'loan' ? 'レンタル' : tr.kind === 'buy_option' ? '買取OP' : 'フリー'}
                          </span>
                        </td>
                        <td className="py-1.5 px-1.5 whitespace-nowrap font-semibold text-slate-100">
                          <span className="font-mono text-emerald-400 mr-1">{tr.pos}</span>
                          {tr.playerName}
                          <span className="text-slate-500 font-mono text-[10px] ml-1">({tr.age}歳)</span>
                        </td>
                        <td className="py-1.5 px-1.5 text-slate-300 whitespace-nowrap">{tr.fromClubName}</td>
                        <td className="py-1.5 px-1.5 text-slate-100 font-semibold whitespace-nowrap">{tr.toClubName}</td>
                        <td className="py-1.5 px-1.5 text-right font-mono font-bold text-emerald-400 whitespace-nowrap">
                          {tr.feeEurM > 0 ? formatMoney(tr.feeEurM) : '0円'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* 自クラブ選手：クラブ間レンタル放出・買取OP行使・売却 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
          <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
            <Plane className="w-4 h-4 text-sky-400" />
            自クラブ編成管理（クラブ間レンタル・買取OP・売却）
          </h3>
          <span className="text-slate-400">U-23の若手は国内外のクラブへレンタル放出できます</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[11px] leading-relaxed">
          <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 space-y-0.5">
            <div className="inline-flex items-center gap-1 font-bold text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5" /> レンタル放出のメリット
            </div>
            <div className="text-slate-200">
              移籍先のクラブで毎節実戦出場し成長します（他国リーグへ出しても毎週成長）。年次決算の年俸負担から除外され、シーズン終了後に自動帰還します。
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 space-y-0.5">
            <div className="inline-flex items-center gap-1 font-bold text-rose-300">
              <AlertTriangle className="w-3.5 h-3.5" /> 注意点
            </div>
            <div className="text-slate-200">
              シーズン終了まで起用不可（師弟関係は解除）。レンタル加入中の選手は買取オプションを行使するまで売却できません。
            </div>
          </div>
        </div>

        {loanedOutSquad.length > 0 && (
          <div className="p-3 rounded-lg bg-sky-500/10 border border-sky-400/30 space-y-1.5">
            <div className="font-bold text-sky-300 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5" />
              他クラブへレンタル放出中（{loanedOutSquad.length}名・シーズン終了後に帰還）
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {loanedOutSquad.map((lp) => {
                const dest = game.clubs[lp.clubId];
                return (
                  <div key={lp.id} className="p-2 rounded bg-slate-900 border border-slate-700 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        onClick={() => setSelectedPlayerId(lp.id)}
                        className="font-bold text-white hover:text-emerald-400 truncate cursor-pointer"
                      >
                        <span className="font-mono text-emerald-400 mr-1">{lp.mainPosition}</span>
                        {lp.name}
                      </button>
                      <div className="text-[10px] text-slate-400 truncate">
                        → {dest?.name ?? lp.clubId} ({dest?.leagueId}・{dest?.division})
                      </div>
                    </div>
                    <div className="text-right font-mono shrink-0">
                      <div className="text-white font-bold">OVR {Math.round(lp.ovr)}</div>
                      <div className="text-[10px] text-sky-300">{lp.seasonApps}試 {lp.seasonGoals}G</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <table className="w-full text-left border-collapse min-w-[760px]">
          <thead>
            <tr className="text-slate-400 border-b border-slate-800">
              <th className="py-1.5 px-1.5">Pos</th>
              <th className="py-1.5 px-1.5">選手名</th>
              <th className="py-1.5 px-1.5">年齢 / 総合 / ポテンシャル</th>
              <th className="py-1.5 px-1.5">状態</th>
              <th className="py-1.5 px-1.5 text-right">即売却 / 買取OP</th>
              <th className="py-1.5 px-1.5 text-right">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {mySquad.map((p) => {
              const fairVal = estimateValueEurM(p);
              const quickFee = Math.max(0.4, Math.round(fairVal * 0.85 * 10) / 10);
              const pa = Math.round(p.potentialAbility);
              const rank = getPaRank(pa);
              const isLoanedIn = Boolean(p.loanFromClubId);
              const ownerClub = isLoanedIn && p.loanFromClubId ? game.clubs[p.loanFromClubId] : undefined;
              return (
                <tr key={p.id} className="hover:bg-slate-800/40">
                  <td className="py-1.5 px-1.5 font-mono font-bold text-emerald-400">{p.mainPosition}</td>
                  <td className="py-1.5 px-1.5 whitespace-nowrap">
                    <button
                      onClick={() => setSelectedPlayerId(p.id)}
                      className="font-semibold text-slate-100 hover:text-emerald-400 cursor-pointer"
                    >
                      {p.name}
                    </button>
                    {p.squadRole && (
                      <span className="ml-1.5 text-[9px] px-1 rounded bg-slate-800 text-slate-400">
                        {SQUAD_ROLE_LABELS[p.squadRole]}
                      </span>
                    )}
                  </td>
                  <td className="py-1.5 px-1.5 font-mono whitespace-nowrap">
                    {p.age}歳 / <b className="text-white">総合 {Math.round(p.ovr)}</b> / <PaBadge rank={rank} />{' '}
                    <span className="text-amber-300">PA {pa}</span>
                  </td>
                  <td className="py-1.5 px-1.5 whitespace-nowrap">
                    {isLoanedIn ? (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px]">
                        借入中 (元:{ownerClub?.shortName ?? '他'})
                      </span>
                    ) : p.isLoanedOut ? (
                      <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[10px]">
                        レンタル中
                      </span>
                    ) : (
                      <span className="text-slate-400">今季 {p.seasonApps}試</span>
                    )}
                  </td>
                  <td className="py-1.5 px-1.5 text-right font-mono whitespace-nowrap">
                    {isLoanedIn ? (
                      <span className="text-amber-300 font-bold">
                        OP {formatMoney(p.loanBuyOptionEurM ?? fairVal)}
                      </span>
                    ) : (
                      <>
                        <div className="text-slate-200">{formatMoney(quickFee)} <span className="text-[10px] text-rose-300">(-15%)</span></div>
                        <div className="text-[10px] text-slate-500">相場 {formatMoney(fairVal)}</div>
                      </>
                    )}
                  </td>
                  <td className="py-1.5 px-1.5 text-right whitespace-nowrap">
                    {isLoanedIn ? (
                      p.loanBuyOptionEurM ? (
                        <button
                          onClick={() => {
                            const res = exerciseLoanBuyOption(p.id);
                            if (res.ok) flash('ok', `${p.name} の買取オプションを行使し完全移籍で獲得しました！`);
                            else flash('err', res.error || '買取できませんでした');
                          }}
                          className="px-2.5 py-1 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold cursor-pointer"
                        >
                          完全買取 ({formatMoney(p.loanBuyOptionEurM)})
                        </button>
                      ) : null
                    ) : !p.isLoanedOut ? (
                      <div className="inline-flex gap-1.5">
                        {p.age <= 23 && (
                          <button
                            onClick={() => setLoanPickerPlayerId(p.id)}
                            className="px-2 py-1 rounded bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-300 font-semibold cursor-pointer"
                          >
                            レンタル放出
                          </button>
                        )}
                        {confirmSellId === p.id ? (
                          <div className="inline-flex gap-1">
                            <button
                              onClick={() => {
                                const res = sellOwnPlayerQuick(p.id);
                                setConfirmSellId(null);
                                if (res.ok) flash('ok', `${p.name} を ${formatMoney(quickFee)} で売却しました`);
                                else flash('err', res.error || '売却不可');
                              }}
                              className="px-2 py-1 rounded bg-rose-500 hover:bg-rose-400 text-white font-bold cursor-pointer"
                            >
                              確定
                            </button>
                            <button
                              onClick={() => setConfirmSellId(null)}
                              className="px-2 py-1 rounded bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer"
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setConfirmSellId(p.id)}
                            className="px-2 py-1 rounded bg-slate-800 hover:bg-rose-500/25 border border-slate-700 text-slate-300 hover:text-rose-300 cursor-pointer"
                          >
                            売却
                          </button>
                        )}
                      </div>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* 2段階交渉モーダル */}
      {negModal && negPlayer && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3"
          onClick={() => setNegModal(null)}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-800">
              <div>
                <div className="text-[11px] font-mono text-sky-400 font-bold">
                  {negModal.mode === 'free'
                    ? 'フリー選手 個人条件交渉'
                    : negModal.step === 1
                    ? 'STEP 1 / 2：クラブ間移籍金交渉'
                    : 'STEP 2 / 2：選手との個人条件交渉'}
                </div>
                <h3 className="text-base font-black text-white mt-0.5">
                  {negPlayer.name}（{negPlayer.mainPosition}・{negPlayer.age}歳）
                </h3>
                {negSeller && (
                  <div className="text-slate-400 text-[11px] mt-0.5">
                    現所属：{negSeller.name}（{negSeller.leagueId}・{negSeller.division}・名声 {negSeller.reputation}） → 自クラブ名声 {club.reputation}
                  </div>
                )}
              </div>
              <button onClick={() => setNegModal(null)} className="p-1 rounded hover:bg-slate-800 text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {negInterest && (
              <div className="p-3 rounded-lg bg-slate-950/80 border border-slate-800 space-y-1 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">選手の移籍関心：</span>
                  <span
                    className={`font-bold ${
                      negInterest.level === 'high'
                        ? 'text-emerald-400'
                        : negInterest.level === 'medium'
                        ? 'text-sky-300'
                        : negInterest.level === 'low'
                        ? 'text-amber-300'
                        : 'text-rose-400'
                    }`}
                  >
                    {negInterest.label}（希望役割：{SQUAD_ROLE_LABELS[negInterest.preferredRole]} / 希望年俸目安 {formatMoney(negInterest.desiredWageEurM)}）
                  </span>
                </div>
                <div className="text-slate-400">{negInterest.note}</div>
              </div>
            )}

            {negModal.statusMsg && (
              <div
                className={`p-3 rounded-lg border font-semibold ${
                  negModal.statusTone === 'ok'
                    ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                    : negModal.statusTone === 'err'
                    ? 'bg-rose-500/15 border-rose-400/50 text-rose-300'
                    : 'bg-sky-500/15 border-sky-400/50 text-sky-200'
                }`}
              >
                {negModal.statusMsg}
              </div>
            )}

            {negModal.step === 1 && !negModal.rejected && negSeller && (
              <div className="space-y-3">
                <div className="text-slate-300">
                  移籍金の目安：<b className="font-mono text-emerald-400 text-sm">{formatMoney(negBaseFee)}</b>
                  <span className="text-slate-500 ml-2">（現在予算 {formatMoney(club.budgetEurM)}）</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: '値引き (-12%)', fee: Math.max(0.5, Math.round(negBaseFee * 0.88 * 10) / 10), cls: 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700' },
                    { label: '標準提示', fee: negBaseFee, cls: 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-400' },
                    { label: '強気増額 (+15%)', fee: Math.round(negBaseFee * 1.15 * 10) / 10, cls: 'bg-amber-400 hover:bg-amber-300 text-slate-950 border-amber-300' },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      onClick={() => {
                        const res = submitClubTransferOffer(negModal.playerId, opt.fee);
                        if (!res.ok) {
                          setNegModal((m) => (m ? { ...m, statusMsg: res.error || '交渉失敗', statusTone: 'err' } : m));
                          return;
                        }
                        if (res.outcome === 'accepted') {
                          setNegModal((m) =>
                            m
                              ? {
                                  ...m,
                                  step: 2,
                                  agreedFeeEurM: res.agreedFeeEurM ?? opt.fee,
                                  statusMsg: res.message,
                                  statusTone: 'ok',
                                }
                              : m
                          );
                        } else if (res.outcome === 'counter') {
                          setNegModal((m) =>
                            m
                              ? {
                                  ...m,
                                  counterFeeEurM: res.counterFeeEurM,
                                  statusMsg: res.message,
                                  statusTone: 'info',
                                }
                              : m
                          );
                        } else {
                          setNegModal((m) =>
                            m
                              ? {
                                  ...m,
                                  rejected: true,
                                  statusMsg: res.message,
                                  statusTone: 'err',
                                }
                              : m
                          );
                        }
                      }}
                      className={`p-2.5 rounded-xl border font-bold text-center cursor-pointer transition ${opt.cls}`}
                    >
                      <div className="text-[11px]">{opt.label}</div>
                      <div className="font-mono text-sm mt-0.5">{formatMoney(opt.fee)}</div>
                    </button>
                  ))}
                </div>
                {negModal.counterFeeEurM && (
                  <button
                    onClick={() => {
                      const fee = negModal.counterFeeEurM!;
                      if (club.budgetEurM < fee) {
                        setNegModal((m) => (m ? { ...m, statusMsg: `予算不足（必要: ${formatMoney(fee)}）`, statusTone: 'err' } : m));
                        return;
                      }
                      setNegModal((m) =>
                        m
                          ? {
                              ...m,
                              step: 2,
                              agreedFeeEurM: fee,
                              statusMsg: `移籍金 ${formatMoney(fee)} で合意！個人条件を提示してください。`,
                              statusTone: 'ok',
                            }
                          : m
                      );
                    }}
                    className="w-full py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black cursor-pointer"
                  >
                    カウンター額 {formatMoney(negModal.counterFeeEurM)} でクラブ間合意し個人交渉へ →
                  </button>
                )}
              </div>
            )}

            {negModal.step === 2 && !negModal.rejected && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-slate-300">
                  <span>合意移籍金</span>
                  <b className="font-mono text-emerald-400 text-sm">
                    {negModal.agreedFeeEurM > 0 ? formatMoney(negModal.agreedFeeEurM) : '0円（フリー）'}
                  </b>
                </div>

                <div className="space-y-1.5">
                  <div className="text-slate-400 font-semibold">提示年俸ランク</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {(['low', 'standard', 'high', 'super'] as WageTier[]).map((wt) => (
                      <button
                        key={wt}
                        onClick={() => setNegModal((m) => (m ? { ...m, wageTier: wt } : m))}
                        className={`py-2 px-1.5 rounded-lg border font-bold text-[11px] cursor-pointer ${
                          negModal.wageTier === wt
                            ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                            : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'
                        }`}
                      >
                        {WAGE_TIER_LABELS[wt]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-slate-400 font-semibold">約束する起用役割</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['key', 'rotation', 'prospect'] as SquadRole[]).map((sr) => (
                      <button
                        key={sr}
                        onClick={() => setNegModal((m) => (m ? { ...m, squadRole: sr } : m))}
                        className={`py-2 px-2 rounded-lg border font-bold text-[11px] cursor-pointer ${
                          negModal.squadRole === sr
                            ? 'bg-sky-500 text-slate-950 border-sky-400'
                            : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-slate-500'
                        }`}
                      >
                        {SQUAD_ROLE_LABELS[sr]}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  onClick={() => {
                    if (negModal.mode === 'free' && negModal.candidateId) {
                      const res = buyFreeMarketPlayer(negModal.candidateId, negModal.wageTier, negModal.squadRole);
                      if (res.ok) {
                        flash('ok', res.message || `${negPlayer.name} の加入が決定しました！`);
                        setNegModal(null);
                      } else {
                        setNegModal((m) => (m ? { ...m, statusMsg: res.error || res.message || '交渉決裂', statusTone: 'err' } : m));
                      }
                      return;
                    }
                    const res = submitPersonalTerms({
                      playerId: negModal.playerId,
                      agreedFeeEurM: negModal.agreedFeeEurM,
                      wageTier: negModal.wageTier,
                      squadRole: negModal.squadRole,
                    });
                    if (!res.ok) {
                      setNegModal((m) => (m ? { ...m, statusMsg: res.error || '交渉エラー', statusTone: 'err' } : m));
                    } else if (res.accepted) {
                      flash('ok', res.message || `${negPlayer.name} との交渉が成立しました！`);
                      setNegModal(null);
                    } else {
                      setNegModal((m) => (m ? { ...m, statusMsg: res.message || '個人交渉が決裂しました', statusTone: 'err', rejected: true } : m));
                    }
                  }}
                  className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black cursor-pointer"
                >
                  この条件で契約オファーを送る{winStatus === 'closed' ? '（事前合意）' : ''}
                </button>
              </div>
            )}

            {negModal.rejected && (
              <button
                onClick={() => setNegModal(null)}
                className="w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold cursor-pointer"
              >
                閉じる
              </button>
            )}
          </div>
        </div>
      )}

      {/* クラブ間レンタル放出先ピッカーモーダル */}
      {loanPickerPlayer && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3"
          onClick={() => setLoanPickerPlayerId(null)}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-5 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-800">
              <div>
                <h3 className="text-sm font-black text-white">レンタル放出先の選択</h3>
                <div className="text-slate-400 text-[11px] mt-0.5">
                  {loanPickerPlayer.name}（{loanPickerPlayer.mainPosition}・{loanPickerPlayer.age}歳・OVR {Math.round(loanPickerPlayer.ovr)}）
                </div>
              </div>
              <button onClick={() => setLoanPickerPlayerId(null)} className="p-1 rounded hover:bg-slate-800 text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2">
              {loanDestinations.length === 0 ? (
                <div className="py-4 text-center text-slate-500">受け入れ可能なクラブがありません。</div>
              ) : (
                loanDestinations.map((dc) => {
                  const isAbroad = dc.leagueId !== club.leagueId;
                  return (
                    <button
                      key={dc.id}
                      onClick={() => {
                        const res = loanOutToClub(loanPickerPlayer.id, dc.id);
                        setLoanPickerPlayerId(null);
                        if (res.ok) flash('ok', `${loanPickerPlayer.name} を ${dc.name}（${dc.leagueId}）へレンタル放出しました！`);
                        else flash('err', res.error || 'レンタル放出できませんでした');
                      }}
                      className="w-full p-3 rounded-xl bg-slate-950 hover:bg-sky-500/15 border border-slate-800 hover:border-sky-400/50 flex items-center justify-between text-left transition cursor-pointer"
                    >
                      <div>
                        <div className="flex items-center gap-1.5 font-bold text-white">
                          <span className="w-2.5 h-2.5 rounded-full" style={{ background: dc.color }} />
                          <span>{dc.name}</span>
                          <span className={`px-1.5 py-0.5 rounded text-[9px] ${isAbroad ? 'bg-indigo-500/20 text-indigo-300' : 'bg-sky-500/20 text-sky-300'}`}>
                            {isAbroad ? '海外' : '国内'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                          {LEAGUE_CONFIGS[dc.leagueId].name}・{dc.division} ／ クラブ力 {dc.baseOvr.toFixed(1)}
                        </div>
                      </div>
                      <span className="text-sky-300 font-bold text-[11px] shrink-0">ここへ放出 →</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
