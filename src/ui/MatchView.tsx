import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FastForward, Pause, Play, ArrowLeftRight, CheckCircle2, Flame, Shield, Scale, Film, Tv, X, Trophy } from 'lucide-react';
import { getNextUserFixture } from '../engine/competitions';
import {
  applyLiveTactics,
  createLiveMatch,
  executeSubstitution,
  formatMatchMinute,
  stepMatchMinute,
} from '../engine/match';
import type { LiveMatchState, LiveMentality, MatchWatchMode, PressIntensity } from '../engine/types';
import { useGameStore } from '../store/gameStore';
import { PitchCanvas } from './PitchCanvas';

export const MatchView: React.FC = () => {
  const { game, activeMatch, setActiveMatch, finishRoundWithMatch, setActiveTab } = useGameStore();
  const matchRef = useRef<LiveMatchState | null>(activeMatch);
  const timerRef = useRef<number | null>(null);
  const captionRef = useRef<HTMLSpanElement | null>(null);
  const pausedAtMsRef = useRef<number | null>(null);
  const committedFixtureRef = useRef<string | null>(null);

  const [, setTick] = useState(0);
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 4>(2);
  const [watchMode, setWatchMode] = useState<MatchWatchMode>('highlight');
  const [autoSub, setAutoSub] = useState(true);
  const [revealedClipId, setRevealedClipId] = useState<string>('');
  const [rightTab, setRightTab] = useState<'log' | 'ratings'>('log');
  const [subOpen, setSubOpen] = useState(false);
  const [subOutIdx, setSubOutIdx] = useState<number | null>(null);
  const [subInIdx, setSubInIdx] = useState<number | null>(null);

  const speedRef = useRef<1 | 2 | 4>(speed);
  const watchModeRef = useRef<MatchWatchMode>(watchMode);
  const autoSubRef = useRef<boolean>(autoSub);
  speedRef.current = speed;
  watchModeRef.current = watchMode;
  autoSubRef.current = autoSub;

  const fixture = game ? getNextUserFixture(game) : undefined;

  const userSide: 'home' | 'away' =
    fixture && game && fixture.homeClubId === game.playerClubId ? 'home' : 'away';
  const userSideRef = useRef<'home' | 'away'>(userSide);
  userSideRef.current = userSide;

  const handleHighlightReveal = useCallback((clipId: string) => {
    setRevealedClipId(clipId);
  }, []);

  // 初回マウントまたは対象試合が変わったときに試合状態を初期化（進行中 minute > 0 のみストアから復元）
  useEffect(() => {
    if (!game || !fixture) return;
    const stored = useGameStore.getState().activeMatch;
    if (stored && stored.fixtureId === fixture.id && stored.minute > 0) {
      matchRef.current = stored;
      // タブ復帰時に古いハイライト時刻がズレないようクリップをクリアして再開待機
      if (matchRef.current.activeHighlight) {
        matchRef.current.activeHighlight = null;
      }
      setTick((t) => t + 1);
    } else if (!matchRef.current || matchRef.current.fixtureId !== fixture.id || matchRef.current.minute === 0) {
      // 未開始(minute === 0)の場合は常に最新戦術・スタメンから再生成する
      const fresh = createLiveMatch(fixture, game.clubs, game.players);
      matchRef.current = fresh;
      pausedAtMsRef.current = null;
      committedFixtureRef.current = null;
      setRunning(false);
      setSubOpen(false);
      setSubOutIdx(null);
      setSubInIdx(null);
      setRevealedClipId('');
      setTick((t) => t + 1);
    }
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      if (matchRef.current && matchRef.current.minute > 0 && committedFixtureRef.current !== matchRef.current.fixtureId) {
        setActiveMatch(matchRef.current);
      }
    };
  }, [game, fixture, setActiveMatch]);

  // ノンストップ再生ループ（速度・モード・自動交代切替で再生中ハイライトを打ち切らない）
  useEffect(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!running) {
      if (matchRef.current && matchRef.current.minute > 0 && !matchRef.current.finished && pausedAtMsRef.current === null) {
        pausedAtMsRef.current = performance.now();
        setActiveMatch(matchRef.current);
      }
      return;
    }
    if (!matchRef.current || matchRef.current.finished) return;

    const nowResume = performance.now();
    const M = matchRef.current;
    if (pausedAtMsRef.current !== null) {
      const delta = Math.max(0, nowResume - pausedAtMsRef.current);
      if (M.activeHighlight) M.activeHighlight.startedAtMs += delta;
      if (M.tickStartMs) M.tickStartMs += delta;
      if (M.goalFlashUntil) M.goalFlashUntil += delta;
      if (M.lastBanner) M.lastBanner.untilMs += delta;
      pausedAtMsRef.current = null;
    }

    let cancelled = false;
    const calcNormalMs = () =>
      watchModeRef.current === 'highlight'
        ? speedRef.current === 1
          ? 125
          : speedRef.current === 2
          ? 68
          : 30
        : speedRef.current === 1
        ? 680
        : speedRef.current === 2
        ? 320
        : 120;

    const loop = () => {
      if (cancelled) return;
      const m = matchRef.current;
      if (!m || m.finished) {
        setRunning(false);
        return;
      }
      const normalMs = calcNormalMs();
      const hlMul = speedRef.current === 1 ? 1.05 : speedRef.current === 2 ? 0.78 : 0.45;
      stepMatchMinute(m, {
        userSide: userSideRef.current,
        autoSubUser: autoSubRef.current,
        nowMs: performance.now(),
        tickDurationMs: normalMs,
        enableHighlights: true,
        highlightSpeedMul: hlMul,
      });
      if (m.finished || m.minute === 1 || m.minute % 5 === 0 || m.activeHighlight?.outcome === 'goal') {
        setActiveMatch(m);
      }
      setTick((t) => t + 1);
      if (m.finished) {
        setRunning(false);
        return;
      }
      const clip = m.activeHighlight;
      const delay = clip ? clip.durationMs + 220 : normalMs;
      timerRef.current = window.setTimeout(loop, delay);
    };

    const activeClip = M.activeHighlight;
    const initialDelay =
      activeClip && nowResume < activeClip.startedAtMs + activeClip.durationMs + 180
        ? Math.max(80, activeClip.startedAtMs + activeClip.durationMs + 220 - nowResume)
        : 80;
    timerRef.current = window.setTimeout(loop, initialDelay);

    return () => {
      cancelled = true;
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [running, setActiveMatch]);

  if (!game || !fixture) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 text-center space-y-3">
        <p className="text-slate-300 text-sm">今シーズンの全試合は終了しています。</p>
        <button
          onClick={() => setActiveTab('home')}
          className="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 font-bold text-xs cursor-pointer"
        >
          ホームへ戻って次シーズンへ進む
        </button>
      </div>
    );
  }
  if (!matchRef.current || matchRef.current.fixtureId !== fixture.id) {
    return null;
  }

  const M = matchRef.current;
  const userXI = userSide === 'home' ? M.hXI : M.aXI;
  const userBench = userSide === 'home' ? M.hBench : M.aBench;
  const userSubsLeft = userSide === 'home' ? M.hSubsLeft : M.aSubsLeft;
  const userMentality: LiveMentality = (userSide === 'home' ? M.hMentality : M.aMentality) ?? 'balanced';
  const userPress: PressIntensity = (userSide === 'home' ? M.hTac : M.aTac).press;
  const isET = Boolean(M.extraTime);
  const compType = M.competition ?? 'league';
  const compBadgeCls =
    compType === 'intl'
      ? 'bg-indigo-500/20 text-indigo-200 border-indigo-400/50'
      : compType === 'cup'
      ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
      : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
  const homeClub = game.clubs[M.homeClubId];
  const awayClub = game.clubs[M.awayClubId];
  const homeSubLabel = M.neutralVenue
    ? `${M.hTac.formation} (中立地${homeClub?.country ? `・${homeClub.country}` : ''})`
    : `${M.hTac.formation} (HOME${homeClub?.country ? `・${homeClub.country}` : ''})`;
  const awaySubLabel = M.neutralVenue
    ? `${M.aTac.formation} (中立地${awayClub?.country ? `・${awayClub.country}` : ''})`
    : `${M.aTac.formation} (AWAY${awayClub?.country ? `・${awayClub.country}` : ''})`;

  // ネタバレ防止：ゴールハイライト再生中でまだシュート到達前ならスコア・ログを1テンポ伏せる
  const activeClip = M.activeHighlight;
  const hidePendingOutcome = Boolean(
    activeClip &&
      !M.finished &&
      revealedClipId !== activeClip.id &&
      (activeClip.outcome === 'goal' || activeClip.outcome === 'save' || activeClip.outcome === 'woodwork')
  );
  const dispHGoals =
    hidePendingOutcome && activeClip?.outcome === 'goal' && activeClip.side === 'home'
      ? Math.max(0, M.hGoals - 1)
      : M.hGoals;
  const dispAGoals =
    hidePendingOutcome && activeClip?.outcome === 'goal' && activeClip.side === 'away'
      ? Math.max(0, M.aGoals - 1)
      : M.aGoals;
  const visibleLogs =
    hidePendingOutcome && activeClip
      ? M.logs.filter((l, idx) => !(idx <= 1 && l.minute === activeClip.minute && l.type === activeClip.outcome))
      : M.logs;

  const handleSkip = () => {
    setRunning(false);
    while (!M.finished) {
      stepMatchMinute(M, { userSide, autoSubUser: autoSub, nowMs: 0, enableHighlights: false });
    }
    M.activeHighlight = null;
    setActiveMatch(M);
    setTick((t) => t + 1);
  };

  const handleExecSub = () => {
    if (subOutIdx === null || subInIdx === null) return;
    if (executeSubstitution(M, userSide, subOutIdx, subInIdx, performance.now())) {
      setSubOutIdx(null);
      setSubInIdx(null);
      setActiveMatch(M);
      setTick((t) => t + 1);
    }
  };

  const handleLiveMentality = (ment: LiveMentality) => {
    applyLiveTactics(M, userSide, { mentality: ment });
    if (M.minute > 0) setActiveMatch(M);
    setTick((t) => t + 1);
  };

  const handleLivePress = (press: PressIntensity) => {
    applyLiveTactics(M, userSide, { press });
    if (M.minute > 0) setActiveMatch(M);
    setTick((t) => t + 1);
  };

  const rawPoss = M.hPossTicks + M.aPossTicks;
  const hPoss = rawPoss === 0 ? 50 : Math.round((M.hPossTicks / rawPoss) * 100);
  const aPoss = 100 - hPoss;
  const shTot = Math.max(1, M.hShots + M.aShots);
  const ckTot = Math.max(1, (M.hCorners ?? 0) + (M.aCorners ?? 0));
  const tkTot = Math.max(1, (M.hTackles ?? 0) + (M.aTackles ?? 0));

  const momVal = M.momentum ?? 0;
  const homeMomPct = Math.round(((momVal + 100) / 200) * 100);
  const momLabel =
    Math.abs(momVal) < 12
      ? '互角の攻防'
      : momVal > 0
      ? `${M.homeName} が攻勢`
      : `${M.awayName} が攻勢`;

  const allPlayers = [...M.hXI, ...M.aXI, ...M.hSubbedOut, ...M.aSubbedOut];
  const mom = allPlayers.sort((a, b) => b.rating - a.rating)[0];
  const winnerName =
    M.winnerClubId === M.homeClubId
      ? M.homeName
      : M.winnerClubId === M.awayClubId
      ? M.awayName
      : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
      {/* 左7列：スコア＋勢い＋2Dピッチ＋ライブテロップ＋ノンストップ操作 */}
      <div className="lg:col-span-7 space-y-3">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
          {/* 大会種別・開催形式チップ */}
          <div className="flex flex-wrap items-center justify-center gap-1.5 pb-1">
            <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border font-bold text-[11px] ${compBadgeCls}`}>
              {compType !== 'league' && <Trophy className="w-3 h-3" />}
              {M.stageLabel || `${M.division} 第${M.round}節`}
            </span>
            {M.isKnockout && (
              <span className="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-semibold">
                一発勝負・延長PKあり
              </span>
            )}
            {M.neutralVenue && (
              <span className="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-semibold">
                中立地開催
              </span>
            )}
          </div>

          {/* スコアボード */}
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full shrink-0" style={{ background: M.homeColor }} />
                <span className={`font-bold text-sm truncate ${userSide === 'home' ? 'text-emerald-400' : 'text-white'}`}>
                  {M.homeName}
                </span>
              </div>
              <div className="text-slate-400 font-mono">{homeSubLabel}</div>
            </div>
            <div className="text-center px-3 shrink-0">
              <div className="text-2xl sm:text-3xl font-black font-mono tabular-nums tracking-wider text-white">
                {dispHGoals} - {dispAGoals}
              </div>
              {M.penalties && (
                <div className="font-mono font-bold text-[11px] text-amber-300">
                  PK {M.penalties.homeScore} - {M.penalties.awayScore}
                </div>
              )}
              <div className="font-mono font-bold text-emerald-400">
                {M.finished
                  ? M.penalties
                    ? 'FULL TIME (PK)'
                    : isET
                    ? 'FULL TIME (延長)'
                    : 'FULL TIME'
                  : M.minute === 0
                  ? M.stageLabel || `S${game.season} 第${M.round}節`
                  : formatMatchMinute(M.minute, isET)}
              </div>
            </div>
            <div className="flex-1 min-w-0 text-right">
              <div className="flex items-center justify-end gap-1.5">
                <span className={`font-bold text-sm truncate ${userSide === 'away' ? 'text-emerald-400' : 'text-white'}`}>
                  {M.awayName}
                </span>
                <span className="w-3 h-3 rounded-full shrink-0" style={{ background: M.awayColor }} />
              </div>
              <div className="text-slate-400 font-mono">{awaySubLabel}</div>
            </div>
          </div>

          {/* 試合の流れ（モメンタムバー） */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span>試合の流れ</span>
              <span className="font-semibold text-slate-200">{momLabel}</span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden flex">
              <div
                className="transition-all duration-300"
                style={{ width: `${homeMomPct}%`, background: M.homeColor }}
              />
              <div
                className="transition-all duration-300"
                style={{ width: `${100 - homeMomPct}%`, background: M.awayColor }}
              />
            </div>
          </div>

          {/* 2DピッチCanvas（22選手キーフレーム＆ドリブル演出） */}
          <PitchCanvas
            matchRef={matchRef}
            watchMode={watchMode}
            paused={!running}
            captionRef={captionRef}
            onHighlightReveal={handleHighlightReveal}
          />

          {/* テレビ中継風ライブ実況テロップ */}
          <div className="px-3 py-2 rounded-lg bg-slate-950/90 border border-slate-800 flex items-center gap-2 min-h-[34px]">
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono font-bold text-[10px] shrink-0">
              {M.finished ? 'FT' : M.minute === 0 ? 'LIVE' : formatMatchMinute(M.minute, isET)}
            </span>
            <span ref={captionRef} className="text-slate-100 font-medium truncate">
              {hidePendingOutcome && activeClip
                ? activeClip.frames[0]?.caption || 'チャンスの予感…！'
                : M.headline || 'キックオフ待機中'}
            </span>
          </div>

          {/* ノンストップ・リアルタイム監督指示バー（止めずに切替可能） */}
          {!M.finished && (
            <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-slate-950/60 border border-slate-800/80 text-[11px]">
              <div className="flex items-center gap-1 flex-wrap">
                <span className="text-slate-400 font-semibold mr-0.5">姿勢:</span>
                {(
                  [
                    ['defensive', '守備固め', Shield],
                    ['balanced', '標準', Scale],
                    ['attacking', '総攻撃', Flame],
                  ] as const
                ).map(([id, label, Icon]) => (
                  <button
                    key={id}
                    onClick={() => handleLiveMentality(id)}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded border font-semibold cursor-pointer transition ${
                      userMentality === id
                        ? id === 'attacking'
                          ? 'bg-rose-500 text-white border-rose-400'
                          : id === 'defensive'
                          ? 'bg-sky-500 text-slate-950 border-sky-400'
                          : 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                <span className="text-slate-400 font-semibold mr-0.5">プレス:</span>
                {(
                  [
                    ['low', '低'],
                    ['mid', '標準'],
                    ['high', '高'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => handleLivePress(id)}
                    className={`px-2 py-1 rounded border font-semibold cursor-pointer transition ${
                      userPress === id
                        ? 'bg-amber-400 text-slate-950 border-amber-300'
                        : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 再生・観戦モード・交代操作バー */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            {!M.finished ? (
              <>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    onClick={() => setRunning((r) => !r)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold cursor-pointer"
                  >
                    {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                    {running ? '一時停止' : M.minute === 0 ? 'キックオフ' : '再開'}
                  </button>
                  <button
                    onClick={() => setWatchMode((m) => (m === 'highlight' ? 'full' : 'highlight'))}
                    className={`px-2.5 py-2 rounded-lg border font-bold cursor-pointer ${
                      watchMode === 'highlight'
                        ? 'bg-rose-500/20 border-rose-400/70 text-rose-200'
                        : 'bg-slate-800 border-slate-700 text-slate-200'
                    }`}
                    title="ハイライト観戦：見どころだけじっくり22人動き再生・通常時間は高速進行"
                  >
                    {watchMode === 'highlight' ? (
                      <span className="inline-flex items-center gap-1"><Film className="w-3.5 h-3.5" />ハイライト観戦</span>
                    ) : (
                      <span className="inline-flex items-center gap-1"><Tv className="w-3.5 h-3.5" />フル観戦</span>
                    )}
                  </button>
                  <button
                    onClick={handleSkip}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
                  >
                    <FastForward className="w-3.5 h-3.5" />
                    スキップ
                  </button>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {([1, 2, 4] as const).map((sp) => (
                    <button
                      key={sp}
                      onClick={() => setSpeed(sp)}
                      className={`px-2.5 py-1.5 rounded-lg border font-mono cursor-pointer ${
                        speed === sp
                          ? 'bg-sky-500 text-slate-950 border-sky-500 font-bold'
                          : 'bg-slate-950 border-slate-700 text-slate-300'
                      }`}
                    >
                      {sp}x
                    </button>
                  ))}
                  <button
                    onClick={() => setAutoSub((v) => !v)}
                    className={`px-2.5 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                      autoSub
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                        : 'bg-slate-950 border-slate-700 text-slate-400'
                    }`}
                    title="ONにすると試合を止めずに疲労選手を自動交代します"
                  >
                    自動交代:{autoSub ? 'ON' : 'OFF'}
                  </button>
                  <button
                    onClick={() => setSubOpen((o) => !o)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-400 text-emerald-300 hover:bg-emerald-500/15 font-semibold cursor-pointer"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    交代({userSubsLeft})
                  </button>
                </div>
              </>
            ) : (
              <div className="w-full space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-3">
                  <div className="text-slate-200 space-y-0.5">
                    <div>
                      試合終了！ MOM: <b className="text-amber-300">{mom?.name}（{mom?.rating.toFixed(1)}）</b>
                    </div>
                    {M.isKnockout && winnerName && (
                      <div className="text-[11px] text-amber-200 font-semibold">
                        勝者：{winnerName}
                        {M.penalties
                          ? `（PK ${M.penalties.homeScore} - ${M.penalties.awayScore}）`
                          : isET
                          ? '（延長戦決着）'
                          : ''}
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => {
                      if (committedFixtureRef.current === M.fixtureId) return;
                      committedFixtureRef.current = M.fixtureId;
                      const finalMatch = structuredClone(M);
                      finalMatch.activeHighlight = null;
                      matchRef.current = null;
                      finishRoundWithMatch(finalMatch);
                    }}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {M.competition && M.competition !== 'league'
                      ? '結果を確定してリーグ戦へ戻る →'
                      : '結果を確定して次の週へ →'}
                  </button>
                </div>

                {M.penalties && (
                  <div className="bg-amber-500/10 border border-amber-400/40 rounded-lg p-3 space-y-2">
                    <div className="flex items-center justify-between font-bold text-amber-200">
                      <span>PK戦結果</span>
                      <span className="font-mono text-sm">
                        {M.homeName} {M.penalties.homeScore} - {M.penalties.awayScore} {M.awayName}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                      {(['home', 'away'] as const).map((side) => {
                        const kicks = M.penalties!.kicks.filter((k) => k.side === side);
                        const teamName = side === 'home' ? M.homeName : M.awayName;
                        const score = side === 'home' ? M.penalties!.homeScore : M.penalties!.awayScore;
                        return (
                          <div key={side} className="bg-slate-950/70 border border-slate-800 rounded p-2 space-y-1">
                            <div className="flex items-center justify-between font-bold text-slate-200 border-b border-slate-800 pb-1">
                              <span className="truncate">{teamName}</span>
                              <span className="font-mono text-amber-300">{score}</span>
                            </div>
                            <div className="space-y-0.5 font-mono">
                              {kicks.map((k, idx) => (
                                <div key={`${side}-${k.round}-${idx}`} className="flex items-center justify-between gap-2">
                                  <span className="text-slate-400">
                                    {k.round}人目 <span className="font-sans text-slate-200">{k.takerName}</span>
                                  </span>
                                  <span className={k.scored ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                                    {k.scored ? '○ 成功' : '× 失敗'}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 手動交代パネル（試合を止めずに操作可能） */}
        {subOpen && !M.finished && (
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-white">選手交代（残り {userSubsLeft}名・観戦中も実行可）</span>
              <button onClick={() => setSubOpen(false)} className="inline-flex items-center gap-1 text-slate-400 hover:text-white cursor-pointer">
                <span>閉じる</span>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
                <div className="text-slate-400 font-medium mb-1">OUT（ピッチ上の自チーム11名）</div>
                {userXI.map((p, i) => (
                  <button
                    key={p.playerId}
                    onClick={() => setSubOutIdx(i)}
                    className={`w-full text-left flex justify-between px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                      subOutIdx === i ? 'bg-sky-500/20 border-sky-400' : 'bg-slate-950 border-slate-800'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <b className="font-mono text-emerald-400">{p.slotPos}</b>
                      <span>{p.name}</span>
                      {p.yellowCard && (
                        <span className="inline-block w-2 h-2.5 rounded-[1px] bg-amber-400 shadow-[0_0_4px_rgba(251,191,36,0.45)]" title="イエローカード" />
                      )}
                    </span>
                    <span className={`font-mono ${p.staminaNow < 45 ? 'text-rose-400 font-bold' : 'text-slate-400'}`}>
                      体力{Math.round(p.staminaNow)}%
                    </span>
                  </button>
                ))}
              </div>
              <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
                <div className="text-slate-400 font-medium mb-1">IN（ベンチメンバー）</div>
                {userBench.map((p, i) => (
                  <button
                    key={p.playerId}
                    onClick={() => setSubInIdx(i)}
                    className={`w-full text-left flex justify-between px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                      subInIdx === i ? 'bg-sky-500/20 border-sky-400' : 'bg-slate-950 border-slate-800'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <b className="font-mono text-sky-400">{p.mainPosition}</b>
                      <span>{p.name}</span>
                      {p.skills.includes('スーパーサブ') && (
                        <span className="px-1 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[9px] font-bold">SUB</span>
                      )}
                    </span>
                    <span className="font-mono text-slate-300">総合 {Math.round(p.ovr)}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex justify-end pt-2 border-t border-slate-800">
              <button
                disabled={subOutIdx === null || subInIdx === null || userSubsLeft <= 0}
                onClick={handleExecSub}
                className="px-4 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-bold disabled:opacity-40 cursor-pointer"
              >
                交代を実行
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 右5列：ライブスタッツ＋実況／評価点 */}
      <div className="lg:col-span-5 space-y-3">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 space-y-2.5 font-mono tabular-nums">
          <div className="font-sans font-bold text-white pb-1 border-b border-slate-800">ライブスタッツ</div>
          {[
            { label: '支配率', l: `${hPoss}%`, r: `${aPoss}%`, pct: hPoss },
            { label: 'シュート（枠内）', l: `${M.hShots} (${M.hOnTarget})`, r: `${M.aShots} (${M.aOnTarget})`, pct: (M.hShots / shTot) * 100 },
            { label: 'コーナーキック', l: String(M.hCorners ?? 0), r: String(M.aCorners ?? 0), pct: ((M.hCorners ?? 0) / ckTot) * 100 },
            { label: 'ボール奪取', l: String(M.hTackles ?? 0), r: String(M.aTackles ?? 0), pct: ((M.hTackles ?? 0) / tkTot) * 100 },
          ].map((row) => (
            <div key={row.label} className="space-y-1">
              <div className="flex justify-between text-slate-200">
                <span>{row.l}</span>
                <span className="font-sans text-slate-400">{row.label}</span>
                <span>{row.r}</span>
              </div>
              <div className="h-1.5 rounded bg-slate-800 overflow-hidden flex">
                <div style={{ width: `${row.pct}%`, background: M.homeColor }} />
                <div style={{ width: `${100 - row.pct}%`, background: M.awayColor }} />
              </div>
            </div>
          ))}
          {((M.hYellows ?? 0) > 0 || (M.aYellows ?? 0) > 0) && (
            <div className="flex justify-between items-center text-[11px] pt-1 border-t border-slate-800 text-slate-300">
              <span className="inline-flex items-center gap-1">
                <span className="inline-block w-2 h-2.5 rounded-[1px] bg-amber-400" />
                {M.hYellows ?? 0}
              </span>
              <span className="font-sans text-slate-400">警告</span>
              <span className="inline-flex items-center gap-1">
                {M.aYellows ?? 0}
                <span className="inline-block w-2 h-2.5 rounded-[1px] bg-amber-400" />
              </span>
            </div>
          )}
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <div className="flex gap-1.5">
              <button
                onClick={() => setRightTab('log')}
                className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                  rightTab === 'log' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                実況タイムライン
              </button>
              <button
                onClick={() => setRightTab('ratings')}
                className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                  rightTab === 'ratings' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                自チーム採点・体力
              </button>
            </div>
            {M.minute > 0 && mom && (
              <span className="font-mono text-amber-400">MOM: {mom.rating.toFixed(1)}</span>
            )}
          </div>

          {rightTab === 'log' ? (
            <div className="space-y-1.5 max-h-96 overflow-y-auto pr-1">
              {visibleLogs.length === 0 ? (
                <div className="py-8 text-center text-slate-500">「キックオフ」を押すと試合が始まります</div>
              ) : (
                visibleLogs.map((l, idx) => {
                  const badge =
                    l.type === 'goal'
                      ? 'bg-emerald-500 text-slate-950'
                      : l.type === 'save' || l.type === 'chance'
                      ? 'bg-sky-400 text-slate-950'
                      : l.type === 'woodwork'
                      ? 'bg-amber-400 text-slate-950'
                      : l.type === 'card'
                      ? 'bg-yellow-400 text-slate-950'
                      : l.type === 'sub'
                      ? 'bg-indigo-400 text-slate-950'
                      : l.type === 'pk'
                      ? 'bg-amber-500 text-slate-950'
                      : l.type === 'tackle'
                      ? 'bg-teal-500/80 text-slate-950'
                      : 'bg-slate-800 text-slate-300';
                  return (
                    <div
                      key={idx}
                      className={`flex items-start gap-2 p-2 rounded-lg border ${
                        l.type === 'goal'
                          ? 'bg-emerald-500/12 border-emerald-500/40'
                          : l.type === 'pk'
                          ? 'bg-amber-500/10 border-amber-500/40'
                          : 'bg-slate-950/70 border-slate-800/80'
                      }`}
                    >
                      <span className={`px-1.5 py-0.5 rounded font-mono font-bold shrink-0 ${badge}`}>
                        {l.minuteText || formatMatchMinute(l.minute, isET)}
                      </span>
                      <span className="text-slate-200 leading-snug">{l.text}</span>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className="space-y-1.5 max-h-96 overflow-y-auto pr-1 font-mono">
              {userXI.map((p) => (
                <div key={p.playerId} className="flex items-center justify-between p-2 rounded-lg bg-slate-950/70 border border-slate-800">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 text-emerald-400 font-bold">{p.slotPos}</span>
                    <span className="font-sans text-slate-100 truncate">{p.name}</span>
                    {p.goals > 0 && <span className="px-1 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold">G{p.goals}</span>}
                    {p.assists > 0 && <span className="px-1 rounded bg-sky-500/15 border border-sky-500/40 text-sky-300 text-[10px] font-bold">A{p.assists}</span>}
                    {p.yellowCard && <span className="inline-block w-2 h-2.5 rounded-[1px] bg-amber-400" title="イエローカード" />}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={p.staminaNow < 45 ? 'text-rose-400' : 'text-slate-400'}>
                      体力{Math.round(p.staminaNow)}%
                    </span>
                    <span className={`px-1.5 py-0.5 rounded font-bold ${p.rating >= 7.5 ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-white'}`}>
                      {p.rating.toFixed(1)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
