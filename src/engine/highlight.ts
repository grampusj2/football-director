// ハイライト集中観戦用：22選手キーフレーム＆ドリブル・オフザボール演出生成器
import { FORMATION_COORDS } from './constants';
import { clamp } from './generator';
import type {
  HighlightClip,
  HighlightFrame,
  LiveMentality,
  MatchBanner,
  MatchPlayerState,
  Tactics,
} from './types';

export type HighlightPattern =
  | 'wing_cross'
  | 'counter'
  | 'center_combo'
  | 'longshot'
  | 'corner'
  | 'fk'
  | 'dribble_duel';

export interface BuildHighlightParams {
  id: string;
  minute: number;
  minuteText: string;
  isHome: boolean;
  pattern: HighlightPattern;
  outcome: 'goal' | 'save' | 'woodwork' | 'miss' | 'tackle' | 'dribble';
  hTac: Tactics;
  aTac: Tactics;
  hMent: LiveMentality;
  aMent: LiveMentality;
  hXI: MatchPlayerState[];
  aXI: MatchPlayerState[];
  builderIdx: number;
  assisterIdx: number;
  shooterIdx: number;
  defIdx: number;
  wingSign: 1 | -1; // -1=上サイド(y小), +1=下サイド(y大)
  targetGoalY: number; // 標準座標(左→右)でのゴールY
  nowMs: number;
  finalHeadline: string;
  banner?: MatchBanner | null;
}

const PATTERN_TAGS: Record<HighlightPattern, string> = {
  wing_cross: 'サイド突破',
  counter: '高速カウンター',
  center_combo: '中央崩し',
  longshot: 'ミドル狙い',
  corner: 'コーナーキック',
  fk: '直接フリーキック',
  dribble_duel: 'ドリブル突破',
};

function findOtherIdx(
  xi: MatchPlayerState[],
  preferred: string[],
  excludes: number[]
): number {
  for (let i = 1; i < xi.length; i++) {
    if (!excludes.includes(i) && preferred.includes(xi[i].slotPos)) return i;
  }
  for (let i = 1; i < xi.length; i++) {
    if (!excludes.includes(i)) return i;
  }
  return 1;
}

/** 攻撃側が常に左→右（x: 0→100）に攻める標準座標で22人のベース陣形を計算 */
function makeBasePositions(
  atkTac: Tactics,
  defTac: Tactics,
  atkMent: LiveMentality,
  defMent: LiveMentality,
  bx: number,
  by: number,
  pushAtk: number,
  pushDef: number
): { atk: [number, number][]; def: [number, number][] } {
  const atkBase = FORMATION_COORDS[atkTac.formation];
  const defBase = FORMATION_COORDS[defTac.formation];
  const atkShift = (atkTac.line === 'high' ? 6 : atkTac.line === 'low' ? -6 : 0) + (atkMent === 'attacking' ? 5 : atkMent === 'defensive' ? -5 : 0) + pushAtk;
  const defShift = (defTac.line === 'high' ? -6 : defTac.line === 'low' ? 6 : 0) + (defMent === 'attacking' ? -5 : defMent === 'defensive' ? 5 : 0) + pushDef;
  const atkW = atkTac.route === 'wings' ? 1.08 : atkTac.route === 'center' ? 0.9 : 1.0;
  const defW = 0.92;

  const atk: [number, number][] = atkBase.map(([x, y], i) => {
    if (i === 0) return [clamp(6 + (bx - 50) * 0.08, 4, 14), clamp(50 + (by - 50) * 0.16, 40, 60)];
    const nx = clamp(x + atkShift + (bx - 50) * 0.42, 12, 92);
    const ny = clamp(50 + (y - 50) * atkW + (by - 50) * 0.28, 7, 93);
    return [nx, ny];
  });

  const def: [number, number][] = defBase.map(([x, y], i) => {
    const mx = 100 - x;
    const my = 100 - y;
    if (i === 0) return [clamp(95 + (bx - 50) * 0.06, 90, 96.5), clamp(50 + (by - 50) * 0.2, 41, 59)];
    const nx = clamp(mx + defShift + (bx - 50) * 0.4, 12, 93);
    const ny = clamp(50 + (my - 50) * defW + (by - 50) * 0.3, 8, 92);
    return [nx, ny];
  });

  return { atk, def };
}

/** 攻撃側がアウェイなら座標を左右・上下ミラー反転してホーム／アウェイ配列へ格納 */
function toRealFrame(
  isHome: boolean,
  t: number,
  bx: number,
  by: number,
  atk: [number, number][],
  def: [number, number][],
  meta: {
    loft?: number;
    kind?: HighlightFrame['kind'];
    carrierSide: 'atk' | 'def';
    carrierIdx: number;
    carrierName: string;
    caption: string;
  }
): HighlightFrame {
  const mapPt = (x: number, y: number): [number, number] =>
    isHome ? [clamp(x, -1, 101), clamp(y, 2, 98)] : [clamp(100 - x, -1, 101), clamp(100 - y, 2, 98)];

  const [rbx, rby] = mapPt(bx, by);
  const atkMapped = atk.map(([x, y]) => mapPt(x, y));
  const defMapped = def.map(([x, y]) => mapPt(x, y));
  const side: 'home' | 'away' =
    meta.carrierSide === 'atk' ? (isHome ? 'home' : 'away') : (isHome ? 'away' : 'home');

  return {
    t,
    bx: rbx,
    by: rby,
    loft: meta.loft,
    kind: meta.kind,
    side,
    carrierIdx: meta.carrierIdx,
    carrierName: meta.carrierName,
    caption: meta.caption,
    hPos: isHome ? atkMapped : defMapped,
    aPos: isHome ? defMapped : atkMapped,
  };
}

/** シュート結末（ゴール／セーブ／ポスト／枠外）の最終フレーム2枚を共通追加 */
function appendShotFinishFrames(
  frames: HighlightFrame[],
  params: BuildHighlightParams,
  shotFromX: number,
  shotFromY: number,
  atkShotPos: [number, number][],
  defShotPos: [number, number][],
  shooterName: string,
  gkName: string,
  defName: string,
  loftShot: number
): void {
  const { isHome, outcome, shooterIdx, defIdx, targetGoalY } = params;
  const gkDiveY = clamp(targetGoalY, 41, 59);

  // 結末フレーム1: ボールがゴールライン付近へ到達（t=0.86）
  const atkEnd = atkShotPos.map(([x, y], i) =>
    i === 0 ? [x, y] as [number, number] : [clamp(x + 2, 10, 94), y] as [number, number]
  );
  const defEnd = defShotPos.map(([x, y], i) =>
    i === 0 ? [95.5, gkDiveY] as [number, number] : [clamp(x + 1.5, 10, 95), y] as [number, number]
  );

  if (outcome === 'goal') {
    frames.push(
      toRealFrame(isHome, 0.87, 100.6, targetGoalY, atkEnd, defEnd, {
        loft: loftShot,
        kind: 'goal',
        carrierSide: 'atk',
        carrierIdx: shooterIdx,
        carrierName: shooterName,
        caption: `GOAL!! ${shooterName}がネットを揺らした!!`,
      })
    );
    // 歓喜の駆け寄り余韻（t=1.0）
    const atkCeleb = atkEnd.map(([x, y], i) =>
      i === shooterIdx
        ? [clamp(x + 4, 15, 95), clamp(y + (y < 50 ? -6 : 6), 10, 90)] as [number, number]
        : [x, y] as [number, number]
    );
    frames.push(
      toRealFrame(isHome, 1.0, 100.6, targetGoalY, atkCeleb, defEnd, {
        loft: 0,
        kind: 'goal',
        carrierSide: 'atk',
        carrierIdx: shooterIdx,
        carrierName: shooterName,
        caption: params.finalHeadline,
      })
    );
  } else if (outcome === 'save') {
    const reboundY = targetGoalY < 50 ? 22 : 78;
    frames.push(
      toRealFrame(isHome, 0.84, 95.5, gkDiveY, atkEnd, defEnd, {
        loft: loftShot,
        kind: 'shot',
        carrierSide: 'atk',
        carrierIdx: shooterIdx,
        carrierName: shooterName,
        caption: `${shooterName}の強烈なシュート！GK ${gkName}が反応！`,
      })
    );
    frames.push(
      toRealFrame(isHome, 1.0, 82, reboundY, atkEnd, defEnd, {
        loft: 7,
        kind: 'save',
        carrierSide: 'def',
        carrierIdx: 0,
        carrierName: gkName,
        caption: `ビッグセーブ！GK ${gkName}が指先で弾き出した！`,
      })
    );
  } else if (outcome === 'woodwork') {
    const postY = targetGoalY < 50 ? 41.5 : 58.5;
    const bounceY = targetGoalY < 50 ? 24 : 76;
    frames.push(
      toRealFrame(isHome, 0.84, 98.8, postY, atkEnd, defEnd, {
        loft: loftShot,
        kind: 'shot',
        carrierSide: 'atk',
        carrierIdx: shooterIdx,
        carrierName: shooterName,
        caption: `${shooterName}のシュートが枠へ向かう——!!`,
      })
    );
    frames.push(
      toRealFrame(isHome, 1.0, 81, bounceY, atkEnd, defEnd, {
        loft: 8,
        kind: 'woodwork',
        carrierSide: 'def',
        carrierIdx: defIdx,
        carrierName: defName,
        caption: `ポスト直撃!! 惜しくも枠に嫌われた！`,
      })
    );
  } else {
    const missY = targetGoalY < 50 ? 29 : 71;
    frames.push(
      toRealFrame(isHome, 0.86, 98.5, missY, atkEnd, defEnd, {
        loft: loftShot + 2,
        kind: 'shot',
        carrierSide: 'atk',
        carrierIdx: shooterIdx,
        carrierName: shooterName,
        caption: `${shooterName}が右足を振り抜く！`,
      })
    );
    frames.push(
      toRealFrame(isHome, 1.0, 99.2, missY, atkEnd, defEnd, {
        loft: 0,
        kind: 'shot',
        carrierSide: 'atk',
        carrierIdx: shooterIdx,
        carrierName: shooterName,
        caption: params.finalHeadline || `惜しい！わずかに枠を外れた。`,
      })
    );
  }
  void shotFromX;
  void shotFromY;
}

/** 試合の見どころシーンから22選手キーフレーム付きハイライトクリップを生成 */
export function buildHighlightClip(params: BuildHighlightParams): HighlightClip {
  const {
    id,
    minute,
    minuteText,
    isHome,
    pattern,
    outcome,
    hTac,
    aTac,
    hMent,
    aMent,
    hXI,
    aXI,
    builderIdx,
    assisterIdx,
    shooterIdx,
    defIdx,
    wingSign,
    nowMs,
    finalHeadline,
    banner,
  } = params;

  const atkTac = isHome ? hTac : aTac;
  const defTac = isHome ? aTac : hTac;
  const atkMent = isHome ? hMent : aMent;
  const defMent = isHome ? aMent : hMent;
  const atkXI = isHome ? hXI : aXI;
  const defXI = isHome ? aXI : hXI;

  const builder = atkXI[builderIdx] || atkXI[1];
  const assister = atkXI[assisterIdx] || atkXI[2];
  const shooter = atkXI[shooterIdx] || atkXI[9];
  const defender = defXI[defIdx] || defXI[2];
  const gk = defXI[0];

  const runner2Idx = findOtherIdx(atkXI, ['WG', 'CF', 'OMF', 'SM', 'WB'], [builderIdx, assisterIdx, shooterIdx]);
  const overlapIdx = findOtherIdx(atkXI, ['SB', 'WB', 'CMF'], [builderIdx, assisterIdx, shooterIdx, runner2Idx]);
  const coverDefIdx = findOtherIdx(defXI, ['CB', 'SB', 'DMF'], [defIdx]);

  const frames: HighlightFrame[] = [];
  const sideY = wingSign < 0 ? 13 : 87;
  const farY = wingSign < 0 ? 64 : 36;
  const nearY = wingSign < 0 ? 41 : 59;

  if (pattern === 'wing_cross') {
    // サイドドリブル突破 → 味方がPAへ猛ダッシュ → クロス → フィニッシュ
    const f0 = makeBasePositions(atkTac, defTac, atkMent, defMent, 52, 50, 2, -2);
    f0.atk[builderIdx] = [50, 48];
    f0.atk[assisterIdx] = [62, sideY + (wingSign < 0 ? 6 : -6)];
    f0.atk[shooterIdx] = [66, 50];
    f0.atk[runner2Idx] = [64, farY];
    f0.def[defIdx] = [70, sideY + (wingSign < 0 ? 8 : -8)];
    f0.def[coverDefIdx] = [76, 50];
    frames.push(toRealFrame(isHome, 0.0, 50, 48, f0.atk, f0.def, {
      kind: 'pass', carrierSide: 'atk', carrierIdx: builderIdx, carrierName: builder.name,
      caption: `${builder.name}がサイドへ大きく展開！`,
    }));

    const f1 = makeBasePositions(atkTac, defTac, atkMent, defMent, 66, sideY, 6, 3);
    f1.atk[assisterIdx] = [66, sideY];
    f1.atk[shooterIdx] = [73, nearY];
    f1.atk[runner2Idx] = [72, farY];
    f1.atk[overlapIdx] = [60, sideY + (wingSign < 0 ? -3 : 3)];
    f1.def[defIdx] = [71, sideY + (wingSign < 0 ? 3 : -3)]; // 寄せに行く！
    f1.def[coverDefIdx] = [80, nearY + 3];
    frames.push(toRealFrame(isHome, 0.19, 66, sideY, f1.atk, f1.def, {
      kind: 'dribble', carrierSide: 'atk', carrierIdx: assisterIdx, carrierName: assister.name,
      caption: `${assister.name}がサイドで受けて${defender.name}と1対1！`,
    }));

    // ドリブル切り返し＆縦突破（相手SBを置き去り！）
    const f2 = makeBasePositions(atkTac, defTac, atkMent, defMent, 79, sideY, 10, 7);
    f2.atk[assisterIdx] = [78, sideY + (wingSign < 0 ? 4 : -4)];
    f2.atk[shooterIdx] = [82, nearY - wingSign * 3]; // ニアへ斜めラン
    f2.atk[runner2Idx] = [83, farY]; // ファーへ飛び込み
    f2.atk[overlapIdx] = [72, sideY];
    f2.def[defIdx] = [74, sideY + (wingSign < 0 ? 7 : -7)]; // かわされて後ろに！
    f2.def[coverDefIdx] = [84, nearY];
    frames.push(toRealFrame(isHome, 0.37, 78, sideY + (wingSign < 0 ? 4 : -4), f2.atk, f2.def, {
      kind: 'dribble', carrierSide: 'atk', carrierIdx: assisterIdx, carrierName: assister.name,
      caption: `${assister.name}がスピードに乗ったドリブルで${defender.name}をかわす！`,
    }));

    // ゴールライン際までえぐってクロス！
    const f3 = makeBasePositions(atkTac, defTac, atkMent, defMent, 90, sideY, 12, 10);
    f3.atk[assisterIdx] = [90, sideY + (wingSign < 0 ? 2 : -2)];
    f3.atk[shooterIdx] = [88, nearY];
    f3.atk[runner2Idx] = [89, farY];
    f3.def[defIdx] = [84, sideY + (wingSign < 0 ? 6 : -6)];
    f3.def[coverDefIdx] = [89, nearY + 3];
    frames.push(toRealFrame(isHome, 0.54, 90, sideY + (wingSign < 0 ? 2 : -2), f3.atk, f3.def, {
      kind: 'cross', carrierSide: 'atk', carrierIdx: assisterIdx, carrierName: assister.name,
      caption: `ゴールライン際から${assister.name}がピンポイントクロス！`,
    }));

    // クロス着弾＆ヘディング
    const f4 = makeBasePositions(atkTac, defTac, atkMent, defMent, 90, nearY, 13, 11);
    f4.atk[assisterIdx] = [91, sideY + (wingSign < 0 ? 3 : -3)];
    f4.atk[shooterIdx] = [90, nearY];
    f4.atk[runner2Idx] = [91, farY - wingSign * 4];
    f4.def[coverDefIdx] = [91, nearY + 4];
    frames.push(toRealFrame(isHome, 0.72, 90, nearY, f4.atk, f4.def, {
      loft: 15, kind: 'cross', carrierSide: 'atk', carrierIdx: shooterIdx, carrierName: shooter.name,
      caption: `${shooter.name}がDFの前へ飛び込んで頭で合わせた!!`,
    }));

    appendShotFinishFrames(frames, params, 90, nearY, f4.atk, f4.def, shooter.name, gk.name, defender.name, 5);
  } else if (pattern === 'counter') {
    // 自陣奪取 → 一斉スプリント → ロングスルーパス → 独走ドリブル → 1対1
    const f0 = makeBasePositions(atkTac, defTac, atkMent, defMent, 26, 52, -14, -14);
    f0.atk[builderIdx] = [28, 52];
    f0.atk[assisterIdx] = [42, 46];
    f0.atk[shooterIdx] = [50, 56];
    f0.atk[runner2Idx] = [48, 26];
    f0.def[defIdx] = [54, 52];
    f0.def[coverDefIdx] = [56, 36];
    frames.push(toRealFrame(isHome, 0.0, 28, 52, f0.atk, f0.def, {
      kind: 'pass', carrierSide: 'atk', carrierIdx: builderIdx, carrierName: builder.name,
      caption: `${builder.name}が自陣でボール奪取！一気にカウンター発動！`,
    }));

    const f1 = makeBasePositions(atkTac, defTac, atkMent, defMent, 48, 46, -4, -6);
    f1.atk[assisterIdx] = [48, 46];
    f1.atk[shooterIdx] = [62, 54]; // 裏へスプリント開始！
    f1.atk[runner2Idx] = [63, 24];
    f1.def[defIdx] = [60, 50];
    f1.def[coverDefIdx] = [64, 38];
    frames.push(toRealFrame(isHome, 0.2, 48, 46, f1.atk, f1.def, {
      kind: 'through', carrierSide: 'atk', carrierIdx: assisterIdx, carrierName: assister.name,
      caption: `${assister.name}が前線へ顔を上げ、${shooter.name}が裏へ飛び出す！`,
    }));

    const f2 = makeBasePositions(atkTac, defTac, atkMent, defMent, 71, 52, 4, 2);
    f2.atk[shooterIdx] = [71, 52];
    f2.atk[runner2Idx] = [74, 28];
    f2.def[defIdx] = [68, 54]; // 追走！
    f2.def[coverDefIdx] = [75, 42];
    frames.push(toRealFrame(isHome, 0.42, 71, 52, f2.atk, f2.def, {
      loft: 10, kind: 'through', carrierSide: 'atk', carrierIdx: shooterIdx, carrierName: shooter.name,
      caption: `見事なスルーパスが通った！${shooter.name}が独走ドリブル！`,
    }));

    // 高速ドリブルでPAへ侵入、GKが飛び出す
    const f3 = makeBasePositions(atkTac, defTac, atkMent, defMent, 87, 48, 10, 8);
    f3.atk[shooterIdx] = [87, 48];
    f3.atk[runner2Idx] = [85, 32];
    f3.def[defIdx] = [81, 53];
    f3.def[coverDefIdx] = [83, 43];
    f3.def[0] = [92.5, 49]; // GKが角度を詰める
    frames.push(toRealFrame(isHome, 0.68, 87, 48, f3.atk, f3.def, {
      kind: 'dribble', carrierSide: 'atk', carrierIdx: shooterIdx, carrierName: shooter.name,
      caption: `${shooter.name}がDFを振り切りGK ${gk.name}と1対1!!`,
    }));

    appendShotFinishFrames(frames, params, 87, 48, f3.atk, f3.def, shooter.name, gk.name, defender.name, 4);
  } else if (pattern === 'corner') {
    // CKセットプレー：PA外から一斉に走り込み→カーブクロス→ヘディング
    const cY = wingSign < 0 ? 5 : 95;
    const f0 = makeBasePositions(atkTac, defTac, atkMent, defMent, 95, cY, 12, 12);
    f0.atk[assisterIdx] = [97.5, cY];
    f0.atk[shooterIdx] = [82, 52];
    f0.atk[runner2Idx] = [82, 39];
    f0.atk[builderIdx] = [81, 63];
    f0.def[defIdx] = [88, 50];
    f0.def[coverDefIdx] = [89, 41];
    f0.def[0] = [96, 50];
    frames.push(toRealFrame(isHome, 0.0, 97.5, cY, f0.atk, f0.def, {
      kind: 'cross', carrierSide: 'atk', carrierIdx: assisterIdx, carrierName: assister.name,
      caption: `コーナーキック！キッカー${assister.name}がゴール前を見渡す。`,
    }));

    const f1 = makeBasePositions(atkTac, defTac, atkMent, defMent, 94, cY < 50 ? 22 : 78, 13, 12);
    f1.atk[assisterIdx] = [97, cY];
    f1.atk[shooterIdx] = [87, 49]; // 助走して走り込み！
    f1.atk[runner2Idx] = [89, 40];
    f1.atk[builderIdx] = [88, 60];
    f1.def[defIdx] = [90, 51];
    f1.def[coverDefIdx] = [90, 42];
    frames.push(toRealFrame(isHome, 0.34, 94, cY < 50 ? 26 : 74, f1.atk, f1.def, {
      loft: 11, kind: 'cross', carrierSide: 'atk', carrierIdx: assisterIdx, carrierName: assister.name,
      caption: `${assister.name}が鋭いボールを供給！ゴール前へ一斉に飛び込む！`,
    }));

    const f2 = makeBasePositions(atkTac, defTac, atkMent, defMent, 91, 48, 14, 13);
    f2.atk[assisterIdx] = [95, cY < 50 ? 12 : 88];
    f2.atk[shooterIdx] = [91, 48];
    f2.atk[runner2Idx] = [92, 41];
    f2.def[defIdx] = [91.5, 51];
    frames.push(toRealFrame(isHome, 0.66, 91, 48, f2.atk, f2.def, {
      loft: 17, kind: 'cross', carrierSide: 'atk', carrierIdx: shooterIdx, carrierName: shooter.name,
      caption: `${shooter.name}が高い打点で競り勝った!!`,
    }));

    appendShotFinishFrames(frames, params, 91, 48, f2.atk, f2.def, shooter.name, gk.name, defender.name, 6);
  } else if (pattern === 'fk') {
    // 直接FK：壁越しカーブ弾
    const fkX = 75;
    const fkY = wingSign < 0 ? 38 : 62;
    const f0 = makeBasePositions(atkTac, defTac, atkMent, defMent, fkX, fkY, 10, 10);
    f0.atk[shooterIdx] = [fkX - 3, fkY];
    f0.def[defIdx] = [fkX + 9, fkY + (wingSign < 0 ? 3 : -3)];
    f0.def[coverDefIdx] = [fkX + 9, fkY + (wingSign < 0 ? 6 : -6)];
    f0.def[0] = [96, wingSign < 0 ? 54 : 46];
    frames.push(toRealFrame(isHome, 0.0, fkX, fkY, f0.atk, f0.def, {
      kind: 'shot', carrierSide: 'atk', carrierIdx: shooterIdx, carrierName: shooter.name,
      caption: `絶好の位置で直接フリーキック！キッカーは${shooter.name}！`,
    }));

    const f1 = makeBasePositions(atkTac, defTac, atkMent, defMent, fkX, fkY, 11, 10);
    f1.atk[shooterIdx] = [fkX, fkY];
    f1.atk[runner2Idx] = [87, 45];
    f1.def[defIdx] = [fkX + 9, fkY + (wingSign < 0 ? 3 : -3)];
    f1.def[coverDefIdx] = [fkX + 9, fkY + (wingSign < 0 ? 6 : -6)];
    frames.push(toRealFrame(isHome, 0.38, fkX, fkY, f1.atk, f1.def, {
      kind: 'shot', carrierSide: 'atk', carrierIdx: shooterIdx, carrierName: shooter.name,
      caption: `${shooter.name}が助走から右足を振り抜いた——!!`,
    }));

    const f2 = makeBasePositions(atkTac, defTac, atkMent, defMent, 88, 48, 12, 11);
    f2.atk[shooterIdx] = [fkX + 2, fkY];
    f2.atk[runner2Idx] = [91, 46];
    frames.push(toRealFrame(isHome, 0.68, 88, (fkY + params.targetGoalY) / 2, f2.atk, f2.def, {
      loft: 14, kind: 'shot', carrierSide: 'atk', carrierIdx: shooterIdx, carrierName: shooter.name,
      caption: `壁を越えて鋭く落ちる軌道!!`,
    }));

    appendShotFinishFrames(frames, params, fkX, fkY, f2.atk, f2.def, shooter.name, gk.name, defender.name, 9);
  } else if (pattern === 'longshot') {
    // エリア手前へ横パス → ドリブルで横スライドしてコース作り → ミドル弾
    const f0 = makeBasePositions(atkTac, defTac, atkMent, defMent, 65, 30, 5, 4);
    f0.atk[assisterIdx] = [66, 28];
    f0.atk[shooterIdx] = [68, 52];
    f0.def[defIdx] = [76, 48];
    frames.push(toRealFrame(isHome, 0.0, 66, 28, f0.atk, f0.def, {
      kind: 'pass', carrierSide: 'atk', carrierIdx: assisterIdx, carrierName: assister.name,
      caption: `${assister.name}が中央の${shooter.name}へ横パスを送る！`,
    }));

    const f1 = makeBasePositions(atkTac, defTac, atkMent, defMent, 71, 52, 7, 6);
    f1.atk[shooterIdx] = [71, 52];
    f1.atk[runner2Idx] = [85, 38]; // おとりラン
    f1.def[defIdx] = [77, 51];
    frames.push(toRealFrame(isHome, 0.28, 71, 52, f1.atk, f1.def, {
      kind: 'dribble', carrierSide: 'atk', carrierIdx: shooterIdx, carrierName: shooter.name,
      caption: `${shooter.name}がトラップから横へ持ち出しシュートコースを作る！`,
    }));

    const f2 = makeBasePositions(atkTac, defTac, atkMent, defMent, 75, 44, 8, 7);
    f2.atk[shooterIdx] = [75, 44]; // 横ドリブルで相手DFを外した！
    f2.atk[runner2Idx] = [88, 35];
    f2.def[defIdx] = [78, 51]; // ブロック間に合わず
    frames.push(toRealFrame(isHome, 0.6, 75, 44, f2.atk, f2.def, {
      kind: 'dribble', carrierSide: 'atk', carrierIdx: shooterIdx, carrierName: shooter.name,
      caption: `コースが空いた！${shooter.name}がエリア外から豪快に振り抜く!!`,
    }));

    appendShotFinishFrames(frames, params, 75, 44, f2.atk, f2.def, shooter.name, gk.name, defender.name, 10);
  } else if (pattern === 'dribble_duel') {
    // 華麗なドリブル突破 vs 決死のタックル（シュート未満の見どころシーン！）
    const dY = wingSign < 0 ? 22 : 78;
    const f0 = makeBasePositions(atkTac, defTac, atkMent, defMent, 52, dY, 3, 0);
    f0.atk[builderIdx] = [48, 50];
    f0.atk[assisterIdx] = [56, dY];
    f0.def[defIdx] = [66, dY];
    f0.def[coverDefIdx] = [74, dY + (wingSign < 0 ? 12 : -12)];
    frames.push(toRealFrame(isHome, 0.0, 48, 50, f0.atk, f0.def, {
      kind: 'pass', carrierSide: 'atk', carrierIdx: builderIdx, carrierName: builder.name,
      caption: `${builder.name}から前向きの${assister.name}へ縦パス！`,
    }));

    const f1 = makeBasePositions(atkTac, defTac, atkMent, defMent, 62, dY, 5, 2);
    f1.atk[assisterIdx] = [62, dY];
    f1.atk[shooterIdx] = [75, 48];
    f1.def[defIdx] = [67, dY + (wingSign < 0 ? 2 : -2)];
    f1.def[coverDefIdx] = [76, dY + (wingSign < 0 ? 10 : -10)];
    frames.push(toRealFrame(isHome, 0.28, 62, dY, f1.atk, f1.def, {
      kind: 'dribble', carrierSide: 'atk', carrierIdx: assisterIdx, carrierName: assister.name,
      caption: `${assister.name}が加速ドリブルで仕掛け、1人目を揺さぶる！`,
    }));

    const f2 = makeBasePositions(atkTac, defTac, atkMent, defMent, 74, dY + (wingSign < 0 ? 7 : -7), 8, 5);
    f2.atk[assisterIdx] = [74, dY + (wingSign < 0 ? 7 : -7)];
    f2.atk[shooterIdx] = [84, 46];
    f2.def[defIdx] = [70, dY]; // 1人目かわされた！
    f2.def[coverDefIdx] = [78, dY + (wingSign < 0 ? 8 : -8)]; // カバーが猛ダッシュで寄せる！
    frames.push(toRealFrame(isHome, 0.62, 74, dY + (wingSign < 0 ? 7 : -7), f2.atk, f2.def, {
      kind: 'dribble', carrierSide: 'atk', carrierIdx: assisterIdx, carrierName: assister.name,
      caption: `鋭いカットインで1人目をかわした！カバーDFが詰める！`,
    }));

    if (outcome === 'tackle') {
      const f3 = makeBasePositions(atkTac, defTac, atkMent, defMent, 77, dY + (wingSign < 0 ? 9 : -9), 7, 5);
      f3.atk[assisterIdx] = [78, dY + (wingSign < 0 ? 9 : -9)];
      f3.def[coverDefIdx] = [76, dY + (wingSign < 0 ? 9 : -9)];
      frames.push(toRealFrame(isHome, 1.0, 74, dY + (wingSign < 0 ? 11 : -11), f3.atk, f3.def, {
        kind: 'tackle', carrierSide: 'def', carrierIdx: coverDefIdx, carrierName: defXI[coverDefIdx]?.name || defender.name,
        caption: finalHeadline || `見事なスライディングタックル！ギリギリで突破を阻止！`,
      }));
    } else {
      const f3 = makeBasePositions(atkTac, defTac, atkMent, defMent, 84, dY + (wingSign < 0 ? 10 : -10), 10, 7);
      f3.atk[assisterIdx] = [84, dY + (wingSign < 0 ? 10 : -10)];
      f3.def[coverDefIdx] = [81, dY + (wingSign < 0 ? 8 : -8)];
      frames.push(toRealFrame(isHome, 1.0, 84, dY + (wingSign < 0 ? 10 : -10), f3.atk, f3.def, {
        kind: 'dribble', carrierSide: 'atk', carrierIdx: assisterIdx, carrierName: assister.name,
        caption: finalHeadline || `${assister.name}が相手陣内深くまで持ち込み押し込む！`,
      }));
    }
  } else {
    // center_combo: クサビ → ドリブルで1枚剥がし → ダイアゴナルランへスルーパス → フィニッシュ
    const f0 = makeBasePositions(atkTac, defTac, atkMent, defMent, 58, 52, 4, 2);
    f0.atk[builderIdx] = [56, 54];
    f0.atk[assisterIdx] = [68, 46];
    f0.atk[shooterIdx] = [74, 56];
    f0.def[defIdx] = [74, 48];
    f0.def[coverDefIdx] = [80, 54];
    frames.push(toRealFrame(isHome, 0.0, 56, 54, f0.atk, f0.def, {
      kind: 'pass', carrierSide: 'atk', carrierIdx: builderIdx, carrierName: builder.name,
      caption: `${builder.name}がバイタルエリアの${assister.name}へ鋭い縦パス！`,
    }));

    const f1 = makeBasePositions(atkTac, defTac, atkMent, defMent, 70, 46, 7, 5);
    f1.atk[assisterIdx] = [69, 46];
    f1.atk[shooterIdx] = [78, 58];
    f1.def[defIdx] = [73, 47];
    f1.def[coverDefIdx] = [82, 54];
    frames.push(toRealFrame(isHome, 0.22, 69, 46, f1.atk, f1.def, {
      kind: 'dribble', carrierSide: 'atk', carrierIdx: assisterIdx, carrierName: assister.name,
      caption: `${assister.name}が巧みなターンからドリブルで前へ運ぶ！`,
    }));

    // ドリブルで1枚剥がしつつ、CFが斜め裏抜け（ダイアゴナルラン）
    const f2 = makeBasePositions(atkTac, defTac, atkMent, defMent, 77, 43, 10, 7);
    f2.atk[assisterIdx] = [76, 43];
    f2.atk[shooterIdx] = [85, 51]; // CBの間へ斜めに抜け出す！
    f2.atk[runner2Idx] = [84, 28];
    f2.def[defIdx] = [74, 48]; // 置き去り
    f2.def[coverDefIdx] = [84, 55];
    frames.push(toRealFrame(isHome, 0.46, 76, 43, f2.atk, f2.def, {
      kind: 'through', carrierSide: 'atk', carrierIdx: assisterIdx, carrierName: assister.name,
      caption: `${shooter.name}がDFラインの背後へ斜めに抜け出す！`,
    }));

    const f3 = makeBasePositions(atkTac, defTac, atkMent, defMent, 89, 48, 12, 9);
    f3.atk[assisterIdx] = [78, 44];
    f3.atk[shooterIdx] = [89, 48];
    f3.def[coverDefIdx] = [87, 53];
    f3.def[0] = [94, 49];
    frames.push(toRealFrame(isHome, 0.68, 89, 48, f3.atk, f3.def, {
      kind: 'through', carrierSide: 'atk', carrierIdx: shooterIdx, carrierName: shooter.name,
      caption: `完璧なスルーパス！${shooter.name}がダイレクトで狙う!!`,
    }));

    appendShotFinishFrames(frames, params, 89, 48, f3.atk, f3.def, shooter.name, gk.name, defender.name, 4);
  }

  const baseDuration =
    outcome === 'goal'
      ? 4300
      : outcome === 'save' || outcome === 'woodwork'
      ? 3800
      : pattern === 'dribble_duel'
      ? 3100
      : 3400;

  return {
    id,
    minute,
    minuteText,
    tag: PATTERN_TAGS[pattern],
    outcome,
    side: isHome ? 'home' : 'away',
    durationMs: baseDuration,
    startedAtMs: nowMs,
    frames,
    finalHeadline,
    banner: banner ?? null,
  };
}
