import React, { useMemo, useState } from 'react';
import { Users } from 'lucide-react';
import { GROWTH_TYPE_LABELS, formatMoney } from '../engine/constants';
import { estimateValueEurM } from '../engine/generator';
import { isPlusSkill, normalizeSkills } from '../engine/skills';
import { type PaRank, SQUAD_ROLE_LABELS, getPaRank } from '../engine/transfer';
import type { Player } from '../engine/types';
import { useGameStore } from '../store/gameStore';
import { SkillBadge } from './SkillBadge';

type RosterScope = 'top' | 'academy' | 'all';
type RosterPos = 'ALL' | 'GK' | 'DF' | 'MF' | 'FW';
type RosterViewMode = 'summary' | 'attack' | 'defense' | 'status';
type RosterSortKey =
  | 'ovr'
  | 'pa'
  | 'gap'
  | 'age'
  | 'value'
  | 'spd'
  | 'sho'
  | 'pas'
  | 'dri'
  | 'def'
  | 'phy'
  | 'gk'
  | 'goals'
  | 'fatigue';

interface SixStats {
  spd: number;
  sho: number;
  pas: number;
  dri: number;
  def: number;
  phy: number;
  gk: number;
}

function calcSixStats(p: Player): SixStats {
  const a = p.attributes;
  return {
    spd: Math.round((a.speed + a.agility) / 2),
    sho: Math.round((a.finishing + a.shotPower + a.positioning) / 3),
    pas: Math.round((a.shortPass + a.longPass + a.crossing + a.vision) / 4),
    dri: Math.round((a.dribbling + a.agility + a.composure) / 3),
    def: Math.round((a.tackling + a.interception + a.positioning) / 3),
    phy: Math.round((a.strength + a.stamina + a.aerial) / 3),
    gk: Math.round((a.gkSaving + a.gkHandling + a.gkKicking) / 3),
  };
}

function statColorCls(v: number): string {
  if (v >= 80) return 'text-emerald-400 font-black';
  if (v >= 70) return 'text-sky-400 font-bold';
  if (v >= 60) return 'text-slate-100 font-medium';
  return 'text-slate-500';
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

function posGroup(pos: string): Exclude<RosterPos, 'ALL'> {
  if (pos === 'GK') return 'GK';
  if (pos === 'CB' || pos === 'SB' || pos === 'WB') return 'DF';
  if (pos === 'DMF' || pos === 'CMF' || pos === 'SM' || pos === 'OMF') return 'MF';
  return 'FW';
}

export const RosterView: React.FC = () => {
  const { game, setSelectedPlayerId } = useGameStore();
  const [scope, setScope] = useState<RosterScope>('top');
  const [pos, setPos] = useState<RosterPos>('ALL');
  const [view, setView] = useState<RosterViewMode>('summary');
  const [sort, setSort] = useState<RosterSortKey>('ovr');

  const topList = useMemo(
    () =>
      game
        ? Object.values(game.players)
            .filter((p) => p.clubId === game.playerClubId || p.loanFromClubId === game.playerClubId)
            .map((p) => ({ p, isAc: false }))
        : [],
    [game]
  );

  const acList = useMemo(
    () => (game ? game.academyPlayers.map((p) => ({ p, isAc: true })) : []),
    [game]
  );

  const rows = useMemo(() => {
    const base =
      scope === 'top' ? topList : scope === 'academy' ? acList : [...topList, ...acList];
    const filtered = pos === 'ALL' ? base : base.filter(({ p }) => posGroup(p.mainPosition) === pos);

    const sortVal = (entry: { p: Player; isAc: boolean }): number => {
      const { p, isAc } = entry;
      const s = calcSixStats(p);
      const paExact = !isAc || (p.scoutReveal || 0) >= 3;
      const paRev = p.scoutReveal || 0;
      const paRankScore = (pa: number) => {
        const r = getPaRank(pa);
        return r === 'S' ? 88 : r === 'A' ? 82 : r === 'B' ? 76 : r === 'C' ? 70 : 62;
      };
      switch (sort) {
        case 'pa':
          return paExact ? p.potentialAbility : isAc && paRev >= 2 ? paRankScore(p.potentialAbility) - 0.5 : -1;
        case 'gap':
          return paExact ? Math.max(0, p.potentialAbility - p.ovr) : -1;
        case 'age':
          return -p.age;
        case 'value':
          return estimateValueEurM(p);
        case 'spd':
          return s.spd;
        case 'sho':
          return s.sho;
        case 'pas':
          return s.pas;
        case 'dri':
          return s.dri;
        case 'def':
          return s.def;
        case 'phy':
          return s.phy;
        case 'gk':
          return s.gk;
        case 'goals':
          return isAc ? p.u18Goals || 0 : p.seasonGoals || 0;
        case 'fatigue':
          return p.fatigue || 0;
        case 'ovr':
        default:
          return p.ovr;
      }
    };

    return [...filtered].sort((a, b) => sortVal(b) - sortVal(a) || b.p.ovr - a.p.ovr);
  }, [topList, acList, scope, pos, sort]);

  if (!game) return null;

  const viewTabs: [RosterViewMode, string][] = [
    ['summary', '能力サマリー'],
    ['attack', '身体・攻撃'],
    ['defense', 'パス・守備・GK'],
    ['status', '成績・状態'],
  ];
  const scopeTabs: [RosterScope, string][] = [
    ['top', `トップ (${topList.length})`],
    ['academy', `U-18アカデミー (${acList.length})`],
    ['all', `全員 (${topList.length + acList.length})`],
  ];
  const posTabs: [RosterPos, string][] = [
    ['ALL', '全位置'],
    ['GK', 'GK'],
    ['DF', 'DF'],
    ['MF', 'MF'],
    ['FW', 'FW'],
  ];
  const sortOpts: [RosterSortKey, string][] = [
    ['ovr', '総合力順'],
    ['pa', 'ポテンシャル順'],
    ['gap', '伸びしろ順'],
    ['age', '若い順'],
    ['value', '市場価値順'],
    ['spd', '走力順'],
    ['sho', 'シュート順'],
    ['pas', 'パス順'],
    ['dri', 'ドリブル順'],
    ['def', '守備順'],
    ['phy', '身体順'],
    ['gk', 'GK順'],
    ['goals', '今季得点順'],
    ['fatigue', '疲労順'],
  ];

  const renderCellNum = (v: number) => {
    const rv = Math.round(v);
    return <td className={`py-1.5 px-1.5 text-center font-mono ${statColorCls(rv)}`}>{rv}</td>;
  };

  const renderPaCell = (p: Player, isAc: boolean) => {
    const rev = p.scoutReveal || 0;
    const pa = Math.round(p.potentialAbility);
    const rank = getPaRank(pa);
    const paDiff = pa - Math.round(p.seasonStartPa ?? p.potentialAbility);
    const badge = (
      <span className={`inline-block px-1.5 py-0.2 rounded border text-[10px] font-black ${paRankBadgeCls(rank)}`}>
        {rank}
      </span>
    );
    if (isAc && rev < 3) {
      return (
        <td className="py-1.5 px-1.5 font-mono whitespace-nowrap">
          {badge} <span className="text-slate-400">{rev >= 2 ? '評価' : '調査中'}</span>
        </td>
      );
    }
    return (
      <td className="py-1.5 px-1.5 font-mono whitespace-nowrap">
        {badge}{' '}
        <b className={pa >= 82 ? 'text-amber-300' : 'text-slate-100'}>{pa}</b>
        {paDiff !== 0 && (
          <span className={`text-[10px] ml-1 font-bold ${paDiff > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
            {paDiff > 0 ? `+${paDiff}` : paDiff}
          </span>
        )}
      </td>
    );
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
              <Users className="w-4 h-4 text-emerald-400" />
              選手一覧（能力・ポテンシャル比較）
            </h2>
            <p className="text-slate-400 mt-0.5">
              選手名をクリックすると20項目レーダーと成長履歴を確認できます。
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-400">並び順：</span>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as RosterSortKey)}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
            >
              {sortOpts.map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* フィルタバー */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 gap-0.5">
            {scopeTabs.map(([k, label]) => (
              <button
                key={k}
                onClick={() => setScope(k)}
                className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition ${
                  scope === k ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 gap-0.5">
            {posTabs.map(([k, label]) => (
              <button
                key={k}
                onClick={() => setPos(k)}
                className={`px-2 py-1 rounded-md font-mono font-semibold cursor-pointer transition ${
                  pos === k ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 gap-0.5 ml-auto">
            {viewTabs.map(([k, label]) => (
              <button
                key={k}
                onClick={() => setView(k)}
                className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition whitespace-nowrap ${
                  view === k ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* 比較テーブル */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="text-slate-400 border-b border-slate-800">
                <th className="py-1.5 px-1.5">位置</th>
                <th className="py-1.5 px-1.5">選手名</th>
                {view === 'summary' && (
                  <>
                    <th className="py-1.5 px-1.5 text-center">年齢</th>
                    <th className="py-1.5 px-1.5 text-center">総合</th>
                    <th className="py-1.5 px-1.5">ポテンシャル</th>
                    <th className="py-1.5 px-1.5">成長型</th>
                    <th className="py-1.5 px-1.5 text-center">走力</th>
                    <th className="py-1.5 px-1.5 text-center">射力</th>
                    <th className="py-1.5 px-1.5 text-center">パス</th>
                    <th className="py-1.5 px-1.5 text-center">ドリ</th>
                    <th className="py-1.5 px-1.5 text-center">守備</th>
                    <th className="py-1.5 px-1.5 text-center">身体</th>
                    <th className="py-1.5 px-1.5 text-right">市場価値</th>
                  </>
                )}
                {view === 'attack' && (
                  <>
                    <th className="py-1.5 px-1.5 text-center">総合</th>
                    <th className="py-1.5 px-1.5 text-center">スピード</th>
                    <th className="py-1.5 px-1.5 text-center">加速</th>
                    <th className="py-1.5 px-1.5 text-center">スタミナ</th>
                    <th className="py-1.5 px-1.5 text-center">フィジカル</th>
                    <th className="py-1.5 px-1.5 text-center">空中戦</th>
                    <th className="py-1.5 px-1.5 text-center">決定力</th>
                    <th className="py-1.5 px-1.5 text-center">ミドル</th>
                    <th className="py-1.5 px-1.5 text-center">ドリブル</th>
                    <th className="py-1.5 px-1.5 text-center">攻撃ポジ</th>
                  </>
                )}
                {view === 'defense' && (
                  <>
                    <th className="py-1.5 px-1.5 text-center">総合</th>
                    <th className="py-1.5 px-1.5 text-center">短パス</th>
                    <th className="py-1.5 px-1.5 text-center">長パス</th>
                    <th className="py-1.5 px-1.5 text-center">クロス</th>
                    <th className="py-1.5 px-1.5 text-center">視野</th>
                    <th className="py-1.5 px-1.5 text-center">冷静さ</th>
                    <th className="py-1.5 px-1.5 text-center">タックル</th>
                    <th className="py-1.5 px-1.5 text-center">読切</th>
                    <th className="py-1.5 px-1.5 text-center">FK</th>
                    <th className="py-1.5 px-1.5 text-center">GKセーブ</th>
                    <th className="py-1.5 px-1.5 text-center">GK安定</th>
                  </>
                )}
                {view === 'status' && (
                  <>
                    <th className="py-1.5 px-1.5 text-center">年齢</th>
                    <th className="py-1.5 px-1.5 text-center">総合</th>
                    <th className="py-1.5 px-1.5">ポテンシャル</th>
                    <th className="py-1.5 px-1.5 text-center">出場</th>
                    <th className="py-1.5 px-1.5 text-center">得点</th>
                    <th className="py-1.5 px-1.5 text-center">アシスト</th>
                    <th className="py-1.5 px-1.5 text-center">平均評価</th>
                    <th className="py-1.5 px-1.5 text-center">疲労</th>
                    <th className="py-1.5 px-1.5 text-center">適応度</th>
                    <th className="py-1.5 px-1.5 text-center">状態</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-6 text-center text-slate-500">
                    該当する選手がいません。
                  </td>
                </tr>
              ) : (
                rows.map(({ p, isAc }) => {
                  const s = calcSixStats(p);
                  const a = p.attributes;
                  const isGK = p.mainPosition === 'GK';
                  const showGrowth = !isAc || (p.scoutReveal || 0) >= 3;
                  const apps = isAc ? p.u18Apps || 0 : p.seasonApps;
                  const goals = isAc ? p.u18Goals || 0 : p.seasonGoals;
                  const assists = isAc ? p.u18Assists || 0 : p.seasonAssists;
                  const ratingSum = isAc ? p.u18RatingSum || 0 : p.seasonRatingSum;
                  const avgRat = apps > 0 ? (ratingSum / apps).toFixed(2) : '-';

                  return (
                    <tr key={`${isAc ? 'ac' : 'top'}_${p.id}`} className="hover:bg-slate-800/40">
                      <td className="py-1.5 px-1.5 font-mono font-bold text-emerald-400">
                        {p.mainPosition}
                      </td>
                      <td className="py-1.5 px-1.5 whitespace-nowrap">
                        <button
                          onClick={() => setSelectedPlayerId(p.id)}
                          className="font-bold text-slate-100 hover:text-emerald-400 hover:underline cursor-pointer"
                        >
                          {p.name}
                        </button>
                        {isAc && (
                          <span className="ml-1.5 text-[10px] px-1 rounded bg-emerald-500/20 text-emerald-300">
                            U18
                          </span>
                        )}
                        {!isAc && p.loanFromClubId === game.playerClubId && (
                          <span className="ml-1.5 text-[10px] px-1 rounded bg-sky-500/20 text-sky-300">
                            放出:{game.clubs[p.clubId]?.shortName ?? '他'}
                          </span>
                        )}
                        {!isAc && p.clubId === game.playerClubId && p.loanFromClubId && (
                          <span className="ml-1.5 text-[10px] px-1 rounded bg-amber-500/20 text-amber-300">
                            借入
                          </span>
                        )}
                        {p.isLoanedOut && p.loanFromClubId !== game.playerClubId && (
                          <span className="ml-1.5 text-[10px] px-1 rounded bg-sky-500/20 text-sky-300">
                            レンタル
                          </span>
                        )}
                        {!isAc && p.squadRole && p.clubId === game.playerClubId && (
                          <span className="ml-1 text-[9px] px-1 rounded bg-slate-800 text-slate-400">
                            {SQUAD_ROLE_LABELS[p.squadRole]}
                          </span>
                        )}
                        {p.injuryWeeks > 0 && (
                          <span className="ml-1.5 text-[10px] text-rose-400 font-semibold">
                            負{p.injuryWeeks}週
                          </span>
                        )}
                        {(!isAc || (p.scoutReveal || 0) >= 2) &&
                          normalizeSkills(p.skills)
                            .filter(isPlusSkill)
                            .map((sk) => (
                              <span key={sk} className="ml-1.5 inline-block align-middle">
                                <SkillBadge skill={sk} compact />
                              </span>
                            ))}
                      </td>

                      {view === 'summary' && (
                        <>
                          <td className="py-1.5 px-1.5 text-center font-mono text-slate-300">{p.age}</td>
                          <td className={`py-1.5 px-1.5 text-center font-mono text-sm ${statColorCls(Math.round(p.ovr))}`}>
                            {Math.round(p.ovr)}
                          </td>
                          {renderPaCell(p, isAc)}
                          <td className="py-1.5 px-1.5 text-slate-400 whitespace-nowrap">
                            {showGrowth ? GROWTH_TYPE_LABELS[p.growthType] : '調査中'}
                          </td>
                          {isGK ? (
                            <td colSpan={6} className="py-1.5 px-1.5 text-center font-mono">
                              <span className="text-slate-400 mr-1">GK総合</span>
                              <span className={statColorCls(s.gk)}>{s.gk}</span>
                              <span className="text-[10px] text-slate-500 ml-1">
                                (セ{Math.round(a.gkSaving)}/安{Math.round(a.gkHandling)}/蹴{Math.round(a.gkKicking)})
                              </span>
                            </td>
                          ) : (
                            <>
                              {renderCellNum(s.spd)}
                              {renderCellNum(s.sho)}
                              {renderCellNum(s.pas)}
                              {renderCellNum(s.dri)}
                              {renderCellNum(s.def)}
                              {renderCellNum(s.phy)}
                            </>
                          )}
                          <td className="py-1.5 px-1.5 text-right font-mono text-slate-200 whitespace-nowrap">
                            {formatMoney(estimateValueEurM(p))}
                          </td>
                        </>
                      )}

                      {view === 'attack' && (
                        <>
                          <td className={`py-1.5 px-1.5 text-center font-mono text-sm ${statColorCls(Math.round(p.ovr))}`}>
                            {Math.round(p.ovr)}
                          </td>
                          {renderCellNum(a.speed)}
                          {renderCellNum(a.agility)}
                          {renderCellNum(a.stamina)}
                          {renderCellNum(a.strength)}
                          {renderCellNum(a.aerial)}
                          {renderCellNum(a.finishing)}
                          {renderCellNum(a.shotPower)}
                          {renderCellNum(a.dribbling)}
                          {renderCellNum(a.positioning)}
                        </>
                      )}

                      {view === 'defense' && (
                        <>
                          <td className={`py-1.5 px-1.5 text-center font-mono text-sm ${statColorCls(Math.round(p.ovr))}`}>
                            {Math.round(p.ovr)}
                          </td>
                          {renderCellNum(a.shortPass)}
                          {renderCellNum(a.longPass)}
                          {renderCellNum(a.crossing)}
                          {renderCellNum(a.vision)}
                          {renderCellNum(a.composure)}
                          {renderCellNum(a.tackling)}
                          {renderCellNum(a.interception)}
                          {renderCellNum(a.setPiece)}
                          {renderCellNum(a.gkSaving)}
                          {renderCellNum(a.gkHandling)}
                        </>
                      )}

                      {view === 'status' && (
                        <>
                          <td className="py-1.5 px-1.5 text-center font-mono text-slate-300">{p.age}</td>
                          <td className={`py-1.5 px-1.5 text-center font-mono text-sm ${statColorCls(Math.round(p.ovr))}`}>
                            {Math.round(p.ovr)}
                          </td>
                          {renderPaCell(p, isAc)}
                          <td className="py-1.5 px-1.5 text-center font-mono text-slate-200">{apps}</td>
                          <td className="py-1.5 px-1.5 text-center font-mono text-emerald-400 font-bold">{goals}</td>
                          <td className="py-1.5 px-1.5 text-center font-mono text-sky-400">{assists}</td>
                          <td className="py-1.5 px-1.5 text-center font-mono text-slate-200">{avgRat}</td>
                          <td className={`py-1.5 px-1.5 text-center font-mono ${p.fatigue >= 70 ? 'text-rose-400 font-bold' : p.fatigue >= 45 ? 'text-amber-300' : 'text-slate-300'}`}>
                            {p.fatigue}%
                          </td>
                          <td className="py-1.5 px-1.5 text-center font-mono text-slate-300">{p.chemistry}%</td>
                          <td className="py-1.5 px-1.5 text-center whitespace-nowrap">
                            {p.injuryWeeks > 0 ? (
                              <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px]">
                                負傷{p.injuryWeeks}週
                              </span>
                            ) : !isAc && p.loanFromClubId === game.playerClubId ? (
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[10px]">
                                放出中
                              </span>
                            ) : !isAc && p.clubId === game.playerClubId && p.loanFromClubId ? (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px]">
                                借入中
                              </span>
                            ) : p.isLoanedOut ? (
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[10px]">
                                レンタル中
                              </span>
                            ) : p.awakened ? (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-semibold">
                                覚醒済
                              </span>
                            ) : (
                              <span className="text-slate-500">良好</span>
                            )}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
