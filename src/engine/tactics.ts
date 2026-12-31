// 現メンバーの適性と能力から最適フォーメーション・戦術を診断する純粋ロジック
import { FORMATIONS } from './constants';
import { autoPickLineup, getAptitudeMultiplier } from './generator';
import type { FormationName, Player, Tactics } from './types';

export interface FormationCandidate {
  formation: FormationName;
  effAvg: number;
  naturalCount: number;
  poorCount: number;
  score: number;
}

export interface TacticsRecommendation {
  preset: Omit<Tactics, 'lineupIds' | 'benchIds'>;
  bestFormation: FormationCandidate;
  topFormations: FormationCandidate[];
  reasons: string[];
}

const ALL_FORMATIONS: FormationName[] = ['4-3-3', '4-2-3-1', '4-4-2', '3-5-2', '5-3-2'];

export const ATTACK_LABELS: Record<Tactics['attack'], string> = {
  possession: 'ポゼッション',
  balanced: 'バランス',
  short_counter: 'ショートカウンター',
  long_counter: 'ロングカウンター',
};

export const ROUTE_LABELS: Record<Tactics['route'], string> = {
  balanced: 'バランス',
  center: '中央突破',
  wings: '両サイド',
};

export const LINE_LABELS: Record<Tactics['line'], string> = {
  high: 'ハイライン',
  mid: '標準',
  low: 'ローブロック',
};

export const PRESS_LABELS: Record<Tactics['press'], string> = {
  high: 'ハイプレス',
  mid: '標準',
  low: 'リトリート',
};

export const BUILD_LABELS: Record<Tactics['build'], string> = {
  short: 'ショートパス繋ぎ',
  direct: 'ロングボール主体',
};

function avgOf(players: Player[], fn: (p: Player) => number, fallback = 65): number {
  if (players.length === 0) return fallback;
  return players.reduce((s, p) => s + fn(p), 0) / players.length;
}

/** 現有スカッド（レンタル放出除く）を分析しておすすめフォーメーション＆戦術を返す */
export function recommendFormationAndTactics(squad: Player[]): TacticsRecommendation {
  const active = squad.filter((p) => !p.isLoanedOut);

  const candidates: FormationCandidate[] = ALL_FORMATIONS.map((formation) => {
    const slots = FORMATIONS[formation];
    const { lineupIds } = autoPickLineup(active, formation);
    const byId = new Map(active.map((p) => [p.id, p]));
    let sum = 0;
    let cnt = 0;
    let naturalCount = 0;
    let poorCount = 0;
    lineupIds.forEach((id, i) => {
      const p = byId.get(id);
      if (!p) return;
      const apt = getAptitudeMultiplier(p, slots[i]);
      sum += p.ovr * apt;
      cnt++;
      if (apt >= 0.99) naturalCount++;
      else if (apt < 0.9) poorCount++;
    });
    const effAvg = cnt ? Math.round((sum / cnt) * 10) / 10 : 0;
    const score = Math.round((effAvg + naturalCount * 0.15 - poorCount * 0.45) * 100) / 100;
    return { formation, effAvg, naturalCount, poorCount, score };
  });

  candidates.sort((a, b) => b.score - a.score || b.effAvg - a.effAvg);
  const best = candidates[0];
  const slots = FORMATIONS[best.formation];
  const { lineupIds } = autoPickLineup(active, best.formation);
  const byId = new Map(active.map((p) => [p.id, p]));
  const xi = lineupIds.map((id, i) => ({ p: byId.get(id)!, slot: slots[i] })).filter((x) => Boolean(x.p));

  const field = xi.filter((x) => x.slot !== 'GK').map((x) => x.p);
  const gks = xi.filter((x) => x.slot === 'GK').map((x) => x.p);
  const defs = xi.filter((x) => x.slot === 'CB' || x.slot === 'SB' || x.slot === 'WB').map((x) => x.p);
  const mids = xi.filter((x) => x.slot === 'DMF' || x.slot === 'CMF' || x.slot === 'SM' || x.slot === 'OMF').map((x) => x.p);
  const atks = xi.filter((x) => x.slot === 'CF' || x.slot === 'WG' || x.slot === 'OMF' || x.slot === 'SM').map((x) => x.p);
  const widePlayers = xi.filter((x) => x.slot === 'WG' || x.slot === 'SM' || x.slot === 'SB' || x.slot === 'WB').map((x) => x.p);
  const centerPlayers = xi.filter((x) => x.slot === 'CF' || x.slot === 'OMF' || x.slot === 'CMF').map((x) => x.p);
  const buildGroup = xi.filter((x) => x.slot === 'CB' || x.slot === 'SB' || x.slot === 'WB' || x.slot === 'DMF').map((x) => x.p);
  const defDmf = xi.filter((x) => x.slot === 'CB' || x.slot === 'SB' || x.slot === 'WB' || x.slot === 'DMF').map((x) => x.p);

  const passTech = avgOf([...mids, ...defs], (p) => (p.attributes.shortPass + p.attributes.vision + p.attributes.composure) / 3);
  const paceAtk = avgOf(atks, (p) => (p.attributes.speed + p.attributes.agility + p.attributes.positioning) / 3);
  const defSolid = avgOf(defDmf, (p) => (p.attributes.tackling + p.attributes.interception + p.attributes.aerial) / 3);
  const pressBase = avgOf(field, (p) => (p.attributes.stamina + p.attributes.interception) / 2);

  // 攻撃スタイル判定
  let attack: Tactics['attack'] = 'balanced';
  if (passTech >= paceAtk + 2.0 && passTech >= defSolid + 1.0 && passTech >= 66) {
    attack = 'possession';
  } else if (paceAtk >= passTech + 1.5 && pressBase >= 65) {
    attack = 'short_counter';
  } else if (defSolid >= passTech + 1.5 && paceAtk >= 65) {
    attack = 'long_counter';
  }

  // 攻撃ルート判定
  const wideScore = avgOf(widePlayers, (p) => (p.attributes.speed + p.attributes.crossing + p.attributes.dribbling) / 3);
  const centerScore = avgOf(centerPlayers, (p) => (p.attributes.shortPass + p.attributes.vision + p.attributes.finishing) / 3);
  let route: Tactics['route'] = 'balanced';
  if (widePlayers.length >= 2 && wideScore >= centerScore + 1.8) route = 'wings';
  else if (centerScore >= wideScore + 1.8) route = 'center';

  // 守備ライン判定
  const defSpeed = avgOf(defs, (p) => (p.attributes.speed + p.attributes.agility) / 2);
  let line: Tactics['line'] = 'mid';
  if (defSpeed >= 70 && (attack === 'possession' || attack === 'short_counter')) line = 'high';
  else if (defSpeed < 64 || attack === 'long_counter') line = 'low';

  // プレス強度判定
  const fldStam = avgOf(field, (p) => p.attributes.stamina);
  const fldDef = avgOf(field, (p) => (p.attributes.tackling + p.attributes.interception) / 2);
  let press: Tactics['press'] = 'mid';
  if (fldStam >= 71 && fldDef >= 62 && line !== 'low') press = 'high';
  else if (fldStam < 64 || line === 'low') press = 'low';

  // ビルドアップ判定
  const buildScore = avgOf(buildGroup, (p) => (p.attributes.shortPass + p.attributes.composure) / 2);
  const gkKick = gks.length ? avgOf(gks, (p) => p.attributes.gkKicking) : 65;
  const build: Tactics['build'] =
    attack === 'possession' || (buildScore >= 67 && buildScore >= gkKick - 4) ? 'short' : 'direct';

  const atkReason =
    attack === 'possession'
      ? '中盤から後方のパス精度と視野が優れており、ボールを握って崩す形が合う'
      : attack === 'short_counter'
      ? '前線の機動力と全体の守備連動性が高く、奪って素早く仕掛ける展開が強力'
      : attack === 'long_counter'
      ? '守備陣の対人強度と前線の抜け出しが噛み合い、手数をかけない鋭い反撃が武器になる'
      : '攻守の能力バランスが良く、相手に応じて柔軟に主導権を握れる';
  const routeReason =
    route === 'wings'
      ? '両サイドの突破力とクロス精度を活かす狙い'
      : route === 'center'
      ? '中央のコンビネーションと決定力を軸にする狙い'
      : '中央とサイドを織り交ぜて揺さぶる狙い';
  const defReason =
    line === 'high'
      ? 'DF陣のスピードと運動量を活かし、高い位置から相手を押し込める'
      : line === 'low'
      ? 'DFラインの背後ケアを重視し、コンパクトなブロックで堅く守れる'
      : '攻守のバランスを保ちつつ、無理なくラインコントロールできる';
  const buildReason =
    build === 'short' ? '後方からショートパスで丁寧に繋ぐ展開向き' : '中盤を省略して前線へロングボールを送る展開向き';

  const reasons: string[] = [
    `陣形 ${best.formation}：現メンバーの本職適性が最も高く、戦力を無理なく引き出せる布陣${best.poorCount > 0 ? '（一部は柔軟に配置）' : ''}`,
    `攻撃「${ATTACK_LABELS[attack]}」×「${ROUTE_LABELS[route]}」：${atkReason}（${routeReason}）`,
    `守備「${LINE_LABELS[line]}・${PRESS_LABELS[press]}」×「${BUILD_LABELS[build]}」：${defReason}（${buildReason}）`,
  ];

  return {
    preset: { formation: best.formation, attack, route, line, press, build },
    bestFormation: best,
    topFormations: candidates.slice(0, 3),
    reasons,
  };
}
