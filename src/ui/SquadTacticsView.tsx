import React, { useMemo, useState } from 'react';
import { RefreshCw, ShieldCheck, ArrowLeftRight, Sparkles, Info } from 'lucide-react';
import { FORMATION_COORDS, FORMATIONS } from '../engine/constants';
import { getAptitudeMultiplier } from '../engine/generator';
import {
  ATTACK_LABELS,
  BUILD_LABELS,
  LINE_LABELS,
  PRESS_LABELS,
  ROUTE_LABELS,
  recommendFormationAndTactics,
} from '../engine/tactics';
import type {
  AttackRoute,
  AttackStyle,
  BuildupStyle,
  DefenseLine,
  FormationName,
  PressIntensity,
} from '../engine/types';
import { useGameStore } from '../store/gameStore';

function shortName(name: string): string {
  if (name.includes('・')) return name.split('・')[1] || name;
  if (name.includes(' ')) return name.split(' ')[0] || name;
  return name;
}

export const SquadTacticsView: React.FC = () => {
  const {
    game,
    updateTactics,
    changeFormation,
    applyTacticsPreset,
    autoSelectBestLineup,
    swapSquadPlayers,
    setSelectedPlayerId,
  } = useGameStore();
  const [swapPickId, setSwapPickId] = useState<string | null>(null);

  const squad = useMemo(
    () =>
      game
        ? Object.values(game.players).filter((p) => p.clubId === game.playerClubId && !p.isLoanedOut)
        : [],
    [game]
  );
  const rec = useMemo(() => recommendFormationAndTactics(squad), [squad]);

  if (!game) return null;
  const club = game.clubs[game.playerClubId];
  const slots = FORMATIONS[club.tactics.formation];
  const coords = FORMATION_COORDS[club.tactics.formation] || FORMATION_COORDS['4-3-3'];

  const lineupPlayers = club.tactics.lineupIds.map((id) => game.players[id]).filter(Boolean);
  const benchPlayers = club.tactics.benchIds.map((id) => game.players[id]).filter(Boolean);
  const reservePlayers = squad
    .filter((p) => !club.tactics.lineupIds.includes(p.id) && !club.tactics.benchIds.includes(p.id))
    .sort((a, b) => b.ovr - a.ovr);

  const hgCount = Object.values(game.players).filter((p) => p.clubId === club.id && p.isHomegrown).length;
  const xiAvgNum = lineupPlayers.length
    ? lineupPlayers.reduce((s, p, i) => s + p.ovr * getAptitudeMultiplier(p, slots[i] ?? p.mainPosition), 0) / lineupPlayers.length
    : 0;
  const xiAvg = xiAvgNum.toFixed(1);
  const ovrDiff = Math.round((rec.bestFormation.effAvg - xiAvgNum) * 10) / 10;

  const handleSwapClick = (pid: string) => {
    if (!swapPickId) {
      setSwapPickId(pid);
    } else if (swapPickId === pid) {
      setSwapPickId(null);
    } else {
      swapSquadPlayers(swapPickId, pid);
      setSwapPickId(null);
    }
  };

  const handleDrop = (fromId: string, toId: string) => {
    if (!fromId || !toId || fromId === toId) return;
    swapSquadPlayers(fromId, toId);
    setSwapPickId(null);
  };

  return (
    <div className="space-y-3 text-xs">
      {/* 戦術設定バー */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-white">戦術ボード＆スタメン編成</h2>
            <span className="px-2 py-0.5 rounded bg-slate-800 font-mono text-[11px] text-slate-200">
              実効総合力 <b className="text-emerald-400">{xiAvg}</b>
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono text-[11px] border ${
                hgCount >= 8
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-rose-500/15 text-rose-300 border-rose-500/40'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              自国育成 {hgCount}/8名以上
            </span>
          </div>
          <button
            onClick={() => {
              autoSelectBestLineup();
              setSwapPickId(null);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            最適メンバー自動選出
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-slate-400">フォーメーション</span>
            <select
              value={club.tactics.formation}
              onChange={(e) => changeFormation(e.target.value as FormationName)}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100 font-mono font-bold"
            >
              <option value="4-3-3">4-3-3</option>
              <option value="4-2-3-1">4-2-3-1</option>
              <option value="4-4-2">4-4-2</option>
              <option value="3-5-2">3-5-2</option>
              <option value="5-3-2">5-3-2</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-slate-400">攻撃スタイル</span>
            <select
              value={club.tactics.attack}
              onChange={(e) => updateTactics({ attack: e.target.value as AttackStyle })}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100"
            >
              <option value="possession">ポゼッション</option>
              <option value="balanced">バランス</option>
              <option value="short_counter">ショートカウンター</option>
              <option value="long_counter">ロングカウンター</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-slate-400">攻撃ルート</span>
            <select
              value={club.tactics.route}
              onChange={(e) => updateTactics({ route: e.target.value as AttackRoute })}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100"
            >
              <option value="balanced">バランス</option>
              <option value="center">中央突破</option>
              <option value="wings">両サイド</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-slate-400">守備ライン</span>
            <select
              value={club.tactics.line}
              onChange={(e) => updateTactics({ line: e.target.value as DefenseLine })}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100"
            >
              <option value="high">ハイライン</option>
              <option value="mid">標準</option>
              <option value="low">ローブロック</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-slate-400">プレス強度</span>
            <select
              value={club.tactics.press}
              onChange={(e) => updateTactics({ press: e.target.value as PressIntensity })}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100"
            >
              <option value="high">ハイプレス</option>
              <option value="mid">標準</option>
              <option value="low">リトリート</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-slate-400">ビルドアップ</span>
            <select
              value={club.tactics.build}
              onChange={(e) => updateTactics({ build: e.target.value as BuildupStyle })}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100"
            >
              <option value="short">ショートパス繋ぎ</option>
              <option value="direct">ロングボール主体</option>
            </select>
          </label>
        </div>
      </div>

      {/* 現メンバーのおすすめ戦術診断 */}
      <div className="bg-slate-900 border border-sky-500/35 rounded-xl p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-sm text-sky-300 inline-flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" />
              現メンバーのおすすめ戦術診断
            </span>
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/40 text-sky-200">
              推奨 <b>{rec.preset.formation}</b>
              {ovrDiff >= 0.4 && (
                <span className="text-emerald-300 ml-1 font-sans">（現陣形より好相性）</span>
              )}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => {
                applyTacticsPreset(rec.preset, false);
                setSwapPickId(null);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold cursor-pointer"
            >
              戦術のみ適用
            </button>
            <button
              onClick={() => {
                applyTacticsPreset(rec.preset, true);
                setSwapPickId(null);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              おすすめを一括適用
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-slate-400">相性の良い陣形：</span>
          {rec.topFormations.map((f, i) => (
            <span
              key={f.formation}
              className={`px-2 py-0.5 rounded border font-mono ${
                i === 0
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 font-bold'
                  : 'bg-slate-950 border-slate-800 text-slate-300'
              }`}
            >
              {i === 0 ? '最有力 ' : `${i + 1}位 `}{f.formation}
            </span>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5 text-[11px]">
          <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-200">
            攻撃：<b>{ATTACK_LABELS[rec.preset.attack]}</b>
          </span>
          <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-200">
            ルート：<b>{ROUTE_LABELS[rec.preset.route]}</b>
          </span>
          <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-200">
            ライン：<b>{LINE_LABELS[rec.preset.line]}</b>
          </span>
          <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-200">
            プレス：<b>{PRESS_LABELS[rec.preset.press]}</b>
          </span>
          <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-200">
            展開：<b>{BUILD_LABELS[rec.preset.build]}</b>
          </span>
        </div>

        <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-300 leading-relaxed">
          {rec.reasons.map((reason, idx) => (
            <li key={idx}>{reason}</li>
          ))}
        </ul>
      </div>

      {swapPickId && game.players[swapPickId] ? (
        <div className="p-2.5 rounded-xl bg-sky-500/15 border-2 border-sky-400 text-sky-200 flex items-center justify-between gap-2">
          <span>
            <ArrowLeftRight className="w-3.5 h-3.5 inline mr-1.5" />
            <b>{game.players[swapPickId].name}</b> を選択中 — 入れ替えたいコート上またはベンチの選手をタップしてください
          </span>
          <button onClick={() => setSwapPickId(null)} className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 cursor-pointer shrink-0">
            解除
          </button>
        </div>
      ) : (
        <div className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-400 flex flex-wrap justify-between gap-1">
          <span className="inline-flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            コート上の選手をタップ（またはドラッグ）して、他選手やベンチと直感的に入れ替えできます
          </span>
          <span>能力詳細はチップ右下の「i」をタップ</span>
        </div>
      )}

      {/* インタラクティブ戦術コート ＋ ベンチ・控え */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-2.5 sm:p-3">
          <div
            className="relative w-full rounded-xl overflow-hidden border-2 border-emerald-900/70 shadow-inner select-none"
            style={{
              aspectRatio: '10 / 12.2',
              maxHeight: 560,
              margin: '0 auto',
              background:
                'repeating-linear-gradient(180deg, #165e33 0%, #165e33 10%, #1b6e3c 10%, #1b6e3c 20%)',
            }}
          >
            <svg viewBox="0 0 100 122" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
              <rect x="4" y="4" width="92" height="114" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="0.8" />
              <line x1="4" y1="61" x2="96" y2="61" stroke="rgba(255,255,255,0.45)" strokeWidth="0.8" />
              <circle cx="50" cy="61" r="12" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="0.8" />
              <rect x="24" y="4" width="52" height="16" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="0.8" />
              <rect x="24" y="102" width="52" height="16" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="0.8" />
            </svg>
            <div className="absolute top-1.5 left-1/2 -translate-x-1/2 text-[10px] font-bold text-white/75 tracking-wider pointer-events-none">
              ▲ 相手ゴール（攻撃方向） ▲
            </div>

            {lineupPlayers.map((p, idx) => {
              const [cx, cy] = coords[idx] || [50, 50];
              const leftPct = Math.max(11, Math.min(89, cy));
              const topPct = Math.max(11, Math.min(90, 93 - cx * 0.94));
              const slotPos = slots[idx];
              const aptMul = getAptitudeMultiplier(p, slotPos);
              const effOvr = Math.round(p.ovr * aptMul);
              const isPicked = swapPickId === p.id;
              const ringCol =
                p.injuryWeeks > 0 ? '#ef4444' : p.fatigue < 40 ? '#4ade80' : p.fatigue < 70 ? '#facc15' : '#f87171';
              const aptBadge =
                aptMul >= 0.99
                  ? 'bg-emerald-500 text-slate-950'
                  : aptMul >= 0.95
                  ? 'bg-sky-400 text-slate-950'
                  : aptMul >= 0.89
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-rose-500 text-white';

              return (
                <div
                  key={p.id}
                  draggable
                  onClick={() => handleSwapClick(p.id)}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', p.id);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleDrop(e.dataTransfer.getData('text/plain'), p.id);
                  }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center cursor-pointer transition-transform ${
                    isPicked ? 'scale-110 z-20' : 'z-10 hover:scale-105'
                  }`}
                  style={{ left: `${leftPct}%`, top: `${topPct}%`, width: 76 }}
                >
                  <div className="relative flex items-center justify-center">
                    <div
                      className="w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center shadow-lg"
                      style={{
                        background: idx === 0 ? '#0f172a' : club.color,
                        border: `3px solid ${isPicked ? '#fde047' : ringCol}`,
                        boxShadow: isPicked ? '0 0 0 4px rgba(250,204,21,0.55)' : '0 3px 8px rgba(0,0,0,0.45)',
                      }}
                    >
                      <span className="font-mono font-black text-white text-xs sm:text-sm">{p.number}</span>
                    </div>
                    <span className={`absolute -top-1 -left-2 px-1 rounded text-[9px] font-mono font-black shadow ${aptBadge}`}>
                      {slotPos}
                    </span>
                    <span className="absolute -top-1 -right-2 px-1 rounded bg-slate-950/90 text-white text-[9px] font-mono font-bold border border-white/25">
                      {effOvr}
                    </span>
                    <button
                      type="button"
                      title="選手詳細"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedPlayerId(p.id);
                      }}
                      className="absolute -bottom-1 -right-2 w-4 h-4 rounded-full bg-slate-900/95 text-white border border-white/40 text-[9px] flex items-center justify-center cursor-pointer hover:bg-sky-500"
                    >
                      i
                    </button>
                  </div>
                  <div className="mt-1 px-1.5 py-0.5 rounded bg-slate-950/85 text-white text-[10px] font-bold leading-tight text-center max-w-full truncate shadow inline-flex items-center gap-0.5">
                    {p.injuryWeeks > 0 && (
                      <span className="inline-block w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" title="負傷中" />
                    )}
                    <span className="truncate">{shortName(p.name)}</span>
                  </div>
                  <div className="w-11 h-1 rounded-full bg-black/50 overflow-hidden mt-0.5">
                    <div className="h-full" style={{ width: `${Math.max(8, 100 - p.fatigue)}%`, background: ringCol }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 右（スマホは下）：ベンチ＆控え */}
        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-2.5 flex flex-col">
          <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
            <span className="font-bold text-sm text-white">
              ベンチ（{benchPlayers.length}/7名）＆ 控え（{reservePlayers.length}名）
            </span>
            <span className="text-[10px] text-slate-400">タップ/ドラッグで入替</span>
          </div>
          <div className="space-y-1.5 overflow-y-auto pr-1" style={{ maxHeight: 500 }}>
            <div className="text-[10px] font-bold text-emerald-400 px-1">▼ ベンチ入り（試合中交代可）</div>
            {benchPlayers.map((p) => {
              const isPicked = swapPickId === p.id;
              return (
                <div
                  key={p.id}
                  draggable
                  onClick={() => handleSwapClick(p.id)}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', p.id);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleDrop(e.dataTransfer.getData('text/plain'), p.id);
                  }}
                  className={`flex items-center justify-between p-2 rounded-lg border cursor-pointer transition ${
                    isPicked
                      ? 'bg-sky-500/15 border-sky-400 ring-2 ring-sky-400/40'
                      : 'bg-slate-950/70 border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono font-bold text-[10px] shrink-0">
                      {p.mainPosition}
                    </span>
                    <span className="inline-flex items-center gap-1 font-bold text-slate-100 truncate">
                      <span className="truncate">{p.name}</span>
                      {p.skills.includes('スーパーサブ') && (
                        <span className="px-1 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[9px] font-bold shrink-0">SUB</span>
                      )}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 font-mono shrink-0">
                    <span className="text-[10px] text-slate-400">疲{p.fatigue}%</span>
                    <b className="text-white">{Math.round(p.ovr)}</b>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedPlayerId(p.id);
                      }}
                      className="px-1.5 py-0.5 rounded border border-slate-700 bg-slate-900 text-[10px] text-slate-200 font-sans cursor-pointer"
                    >
                      詳細
                    </button>
                  </div>
                </div>
              );
            })}

            <div className="text-[10px] font-bold text-slate-400 px-1 pt-2">▼ 控えメンバー（ベンチ外）</div>
            {reservePlayers.map((p) => {
              const isPicked = swapPickId === p.id;
              return (
                <div
                  key={p.id}
                  draggable
                  onClick={() => handleSwapClick(p.id)}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', p.id);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleDrop(e.dataTransfer.getData('text/plain'), p.id);
                  }}
                  className={`flex items-center justify-between p-2 rounded-lg border cursor-pointer transition ${
                    isPicked
                      ? 'bg-sky-500/15 border-sky-400 ring-2 ring-sky-400/40'
                      : 'bg-slate-950/50 border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono font-bold text-[10px] shrink-0">
                      {p.mainPosition}
                    </span>
                    <span className="text-slate-200 truncate">{p.name}</span>
                  </div>
                  <div className="flex items-center gap-2 font-mono shrink-0">
                    <span className="text-[10px] text-slate-400">{p.age}歳</span>
                    <b className="text-white">{Math.round(p.ovr)}</b>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedPlayerId(p.id);
                      }}
                      className="px-1.5 py-0.5 rounded border border-slate-700 bg-slate-900 text-[10px] text-slate-200 font-sans cursor-pointer"
                    >
                      詳細
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
