import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Dices, Play, Sparkles, Star, Upload } from 'lucide-react';
import {
  ALL_CLUB_MASTERS,
  CLUB_LOGO_ICONS,
  CLUB_LOGO_PATTERNS,
  CLUB_LOGO_SHAPES,
  CLUB_PALETTES,
  type ClubMaster,
  LEAGUE_CONFIGS,
  LEAGUE_ORDER,
  calcInitialReputation,
  formatMoney,
  generateRandomClubMaster,
} from '../engine/constants';
import type { DomesticDivision, LeagueId, Tactics } from '../engine/types';
import { useGameStore } from '../store/gameStore';
import { ClubLogo } from './ClubLogo';

const ATTACK_JP: Record<Tactics['attack'], string> = {
  possession: 'ポゼッション',
  short_counter: 'ショートカウンター',
  long_counter: 'ロングカウンター',
  balanced: 'バランス攻撃',
};
const LINE_JP: Record<Tactics['line'], string> = {
  high: 'ハイライン',
  mid: 'ミドルライン',
  low: 'ローブロック',
};
const PRESS_JP: Record<Tactics['press'], string> = {
  high: 'ハイプレス',
  mid: 'ミドルプレス',
  low: 'リトリート',
};

type TitleMode = DomesticDivision | 'CUSTOM';

export const TitleScreen: React.FC = () => {
  const { hasSavedGame, savedSummary, loadSavedCareer, startNewCareer, importSaveJson } = useGameStore();
  const [leagueId, setLeagueId] = useState<LeagueId>('ENG');
  const [mode, setMode] = useState<TitleMode>('D3');
  const [clubIdx, setClubIdx] = useState(0);
  const [customDiv, setCustomDiv] = useState<DomesticDivision>('D3');
  const [customClub, setCustomClub] = useState<ClubMaster>(() => generateRandomClubMaster('D3', 'ENG'));
  const [importError, setImportError] = useState<string | null>(null);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [loadingSave, setLoadingSave] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  const lgCfg = LEAGUE_CONFIGS[leagueId];
  const isCustom = mode === 'CUSTOM';
  const activeDiv: DomesticDivision = !isCustom && lgCfg.divisions.includes(mode) ? mode : lgCfg.divisions[lgCfg.divisions.length - 1];
  const list = isCustom ? [] : ALL_CLUB_MASTERS.filter((c) => c.leagueId === leagueId && c.division === activeDiv);
  const safeIdx = list.length ? ((clubIdx % list.length) + list.length) % list.length : 0;
  const sel: ClubMaster = isCustom ? customClub : list[safeIdx];

  const selectLeague = (nextLg: LeagueId) => {
    const nextCfg = LEAGUE_CONFIGS[nextLg];
    setLeagueId(nextLg);
    setClubIdx(0);
    const fallbackDiv = nextCfg.divisions[nextCfg.divisions.length - 1];
    if (mode !== 'CUSTOM' && !nextCfg.divisions.includes(mode)) {
      setMode(fallbackDiv);
    }
    const nextCustomDiv = nextCfg.divisions.includes(customDiv) ? customDiv : fallbackDiv;
    setCustomDiv(nextCustomDiv);
    setCustomClub(generateRandomClubMaster(nextCustomDiv, nextLg));
  };

  const stepClub = useCallback(
    (delta: number) => {
      if (mode === 'CUSTOM') return;
      const len = ALL_CLUB_MASTERS.filter((c) => c.leagueId === leagueId && c.division === activeDiv).length;
      if (!len) return;
      setClubIdx((prev) => (((prev + delta) % len) + len) % len);
    },
    [mode, leagueId, activeDiv]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (mode === 'CUSTOM') return;
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepClub(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepClub(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, stepClub]);

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importSaveJson(String(reader.result || ''));
      if (!res.ok) setImportError(res.error || '読込エラー');
    };
    reader.readAsText(file);
  };

  const handleSwipeEnd = (endX: number, endY: number) => {
    if (!dragStartRef.current || isCustom) return;
    const dx = endX - dragStartRef.current.x;
    const dy = endY - dragStartRef.current.y;
    dragStartRef.current = null;
    if (Math.abs(dx) >= 42 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      stepClub(dx < 0 ? 1 : -1);
    }
  };

  const flv =
    sel.division === 'D1'
      ? sel.baseOvr >= 81 ? 4 : 3
      : sel.division === 'D2'
      ? sel.baseOvr >= 70.5 ? 2 : 1
      : 1;
  const reputation = calcInitialReputation(sel);
  const ovrPct = Math.max(10, Math.min(100, Math.round(((sel.baseOvr - 56) / 30) * 100)));
  const budPct =
    sel.division === 'D1'
      ? Math.max(15, Math.min(100, Math.round((sel.budgetEurM / 320) * 100)))
      : sel.division === 'D2'
      ? Math.max(15, Math.min(100, Math.round((sel.budgetEurM / 60) * 100)))
      : Math.max(15, Math.min(100, Math.round((sel.budgetEurM / 24) * 100)));
  const starCount =
    sel.baseOvr >= 82 ? 5 : sel.baseOvr >= 78.5 ? 4.5 : sel.baseOvr >= 75 ? 4 : sel.baseOvr >= 71.5 ? 3.5 : sel.baseOvr >= 68.5 ? 3 : sel.baseOvr >= 64.5 ? 2.5 : sel.baseOvr >= 61.5 ? 2 : 1.5;

  const cycleCustomColor = () => {
    const idx = CLUB_PALETTES.findIndex(([c]) => c === customClub.color);
    const [color, accent] = CLUB_PALETTES[(idx + 1) % CLUB_PALETTES.length];
    setCustomClub((prev) => ({ ...prev, color, accent }));
  };

  const cycleCustomLogo = () => {
    const sIdx = CLUB_LOGO_SHAPES.indexOf(customClub.logo.shape);
    const pIdx = CLUB_LOGO_PATTERNS.indexOf(customClub.logo.pattern);
    const iIdx = CLUB_LOGO_ICONS.indexOf(customClub.logo.icon);
    setCustomClub((prev) => ({
      ...prev,
      logo: {
        shape: CLUB_LOGO_SHAPES[(sIdx + 1) % CLUB_LOGO_SHAPES.length],
        pattern: CLUB_LOGO_PATTERNS[(pIdx + 1) % CLUB_LOGO_PATTERNS.length],
        icon: CLUB_LOGO_ICONS[(iIdx + 1) % CLUB_LOGO_ICONS.length],
      },
    }));
  };

  const executeStart = () => {
    setConfirmOverwrite(false);
    if (isCustom) {
      const cleaned: ClubMaster = {
        ...customClub,
        leagueId,
        name: customClub.name.trim() || 'オリジナルFC',
        shortName: (customClub.shortName || 'NEW').toUpperCase().slice(0, 3),
      };
      startNewCareer(cleaned.id, cleaned);
    } else {
      startNewCareer(sel.id);
    }
  };

  const handleStart = () => {
    if (hasSavedGame && !confirmOverwrite) {
      setConfirmOverwrite(true);
      return;
    }
    executeStart();
  };

  const handleResume = async () => {
    setLoadingSave(true);
    try {
      await loadSavedCareer();
    } finally {
      setLoadingSave(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center px-2.5 sm:px-4 py-3">
      <div className="max-w-3xl w-full space-y-2.5 sm:space-y-3">
        {/* コンパクトタイトルバー */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-lg">
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-base sm:text-xl font-black tracking-tight text-white truncate">FOOTBALL DIRECTOR</h1>
            <span className="hidden sm:inline text-[10px] font-mono font-bold text-emerald-400 px-1.5 py-0.5 rounded bg-slate-800">
              監督・育成SIM
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-medium text-xs transition cursor-pointer"
            >
              <Upload className="w-3 h-3" />
              JSON読込
            </button>
            <input ref={fileRef} type="file" accept=".json" className="hidden" onChange={handleFileImport} />
          </div>
        </div>

        {/* 保存済みキャリアの再開バナー */}
        {hasSavedGame && (
          <div className="bg-emerald-500/12 border-2 border-emerald-400/60 rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-lg">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-emerald-300 tracking-wide">保存済みのキャリアがあります</div>
              <div className="text-sm sm:text-base font-black text-white truncate mt-0.5">
                {savedSummary
                  ? `${savedSummary.clubName}（${savedSummary.leagueId ? `${LEAGUE_CONFIGS[savedSummary.leagueId].shortName}・` : ''}${savedSummary.division}・Season ${savedSummary.season} ${
                      savedSummary.pendingLabel
                        ? savedSummary.pendingLabel
                        : savedSummary.round <= 22
                        ? `第${savedSummary.round}節`
                        : 'オフシーズン'
                    }）`
                  : '前回の続きから再開できます'}
              </div>
            </div>
            <button
              disabled={loadingSave}
              onClick={() => {
                void handleResume();
              }}
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-black text-sm transition cursor-pointer shadow shrink-0"
            >
              <Play className="w-4 h-4 fill-current" />
              {loadingSave ? '読込中...' : '続きから再開する'}
            </button>
          </div>
        )}

        {importError && (
          <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs">
            {importError}
          </div>
        )}

        {/* 就任クラブ選択パネル（6リーグ・144クラブ） */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 sm:p-5 space-y-3 shadow-xl">
          {/* リーグ（国）切替タブ */}
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
            {LEAGUE_ORDER.map((lgId) => {
              const cfg = LEAGUE_CONFIGS[lgId];
              const active = leagueId === lgId;
              const clubCount = cfg.divisions.length * 12;
              return (
                <button
                  key={lgId}
                  onClick={() => selectLeague(lgId)}
                  className={`py-1.5 px-1.5 rounded-lg border text-center transition cursor-pointer ${
                    active
                      ? 'bg-slate-100 text-slate-950 border-white font-black shadow'
                      : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600 font-semibold'
                  }`}
                >
                  <div className="text-[11px] truncate">{cfg.name}</div>
                  <div className="text-[9px] font-mono opacity-75">
                    {cfg.shortName}・{clubCount}
                  </div>
                </button>
              );
            })}
          </div>

          {/* 部 / 新クラブ創設タブ */}
          <div
            className="grid gap-1.5 sm:gap-2"
            style={{ gridTemplateColumns: `repeat(${lgCfg.divisions.length + 1}, minmax(0, 1fr))` }}
          >
            {lgCfg.divisions.map((div) => {
              const active = !isCustom && activeDiv === div;
              const colorCls =
                div === 'D1'
                  ? 'bg-sky-500 text-slate-950 border-sky-400 shadow'
                  : div === 'D2'
                  ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow'
                  : 'bg-indigo-400 text-slate-950 border-indigo-300 shadow';
              return (
                <button
                  key={div}
                  onClick={() => {
                    setMode(div);
                    setClubIdx(0);
                  }}
                  className={`py-2 px-1.5 rounded-xl border text-xs sm:text-sm font-bold transition cursor-pointer ${
                    active ? colorCls : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div className="truncate">{lgCfg.divisionLabels[div] ?? div}</div>
                  <div className="text-[10px] font-normal opacity-80">{div}・12クラブ</div>
                </button>
              );
            })}
            <button
              onClick={() => setMode('CUSTOM')}
              className={`py-2 px-1.5 rounded-xl border text-xs sm:text-sm font-bold transition cursor-pointer ${
                isCustom
                  ? 'bg-amber-400 text-slate-950 border-amber-300 shadow'
                  : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
              }`}
            >
              <div className="inline-flex items-center justify-center gap-1 truncate">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                新クラブ創設
              </div>
              <div className="text-[10px] font-normal opacity-80">ランダム生成</div>
            </button>
          </div>

          {/* 中央：左右ボタン＋スワイプ対応の1クラブ詳細カード（新クラブ創設は参入＆生成を内蔵） */}
          <div className="flex items-center gap-1.5 sm:gap-3">
            {!isCustom && (
              <button
                onClick={() => stepClub(-1)}
                aria-label="前のクラブ"
                className="shrink-0 w-8 h-10 sm:w-10 sm:h-10 rounded-full border border-slate-700 bg-slate-950 hover:bg-slate-800 flex items-center justify-center text-slate-200 cursor-pointer transition active:scale-95"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            <div
              onTouchStart={(e) => {
                if (e.touches.length === 1) {
                  dragStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
                }
              }}
              onTouchEnd={(e) => {
                if (e.changedTouches.length) {
                  handleSwipeEnd(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
                }
              }}
              onMouseDown={(e) => {
                if (e.button !== 0) return;
                const tag = (e.target as HTMLElement).tagName;
                if (tag === 'INPUT' || tag === 'BUTTON') return;
                dragStartRef.current = { x: e.clientX, y: e.clientY };
              }}
              onMouseUp={(e) => handleSwipeEnd(e.clientX, e.clientY)}
              className="flex-1 min-w-0 rounded-xl border-2 bg-slate-950 overflow-hidden shadow-lg select-none"
              style={{ borderColor: `${sel.color}66`, touchAction: 'pan-y' }}
            >
              <div
                className="h-1.5 w-full"
                style={{ background: `linear-gradient(90deg, ${sel.color}, ${sel.accent})` }}
              />

              {isCustom && (
                <div className="px-3 py-2 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1">
                    <span className="text-[11px] text-slate-400 font-bold">参入:</span>
                    {lgCfg.divisions.map((div) => (
                      <button
                        key={div}
                        onClick={() => {
                          setCustomDiv(div);
                          setCustomClub(generateRandomClubMaster(div, leagueId));
                        }}
                        className={`px-2 py-1 rounded-md border text-[11px] font-bold cursor-pointer ${
                          customDiv === div
                            ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                            : 'bg-slate-950 text-slate-300 border-slate-700'
                        }`}
                      >
                        {div === 'D1' ? '1部' : div === 'D2' ? '2部' : '3部'}
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={() => setCustomClub(generateRandomClubMaster(customDiv, leagueId))}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black cursor-pointer"
                  >
                    <Dices className="w-3.5 h-3.5" />
                    ランダム生成
                  </button>
                </div>
              )}

              <div className="p-3 sm:p-4 space-y-2.5 sm:space-y-3">
                {/* ロゴ + クラブ名（スマホでも横並び） */}
                <div className="flex items-center gap-3">
                  <div className="shrink-0 flex flex-col items-center gap-1">
                    <ClubLogo
                      name={sel.name}
                      shortName={sel.shortName}
                      color={sel.color}
                      accent={sel.accent}
                      logo={sel.logo}
                      size={66}
                    />
                    {isCustom && (
                      <div className="flex gap-1">
                        <button
                          onClick={cycleCustomColor}
                          className="px-1.5 py-0.5 rounded border border-slate-700 bg-slate-900 text-[10px] font-bold text-slate-200 cursor-pointer"
                        >
                          色
                        </button>
                        <button
                          onClick={cycleCustomLogo}
                          className="px-1.5 py-0.5 rounded border border-slate-700 bg-slate-900 text-[10px] font-bold text-slate-200 cursor-pointer"
                        >
                          形
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1 text-[10px] font-mono">
                      <span
                        className="px-1.5 py-0.5 rounded font-bold text-white"
                        style={{ background: sel.color }}
                      >
                        {lgCfg.shortName}・{lgCfg.divisionLabels[sel.division] ?? sel.division}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300 font-bold">
                        名声 {reputation}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 font-semibold">
                        創設{sel.founded}年
                      </span>
                      <span className="px-1.5 py-0.5 rounded border border-slate-700 text-slate-300 truncate max-w-[140px]">
                        目標:{sel.expectation}
                      </span>
                    </div>

                    {isCustom ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          maxLength={24}
                          value={customClub.name}
                          onChange={(e) => setCustomClub((prev) => ({ ...prev, name: e.target.value }))}
                          className="flex-1 min-w-0 px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-900 text-white font-black text-sm sm:text-base"
                          placeholder="クラブ名"
                        />
                        <input
                          type="text"
                          maxLength={3}
                          value={customClub.shortName}
                          onChange={(e) =>
                            setCustomClub((prev) => ({
                              ...prev,
                              shortName: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3),
                            }))
                          }
                          className="w-14 shrink-0 px-1.5 py-1 rounded-lg border border-slate-700 bg-slate-900 text-white font-mono font-bold text-center text-xs uppercase"
                          title="3文字略称"
                        />
                      </div>
                    ) : (
                      <h2 className="text-base sm:text-xl font-black tracking-tight text-white truncate">
                        {sel.name}
                      </h2>
                    )}

                    <div className="text-[11px] text-slate-400 truncate">
                      {sel.regionName}・{sel.stadium} ／{' '}
                      <span className="font-semibold text-slate-200">{sel.desc}</span>
                    </div>
                  </div>
                </div>

                {/* 特徴・歴史 */}
                <div className="p-2.5 sm:p-3 rounded-lg bg-slate-900 border border-slate-800 text-[11px] sm:text-xs leading-relaxed text-slate-200">
                  <span className="font-bold text-slate-400 mr-1">歴史・特徴：</span>
                  {sel.history}
                </div>

                {/* チーム力・予算・戦術 */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="p-2 sm:p-2.5 rounded-lg bg-slate-900 border border-slate-800 space-y-1">
                    <div className="text-[10px] text-slate-400">チーム力</div>
                    <div className="flex items-baseline justify-between gap-1">
                      <span className="text-base font-black font-mono text-emerald-400">
                        {sel.baseOvr.toFixed(1)}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-amber-400" aria-label={`評価 ${starCount}`}>
                        {[1, 2, 3, 4, 5].map((idx) => {
                          const full = starCount >= idx;
                          const half = !full && starCount >= idx - 0.5;
                          if (full) return <Star key={idx} className="w-3 h-3 fill-amber-400 text-amber-400" />;
                          if (half) {
                            return (
                              <span key={idx} className="relative inline-flex w-3 h-3">
                                <Star className="w-3 h-3 text-slate-600" />
                                <span className="absolute inset-0 overflow-hidden w-1/2">
                                  <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                                </span>
                              </span>
                            );
                          }
                          return <Star key={idx} className="w-3 h-3 text-slate-600" />;
                        })}
                      </span>
                    </div>
                    <div className="h-1 rounded-full bg-slate-800 overflow-hidden">
                      <div className="h-full rounded-full bg-emerald-400" style={{ width: `${ovrPct}%` }} />
                    </div>
                  </div>

                  <div className="p-2 sm:p-2.5 rounded-lg bg-slate-900 border border-slate-800 space-y-1">
                    <div className="text-[10px] text-slate-400">移籍予算</div>
                    <div className="text-base font-black font-mono text-sky-400">
                      {formatMoney(sel.budgetEurM)}
                    </div>
                    <div className="h-1 rounded-full bg-slate-800 overflow-hidden">
                      <div className="h-full rounded-full bg-sky-400" style={{ width: `${budPct}%` }} />
                    </div>
                  </div>

                  <div className="p-2 sm:p-2.5 rounded-lg bg-slate-900 border border-slate-800 space-y-0.5">
                    <div className="text-[10px] text-slate-400">基本戦術</div>
                    <div className="text-sm font-black font-mono text-white">
                      {sel.defaultTactics.formation}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {ATTACK_JP[sel.defaultTactics.attack]}
                    </div>
                  </div>

                  <div className="p-2 sm:p-2.5 rounded-lg bg-slate-900 border border-slate-800 space-y-0.5">
                    <div className="text-[10px] text-slate-400">守備・設備</div>
                    <div className="text-xs font-bold text-white truncate">
                      {PRESS_JP[sel.defaultTactics.press]}
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono">
                      施設Lv.{flv} / {LINE_JP[sel.defaultTactics.line]}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {!isCustom && (
              <button
                onClick={() => stepClub(1)}
                aria-label="次のクラブ"
                className="shrink-0 w-8 h-10 sm:w-10 sm:h-10 rounded-full border border-slate-700 bg-slate-950 hover:bg-slate-800 flex items-center justify-center text-slate-200 cursor-pointer transition active:scale-95"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          {!isCustom && (
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="text-[10px] font-mono text-slate-400">
                {safeIdx + 1}/{list.length}
              </span>
              <div className="flex items-center gap-1 flex-wrap justify-center">
                {list.map((c, idx) => (
                  <button
                    key={c.id}
                    onClick={() => setClubIdx(idx)}
                    aria-label={c.name}
                    title={c.name}
                    className={`h-2 rounded-full transition-all cursor-pointer ${
                      idx === safeIdx ? 'w-5' : 'w-2 opacity-40 hover:opacity-75'
                    }`}
                    style={{ background: idx === safeIdx ? sel.color : '#94a3b8' }}
                  />
                ))}
              </div>
              <span className="text-[10px] text-slate-400">スワイプ可</span>
            </div>
          )}

          {/* 下部：就任ボタン（既存セーブがある場合は誤上書き防止の2段階確認） */}
          {confirmOverwrite ? (
            <div className="p-3 rounded-xl bg-amber-500/12 border border-amber-400/50 space-y-2 text-xs">
              <div className="font-bold text-amber-200 text-center">
                保存済みのキャリア（{savedSummary ? `${savedSummary.clubName} S${savedSummary.season}` : '前回のデータ'}）を上書きして新しく始めますか？
              </div>
              <div className="flex items-center justify-center gap-2">
                <button
                  onClick={() => setConfirmOverwrite(false)}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold cursor-pointer"
                >
                  キャンセル
                </button>
                <button
                  onClick={executeStart}
                  className="px-4 py-2 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-black cursor-pointer"
                >
                  上書きして新しく始める
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={handleStart}
              className="w-full inline-flex items-center justify-center gap-1.5 py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm transition cursor-pointer shadow-lg"
            >
              {isCustom ? (
                <>
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>「{sel.name.trim() || 'オリジナルFC'}」を創設して監督就任する →</span>
                </>
              ) : (
                <span>このクラブで監督に就任する（{sel.name}） →</span>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
