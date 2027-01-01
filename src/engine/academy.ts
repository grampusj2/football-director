// 常設U-18アカデミー（発掘・霧・毎節成長＆U-18公式戦・トップ昇格・卒業）エンジン
import {
  ACADEMY_FOCUS_LABELS,
  ATTR_KEYS,
  INDIVIDUAL_FOCUS_LIST,
  POSITION_OVR_WEIGHTS,
  REGION_CONFIG,
  SCOUT_STYLE_LABELS,
} from './constants';
import { calcOVR, clamp, generatePlayer, nextId, pick, randGauss } from './generator';
import { countPlusSkills, rollGeneratedSkills } from './skills';
import type {
  AcademyFocusType,
  AcademyProspect,
  AcademyScoutMission,
  AttributeKey,
  Club,
  NewsItem,
  Player,
  Region,
  ScoutSearchStyle,
} from './types';

export const MAX_ACADEMY_PLAYERS = 12;
export const MAX_ACADEMY_MISSIONS = 3;

/** 15〜17歳のアカデミー原石を1名生成し、スカウト霧付きレポートを作る */
export function generateAcademyProspect(opts: {
  clubId: string;
  region: Region;
  style: ScoutSearchStyle;
  youthLv: number;
  scoutLv: number;
  round: number;
}): AcademyProspect {
  const { clubId, region, style, youthLv, scoutLv, round } = opts;
  const styleCfg = SCOUT_STYLE_LABELS[style];
  const regCfg = REGION_CONFIG[region];
  const pos = pick(styleCfg.positions);

  // 施設Lv＋地域ボーナスでPA平均と天才率を底上げ
  const meanPA = 69 + youthLv * 3.0 + (regCfg.paBonus || 0);
  const geniusChance = [0.03, 0.03, 0.06, 0.09, 0.13, 0.18][clamp(youthLv, 1, 5)] + (regCfg.geniusBonus || 0);
  const age = pick([15, 16, 16, 17]);
  let pa = clamp(Math.round(randGauss(meanPA, 6.2)), 62, 95);
  const initGap = age === 15 ? 20 + Math.random() * 8 : age === 16 ? 16 + Math.random() * 7 : 12 + Math.random() * 6;
  const initOvr = clamp(Math.round(pa - initGap), 48, 68);

  const player = generatePlayer({
    clubId,
    number: 40 + Math.floor(Math.random() * 50),
    mainPosition: pos,
    targetOVR: initOvr,
    age,
    region,
    forcePA: pa,
    forceHomegrown: true, // 自クラブアカデミー経由なら全員ホームグロウン対象！
    isAcademy: true,
  });

  // スタイル特化ボーナス
  if (style === 'speedster') {
    player.attributes.speed = clamp(player.attributes.speed + 5, 40, 95);
    player.attributes.agility = clamp(player.attributes.agility + 4, 40, 95);
  } else if (style === 'technician') {
    player.attributes.dribbling = clamp(player.attributes.dribbling + 5, 40, 95);
    player.attributes.vision = clamp(player.attributes.vision + 4, 40, 95);
  } else if (style === 'physical_beast') {
    player.attributes.strength = clamp(player.attributes.strength + 5, 40, 95);
    player.attributes.aerial = clamp(player.attributes.aerial + 5, 40, 95);
  } else if (style === 'defender') {
    player.attributes.tackling = clamp(player.attributes.tackling + 4, 40, 95);
    player.attributes.interception = clamp(player.attributes.interception + 4, 40, 95);
  }
  player.ovr = calcOVR(player.attributes, player.mainPosition);
  player.seasonStartAttributes = { ...player.attributes };

  if (Math.random() < geniusChance && player.potentialAbility >= 79) {
    player.growthType = 'genius';
    player.potentialAbility = clamp(player.potentialAbility + 4, 83, 95);
  }
  player.seasonStartPa = player.potentialAbility;

  // スタイル・天才型確定後にスキルを再抽選（ごく稀にレア(金)持ちの世代の宝が誕生）
  player.skills = rollGeneratedSkills({
    mainPosition: player.mainPosition,
    age: player.age,
    ovr: player.ovr,
    potentialAbility: player.potentialAbility,
    growthType: player.growthType,
    region: player.region,
    attributes: player.attributes,
    isAcademy: true,
  });

  player.isAcademy = true;
  player.scoutReveal = 1; // 入団時は段階1（育てながら段階3まで霧が晴れる）
  player.u18Apps = 0;
  player.u18Goals = 0;
  player.u18Assists = 0;
  player.u18RatingSum = 0;
  player.wageAnnualEurM = 0.08;

  // スカウト網Lvが高いほど推定誤差が狭い
  const ovrErr = Math.max(2, 7 - scoutLv);
  const paErr = Math.max(3, 10 - scoutLv * 1.4);
  const estOvrMin = clamp(Math.round(player.ovr - ovrErr * Math.random()), 44, 75);
  const estOvrMax = clamp(Math.round(estOvrMin + ovrErr * 1.6), estOvrMin + 2, 78);
  const estPaMin = clamp(Math.round(player.potentialAbility - paErr * Math.random()), 58, 92);
  const estPaMax = clamp(Math.round(estPaMin + paErr * 1.7), estPaMin + 3, 96);

  const hasGold = countPlusSkills(player.skills) > 0;
  const comment = hasGold
    ? '滅多にお目にかかれない特別な閃きを秘めた稀代の原石！将来の象徴になり得る逸材。'
    : player.potentialAbility >= 86
    ? '世代屈指の超逸材！欧州ビッグクラブも注目する才能の片鱗。'
    : player.potentialAbility >= 80
    ? '将来のD1主力候補。アカデミーでじっくり磨けば大化け必至。'
    : player.growthType === 'late'
    ? '今は粗削りだが、20代中盤に一気に開花しそうな晩成気質。'
    : player.professionalism >= 8
    ? '練習態度が極めて真面目で、着実な成長が見込める優等生。'
    : '特定の強みを持つ面白い原石。ポジション適性を試す価値あり。';

  return {
    id: nextId('ap'),
    player,
    estOvrMin,
    estOvrMax,
    estPaMin,
    estPaMax,
    scoutComment: comment,
    discoveredRound: round,
  };
}

/** 初期ゲーム開始時に自クラブのU-18アカデミー生（6名）を生成 */
export function createInitialAcademySquad(club: Club): Player[] {
  const styles: ScoutSearchStyle[] = ['speedster', 'technician', 'physical_beast', 'defender', 'goalkeeper', 'any'];
  const homeReg: Region = club.homeRegion ?? (club.leagueId === 'ENG' ? 'ENG' : 'WEU');
  const altReg: Region = homeReg === 'ENG' ? 'WEU' : 'SAM';
  return styles.map((style) => {
    const prosp = generateAcademyProspect({
      clubId: club.id,
      region: Math.random() < 0.72 ? homeReg : altReg,
      style,
      youthLv: club.facilities.youthLv,
      scoutLv: club.facilities.scoutLv,
      round: 1,
    });
    prosp.player.scoutReveal = 2; // 既存在籍生はほぼ素性が判明
    return prosp.player;
  });
}

/** 毎節のアカデミー進行（スカウト発掘・U-18公式戦仮想成績・U-18育成・霧解除） */
export function processWeeklyAcademy(opts: {
  club: Club;
  academyFocus: AcademyFocusType;
  academyPlayers: Player[];
  academyMissions: AcademyScoutMission[];
  academyProspects: AcademyProspect[];
  season: number;
  round: number;
  newsOut: NewsItem[];
}): {
  academyPlayers: Player[];
  academyMissions: AcademyScoutMission[];
  academyProspects: AcademyProspect[];
} {
  const { club, season, round, newsOut } = opts;
  const academyPlayers = structuredClone(opts.academyPlayers);
  const academyMissions = structuredClone(opts.academyMissions);
  const academyProspects = structuredClone(opts.academyProspects);

  // 1. スカウトミッション進行（2節で完了し、2名の原石レポートを持ち帰る）
  const remainingMissions: AcademyScoutMission[] = [];
  for (const m of academyMissions) {
    m.weeksLeft -= 1;
    if (m.weeksLeft <= 0) {
      const foundCount = club.facilities.youthLv >= 4 ? 3 : 2;
      for (let i = 0; i < foundCount; i++) {
        academyProspects.unshift(
          generateAcademyProspect({
            clubId: club.id,
            region: m.region,
            style: m.style,
            youthLv: club.facilities.youthLv,
            scoutLv: club.facilities.scoutLv,
            round,
          })
        );
      }
      newsOut.push({
        id: nextId('news'),
        season,
        round,
        category: 'academy',
        title: `アカデミースカウト報告（原石${foundCount}名発掘）`,
        detail: `${m.region}地域での調査が完了しました。アカデミー画面から入団審査を行えます。`,
      });
    } else {
      remainingMissions.push(m);
    }
  }

  // 候補リストは最新12件まで保持
  const trimmedProspects = academyProspects.slice(0, 12);

  // 2. 在籍U-18選手の週間成長＆U-18リーグ仮想試合＆霧解除（全体方針はバランス基礎に統一）
  const youthFacMul = [1.0, 1.0, 1.15, 1.32, 1.50, 1.70][clamp(club.facilities.youthLv, 1, 5)];
  const focusCfg = ACADEMY_FOCUS_LABELS.balanced;

  for (const p of academyPlayers) {
    // 霧解除（4〜5節ごとに段階UP、段階3でPA＆成長タイプ完全判明）
    if ((p.scoutReveal || 1) < 3 && Math.random() < 0.28) {
      p.scoutReveal = Math.min(3, (p.scoutReveal || 1) + 1);
    }

    // U-18リーグ公式戦（仮想パフォーマンス）
    const relStrength = (p.ovr - 58) * 0.08;
    const matchRating = clamp(Math.round((6.6 + relStrength + randGauss(0, 0.55)) * 10) / 10, 5.2, 9.6);
    p.u18Apps = (p.u18Apps || 0) + 1;
    p.u18RatingSum = (p.u18RatingSum || 0) + matchRating;

    const isFwd = p.mainPosition === 'CF' || p.mainPosition === 'WG' || p.mainPosition === 'OMF';
    const isMid = p.mainPosition === 'CMF' || p.mainPosition === 'SM' || p.mainPosition === 'WB';
    if (isFwd && Math.random() < 0.34 + Math.max(0, relStrength * 0.22)) p.u18Goals = (p.u18Goals || 0) + 1;
    else if (isMid && Math.random() < 0.14) p.u18Goals = (p.u18Goals || 0) + 1;
    if ((isFwd || isMid || p.mainPosition === 'SB') && Math.random() < 0.22) p.u18Assists = (p.u18Assists || 0) + 1;

    // U-18成長（15〜18歳は伸び盛り！施設Lv＋方針＋個別ロールが直結）
    const gap = p.potentialAbility - p.ovr;
    const paMul = gap >= 14 ? 1.35 : gap >= 7 ? 0.95 : gap >= 2 ? 0.50 : 0.12;
    const typeMul = p.growthType === 'genius' ? 1.65 : p.growthType === 'early' ? 1.45 : p.growthType === 'late' ? 0.85 : 1.15;
    const profMul = 0.82 + p.professionalism * 0.04;
    const ratingMul = matchRating >= 7.6 ? 1.3 : matchRating >= 6.8 ? 1.1 : 0.95;
    const totalPt = 28.0 * typeMul * paMul * youthFacMul * profMul * ratingMul;

    const weights = POSITION_OVR_WEIGHTS[p.mainPosition];
    const indKeys = INDIVIDUAL_FOCUS_LIST[p.trainingFocus]?.keys || [];
    for (const [k, w] of Object.entries(weights)) {
      const ak = k as AttributeKey;
      p.attributeExp[ak] += totalPt * 0.50 * (w || 0) * 3.5;
    }
    if (indKeys.length > 0) {
      for (const ak of indKeys) p.attributeExp[ak] += (totalPt * 0.30) / indKeys.length * 2.2;
    } else {
      for (const [k, w] of Object.entries(weights)) {
        const ak = k as AttributeKey;
        p.attributeExp[ak] += totalPt * 0.30 * (w || 0) * 3.5;
      }
    }
    for (const ak of focusCfg.keys) {
      if (ak.startsWith('gk') && p.mainPosition !== 'GK') continue;
      p.attributeExp[ak] += (totalPt * 0.20) / focusCfg.keys.length * 2.1;
    }

    for (const k of ATTR_KEYS) {
      while (p.attributeExp[k] >= 100) {
        p.attributeExp[k] -= 100;
        p.attributes[k] = Math.min(99, p.attributes[k] + 1);
      }
      p.attributeExp[k] = Math.round(p.attributeExp[k] * 10) / 10;
    }

    // U-18でのコンバート進行（トップより速い！）
    if (p.convertTarget && p.convertTarget !== p.mainPosition) {
      p.convertProgress += 14;
      if (p.convertProgress >= 100) {
        p.convertProgress -= 100;
        const cur = p.positionAptitude[p.convertTarget];
        p.positionAptitude[p.convertTarget] = !cur ? 'C' : cur === 'C' ? 'B' : cur === 'B' ? 'A' : 'S';
        if (p.positionAptitude[p.convertTarget] === 'S') p.convertTarget = undefined;
      }
    }

    p.ovr = calcOVR(p.attributes, p.mainPosition);
  }

  return {
    academyPlayers,
    academyMissions: remainingMissions,
    academyProspects: trimmedProspects,
  };
}

/** シーズン終了時のU-18加齢・19歳自動卒業処理 */
export function processSeasonEndAcademy(opts: {
  academyPlayers: Player[];
  season: number;
  newsOut: NewsItem[];
}): Player[] {
  const survivors: Player[] = [];
  for (const p of opts.academyPlayers) {
    const nextAge = p.age + 1;
    if (nextAge >= 19) {
      opts.newsOut.push({
        id: nextId('news'),
        season: opts.season + 1,
        round: 1,
        category: 'academy',
        title: `アカデミー卒業退団：${p.name}（19歳）`,
        detail: `18歳シーズンまでにトップ昇格しなかったため、アカデミーを卒業しました。`,
      });
      continue;
    }
    const clone = structuredClone(p);
    clone.age = nextAge;
    clone.u18Apps = 0;
    clone.u18Goals = 0;
    clone.u18Assists = 0;
    clone.u18RatingSum = 0;
    clone.seasonStartAttributes = { ...clone.attributes };
    clone.seasonStartPa = clone.potentialAbility;
    survivors.push(clone);
  }
  return survivors;
}
