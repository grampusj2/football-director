import { formatMoney, GROWTH_TYPE_LABELS } from "../engine/constants";
import React, { useState } from 'react';
import { AlertTriangle, Building2, CheckCircle2, Coins, Globe, Info, Plane, RefreshCw, Search, UserPlus } from 'lucide-react';
import { REGION_CONFIG, REGION_UNLOCK_LV } from '../engine/constants';
import { estimateValueEurM } from '../engine/generator';
import {
  type PaRank,
  type TransferPriceEval,
  evalTransferPrice,
  getFacilityUpgradeCost,
  getPaRank,
  getScoutedPaInfo,
} from '../engine/transfer';
import { isPlusSkill, normalizeSkills } from '../engine/skills';
import type { ClubFacilities, Region } from '../engine/types';
import { useGameStore } from '../store/gameStore';
import { SkillBadge } from './SkillBadge';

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
    buyMarketCandidate,
    refreshTransferMarket,
    sendPlayerOnLoan,
    respondTransferOffer,
    sellOwnPlayerQuick,
    upgradeFacility,
    setSelectedPlayerId,
  } = useGameStore();

  const [regionFilter, setRegionFilter] = useState<'ALL' | Region>('ALL');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmSellId, setConfirmSellId] = useState<string | null>(null);

  if (!game) return null;
  const club = game.clubs[game.playerClubId];
  const mySquad = Object.values(game.players)
    .filter((p) => p.clubId === club.id)
    .sort((a, b) => a.age - b.age || b.ovr - a.ovr);

  const flash = (type: 'ok' | 'err', text: string) => {
    setMsg({ type, text });
    window.setTimeout(() => setMsg(null), 3500);
  };

  const filteredMarket = game.transferMarket.filter(
    (c) => regionFilter === 'ALL' || c.player.region === regionFilter
  );

  const facilitiesMeta: { key: keyof ClubFacilities; name: string; effect: string }[] = [
    { key: 'trainingLv', name: '練習施設', effect: 'トップ選手の週間成長スピードが向上' },
    { key: 'youthLv', name: 'アカデミー施設', effect: 'U-18の育成力と有望な原石・逸材の発掘力が向上' },
    { key: 'scoutLv', name: 'スカウト網', effect: '海外地域の開放・派遣期間の短縮・市場調査の精度が向上' },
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

      {/* 全世界移籍市場 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
              <Globe className="w-4 h-4 text-emerald-400" />
              世界移籍市場（スカウト網 Lv.{club.facilities.scoutLv} で開放済みの地域）
            </h3>
            <p className="text-slate-400">調査ボタン（3,000万円）で霧を晴らし、真のPAと20能力を確認してから獲得できます。</p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value as 'ALL' | Region)}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-slate-200"
            >
              <option value="ALL">全開放地域</option>
              {(Object.keys(REGION_UNLOCK_LV) as Region[])
                .filter((r) => REGION_UNLOCK_LV[r] <= club.facilities.scoutLv)
                .map((r) => (
                  <option key={r} value={r}>{REGION_CONFIG[r].name}</option>
                ))}
            </select>
            <button
              onClick={() => {
                const res = refreshTransferMarket();
                if (res.ok) flash('ok', '移籍市場のリストを更新しました（8,000万円）');
                else flash('err', res.error || '市場更新に失敗しました');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              市場更新 (8,000万円)
            </button>
          </div>
        </div>

        <table className="w-full text-left border-collapse min-w-[820px]">
          <thead>
            <tr className="text-slate-400 border-b border-slate-800">
              <th className="py-2 px-1.5">Pos</th>
              <th className="py-2 px-1.5">選手名（詳細）</th>
              <th className="py-2 px-1.5">地域 / 年齢</th>
              <th className="py-2 px-1.5">総合力</th>
              <th className="py-2 px-1.5">ポテンシャル</th>
              <th className="py-2 px-1.5">特徴 / スキル</th>
              <th className="py-2 px-1.5 text-right">移籍金・適正判定</th>
              <th className="py-2 px-1.5 text-right">アクション</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {filteredMarket.map((c) => {
              const p = c.player;
              const fairVal = estimateValueEurM(p);
              const priceEv = evalTransferPrice(c.askingEurM, fairVal, 'buy');
              const paInfo = getScoutedPaInfo(p, c.scoutLevel);
              const sks = normalizeSkills(p.skills);
              const hasGold = sks.some(isPlusSkill);
              return (
                <tr key={c.id} className={`hover:bg-slate-800/40 ${hasGold ? 'bg-amber-500/[0.04]' : ''}`}>
                  <td className="py-2 px-1.5 font-mono font-bold text-emerald-400">{p.mainPosition}</td>
                  <td className="py-2 px-1.5 whitespace-nowrap">
                    <button
                      onClick={() => setSelectedPlayerId(p.id)}
                      className="font-bold text-slate-100 hover:text-emerald-400 hover:underline cursor-pointer"
                    >
                      {p.name}
                    </button>
                    {p.isHomegrown && (
                      <span className="ml-1 px-1 rounded bg-sky-500/20 text-sky-300 text-[10px]">HG</span>
                    )}
                  </td>
                  <td className="py-2 px-1.5 text-slate-300 font-mono whitespace-nowrap">
                    {REGION_CONFIG[p.region].name} / {p.age}歳 / {p.heightCm}cm
                  </td>
                  <td className="py-2 px-1.5 font-mono whitespace-nowrap">
                    {c.scoutLevel >= 2 ? (
                      <b className="text-white">総合 {Math.round(p.ovr)}</b>
                    ) : (
                      <span className="text-slate-400">
                        推定 {Math.max(50, Math.round(p.ovr) - 4)}〜{Math.min(92, Math.round(p.ovr) + 4)}
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-1.5 font-mono whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <PaBadge rank={paInfo.rank} />
                      <span className={paInfo.exact ? 'text-amber-300 font-bold' : 'text-slate-300'}>
                        {paInfo.text}
                      </span>
                    </div>
                    {paInfo.showGrowth && (
                      <div className="text-[10px] text-slate-400 mt-0.5">{GROWTH_TYPE_LABELS[p.growthType]}</div>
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
                      <PriceBadge ev={priceEv} />
                      <b className="text-emerald-400 text-sm">{formatMoney(c.askingEurM)}</b>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">相場 {formatMoney(fairVal)}</div>
                  </td>
                  <td className="py-2 px-1.5 text-right whitespace-nowrap">
                    <div className="inline-flex gap-1.5">
                      {c.scoutLevel < 3 && (
                        <button
                          onClick={() => {
                            const res = scoutMarketCandidate(c.id);
                            if (!res.ok) flash('err', res.error || '調査に失敗しました');
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-300 cursor-pointer"
                        >
                          <Search className="w-3 h-3" />
                          {c.scoutLevel === 2 ? '精密調査' : '調査'}
                        </button>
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
            })}
          </tbody>
        </table>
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
