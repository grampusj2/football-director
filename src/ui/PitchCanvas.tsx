import React, { useEffect, useRef } from 'react';
import type { LiveMatchState, MatchWatchMode } from '../engine/types';

interface Props {
  matchRef: React.MutableRefObject<LiveMatchState | null>;
  watchMode: MatchWatchMode;
  paused?: boolean;
  captionRef?: React.RefObject<HTMLSpanElement | null>;
  onHighlightReveal?: (clipId: string) => void;
}

export const PitchCanvas: React.FC<Props> = ({
  matchRef,
  watchMode,
  paused = false,
  captionRef,
  onHighlightReveal,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const goalBannerRef = useRef<HTMLDivElement | null>(null);
  const goalTitleRef = useRef<HTMLDivElement | null>(null);
  const goalSubRef = useRef<HTMLDivElement | null>(null);
  const miniBannerRef = useRef<HTMLDivElement | null>(null);
  const miniTitleRef = useRef<HTMLDivElement | null>(null);
  const miniSubRef = useRef<HTMLDivElement | null>(null);
  const modeBadgeRef = useRef<HTMLDivElement | null>(null);
  const revealedRef = useRef<string>('');
  const watchModeRef = useRef<MatchWatchMode>(watchMode);
  const revealCbRef = useRef(onHighlightReveal);
  const pausedRef = useRef<boolean>(paused);
  const frozenNowRef = useRef<number | null>(null);

  if (paused && !pausedRef.current) {
    frozenNowRef.current = performance.now();
  } else if (!paused && pausedRef.current) {
    frozenNowRef.current = null;
  }
  pausedRef.current = paused;
  watchModeRef.current = watchMode;
  revealCbRef.current = onHighlightReveal;

  useEffect(() => {
    let rafId = 0;

    const draw = () => {
      const canvas = canvasRef.current;
      const M = matchRef.current;
      if (canvas && M) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const now = pausedRef.current && frozenNowRef.current !== null ? frozenNowRef.current : performance.now();
          const W = canvas.width;
          const H = canvas.height;

          // 芝生ストライプ
          const stripes = 12;
          for (let i = 0; i < stripes; i++) {
            ctx.fillStyle = i % 2 === 0 ? '#144d2c' : '#195d35';
            ctx.fillRect((W / stripes) * i, 0, W / stripes + 1, H);
          }

          const padX = 28;
          const padY = 20;
          const pw = W - padX * 2;
          const ph = H - padY * 2;
          const toX = (x: number) => padX + (x / 100) * pw;
          const toY = (y: number) => padY + (y / 100) * ph;

          // 白線一式
          ctx.strokeStyle = 'rgba(255,255,255,0.46)';
          ctx.lineWidth = 2;
          ctx.strokeRect(padX, padY, pw, ph);

          ctx.beginPath();
          ctx.moveTo(W / 2, padY);
          ctx.lineTo(W / 2, H - padY);
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(W / 2, H / 2, ph * 0.16, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = 'rgba(255,255,255,0.65)';
          ctx.beginPath();
          ctx.arc(W / 2, H / 2, 3.2, 0, Math.PI * 2);
          ctx.fill();

          const paW = pw * 0.155;
          const paH = ph * 0.56;
          ctx.strokeRect(padX, H / 2 - paH / 2, paW, paH);
          ctx.strokeRect(W - padX - paW, H / 2 - paH / 2, paW, paH);

          const gaW = pw * 0.055;
          const gaH = ph * 0.26;
          ctx.strokeRect(padX, H / 2 - gaH / 2, gaW, gaH);
          ctx.strokeRect(W - padX - gaW, H / 2 - gaH / 2, gaW, gaH);

          const pkDist = pw * 0.11;
          ctx.beginPath();
          ctx.arc(padX + pkDist, H / 2, ph * 0.14, -0.66, 0.66);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(W - padX - pkDist, H / 2, ph * 0.14, Math.PI - 0.66, Math.PI + 0.66);
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(padX + pkDist, H / 2, 2.5, 0, Math.PI * 2);
          ctx.arc(W - padX - pkDist, H / 2, 2.5, 0, Math.PI * 2);
          ctx.fill();

          const cr = 10;
          ctx.beginPath();
          ctx.arc(padX, padY, cr, 0, Math.PI / 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(W - padX, padY, cr, Math.PI / 2, Math.PI);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(padX, H - padY, cr, -Math.PI / 2, 0);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(W - padX, H - padY, cr, Math.PI, Math.PI * 1.5);
          ctx.stroke();

          // ハイライトクリップ再生中かどうか判定
          const clip = M.activeHighlight;
          const inClip = Boolean(clip && clip.frames.length >= 2 && now <= clip.startedAtMs + clip.durationMs + 180);
          const clipT = inClip && clip
            ? Math.max(0, Math.min(1, (now - clip.startedAtMs) / Math.max(200, clip.durationMs)))
            : 0;

          // クライマックス（t>=0.84）でゴールスコア＆バナーを同期解禁
          const clipRevealed = inClip && clip ? clipT >= 0.84 : false;
          if (clip && clipRevealed && revealedRef.current !== clip.id) {
            revealedRef.current = clip.id;
            revealCbRef.current?.(clip.id);
          }

          // 左右ゴールネット描画（ゴール時はネット揺れ＆発光）
          const goalH = ph * 0.175;
          const goalD = 14;
          const isGoalNow =
            now < M.goalFlashUntil ||
            Boolean(inClip && clip && clip.outcome === 'goal' && clipT >= 0.84);
          const drawGoal = (isLeft: boolean) => {
            const gx = isLeft ? padX - goalD : W - padX;
            const gy = H / 2 - goalH / 2;
            const shake =
              isGoalNow && ((isLeft && M.goalNetSide === 'home') || (!isLeft && M.goalNetSide === 'away'))
                ? Math.sin(now * 0.048) * 3.8
                : 0;
            ctx.save();
            ctx.fillStyle =
              shake !== 0 ? 'rgba(52, 211, 153, 0.36)' : 'rgba(255, 255, 255, 0.10)';
            ctx.fillRect(gx + (isLeft ? shake : 0), gy, goalD + Math.abs(shake), goalH);
            ctx.strokeStyle = 'rgba(255,255,255,0.28)';
            ctx.lineWidth = 1;
            for (let y = gy + 8; y < gy + goalH; y += 8) {
              ctx.beginPath();
              ctx.moveTo(gx, y);
              ctx.lineTo(gx + goalD + shake, y);
              ctx.stroke();
            }
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2.4;
            ctx.strokeRect(gx, gy, goalD, goalH);
            ctx.restore();
          };
          drawGoal(true);
          drawGoal(false);

          let activeSide = M.possSide ?? 'home';
          let activeIdx = M.carrierIdx ?? -1;
          let activeName = M.carrierName ?? '';
          let activeKind: string = 'pass';
          let ballLoft = 0;
          let hVel: [number, number][] = Array.from({ length: 11 }, () => [0, 0]);
          let aVel: [number, number][] = Array.from({ length: 11 }, () => [0, 0]);

          if (inClip && clip) {
            // === 本格ハイライトキーフレーム補間 ===
            const fs = clip.frames;
            let segIdx = 0;
            for (let i = 0; i < fs.length - 1; i++) {
              if (clipT >= fs[i].t) segIdx = i;
            }
            const from = fs[segIdx];
            const to = fs[Math.min(fs.length - 1, segIdx + 1)];
            const span = Math.max(0.001, to.t - from.t);
            const rawSegT = Math.max(0, Math.min(1, (clipT - from.t) / span));
            // 選手は滑らかイージング、シュートはシャープに加速
            const ease = rawSegT * rawSegT * (3 - 2 * rawSegT);
            const ballEase = to.kind === 'shot' || to.kind === 'goal' ? Math.pow(rawSegT, 0.82) : rawSegT;

            // 全22人の座標をキーフレーム間で補間＆移動速度ベクトルを記録
            for (let i = 0; i < 11; i++) {
              const fh = from.hPos[i];
              const th = to.hPos[i];
              if (fh && th && M.hCoords[i]) {
                M.hCoords[i].x = fh[0] + (th[0] - fh[0]) * ease;
                M.hCoords[i].y = fh[1] + (th[1] - fh[1]) * ease;
                M.hCoords[i].tx = th[0];
                M.hCoords[i].ty = th[1];
                hVel[i] = [th[0] - fh[0], th[1] - fh[1]];
              }
              const fa = from.aPos[i];
              const ta = to.aPos[i];
              if (fa && ta && M.aCoords[i]) {
                M.aCoords[i].x = fa[0] + (ta[0] - fa[0]) * ease;
                M.aCoords[i].y = fa[1] + (ta[1] - fa[1]) * ease;
                M.aCoords[i].tx = ta[0];
                M.aCoords[i].ty = ta[1];
                aVel[i] = [ta[0] - fa[0], ta[1] - fa[1]];
              }
            }

            activeKind = to.kind || 'pass';
            activeSide = rawSegT < 0.28 && from.side ? from.side : (to.side || activeSide);
            activeIdx = rawSegT < 0.28 && from.carrierIdx !== undefined ? from.carrierIdx : (to.carrierIdx ?? activeIdx);
            activeName = rawSegT < 0.28 && from.carrierName ? from.carrierName : (to.carrierName || activeName);

            let bxVal = from.bx + (to.bx - from.bx) * ballEase;
            let byVal = from.by + (to.by - from.by) * ballEase;

            // ドリブル区間は足元で細かくボールをタッチしながら進む！
            if (activeKind === 'dribble') {
              const dx = to.bx - from.bx;
              const dy = to.by - from.by;
              const len = Math.max(0.01, Math.hypot(dx, dy));
              const tap = Math.sin(rawSegT * Math.PI * 5) * 1.1;
              bxVal += (dx / len) * (1.2 + tap);
              byVal += (dy / len) * (1.2 + tap);
              ballLoft = Math.abs(Math.sin(rawSegT * Math.PI * 5)) * 1.8;
            } else {
              ballLoft = Math.sin(ballEase * Math.PI) * (to.loft || 0);
            }

            M.ball.x = bxVal;
            M.ball.y = byVal;
            M.ball.tx = to.bx;
            M.ball.ty = to.by;

            // 軌跡描画（ドリブル＝エメラルド軌跡、クロス＝スカイブルー、シュート＝ゴールド）
            ctx.save();
            const isShot = activeKind === 'shot' || activeKind === 'goal' || activeKind === 'woodwork';
            const isDrib = activeKind === 'dribble';
            ctx.strokeStyle = isShot
              ? 'rgba(251, 191, 36, 0.92)'
              : isDrib
              ? 'rgba(52, 211, 153, 0.65)'
              : activeKind === 'cross' || activeKind === 'through'
              ? 'rgba(56, 189, 248, 0.82)'
              : 'rgba(255, 255, 255, 0.55)';
            ctx.lineWidth = isShot ? 3.2 : isDrib ? 2.4 : 2;
            ctx.setLineDash(isShot || isDrib ? [] : [5, 4]);
            ctx.beginPath();
            const startTrailIdx = Math.max(0, segIdx - 1);
            ctx.moveTo(toX(fs[startTrailIdx].bx), toY(fs[startTrailIdx].by));
            for (let i = startTrailIdx + 1; i <= segIdx; i++) {
              ctx.lineTo(toX(fs[i].bx), toY(fs[i].by));
            }
            ctx.lineTo(toX(bxVal), toY(byVal));
            ctx.stroke();
            ctx.restore();

            // ライブ字幕をフレームに合わせて段階更新
            if (captionRef?.current) {
              const cap = rawSegT < 0.25 && from.caption ? from.caption : (to.caption || from.caption || M.headline || '');
              if (captionRef.current.textContent !== cap) {
                captionRef.current.textContent = cap;
              }
            }
          } else {
            // === 通常時間帯（playSeq補間） ===
            const seq = M.playSeq;
            let targetBx = M.ball.tx;
            let targetBy = M.ball.ty;
            if (seq && seq.length >= 2 && M.tickStartMs && M.tickDurationMs) {
              const subT = Math.max(0, Math.min(1, (now - M.tickStartMs) / Math.max(60, M.tickDurationMs)));
              const segCount = seq.length - 1;
              const scaled = subT * segCount;
              const segIdx = Math.min(segCount - 1, Math.floor(scaled));
              const segT = scaled - segIdx;
              const from = seq[segIdx];
              const to = seq[segIdx + 1];
              targetBx = from.x + (to.x - from.x) * segT;
              targetBy = from.y + (to.y - from.y) * segT;
              ballLoft = Math.sin(segT * Math.PI) * (to.loft ?? 0);
              activeSide = to.side ?? from.side ?? activeSide;
              activeIdx = segT < 0.35 && from.playerIdx !== undefined ? from.playerIdx : (to.playerIdx ?? activeIdx);
              activeName = segT < 0.35 && from.playerName ? from.playerName : (to.playerName ?? activeName);
              activeKind = to.kind ?? 'pass';

              ctx.save();
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
              ctx.lineWidth = 1.8;
              ctx.setLineDash([5, 4]);
              ctx.beginPath();
              ctx.moveTo(toX(seq[0].x), toY(seq[0].y));
              for (let i = 1; i <= segIdx; i++) ctx.lineTo(toX(seq[i].x), toY(seq[i].y));
              ctx.lineTo(toX(targetBx), toY(targetBy));
              ctx.stroke();
              ctx.restore();
            }
            const lerp = 0.18;
            for (let i = 0; i < 11; i++) {
              if (M.hCoords[i]) {
                M.hCoords[i].x += (M.hCoords[i].tx - M.hCoords[i].x) * lerp;
                M.hCoords[i].y += (M.hCoords[i].ty - M.hCoords[i].y) * lerp;
              }
              if (M.aCoords[i]) {
                M.aCoords[i].x += (M.aCoords[i].tx - M.aCoords[i].x) * lerp;
                M.aCoords[i].y += (M.aCoords[i].ty - M.aCoords[i].y) * lerp;
              }
            }
            M.ball.x += (targetBx - M.ball.x) * 0.42;
            M.ball.y += (targetBy - M.ball.y) * 0.42;
          }

          // 22選手描画（ダッシュ残像＋円弧スタミナ＋保持者リング＋名前タグ）
          const nameTags: { x: number; y: number; text: string }[] = [];
          const drawTeam = (
            coords: typeof M.hCoords,
            xi: typeof M.hXI,
            vels: [number, number][],
            color: string,
            side: 'home' | 'away'
          ) => {
            for (let i = 0; i < 11; i++) {
              const c = coords[i];
              const p = xi[i];
              if (!c || !p) continue;
              const px = toX(c.x);
              const py = toY(c.y);
              const isCarrier = side === activeSide && i === activeIdx && M.minute > 0;
              const [vx, vy] = vels[i];
              const speedMag = Math.hypot(vx, vy);

              // オフザボール全力ラン／ドリブル時のスピード残像
              if (inClip && speedMag >= 6.5) {
                const nx = vx / speedMag;
                const ny = vy / speedMag;
                ctx.save();
                ctx.strokeStyle = isCarrier ? 'rgba(250, 204, 21, 0.55)' : 'rgba(255, 255, 255, 0.34)';
                ctx.lineWidth = isCarrier ? 3 : 2;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(px - nx * 13, py - ny * 13);
                ctx.lineTo(px - nx * (18 + Math.min(18, speedMag * 0.9)), py - ny * (18 + Math.min(18, speedMag * 0.9)));
                ctx.stroke();
                ctx.restore();
              }

              // 足元の影
              ctx.beginPath();
              ctx.ellipse(px, py + 9.5, 10, 4, 0, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(0,0,0,0.32)';
              ctx.fill();

              // 保持者ハイライトリング
              if (isCarrier) {
                const pulse = 17 + Math.sin(now * 0.016) * 2.6;
                ctx.beginPath();
                ctx.arc(px, py, pulse, 0, Math.PI * 2);
                ctx.strokeStyle = activeKind === 'dribble' ? 'rgba(52, 211, 153, 0.95)' : 'rgba(250, 204, 21, 0.92)';
                ctx.lineWidth = 2.5;
                ctx.stroke();
              }

              // 円弧スタミナゲージ
              const stamRatio = Math.max(0.06, Math.min(1, p.staminaNow / 100));
              const stamColor = p.staminaNow > 58 ? '#4ade80' : p.staminaNow > 34 ? '#facc15' : '#f87171';
              ctx.beginPath();
              ctx.arc(px, py, 13.8, 0, Math.PI * 2);
              ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
              ctx.lineWidth = 2.6;
              ctx.stroke();
              ctx.beginPath();
              ctx.arc(px, py, 13.8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * stamRatio);
              ctx.strokeStyle = stamColor;
              ctx.lineWidth = 2.6;
              ctx.stroke();

              // 選手アイコン本体
              ctx.beginPath();
              ctx.arc(px, py, 11.2, 0, Math.PI * 2);
              ctx.fillStyle = i === 0 ? '#0f172a' : color;
              ctx.fill();
              ctx.strokeStyle = isCarrier ? '#fde047' : '#ffffff';
              ctx.lineWidth = isCarrier ? 2 : 1.4;
              ctx.stroke();

              // 背番号
              ctx.fillStyle = '#ffffff';
              ctx.font = 'bold 10.5px monospace';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(String(p.number), px, py + 0.5);

              // イエローカード
              if (p.yellowCard) {
                ctx.fillStyle = '#facc15';
                ctx.fillRect(px + 8, py - 14, 5, 7);
                ctx.strokeStyle = '#0f172a';
                ctx.lineWidth = 0.8;
                ctx.strokeRect(px + 8, py - 14, 5, 7);
              }

              if (isCarrier) {
                const shortName = (activeName || p.name).slice(0, 8);
                nameTags.push({ x: px, y: py - 21, text: shortName });
              }
            }
          };

          drawTeam(M.hCoords, M.hXI, hVel, M.homeColor, 'home');
          drawTeam(M.aCoords, M.aXI, aVel, M.awayColor, 'away');

          // ボール描画（浮き球は拡大＋芝生上の影）
          const bx = toX(M.ball.x);
          const by = toY(M.ball.y);
          const liftPx = ballLoft * 0.72;
          const ballR = 5.6 + ballLoft * 0.16;

          ctx.beginPath();
          ctx.ellipse(bx + 2, by + 5, 5.2, 2.6, 0, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(0,0,0,0.42)';
          ctx.fill();

          ctx.beginPath();
          ctx.arc(bx, by - liftPx, ballR, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.6;
          ctx.stroke();

          // 保持者名前ピル
          for (const tag of nameTags) {
            ctx.save();
            ctx.font = 'bold 11px sans-serif';
            const tw = ctx.measureText(tag.text).width + 12;
            const rx = Math.max(padX + 4, Math.min(W - padX - tw - 4, tag.x - tw / 2));
            const ry = Math.max(4, tag.y - 9);
            ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
            ctx.beginPath();
            ctx.roundRect(rx, ry, tw, 17, 5);
            ctx.fill();
            ctx.strokeStyle = activeKind === 'dribble' ? 'rgba(52, 211, 153, 0.85)' : 'rgba(250, 204, 21, 0.75)';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = '#fef08a';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(tag.text, rx + tw / 2, ry + 8.5);
            ctx.restore();
          }

          // 左上モードバッジ更新（状態変化時のみDOM更新して60fps再生成を防止）
          if (modeBadgeRef.current) {
            const nextKey =
              inClip && clip
                ? `clip:${clip.id}`
                : !M.finished && M.minute > 0 && watchModeRef.current === 'highlight'
                ? 'hl_wait'
                : 'hidden';
            if (modeBadgeRef.current.dataset.badgeKey !== nextKey) {
              modeBadgeRef.current.dataset.badgeKey = nextKey;
              if (inClip && clip) {
                modeBadgeRef.current.innerHTML = '';
                const dot = document.createElement('span');
                dot.className = 'inline-block w-2 h-2 rounded-full bg-white animate-pulse shrink-0';
                const txt = document.createElement('span');
                txt.textContent = `HIGHLIGHT · ${clip.tag} (${clip.minuteText})`;
                modeBadgeRef.current.appendChild(dot);
                modeBadgeRef.current.appendChild(txt);
                modeBadgeRef.current.className =
                  'absolute top-2 left-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-600/90 text-white text-[10px] font-bold tracking-wide shadow pointer-events-none';
              } else if (nextKey === 'hl_wait') {
                modeBadgeRef.current.textContent = '試合進行中（見どころで自動再生）';
                modeBadgeRef.current.className =
                  'absolute top-2 left-2 px-2.5 py-1 rounded-full bg-slate-950/80 border border-slate-700 text-slate-200 text-[10px] font-semibold pointer-events-none';
              } else {
                modeBadgeRef.current.className = 'hidden';
              }
            }
          }

          // バナー制御（ハイライト中はt>=0.84で表示、通常時はlastBanner）
          const ban =
            inClip && clip
              ? clipT >= 0.84
                ? clip.banner || null
                : null
              : M.lastBanner && now < M.lastBanner.untilMs
              ? M.lastBanner
              : null;

          if (goalBannerRef.current && goalTitleRef.current && goalSubRef.current) {
            if (ban && ban.tone === 'goal') {
              goalBannerRef.current.classList.remove('hidden');
              goalTitleRef.current.textContent = ban.text;
              goalSubRef.current.textContent = ban.sub || '';
            } else {
              goalBannerRef.current.classList.add('hidden');
            }
          }
          if (miniBannerRef.current && miniTitleRef.current && miniSubRef.current) {
            if (ban && ban.tone !== 'goal') {
              miniBannerRef.current.classList.remove('hidden');
              miniTitleRef.current.textContent = ban.text;
              miniSubRef.current.textContent = ban.sub || '';
            } else {
              miniBannerRef.current.classList.add('hidden');
            }
          }
        }
      }
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [matchRef, captionRef]);

  return (
    <div className="relative rounded-lg overflow-hidden border border-slate-800 bg-emerald-950">
      <canvas ref={canvasRef} width={760} height={470} className="block w-full h-auto" />
      <div ref={modeBadgeRef} className="hidden" />
      {/* ゴール中央中継バナー */}
      <div
        ref={goalBannerRef}
        className="hidden absolute inset-0 flex items-center justify-center pointer-events-none bg-emerald-950/25"
      >
        <div className="px-7 py-3.5 rounded-2xl text-center bg-slate-950/92 text-white shadow-2xl border-2 border-emerald-400">
          <div ref={goalTitleRef} className="font-black text-xl sm:text-2xl tracking-wide text-emerald-300" />
          <div ref={goalSubRef} className="text-xs text-slate-200 mt-0.5 font-semibold" />
        </div>
      </div>
      {/* セーブ・ポスト・警告・交代の上部コンパクトバナー */}
      <div
        ref={miniBannerRef}
        className="hidden absolute top-2.5 left-1/2 -translate-x-1/2 pointer-events-none"
      >
        <div className="px-4 py-1.5 rounded-full bg-slate-950/90 border border-amber-400/70 shadow-xl text-center whitespace-nowrap">
          <span ref={miniTitleRef} className="font-black text-xs text-amber-300 mr-2" />
          <span ref={miniSubRef} className="text-[11px] text-slate-200 font-medium" />
        </div>
      </div>
    </div>
  );
};
