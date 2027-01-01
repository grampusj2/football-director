import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpCircle, Compass, GraduationCap, Sparkles, Star, TrendingUp, UserMinus } from 'lucide-react';
import { MAX_ACADEMY_MISSIONS, MAX_ACADEMY_PLAYERS } from '../engine/academy';
import {
  GROWTH_TYPE_LABELS,
  INDIVIDUAL_FOCUS_LIST,
  REGION_CONFIG,
  REGION_UNLOCK_LV,
  SCOUT_STYLE_LABELS,
  formatMoney,
} from '../engine/constants';
import { calcOVR } from '../engine/generator';
import { isPlusSkill, normalizeSkills } from '../engine/skills';
import { getFacilityUpgradeCost, getPaRank } from '../engine/transfer';
import type {
  IndividualFocusId,
  Position,
  Region,
  ScoutSearchStyle,
} from '../engine/types';
import { useGameStore } from '../store/gameStore';
import { SkillBadge } from './SkillBadge';

const CONVERT_POSITIONS: Position[] = ['CB', 'SB', 'WB', 'DMF', 'CMF', 'SM', 'OMF', 'WG', 'CF'];

export const AcademyView: React.FC = () => {
  const {
    game,
    dispatchAcademyScout,
    signAcademyProspect,
    dismissAcademyProspect,
    promoteAcademyPlayer,
    releaseAcademyPlayer,
    setAcademyPlayerFocus,
    setAcademyPlayerConvert,
    upgradeFacility,
    setSelectedPlayerId,
  } = useGameStore();

  const [region, setRegion] = useState<Region>(() => {
    const c = game ? game.clubs[game.playerClubId] : null;
    return c?.homeRegion ?? 'ENG';
  });
  const [style, setStyle] = useState<ScoutSearchStyle>('any');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmReleaseId, setConfirmReleaseId] = useState<string | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    };
  }, []);

  if (!game) return null;
  const club = game.clubs[game.playerClubId];
  const youthLv = club.facilities.youthLv;
  const scoutLv = club.facilities.scoutLv;
  const nextCost = getFacilityUpgradeCost(youthLv);

  const allRegions = (Object.keys(REGION_UNLOCK_LV) as Region[]).sort(
    (a, b) => REGION_UNLOCK_LV[a] - REGION_UNLOCK_LV[b] || REGION_CONFIG[a].scoutCostEurM - REGION_CONFIG[b].scoutCostEurM
  );
  const unlockedRegions = allRegions.filter((r) => REGION_UNLOCK_LV[r] <= scoutLv);
  const activeRegion: Region = unlockedRegions.includes(region) ? region : unlockedRegions[0] || club.homeRegion || 'ENG';
  const activeRegCfg = REGION_CONFIG[activeRegion];

  const flash = (type: 'ok' | 'err', text: string) => {
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    setMsg({ type, text });
    flashTimerRef.current = window.setTimeout(() => setMsg(null), 3500);
  };

  const handleDispatch = () => {
    const res = dispatchAcademyScout(activeRegion, style);
    if (res.ok) flash('ok', `${REGION_CONFIG[activeRegion].name}へアカデミースカウトを派遣しました！`);
    else flash('err', res.error || '派遣できませんでした');
  };

  const handleUpgradeAcademy = () => {
    const res = upgradeFacility('youthLv');
    if (res.ok) flash('ok', `アカデミー施設が Lv.${youthLv + 1} にアップグレードされました！`);
    else flash('err', res.error || '強化できませんでした');
  };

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

      {/* アカデミー概要＆施設強化 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-emerald-400" />
              クラブ・アカデミー（U-18育成センター）
            </h2>
            <p className="text-slate-400 mt-0.5">
              15〜18歳の原石を発掘し、U-18リーグで実戦育成。アカデミー出身者は全員<b className="text-sky-300">ホームグロウン（HG）枠対象＆移籍金ゼロ</b>でトップ昇格できます。
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 font-mono">
              <span className="text-slate-400">施設 </span>
              <b className="text-emerald-400">Lv.{youthLv}</b>
              <span className="text-slate-500"> / 予算 {formatMoney(club.budgetEurM)}</span>
            </div>
            {nextCost !== null ? (
              <button
                onClick={handleUpgradeAcademy}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold cursor-pointer"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                Lv.{youthLv + 1}へ強化 ({formatMoney(nextCost)})
              </button>
            ) : (
              <span className="px-3 py-1.5 rounded-lg bg-amber-500/20 text-amber-300 font-bold border border-amber-500/30">
                世界最高峰 Lv.5
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 中段：スカウト派遣 ＋ 発掘された原石レポート */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* 左5列：スカウト派遣 */}
        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <h3 className="font-bold text-white flex items-center gap-1.5">
              <Compass className="w-4 h-4 text-sky-400" />
              原石スカウト派遣（{game.academyMissions.length}/{MAX_ACADEMY_MISSIONS}枠）
            </h3>
            <span className="text-slate-400 font-mono">スカウト網 Lv.{scoutLv}</span>
          </div>

          <div className="space-y-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-slate-400">派遣地域（スカウト網強化で海外開放・報告短縮）</span>
              <select
                value={activeRegion}
                onChange={(e) => setRegion(e.target.value as Region)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
              >
                {unlockedRegions.map((r) => (
                  <option key={r} value={r}>
                    {REGION_CONFIG[r].name}（Lv.{REGION_UNLOCK_LV[r]} / {formatMoney(REGION_CONFIG[r].scoutCostEurM)}）
                  </option>
                ))}
              </select>
            </label>

            {/* 選択地域のメリット・デメリット */}
            <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 space-y-1 text-[11px] leading-relaxed">
              <div className="flex items-center justify-between gap-2 font-bold">
                <span className="text-sky-300">
                  {activeRegCfg.name}（解禁Lv.{REGION_UNLOCK_LV[activeRegion]} / 派遣費 {formatMoney(activeRegCfg.scoutCostEurM)}）
                </span>
                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] whitespace-nowrap">
                  {activeRegCfg.tendency}
                </span>
              </div>
              <div className="text-emerald-300">＋ メリット：{activeRegCfg.merit}</div>
              <div className="text-rose-300">− デメリット：{activeRegCfg.demerit}</div>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-slate-400">探す選手タイプ</span>
              <select
                value={style}
                onChange={(e) => setStyle(e.target.value as ScoutSearchStyle)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
              >
                {Object.entries(SCOUT_STYLE_LABELS).map(([id, cfg]) => (
                  <option key={id} value={id}>{cfg.label}</option>
                ))}
              </select>
            </label>
            <button
              onClick={handleDispatch}
              disabled={game.academyMissions.length >= MAX_ACADEMY_MISSIONS}
              className="w-full py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold disabled:opacity-40 cursor-pointer"
            >
              スカウトを派遣する（{formatMoney(activeRegCfg.scoutCostEurM)}）
            </button>

            {/* 全7地域の解禁Lv・費用・特徴比較 */}
            <details className="rounded-lg bg-slate-950/60 border border-slate-800 p-2">
              <summary className="cursor-pointer font-semibold text-slate-300 hover:text-white select-none">
                全7地域の解禁Lv・費用・特徴を比較する
              </summary>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-left border-collapse text-[10px] min-w-[380px]">
                  <thead>
                    <tr className="text-slate-400 border-b border-slate-800">
                      <th className="py-1 pr-1">地域</th>
                      <th className="py-1 px-1">解禁</th>
                      <th className="py-1 px-1">費用</th>
                      <th className="py-1 px-1">発掘傾向</th>
                      <th className="py-1 pl-1">強み / 注意</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {allRegions.map((r) => {
                      const cfg = REGION_CONFIG[r];
                      const req = REGION_UNLOCK_LV[r];
                      const unlocked = req <= scoutLv;
                      return (
                        <tr key={r} className={unlocked ? '' : 'opacity-55'}>
                          <td className="py-1.5 pr-1 font-bold whitespace-nowrap text-slate-100">{cfg.name}</td>
                          <td className="py-1.5 px-1 font-mono whitespace-nowrap">
                            {unlocked ? (
                              <span className="text-emerald-400">Lv.{req}○</span>
                            ) : (
                              <span className="text-amber-300">Lv.{req}解禁</span>
                            )}
                          </td>
                          <td className="py-1.5 px-1 font-mono whitespace-nowrap">{formatMoney(cfg.scoutCostEurM)}</td>
                          <td className="py-1.5 px-1 whitespace-nowrap text-amber-300 font-semibold">
                            {cfg.tendency}
                          </td>
                          <td className="py-1.5 pl-1 leading-snug">
                            <div className="text-emerald-300">＋{cfg.merit}</div>
                            <div className="text-slate-400">−{cfg.demerit}</div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </details>
          </div>

          {/* 派遣中リスト */}
          {game.academyMissions.length > 0 && (
            <div className="pt-2 border-t border-slate-800 space-y-1.5">
              <div className="text-slate-400 font-medium">調査中のミッション</div>
              {game.academyMissions.map((m) => (
                <div key={m.id} className="flex items-center justify-between p-2 rounded-lg bg-slate-950/80 border border-slate-800">
                  <span>
                    <b className="text-sky-300">{REGION_CONFIG[m.region].name}</b> ／ {SCOUT_STYLE_LABELS[m.style].label}
                  </span>
                  <span className="font-mono text-amber-300">残り {m.weeksLeft}節</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 右7列：発掘レポート（未判明候補） */}
        <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2.5">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <h3 className="font-bold text-white flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-400" />
              発掘原石レポート（{game.academyProspects.length}件）
            </h3>
            <span className="text-slate-400">入団させるとU-18で成長しながら真のPAが判明します</span>
          </div>

          {game.academyProspects.length === 0 ? (
            <div className="py-10 text-center text-slate-500">
              左からスカウトを派遣し、節を進めると15〜17歳の原石レポートがここに届きます。
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
              {game.academyProspects.map((pr) => {
                const p = pr.player;
                const goldSks = normalizeSkills(p.skills).filter(isPlusSkill);
                return (
                  <div
                    key={pr.id}
                    className={`p-3 rounded-lg bg-slate-950/80 border space-y-1.5 ${
                      goldSks.length > 0 ? 'border-amber-400/60 shadow-[0_0_12px_rgba(251,191,36,0.12)]' : 'border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-white truncate">
                        <span className="font-mono text-emerald-400 mr-1.5">{p.mainPosition}</span>
                        {p.name}
                        {goldSks.length > 0 && (
                          <span className="ml-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/70 text-amber-200 text-[10px] font-bold align-middle">
                            <Sparkles className="w-2.5 h-2.5" />
                            稀代の逸材
                          </span>
                        )}
                      </span>
                      <span className="font-mono text-slate-400 shrink-0">{p.age}歳 / {p.heightCm}cm</span>
                    </div>
                    <div className="font-mono flex items-center justify-between text-slate-300">
                      <span>推定OVR: <b>{pr.estOvrMin}〜{pr.estOvrMax}</b></span>
                      <span className="text-amber-300">推定PA: <b>{pr.estPaMin}〜{pr.estPaMax}</b></span>
                    </div>
                    <div className="text-slate-400 leading-snug">{pr.scoutComment}</div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-slate-500">{REGION_CONFIG[p.region].name} / {p.preferredFoot === 'L' ? '左利き' : '右利き'}</span>
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => dismissAcademyProspect(pr.id)}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 cursor-pointer"
                        >
                          見送る
                        </button>
                        <button
                          onClick={() => {
                            const res = signAcademyProspect(pr.id);
                            if (res.ok) flash('ok', `${p.name} がU-18アカデミーに入団しました！`);
                            else flash('err', res.error || '入団不可');
                          }}
                          className="px-2.5 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold cursor-pointer"
                        >
                          入団させる
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 下段：U-18在籍アカデミー生一覧 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2.5 overflow-x-auto">
        <div className="flex items-center justify-between pb-2 border-b border-slate-800">
          <h3 className="font-bold text-white flex items-center gap-1.5">
            <Star className="w-4 h-4 text-emerald-400" />
            U-18アカデミー在籍選手（{game.academyPlayers.length} / {MAX_ACADEMY_PLAYERS}名）
          </h3>
          <span className="text-slate-400">※18歳シーズン終了までに昇格しないと卒業退団となります</span>
        </div>

        {game.academyPlayers.length === 0 ? (
          <div className="py-8 text-center text-slate-500">在籍中のアカデミー選手はいません。スカウトを派遣しましょう。</div>
        ) : (
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="text-slate-400 border-b border-slate-800">
                <th className="py-2 px-1.5">Pos</th>
                <th className="py-2 px-1.5">選手名（詳細）</th>
                <th className="py-2 px-1.5">年齢/身長</th>
                <th className="py-2 px-1.5">OVR（今季伸び）</th>
                <th className="py-2 px-1.5">潜在PA / 成長型</th>
                <th className="py-2 px-1.5">U-18今季成績</th>
                <th className="py-2 px-1.5">個別育成 / コンバート</th>
                <th className="py-2 px-1.5 text-right">昇格・整理</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {game.academyPlayers.map((p) => {
                const startOvr =
                  p.seasonStartAttributes && Object.keys(p.seasonStartAttributes).length > 0
                    ? calcOVR(p.seasonStartAttributes, p.mainPosition)
                    : p.ovr;
                const ovrDiff = Math.round((p.ovr - startOvr) * 10) / 10;
                const reveal = p.scoutReveal || 1;
                const paRank = getPaRank(p.potentialAbility);
                const u18Avg = p.u18Apps ? (p.u18RatingSum! / p.u18Apps).toFixed(2) : '-';
                const sks = reveal >= 2 ? normalizeSkills(p.skills) : [];

                return (
                  <tr key={p.id} className="hover:bg-slate-800/40">
                    <td className="py-2 px-1.5 font-mono font-bold text-emerald-400">{p.mainPosition}</td>
                    <td className="py-2 px-1.5">
                      <button
                        onClick={() => setSelectedPlayerId(p.id)}
                        className="font-bold text-slate-100 hover:text-emerald-400 text-left cursor-pointer"
                      >
                        {p.name}
                      </button>
                      <div className="text-slate-500">{p.archetype} / {REGION_CONFIG[p.region].name}</div>
                      {sks.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-0.5">
                          {sks.map((sk) => (
                            <SkillBadge key={sk} skill={sk} compact />
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-1.5 font-mono">
                      <span className={p.age >= 18 ? 'text-amber-400 font-bold' : 'text-slate-200'}>
                        {p.age}歳{p.age >= 18 ? '（最終年）' : ''}
                      </span>
                      <div className="text-slate-500">{p.heightCm}cm / {p.preferredFoot === 'L' ? '左' : '右'}</div>
                    </td>
                    <td className="py-2 px-1.5 font-mono">
                      <span className="text-sm font-black text-white">{Math.round(p.ovr)}</span>
                      {ovrDiff >= 0.5 && (
                        <span className="ml-1 text-emerald-400 font-bold text-[11px]">
                          +{ovrDiff >= 1 ? Math.round(ovrDiff) : ovrDiff.toFixed(1)}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-1.5 font-mono">
                      {reveal >= 3 ? (
                        <div>
                          <span className="text-amber-300 font-bold">PA {p.potentialAbility} ({paRank})</span>
                          <div className="text-slate-400 font-sans">{GROWTH_TYPE_LABELS[p.growthType]}</div>
                        </div>
                      ) : reveal === 2 ? (
                        <div>
                          <span className="text-sky-300 font-bold">評価 {paRank}</span>
                          <div className="text-slate-500 font-sans">調査中（もうすぐ確定）</div>
                        </div>
                      ) : (
                        <span className="text-slate-500">調査中（未判明）</span>
                      )}
                    </td>
                    <td className="py-2 px-1.5 font-mono text-slate-300">
                      {p.u18Apps || 0}試 {p.u18Goals || 0}G {p.u18Assists || 0}A
                      <div className="text-slate-500">評価 {u18Avg}</div>
                    </td>
                    <td className="py-2 px-1.5 space-y-1">
                      <select
                        value={p.trainingFocus}
                        onChange={(e) => setAcademyPlayerFocus(p.id, e.target.value as IndividualFocusId)}
                        className="bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-slate-200 w-36"
                      >
                        {Object.entries(INDIVIDUAL_FOCUS_LIST).map(([id, cfg]) => (
                          <option key={id} value={id}>{cfg.label}</option>
                        ))}
                      </select>
                      {p.mainPosition !== 'GK' && (
                        <div className="flex items-center gap-1">
                          <select
                            value={p.convertTarget || ''}
                            onChange={(e) => setAcademyPlayerConvert(p.id, (e.target.value || undefined) as Position | undefined)}
                            className="bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-slate-300 w-32"
                          >
                            <option value="">コンバート無</option>
                            {CONVERT_POSITIONS.filter((pos) => pos !== p.mainPosition && p.positionAptitude[pos] !== 'S').map((pos) => (
                              <option key={pos} value={pos}>{pos}</option>
                            ))}
                          </select>
                          {p.convertTarget && <span className="font-mono text-sky-400">{p.convertProgress}%</span>}
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-1.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => {
                            const res = promoteAcademyPlayer(p.id);
                            if (res.ok) flash('ok', `${p.name} をトップチームへ昇格させました！`);
                            else flash('err', res.error || '昇格できませんでした');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold cursor-pointer"
                        >
                          <ArrowUpCircle className="w-3.5 h-3.5" />
                          トップ昇格
                        </button>
                        {confirmReleaseId === p.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => {
                                releaseAcademyPlayer(p.id);
                                setConfirmReleaseId(null);
                                flash('ok', `${p.name} はアカデミーを退団しました。`);
                              }}
                              className="px-2 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-bold cursor-pointer"
                            >
                              退団確定
                            </button>
                            <button
                              onClick={() => setConfirmReleaseId(null)}
                              className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 cursor-pointer"
                            >
                              取消
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setConfirmReleaseId(p.id)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:border-rose-500/50 hover:text-rose-300 text-slate-400 font-semibold cursor-pointer transition"
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                            <span>退団</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
