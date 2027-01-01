import { formatMoney, GROWTH_TYPE_LABELS } from '../engine/constants';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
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
} from 'lucide-react';
import { REGION_CONFIG, REGION_UNLOCK_LV } from '../engine/constants';
import { estimateValueEurM } from '../engine/generator';
import {
  type PaRank,
  type TransferPriceEval,
  evalTransferPrice,
  getFacilityUpgradeCost,
  getPaRank,
  getRivalTransferFee,
  getScoutedOvrInfo,
  getScoutedPaInfo,
} from '../engine/transfer';
import { isPlusSkill, normalizeSkills } from '../engine/skills';
import type { ClubFacilities, Division, Region } from '../engine/types';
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

function priceBadgeCls(ev: TransferPriceEval): string {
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

const PriceBadge: React.FC<{ ev: TransferPriceEval }> = ({ ev }) => (
  <span className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${priceBadgeCls(ev)}`}>
    {ev.label}
  </span>
);

const PaBadge: React.FC<{ rank: PaRank }> = ({ rank }) => (
  <span className={`inline-block px-1.5 py-0.2 rounded border text-[10px] font-black ${paRankBadgeCls(rank)}`}>
    {rank}
  </span>
);

export const TransferView: React.FC = () => {
  const {
    game,
    scoutMarketCandidate,
    scoutMarketBatch,
    toggleMarketWatchlist,
    negotiateMarketCandidate,
    buyMarketCandidate,
    refreshTransferMarket,
    scoutClubPlayer,
    offerClubPlayer,
    sendPlayerOnLoan,
    respondTransferOffer,
    sellOwnPlayerQuick,
    upgradeFacility,
    setSelectedPlayerId,
  } = useGameStore();

  const [marketTab, setMarketTab] = useState<'world' | 'league'>('world');

  // 世界移籍市場フィルタ
  const [regionFilter, setRegionFilter] = useState<'ALL' | Region>('ALL');
  const [posFilter, setPosFilter] = useState<PosFilter>('ALL');
  const [ageFilter, setAgeFilter] = useState<AgeFilter>('ALL');
  const [rareOnly, setRareOnly] = useState(false);
  const [watchOnly, setWatchOnly] = useState(false);
  const [marketSort, setMarketSort] = useState<MarketSort>('ovr');

  // リーグ内選手検索フィルタ
  const [rivalQuery, setRivalQuery] = useState('');
  const [rivalDiv, setRivalDiv] = useState<'ALL' | Division>('ALL');
  const [rivalPos, setRivalPos] = useState<PosFilter>('ALL');
  const [rivalAge, setRivalAge] = useState<AgeFilter>('ALL');
  const [rivalRareOnly, setRivalRareOnly] = useState(false);
  const [rivalScoutedOnly, setRivalScoutedOnly] = useState(false);
  const [rivalSort, setRivalSort] = useState<RivalSort>('ovr');
  const [bidTargetId, setBidTargetId] = useState<string | null>(null);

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
          const rA = a.scoutLevel >= 2 ? a.askingEurM / Math.max(0.5, estimateValueEurM(a.player)) : 99;
          const rB = b.scoutLevel >= 2 ? b.askingEurM / Math.max(0.5, estimateValueEurM(b.player)) : 99;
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
      if (p.clubId === club.id || p.isLoanedOut) return false;
      const sc = game.clubs[p.clubId];
      if (!sc) return false;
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
  }, [game, club, rivalQuery, rivalDiv, rivalPos, rivalAge, rivalRareOnly, rivalScoutedOnly, rivalSort]);

  if (!game || !club) return null;

  const mySquad = Object.values(game.players)
    .filter((p) => p.clubId === club.id)
    .sort((a, b) => a.age - b.age || b.ovr - a.ovr);

  const flash = (type: 'ok' | 'err', text: string) => {
    setMsg({ type, text });
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => {
      setMsg(null);
      flashTimerRef.current = null;
    }, 4000);
  };

  const watchCount = game.transferMarket.filter((c) => c.watchlisted).length;
  const unscoutedVisibleCount = filteredMarket.filter((c) => c.scoutLevel < 3).length;

  const facilitiesMeta: { key: keyof ClubFacilities; name: string; effect: string }[] = [
    { key: 'trainingLv', name: '練習施設', effect: 'トップ選手の週間成長スピードが向上' },
    { key: 'youthLv', name: 'アカデミー施設', effect: 'U-18の育成力と有望な原石・逸材の発掘力が向上' },
    { key: 'scoutLv', name: 'スカウト網', effect: '海外地域の開放・毎節の無料調査枠増加・交渉力と調査精度が向上' },
    { key: 'stadiumLv', name: 'スタジアム・商業', effect: 'ホーム入場料収入とホーム戦の勢いが向上' },
  ];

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
              if (!p || p.clubId !== club.id || p.isLoanedOut) return null;
              const fairVal = estimateValueEurM(p);
              const ev = evalTransferPrice(off.offerEurM, fairVal, 'offer');
              const pa = Math.round(p.potentialAbility);
              const rank = getPaRank(pa);
              const paDiff = pa - Math.round(p.seasonStartPa ?? p.potentialAbility);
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
                      <span className="font-mono text-[11px] text-amber-300">
                        潜在{pa}{paDiff !== 0 ? ` (${paDiff > 0 ? `+${paDiff}` : paDiff})` : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-slate-400">
                      <span>打診：<b className="text-slate-200">{off.fromClubName}</b></span>
                      <span>／ 提示額 <b className="text-emerald-400 font-mono text-sm">{formatMoney(off.offerEurM)}</b></span>
                      <PriceBadge ev={ev} />
                      <span className="font-mono text-[11px]">相場 {formatMoney(fairVal)}</span>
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

      {/* 移籍市場 ＆ リーグ内選手検索 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 gap-0.5">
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
                onClick={() => setMarketTab('league')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-bold cursor-pointer transition ${
                  marketTab === 'league' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                他クラブ選手検索（国内・海外強豪）
              </button>
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-200 font-mono font-bold">
              <Search className="w-3.5 h-3.5 text-sky-400" />
              今節の無料調査枠：{freeScoutsLeft} / {club.facilities.scoutLv}回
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
                表示中を一括調査 ({unscoutedVisibleCount})
              </button>
              <button
                onClick={() => {
                  const res = refreshTransferMarket();
                  if (res.ok) flash('ok', '移籍市場のリストを更新しました（注目選手はキープ済み・8,000万円）');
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

        {marketTab === 'world' ? (
          <>
            <p className="text-slate-400">
              毎節スカウト網Lv分の無料調査枠が回復します（超過後は1回3,000万円）。基礎調査で20能力・総合力・適正相場、精密調査で確定ポテンシャル・成長型・プロ意識が判明します。★登録した選手は市場更新後も維持されます。
            </p>

            {/* 絞り込み・並び替えバー */}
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
                    : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                レアスキルのみ
              </button>
              <button
                onClick={() => setWatchOnly((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border font-semibold cursor-pointer ${
                  watchOnly
                    ? 'bg-amber-500/20 border-amber-400/70 text-amber-200'
                    : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                }`}
              >
                <Star className={`w-3 h-3 ${watchOnly ? 'fill-amber-300' : ''}`} />
                注目のみ ({watchCount})
              </button>
              <div className="ml-auto flex items-center gap-1.5">
                <span className="text-slate-400">並び順:</span>
                <select
                  value={marketSort}
                  onChange={(e) => setMarketSort(e.target.value as MarketSort)}
                  className="bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-slate-200"
                >
                  <option value="ovr">総合力順</option>
                  <option value="price_asc">移籍金が安い順</option>
                  <option value="price_desc">移籍金が高い順</option>
                  <option value="age_asc">若い順</option>
                  <option value="bargain">お買い得順（調査済優先）</option>
                </select>
              </div>
            </div>

            <table className="w-full text-left border-collapse min-w-[920px]">
              <thead>
                <tr className="text-slate-400 border-b border-slate-800">
                  <th className="py-2 px-1 w-7 text-center">★</th>
                  <th className="py-2 px-1.5">Pos</th>
                  <th className="py-2 px-1.5">選手名（詳細）</th>
                  <th className="py-2 px-1.5">地域 / 年齢</th>
                  <th className="py-2 px-1.5">総合力</th>
                  <th className="py-2 px-1.5">ポテンシャル</th>
                  <th className="py-2 px-1.5">特徴 / スキル</th>
                  <th className="py-2 px-1.5 text-right">移籍金・適正判定</th>
                  <th className="py-2 px-1.5 text-right">調査・交渉・獲得</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredMarket.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-500">
                      条件に合う選手がいません。フィルタを緩めるか市場を更新してください。
                    </td>
                  </tr>
                ) : (
                  filteredMarket.map((c) => {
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
                          <button
                            onClick={() => toggleMarketWatchlist(c.id)}
                            title={c.watchlisted ? '注目リストから外す' : '注目リストに登録（市場更新後も維持）'}
                            className="p-1 rounded hover:bg-slate-800 cursor-pointer"
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${
                                c.watchlisted ? 'text-amber-400 fill-amber-400' : 'text-slate-600 hover:text-slate-300'
                              }`}
                            />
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
                          <span className="ml-1.5 px-1 rounded bg-slate-800 text-slate-400 font-mono text-[9px]">
                            Lv.{c.scoutLevel}
                          </span>
                          {p.isHomegrown && (
                            <span className="ml-1 px-1 rounded bg-sky-500/20 text-sky-300 text-[10px]">HG</span>
                          )}
                        </td>
                        <td className="py-2 px-1.5 text-slate-300 font-mono whitespace-nowrap">
                          {REGION_CONFIG[p.region].name} / {p.age}歳 / {p.heightCm}cm
                        </td>
                        <td className="py-2 px-1.5 font-mono whitespace-nowrap">
                          <span className={ovrInfo.exact ? 'font-bold text-white' : 'text-slate-400'}>
                            {ovrInfo.text}
                          </span>
                        </td>
                        <td className="py-2 px-1.5 font-mono whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <PaBadge rank={paInfo.rank} />
                            <span className={paInfo.exact ? 'text-amber-300 font-bold' : 'text-slate-300'}>
                              {paInfo.text}
                            </span>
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
                              {sks.length > 3 && <span className="text-[10px] text-slate-500">+{sks.length - 3}</span>}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-1.5 text-right font-mono whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 justify-end">
                            {priceEv ? (
                              <PriceBadge ev={priceEv} />
                            ) : (
                              <span className="px-1.5 py-0.5 rounded border border-slate-700 bg-slate-900 text-slate-400 text-[10px]">
                                要調査
                              </span>
                            )}
                            <b className="text-emerald-400 text-sm">{formatMoney(c.askingEurM)}</b>
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {c.scoutLevel >= 2 ? `相場 ${formatMoney(fairVal)}` : '基礎調査で相場判明'}
                          </div>
                        </td>
                        <td className="py-2 px-1.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {c.scoutLevel < 3 && (
                              <button
                                onClick={() => {
                                  const res = scoutMarketCandidate(c.id);
                                  if (!res.ok) flash('err', res.error || '調査に失敗しました');
                                }}
                                title={freeScoutsLeft > 0 ? '無料調査枠を1消費' : '3,000万円で調査'}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-300 cursor-pointer"
                              >
                                <Search className="w-3 h-3" />
                                {c.scoutLevel === 2 ? '精密' : '調査'}
                                <span className="text-[9px] font-mono text-slate-400">
                                  ({freeScoutsLeft > 0 ? '無料' : '0.3億'})
                                </span>
                              </button>
                            )}
                            {c.negotiationStatus === 'counter' && c.counterEurM ? (
                              <button
                                onClick={() => {
                                  const res = buyMarketCandidate(c.id, c.counterEurM);
                                  if (res.ok) flash('ok', `${p.name} を歩み寄り額 ${formatMoney(c.counterEurM!)} で獲得しました！`);
                                  else flash('err', res.error || '獲得失敗');
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold cursor-pointer"
                              >
                                <Handshake className="w-3 h-3" />
                                {formatMoney(c.counterEurM)}で合意
                              </button>
                            ) : c.negotiationStatus !== 'rejected' ? (
                              <button
                                onClick={() => {
                                  const res = negotiateMarketCandidate(c.id, 12);
                                  if (!res.ok) flash('err', res.error || '交渉できませんでした');
                                  else flash(res.outcome === 'rejected' ? 'err' : 'ok', res.message || '');
                                }}
                                title="提示額から12%の値引きを打診します"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-amber-500/20 border border-slate-700 hover:border-amber-400/50 text-amber-200 cursor-pointer"
                              >
                                <Handshake className="w-3 h-3" />
                                交渉
                              </button>
                            ) : (
                              <span className="px-1.5 py-1 text-[10px] text-slate-500">決裂</span>
                            )}
                            <button
                              onClick={() => {
                                const res = buyMarketCandidate(c.id);
                                if (res.ok) flash('ok', `${p.name} を完全移籍で獲得しました！`);
                                else flash('err', res.error || '獲得失敗');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold cursor-pointer"
                            >
                              <UserPlus className="w-3 h-3" />
                              獲得
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </>
        ) : (
          <>
            <p className="text-slate-400">
              国内外の他47クラブ（国内D1〜D3・海外強豪）の所属選手を検索し、スカウト調査や直接引き抜きオファーを行えます。レアスキル持ちや活躍中の若手を狙いましょう（クラブの象徴持ちや選手層が薄いクラブは断られやすくなります）。
            </p>

            {/* 他クラブ検索バー */}
            <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-lg bg-slate-950/70 border border-slate-800">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={rivalQuery}
                  onChange={(e) => setRivalQuery(e.target.value)}
                  placeholder="選手名・クラブ名で検索"
                  className="pl-8 pr-2.5 py-1 rounded-md bg-slate-900 border border-slate-700 text-slate-100 w-48"
                />
              </div>
              <select
                value={rivalDiv}
                onChange={(e) => setRivalDiv(e.target.value as 'ALL' | Division)}
                className="bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-slate-200"
              >
                <option value="ALL">国内・海外すべて</option>
                <option value="D1">国内1部（D1）</option>
                <option value="D2">国内2部（D2）</option>
                <option value="D3">国内3部（D3）</option>
                <option value="INTL">海外強豪（INTL）</option>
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
                レアスキルのみ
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
                <span className="text-slate-400">該当 {filteredRivals.length}名 / 並び順:</span>
                <select
                  value={rivalSort}
                  onChange={(e) => setRivalSort(e.target.value as RivalSort)}
                  className="bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-slate-200"
                >
                  <option value="ovr">実力順</option>
                  <option value="age_asc">若い順</option>
                  <option value="goals">今季得点順</option>
                  <option value="fee_asc">想定移籍金が安い順</option>
                </select>
              </div>
            </div>

            <table className="w-full text-left border-collapse min-w-[900px]">
              <thead>
                <tr className="text-slate-400 border-b border-slate-800">
                  <th className="py-2 px-1.5">Pos</th>
                  <th className="py-2 px-1.5">選手名（詳細）</th>
                  <th className="py-2 px-1.5">所属クラブ</th>
                  <th className="py-2 px-1.5">総合力</th>
                  <th className="py-2 px-1.5">ポテンシャル</th>
                  <th className="py-2 px-1.5">今季成績 / スキル</th>
                  <th className="py-2 px-1.5 text-right">獲得目安</th>
                  <th className="py-2 px-1.5 text-right">調査・オファー</th>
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
                  const strongFee = Math.round(estFee * 1.15 * 10) / 10;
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
                            ({sc?.division === 'INTL' ? sc.country ?? '海外強豪' : sc?.division})
                          </span>
                        </span>
                      </td>
                      <td className="py-2 px-1.5 font-mono whitespace-nowrap">
                        <span className={ovrInfo.exact ? 'font-bold text-white' : 'text-slate-400'}>
                          {ovrInfo.text}
                        </span>
                      </td>
                      <td className="py-2 px-1.5 font-mono whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <PaBadge rank={paInfo.rank} />
                          <span className={paInfo.exact ? 'text-amber-300 font-bold' : 'text-slate-300'}>
                            {paInfo.text}
                          </span>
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
                          {bidTargetId === p.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                onClick={() => {
                                  const res = offerClubPlayer(p.id, estFee);
                                  setBidTargetId(null);
                                  if (!res.ok) flash('err', res.error || 'オファー失敗');
                                  else flash(res.accepted ? 'ok' : 'err', res.message || '');
                                }}
                                className="px-2 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold cursor-pointer"
                              >
                                標準 {formatMoney(estFee)}
                              </button>
                              <button
                                onClick={() => {
                                  const res = offerClubPlayer(p.id, strongFee);
                                  setBidTargetId(null);
                                  if (!res.ok) flash('err', res.error || 'オファー失敗');
                                  else flash(res.accepted ? 'ok' : 'err', res.message || '');
                                }}
                                className="px-2 py-1 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold cursor-pointer"
                              >
                                増額 {formatMoney(strongFee)}
                              </button>
                              <button
                                onClick={() => setBidTargetId(null)}
                                className="px-1.5 py-1 rounded bg-slate-800 text-slate-300 border border-slate-700 cursor-pointer"
                              >
                                取消
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setBidTargetId(p.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold cursor-pointer"
                            >
                              <Handshake className="w-3 h-3" />
                              オファー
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
                上位35名を表示中（全{filteredRivals.length}名）— 検索条件で絞り込めます
              </div>
            )}
          </>
        )}
      </div>

      {/* 自クラブ選手のレンタル武者修行＆売却管理 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
          <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
            <Plane className="w-4 h-4 text-sky-400" />
            若手レンタル武者修行（23歳以下）＆ 選手売却
          </h3>
          <span className="text-slate-400">即売却は相場より安めだが即現金化可能。高額オファー待ちも有効</span>
        </div>

        {/* レンタル修行のメリット・デメリット解説 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[11px] leading-relaxed">
          <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 space-y-1">
            <div className="inline-flex items-center gap-1.5 font-bold text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              レンタル修行のメリット
            </div>
            <ul className="list-disc pl-4 space-y-0.5 text-slate-200">
              <li>毎節レギュラーとして実戦経験を積めるため、ベンチ外で過ごすより<b>大きく成長しやすい</b>。</li>
              <li>レンタル期間中は年次決算の<b>年俸負担から除外</b>され、経営にも有利。</li>
              <li>シーズン終了後に成長した状態で自動帰還します。</li>
            </ul>
          </div>
          <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 space-y-1">
            <div className="inline-flex items-center gap-1.5 font-bold text-rose-300">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              デメリット・注意点
            </div>
            <ul className="list-disc pl-4 space-y-0.5 text-slate-200">
              <li>シーズン終了まで自クラブの試合に起用不可（途中呼び戻し不可）。</li>
              <li>放出時に<b>師弟関係が自動解除</b>され、期間中は師弟を組めません。</li>
              <li>期間中は即売却・他クラブオファーの対象外（一定の登録人数が必要）。</li>
            </ul>
          </div>
        </div>
        <div className="inline-flex items-center gap-1.5 w-full text-[11px] text-sky-300 bg-sky-500/10 border border-sky-500/30 rounded-lg px-3 py-1.5">
          <Info className="w-3.5 h-3.5 shrink-0" />
          <span><b>おすすめ対象</b>：「23歳以下でポテンシャルが高いのに、トップのスタメン・ベンチ枠に入れない若手」</span>
        </div>

        <table className="w-full text-left border-collapse min-w-[740px]">
          <thead>
            <tr className="text-slate-400 border-b border-slate-800">
              <th className="py-1.5 px-1.5">Pos</th>
              <th className="py-1.5 px-1.5">選手名</th>
              <th className="py-1.5 px-1.5">年齢 / 総合 / ポテンシャル</th>
              <th className="py-1.5 px-1.5">状態</th>
              <th className="py-1.5 px-1.5 text-right">相場 / 即売却</th>
              <th className="py-1.5 px-1.5 text-right">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {mySquad.map((p) => {
              const fairVal = estimateValueEurM(p);
              const quickFee = Math.max(0.4, Math.round(fairVal * 0.85 * 10) / 10);
              const pa = Math.round(p.potentialAbility);
              const rank = getPaRank(pa);
              const paDiff = pa - Math.round(p.seasonStartPa ?? p.potentialAbility);
              return (
                <tr key={p.id} className="hover:bg-slate-800/40">
                  <td className="py-1.5 px-1.5 font-mono font-bold text-emerald-400">{p.mainPosition}</td>
                  <td className="py-1.5 px-1.5">
                    <button
                      onClick={() => setSelectedPlayerId(p.id)}
                      className="font-semibold text-slate-100 hover:text-emerald-400 cursor-pointer"
                    >
                      {p.name}
                    </button>
                  </td>
                  <td className="py-1.5 px-1.5 font-mono whitespace-nowrap">
                    {p.age}歳 / <b className="text-white">総合 {Math.round(p.ovr)}</b> /{' '}
                    <PaBadge rank={rank} /> <span className="text-amber-300">PA {pa}</span>
                    {paDiff !== 0 && (
                      <span className={`text-[10px] ml-1 font-bold ${paDiff > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {paDiff > 0 ? `+${paDiff}` : paDiff}
                      </span>
                    )}
                  </td>
                  <td className="py-1.5 px-1.5">
                    {p.isLoanedOut ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 font-mono">
                        <Plane className="w-3 h-3 shrink-0" />
                        武者修行中 ({p.loanApps || 0}試 {p.loanGoals || 0}G)
                      </span>
                    ) : (
                      <span className="text-slate-400">今季 {p.seasonApps}試出場</span>
                    )}
                  </td>
                  <td className="py-1.5 px-1.5 text-right font-mono whitespace-nowrap">
                    <div className="text-slate-200">{formatMoney(quickFee)} <span className="text-[10px] text-rose-300">(-15%)</span></div>
                    <div className="text-[10px] text-slate-500">相場 {formatMoney(fairVal)}</div>
                  </td>
                  <td className="py-1.5 px-1.5 text-right">
                    {!p.isLoanedOut && (
                      <div className="inline-flex gap-1.5">
                        {p.age <= 23 && (
                          <button
                            onClick={() => {
                              const res = sendPlayerOnLoan(p.id);
                              if (res.ok) flash('ok', `${p.name} を1シーズン武者修行へ送り出しました！`);
                              else flash('err', res.error || '放出不可');
                            }}
                            className="px-2 py-1 rounded bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-300 font-semibold cursor-pointer"
                          >
                            レンタル修行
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
                              売却確定
                            </button>
                            <button
                              onClick={() => setConfirmSellId(null)}
                              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 cursor-pointer"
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
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
