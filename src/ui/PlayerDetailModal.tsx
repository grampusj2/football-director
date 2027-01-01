import { formatMoney } from "../engine/constants";
import React from 'react';
import { ArrowUpRight, Search, Star, X, Zap } from 'lucide-react';
import {
  ATTR_KEYS,
  ATTR_LABELS,
  GROWTH_TYPE_LABELS,
  INDIVIDUAL_FOCUS_LIST,
  REGION_CONFIG,
} from '../engine/constants';
import { estimateValueEurM, estimateWageEurM } from '../engine/generator';
import { getSkillDef, getSkillDescription, isPlusSkill, normalizeSkills, SKILL_CATEGORY_LABELS } from '../engine/skills';
import { SQUAD_ROLE_LABELS, evalTransferPrice, getScoutedOvrInfo, getScoutedPaInfo } from '../engine/transfer';
import { LEAGUE_CONFIGS } from '../engine/leagues';
import type { IndividualFocusId, Position } from '../engine/types';
import { useGameStore } from '../store/gameStore';
import { RadarChart } from './RadarChart';
import { SkillBadge } from './SkillBadge';

const CONVERT_POSITIONS: Position[] = ['CB', 'SB', 'WB', 'DMF', 'CMF', 'SM', 'OMF', 'WG', 'CF'];

export const PlayerDetailModal: React.FC = () => {
  const {
    game,
    selectedPlayerId,
    setSelectedPlayerId,
    setPlayerFocus,
    setPlayerConvert,
    setAcademyPlayerFocus,
    setAcademyPlayerConvert,
    promoteAcademyPlayer,
    scoutMarketCandidate,
    scoutClubPlayer,
  } = useGameStore();
  const [modalErr, setModalErr] = React.useState<string | null>(null);
  React.useEffect(() => {
    setModalErr(null);
  }, [selectedPlayerId]);
  if (!game || !selectedPlayerId) return null;
  const academyPlayer = game.academyPlayers.find((ap) => ap.id === selectedPlayerId);
  const marketItem = game.transferMarket.find((mc) => mc.player.id === selectedPlayerId);
  const p = game.players[selectedPlayerId] || academyPlayer || marketItem?.player;
  if (!p) return null;

  const isAcademyPlayer = Boolean(academyPlayer);
  const isMarketPlayer = Boolean(marketItem && !game.players[selectedPlayerId] && !academyPlayer);
  const isLoanedOutMine = Boolean(!isAcademyPlayer && !isMarketPlayer && p.loanFromClubId === game.playerClubId);
  const isLoanedIn = Boolean(!isAcademyPlayer && !isMarketPlayer && p.clubId === game.playerClubId && p.loanFromClubId);
  const isOwnPlayer = isAcademyPlayer || p.clubId === game.playerClubId;
  const isRivalPlayer = !isOwnPlayer && !isMarketPlayer && !isLoanedOutMine;
  const myClub = game.clubs[game.playerClubId];
  const freeScoutsLeft = game.freeScoutsLeft ?? myClub.facilities.scoutLv;
  const rivalClub = isRivalPlayer || isLoanedOutMine ? game.clubs[p.clubId] : undefined;
  const loanOwnerClub = isLoanedIn && p.loanFromClubId ? game.clubs[p.loanFromClubId] : undefined;
  const scoutLv = isMarketPlayer
    ? marketItem!.scoutLevel
    : isRivalPlayer
    ? game.clubScoutLevels?.[p.id] ?? (myClub.facilities.scoutLv >= 5 ? 2 : 1)
    : 3;
  const showAttrs = isOwnPlayer || isLoanedOutMine || scoutLv >= 2;
  const ovrInfo = isOwnPlayer || isLoanedOutMine ? { exact: true, ovr: Math.round(p.ovr), min: Math.round(p.ovr), max: Math.round(p.ovr), text: `総合 ${Math.round(p.ovr)}` } : getScoutedOvrInfo(p, scoutLv);

  const valM = estimateValueEurM(p);
  const avgRat = isAcademyPlayer
    ? p.u18Apps ? (p.u18RatingSum! / p.u18Apps).toFixed(2) : '-'
    : p.seasonApps > 0 ? (p.seasonRatingSum / p.seasonApps).toFixed(2) : '-';
  const paInfo =
    isMarketPlayer || isRivalPlayer
      ? getScoutedPaInfo(p, scoutLv)
      : getScoutedPaInfo(p, !isAcademyPlayer || (p.scoutReveal || 0) >= 3 ? 3 : 2);
  const paRank = paInfo.rank;
  const showExactPA = isOwnPlayer || isLoanedOutMine ? !isAcademyPlayer || (p.scoutReveal || 1) >= 3 : paInfo.exact;
  const priceEval = isMarketPlayer && scoutLv >= 2 ? evalTransferPrice(marketItem!.askingEurM, valM, 'buy') : null;
  const priceBadgeCls =
    priceEval?.tone === 'bargain'
      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
      : priceEval?.tone === 'good'
      ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
      : priceEval?.tone === 'fair'
      ? 'bg-slate-800 text-slate-300 border-slate-700'
      : priceEval?.tone === 'high'
      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
      : 'bg-rose-500/20 text-rose-300 border-rose-500/40';

  const canScoutMore = (isMarketPlayer || isRivalPlayer) && scoutLv < 3;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3"
      onClick={() => setSelectedPlayerId(null)}
    >
      <div
        className="bg-slate-900 border border-slate-700 rounded-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-4 sm:p-5 space-y-4 text-xs shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ヘッダー */}
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded bg-emerald-600 text-white font-mono font-bold">{p.mainPosition}</span>
              <h2 className="text-lg font-bold text-slate-100">{p.name}</h2>
              {isAcademyPlayer && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-semibold">
                  U-18アカデミー
                </span>
              )}
              {isLoanedOutMine && rivalClub && (
                <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/40 font-semibold">
                  レンタル放出中（{rivalClub.name}・{rivalClub.leagueId}）
                </span>
              )}
              {isLoanedIn && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-semibold">
                  レンタル加入（元:{loanOwnerClub?.name ?? '他クラブ'}
                  {p.loanBuyOptionEurM ? ` / 買取OP ${formatMoney(p.loanBuyOptionEurM)}` : ''}）
                </span>
              )}
              {isOwnPlayer && p.squadRole && (
                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 border border-slate-700 font-semibold">
                  {SQUAD_ROLE_LABELS[p.squadRole]}
                </span>
              )}
              {isMarketPlayer && (
                <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/40 font-semibold">
                  {marketItem?.isFreeAgent ? 'フリー選手' : '移籍市場'}（調査Lv.{scoutLv}/3）
                </span>
              )}
              {isRivalPlayer && rivalClub && (
                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 border border-slate-700 font-semibold">
                  {rivalClub.name}（{LEAGUE_CONFIGS[rivalClub.leagueId]?.shortName ?? rivalClub.leagueId}・{rivalClub.division}・調査Lv.{scoutLv}/3）
                </span>
              )}
              {p.isHomegrown && (
                <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/40 font-semibold">
                  HG枠
                </span>
              )}
              {p.awakened && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/40 font-semibold">
                  <Zap className="w-3 h-3" />覚醒済
                </span>
              )}
            </div>
            <div className="text-slate-400 mt-1">
              {p.archetype} ／ {REGION_CONFIG[p.region].name} ／{' '}
              {showExactPA
                ? `${GROWTH_TYPE_LABELS[p.growthType]} ／ 潜在 ${p.potentialAbility} (${paRank}) ／ プロ意識 ${p.professionalism}`
                : `潜在評価 ${paRank}・${paInfo.text}（調査中）`}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right font-mono">
              <div className="text-2xl font-black text-emerald-400">{ovrInfo.text}</div>
              <div className="text-slate-400">
                {showAttrs ? `相場 ${formatMoney(valM)}` : '相場：要調査'}
              </div>
            </div>
            <button
              onClick={() => setSelectedPlayerId(null)}
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {modalErr && (
          <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 font-semibold">
            {modalErr}
          </div>
        )}

        {/* 移籍市場・他クラブ選手の調査アクションバー */}
        {(isMarketPlayer || isRivalPlayer) && (
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-950/80 border border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              {isMarketPlayer && (
                <>
                  <span className="text-slate-300">
                    提示移籍金：<b className="font-mono text-sm text-emerald-400">{formatMoney(marketItem!.askingEurM)}</b>
                  </span>
                  {priceEval && (
                    <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${priceBadgeCls}`}>
                      {priceEval.label}
                    </span>
                  )}
                  {showAttrs && <span className="font-mono text-slate-400">相場 {formatMoney(valM)}</span>}
                </>
              )}
              {isRivalPlayer && (
                <span className="text-slate-300">
                  調査レベル：<b className="text-sky-300 font-mono">Lv.{scoutLv} / 3</b>
                  {scoutLv === 1 ? '（基礎調査で20能力・総合力が判明）' : scoutLv === 2 ? '（精密調査で確定PA・成長型・プロ意識が判明）' : '（全情報判明済）'}
                </span>
              )}
            </div>
            {canScoutMore && (
              <button
                onClick={() => {
                  const res = isMarketPlayer ? scoutMarketCandidate(marketItem!.id) : scoutClubPlayer(p.id);
                  if (!res.ok) setModalErr(res.error || '調査できませんでした。');
                  else setModalErr(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                {scoutLv === 2 ? '精密調査' : '基礎調査'}（{freeScoutsLeft > 0 ? `無料枠 残${freeScoutsLeft}` : formatMoney(0.3)}）
              </button>
            )}
          </div>
        )}

        {/* 基本情報グリッド */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono bg-slate-950/70 p-2.5 rounded-lg border border-slate-800 text-center">
          <div>
            <div className="text-slate-400">年齢 / 身長</div>
            <div className="font-bold text-slate-100">{p.age}歳 / {p.heightCm}cm</div>
          </div>
          <div>
            <div className="text-slate-400">利き足 / 逆足</div>
            <div className="font-bold text-slate-100 inline-flex items-center justify-center gap-1">
              <span>{p.preferredFoot === 'L' ? '左' : '右'} /</span>
              <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
              <span>{p.weakFoot}</span>
            </div>
          </div>
          <div>
            <div className="text-slate-400">疲労 / 適応度</div>
            <div className="font-bold text-slate-100">{p.fatigue}% / {p.chemistry}%</div>
          </div>
          <div>
            <div className="text-slate-400">{isMarketPlayer ? '推定年俸' : isAcademyPlayer ? 'U-18今季成績' : '今季成績'}</div>
            <div className="font-bold text-slate-100">
              {isMarketPlayer
                ? formatMoney(estimateWageEurM(p))
                : isAcademyPlayer
                ? `${p.u18Apps || 0}試 ${p.u18Goals || 0}G ${p.u18Assists || 0}A (${avgRat})`
                : `${p.seasonApps}試 ${p.seasonGoals}G ${p.seasonAssists}A (${avgRat})`}
            </div>
          </div>
        </div>

        {/* 特殊スキル＆ポジション適性 */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {Object.entries(p.positionAptitude).map(([pos, rank]) => (
                <span key={pos} className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-slate-200">
                  {pos}:{rank}
                </span>
              ))}
              <span className="mx-1 text-slate-600">|</span>
              {normalizeSkills(p.skills).length > 0 ? (
                normalizeSkills(p.skills).map((s) => <SkillBadge key={s} skill={s} />)
              ) : (
                <span className="text-slate-500">プレイスタイル・特性なし</span>
              )}
            </div>
            {isAcademyPlayer && (
              <button
                onClick={() => {
                  const res = promoteAcademyPlayer(p.id);
                  if (!res.ok) {
                    setModalErr(res.error || 'トップチームへ昇格できませんでした。');
                    return;
                  }
                  setModalErr(null);
                  setSelectedPlayerId(null);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold cursor-pointer"
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                トップチームへ昇格
              </button>
            )}
          </div>
          {normalizeSkills(p.skills).length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-2.5 rounded-lg bg-slate-950/60 border border-slate-800/80 text-[11px]">
              {normalizeSkills(p.skills).map((s) => {
                const def = getSkillDef(s);
                const plus = isPlusSkill(s);
                return (
                  <div key={s} className="flex items-start gap-1.5">
                    <SkillBadge skill={s} compact />
                    <div className="text-slate-400 leading-snug">
                      {def && (
                        <span className={`mr-1 text-[10px] font-semibold ${plus ? 'text-amber-300' : 'text-slate-500'}`}>
                          [{SKILL_CATEGORY_LABELS[def.category]}]
                        </span>
                      )}
                      {getSkillDescription(s)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 自クラブ選手なら個別育成＆コンバート直接変更可 */}
        {isOwnPlayer && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-lg bg-slate-950/60 border border-slate-800">
            <label className="flex flex-col gap-1">
              <span className="text-slate-400 font-medium">個別育成ロール</span>
              <select
                value={p.trainingFocus}
                onChange={(e) => {
                  const val = e.target.value as IndividualFocusId;
                  if (isAcademyPlayer) setAcademyPlayerFocus(p.id, val);
                  else setPlayerFocus(p.id, val);
                }}
                className="bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100"
              >
                {Object.entries(INDIVIDUAL_FOCUS_LIST).map(([id, cfg]) => (
                  <option key={id} value={id}>{cfg.label}</option>
                ))}
              </select>
            </label>
            {p.mainPosition !== 'GK' && (
              <label className="flex flex-col gap-1">
                <span className="text-slate-400 font-medium">
                  ポジションコンバート {p.convertTarget ? `（進行 ${p.convertProgress}%）` : ''}
                </span>
                <select
                  value={p.convertTarget || ''}
                  onChange={(e) => {
                    const val = (e.target.value || undefined) as Position | undefined;
                    if (isAcademyPlayer) setAcademyPlayerConvert(p.id, val);
                    else setPlayerConvert(p.id, val);
                  }}
                  className="bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100"
                >
                  <option value="">なし</option>
                  {CONVERT_POSITIONS.filter((pos) => pos !== p.mainPosition && p.positionAptitude[pos] !== 'S').map((pos) => (
                    <option key={pos} value={pos}>
                      {pos}（現在: {p.positionAptitude[pos] || '適性外'}）
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}

        {/* レーダー＋20能力一覧（未調査の候補・他クラブ選手は非公開表示） */}
        {showAttrs ? (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
            <div className="md:col-span-4">
              <RadarChart player={p} />
            </div>
            <div className="md:col-span-8 grid grid-cols-2 gap-x-4 gap-y-1.5">
              {ATTR_KEYS.map((k) => {
                const v = Math.round(p.attributes[k]);
                const diff = isMarketPlayer || isRivalPlayer ? 0 : v - Math.round(p.seasonStartAttributes[k]);
                const barColor =
                  v >= 82 ? 'bg-emerald-500' : v >= 72 ? 'bg-sky-500' : v >= 62 ? 'bg-amber-400' : 'bg-slate-500';
                return (
                  <div key={k} className="space-y-0.5">
                    <div className="flex justify-between items-center">
                      <span className="text-slate-300">{ATTR_LABELS[k]}</span>
                      <span className="font-mono font-bold">
                        {diff !== 0 && (
                          <span className={`mr-1 ${diff > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {diff > 0 ? `+${diff}` : diff}
                          </span>
                        )}
                        {v}
                      </span>
                    </div>
                    <div className="h-1.5 rounded bg-slate-800 overflow-hidden">
                      <div className={`h-full ${barColor}`} style={{ width: `${v}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="p-6 rounded-xl bg-slate-950/70 border border-dashed border-slate-700 text-center space-y-1.5">
            <div className="inline-flex items-center gap-1.5 font-bold text-sky-300 text-sm">
              <Search className="w-4 h-4" />
              詳細パラメータは未調査です
            </div>
            <p className="text-slate-400">
              上の「基礎調査」を実行すると、正確な総合力・適正相場・20項目の詳細能力が判明します。<br />
              さらに「精密調査」で確定ポテンシャル・成長タイプ・プロ意識まで確認できます。
            </p>
          </div>
        )}

        {/* 過去シーズン履歴 */}
        {p.history.length > 0 && (
          <div className="pt-2 border-t border-slate-800 space-y-1.5">
            <div className="font-bold text-slate-300">シーズン成績・OVR推移履歴</div>
            <div className="overflow-x-auto">
              <table className="w-full font-mono text-left border-collapse">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-800">
                    <th className="py-1">Season</th>
                    <th className="py-1 font-sans">クラブ / リーグ</th>
                    <th className="py-1">OVR</th>
                    <th className="py-1">出場</th>
                    <th className="py-1">得点</th>
                    <th className="py-1">アシスト</th>
                    <th className="py-1">平均評価</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {p.history.map((h) => (
                    <tr key={`${h.season}_${h.clubName ?? ''}`}>
                      <td className="py-1">S{h.season}</td>
                      <td className="py-1 font-sans text-slate-300">
                        {h.clubName ? `${h.clubName} ` : ''}
                        <span className="font-mono text-slate-400">
                          ({h.leagueId ? `${h.leagueId}・` : ''}{h.division})
                        </span>
                      </td>
                      <td className="py-1 font-bold text-emerald-400">{Math.round(h.ovr)}</td>
                      <td className="py-1">{h.apps}</td>
                      <td className="py-1">{h.goals}</td>
                      <td className="py-1">{h.assists}</td>
                      <td className="py-1">{h.avgRating.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
