// マスターデータ・定数定義（仕様書3冊に完全準拠）
import type {
  AttributeKey,
  ClubLogoConfig,
  Division,
  FormationName,
  GrowthType,
  IndividualFocusId,
  Position,
  Region,
  Tactics,
  TeamTrainingType,
} from './types';

export const ATTR_KEYS: AttributeKey[] = [
  'speed', 'agility', 'stamina', 'strength', 'aerial',
  'finishing', 'shotPower', 'shortPass', 'longPass', 'crossing', 'dribbling',
  'setPiece', 'tackling', 'interception', 'positioning', 'vision', 'composure',
  'gkSaving', 'gkHandling', 'gkKicking',
];

export const ATTR_LABELS: Record<AttributeKey, string> = {
  speed: 'スピード',
  agility: '加速・敏捷性',
  stamina: 'スタミナ',
  strength: 'フィジカル',
  aerial: '空中戦',
  finishing: '決定力',
  shotPower: 'ミドル・シュート力',
  shortPass: 'ショートパス',
  longPass: 'ロングパス',
  crossing: 'クロス',
  dribbling: 'ドリブル・技術',
  setPiece: 'プレースキック',
  tackling: 'タックル',
  interception: 'インターセプト',
  positioning: '攻撃ポジショニング',
  vision: '視野・創造性',
  composure: '冷静さ・メンタル',
  gkSaving: 'GKセービング',
  gkHandling: 'GK安定感',
  gkKicking: 'GKキック',
};

/** 加齢によるカテゴリ別衰え倍率 */
export const DECLINE_MULT: Record<AttributeKey, number> = {
  speed: 1.4,
  agility: 1.35,
  stamina: 1.35,
  strength: 1.25,
  aerial: 0.85,
  finishing: 0.4,
  shotPower: 0.45,
  shortPass: 0.35,
  longPass: 0.35,
  crossing: 0.4,
  dribbling: 0.45,
  setPiece: 0.05,
  tackling: 0.65,
  interception: 0.15,
  positioning: 0.0,
  vision: 0.0,
  composure: 0.0,
  gkSaving: 0.55,
  gkHandling: 0.3,
  gkKicking: 0.2,
};

/** ポジション別OVR算出重み（各合計 = 1.00） */
export const POSITION_OVR_WEIGHTS: Record<Position, Partial<Record<AttributeKey, number>>> = {
  CF:  { finishing: 0.22, positioning: 0.16, shotPower: 0.10, speed: 0.10, dribbling: 0.10, aerial: 0.08, strength: 0.08, composure: 0.08, shortPass: 0.05, agility: 0.03 },
  WG:  { speed: 0.16, agility: 0.14, dribbling: 0.18, crossing: 0.14, finishing: 0.10, positioning: 0.10, shortPass: 0.08, vision: 0.05, stamina: 0.05 },
  OMF: { vision: 0.18, shortPass: 0.16, dribbling: 0.16, positioning: 0.12, finishing: 0.10, composure: 0.10, agility: 0.08, shotPower: 0.05, longPass: 0.05 },
  SM:  { stamina: 0.14, speed: 0.14, crossing: 0.15, dribbling: 0.14, shortPass: 0.12, positioning: 0.09, agility: 0.08, interception: 0.07, tackling: 0.07 },
  CMF: { shortPass: 0.18, vision: 0.14, stamina: 0.14, dribbling: 0.10, longPass: 0.10, interception: 0.10, tackling: 0.08, composure: 0.08, positioning: 0.08 },
  DMF: { interception: 0.20, tackling: 0.18, shortPass: 0.15, stamina: 0.12, strength: 0.10, composure: 0.10, longPass: 0.08, vision: 0.07 },
  SB:  { speed: 0.14, stamina: 0.14, tackling: 0.16, interception: 0.14, crossing: 0.13, shortPass: 0.10, agility: 0.08, dribbling: 0.06, strength: 0.05 },
  WB:  { stamina: 0.16, speed: 0.15, crossing: 0.16, dribbling: 0.12, tackling: 0.12, interception: 0.11, shortPass: 0.10, agility: 0.08 },
  CB:  { tackling: 0.22, interception: 0.22, aerial: 0.18, strength: 0.15, composure: 0.08, speed: 0.07, shortPass: 0.05, longPass: 0.03 },
  GK:  { gkSaving: 0.42, gkHandling: 0.34, gkKicking: 0.12, composure: 0.08, agility: 0.04 },
};

export const GROWTH_TYPE_LABELS: Record<GrowthType, string> = {
  early: '早熟型',
  standard: '標準型',
  late: '晩成型',
  persistent: '持続型（鉄人）',
  genius: '天才型',
};

export const TEAM_TRAINING_LABELS: Record<TeamTrainingType, { label: string; desc: string; keys: AttributeKey[]; fatigueDelta: number }> = {
  balanced: { label: 'バランス総合', desc: '全能力を均等に育成（疲労標準）', keys: ['shortPass', 'stamina', 'positioning', 'composure', 'tackling'], fatigueDelta: 4 },
  attack:   { label: '攻撃・決定力特化', desc: 'シュート・クロス・崩しを重点強化', keys: ['finishing', 'shotPower', 'dribbling', 'crossing', 'positioning'], fatigueDelta: 6 },
  defense:  { label: '守備組織・対人', desc: 'タックル・読み・空中戦・GKを強化', keys: ['tackling', 'interception', 'aerial', 'gkSaving', 'gkHandling'], fatigueDelta: 6 },
  physical: { label: 'フィジカル強化', desc: 'スピード・スタミナ・パワー強化（疲労大）', keys: ['speed', 'agility', 'stamina', 'strength', 'aerial'], fatigueDelta: 10 },
  tactics:  { label: '戦術・パス連携', desc: 'パス・視野・冷静さ・連携度を向上', keys: ['shortPass', 'longPass', 'vision', 'composure', 'setPiece'], fatigueDelta: 3 },
  rest:     { label: 'リカバリー休養', desc: '疲労を大きく回復（成長量は控えめ）', keys: ['composure', 'vision'], fatigueDelta: -18 },
};

export const INDIVIDUAL_FOCUS_LIST: Record<IndividualFocusId, { label: string; keys: AttributeKey[] }> = {
  balanced:     { label: 'ポジション標準', keys: [] },
  line_breaker: { label: 'ラインブレイカー型', keys: ['speed', 'agility', 'positioning', 'finishing'] },
  target_man:   { label: '電柱ポスト型', keys: ['strength', 'aerial', 'finishing', 'shortPass'] },
  playmaker:    { label: 'チャンスメイカー型', keys: ['vision', 'shortPass', 'longPass', 'composure'] },
  winger_cross: { label: 'ウイング・クロッサー型', keys: ['speed', 'dribbling', 'crossing', 'agility'] },
  ball_hunter:  { label: 'ボールハンター型', keys: ['tackling', 'interception', 'stamina', 'strength'] },
  box_to_box:   { label: 'ボックス・トゥ・ボックス型', keys: ['stamina', 'shortPass', 'positioning', 'tackling'] },
  buildup_df:   { label: 'ビルドアップDF型', keys: ['shortPass', 'longPass', 'composure', 'interception'] },
  stopper_cb:   { label: 'エアバトル防波堤型', keys: ['aerial', 'strength', 'tackling', 'interception'] },
  sweeper_gk:   { label: '現代型スイーパーGK', keys: ['gkSaving', 'gkHandling', 'gkKicking', 'composure'] },
};

export const FORMATIONS: Record<FormationName, Position[]> = {
  '4-3-3':   ['GK', 'SB', 'CB', 'CB', 'SB', 'DMF', 'CMF', 'CMF', 'WG', 'CF', 'WG'],
  '4-2-3-1': ['GK', 'SB', 'CB', 'CB', 'SB', 'DMF', 'DMF', 'WG', 'OMF', 'WG', 'CF'],
  '4-4-2':   ['GK', 'SB', 'CB', 'CB', 'SB', 'SM', 'CMF', 'CMF', 'SM', 'CF', 'CF'],
  '3-5-2':   ['GK', 'CB', 'CB', 'CB', 'WB', 'DMF', 'CMF', 'OMF', 'WB', 'CF', 'CF'],
  '5-3-2':   ['GK', 'WB', 'CB', 'CB', 'CB', 'WB', 'DMF', 'CMF', 'CMF', 'CF', 'CF'],
};

export const FORMATION_COORDS: Record<FormationName, [number, number][]> = {
  '4-3-3':   [[6,50],[24,15],[20,38],[20,62],[24,85],[39,50],[50,31],[50,69],[72,16],[77,50],[72,84]],
  '4-2-3-1': [[6,50],[24,15],[20,38],[20,62],[24,85],[39,37],[39,63],[63,16],[62,50],[63,84],[78,50]],
  '4-4-2':   [[6,50],[24,15],[20,38],[20,62],[24,85],[49,14],[46,38],[46,62],[49,86],[75,37],[75,63]],
  '3-5-2':   [[6,50],[20,26],[18,50],[20,74],[46,12],[38,50],[50,36],[60,56],[46,88],[76,37],[76,63]],
  '5-3-2':   [[6,50],[29,12],[18,30],[16,50],[18,70],[29,88],[43,50],[51,32],[51,68],[74,38],[74,62]],
};

export const REGION_CONFIG: Record<
  Region,
  {
    name: string;
    hOff: number;
    flavor: Partial<Record<AttributeKey, number>>;
    scoutCostEurM: number;
    paBonus: number;
    geniusBonus: number;
    tendency: string;
    merit: string;
    demerit: string;
    first: string[];
    last: string[];
    subPools?: {
      weight: number;
      sep: string;
      familyFirst?: boolean;
      first: string[];
      last: string[];
    }[];
  }
> = {
  ENG: {
    name: '英国',
    hOff: 0,
    flavor: { stamina: 2, strength: 2, crossing: 2 },
    scoutCostEurM: 0.5,
    paBonus: 0,
    geniusBonus: 0,
    tendency: '安定・即馴染み',
    merit: '派遣費が最安で数を回しやすい・チームへの順応が非常に早い・スタミナやフィジカル、クロスに優れる',
    demerit: '飛び抜けた潜在能力や天才型の発掘は控えめ',
    first: ['ハリー','オリヴァー','ジャック','ジュード','カラム','メイソン','ベン','サム','ルーク','オーウェン','イーサン','アルフィー','ノア','ジョージ','リアム','ハーヴェイ','デクラン','コール'],
    last: ['スミス','ウォーカー','ベネット','ハリソン','カーター','テイラー','クラーク','エヴァンス','ライト','ターナー','ブルックス','ウォード','リード','フォスター','パーマー','ライス','ホール','ショー'],
  },
  WEU: {
    name: '西欧',
    hOff: 0.5,
    flavor: { shortPass: 3, vision: 3, composure: 2 },
    scoutCostEurM: 1.0,
    paBonus: 1.0,
    geniusBonus: 0.01,
    tendency: '戦術派・潜在高め',
    merit: '短パス・視野・冷静さに長けた戦術派が豊富・潜在能力も高め',
    demerit: '国内より派遣費がかさむ・環境への順応に少し時間がかかる',
    first: ['マテオ','リュカ','テオ','ルーカス','ロレンツォ','マルコ','ウーゴ','エンソ','ヨナス','ラファエル','ディオゴ','ブラム','パブロ','アントワーヌ'],
    last: ['ナバロ','モロー','ヴェーバー','コンティ','デルガド','ローラン','ベッカー','モレッティ','シウヴァ','フェレイラ','ヤンセン','ビダル','リヒター','フォンテーヌ'],
  },
  EEU: {
    name: '東欧北欧',
    hOff: 2.5,
    flavor: { aerial: 3, strength: 3, shotPower: 2, gkSaving: 2 },
    scoutCostEurM: 1.2,
    paBonus: 1.5,
    geniusBonus: 0.02,
    tendency: '大型・潜在高め',
    merit: '恵まれた体格と空中戦・フィジカル・シュート力・GKの素質に優れる・潜在能力も高め',
    demerit: 'スカウト網の拡張が必要・大柄な分、小回りや敏捷性は控えめ',
    first: ['ルカ','ミラン','エリック','マグヌス','ヴィクトル','ニコラ','フィリップ','セーレン','マルコ','ピオトル','アンドレイ','カスパー'],
    last: ['コヴァチ','ペトロヴィッチ','リンドクヴィスト','ソルベルグ','ノヴァク','ホルヴァト','コヴァルスキ','ヴコヴィッチ','ラーセン','バビッチ','ニストレム','ハンセン'],
  },
  SAM: {
    name: '南米',
    hOff: -1.5,
    flavor: { dribbling: 4, finishing: 3, agility: 3, setPiece: 2 },
    scoutCostEurM: 1.2,
    paBonus: 2.0,
    geniusBonus: 0.04,
    tendency: '技術特化・逸材多め',
    merit: 'ドリブル・決定力・敏捷性・キック精度の技術特化・高い潜在能力と天才型が出やすい',
    demerit: '派遣費が高く小柄な選手が多い・環境順応にも時間がかかる',
    first: ['ガブリエル','マテウス','ルーカス','カイオ','ペドリーニョ','チアゴ','ラウタロ','フリアン','ブルーノ','ディエゴ','エンソ','ヴィニシウス','ロドリゴ','フェリペ'],
    last: ['サントス','オリヴェイラ','シウヴァ','ゴメス','ロハス','コスタ','ペレイラ','アルバレス','メンデス','ロシャ','フェルナンデス','アコスタ'],
  },
  AFR: {
    name: 'アフリカ',
    hOff: 1.5,
    flavor: { speed: 4, strength: 4, stamina: 3, aerial: 2 },
    scoutCostEurM: 1.5,
    paBonus: 2.5,
    geniusBonus: 0.05,
    tendency: '身体能力・超大物狙い',
    merit: '全地域トップクラスの身体能力（スピード・パワー・スタミナ・空中戦）・潜在能力と天才型の期待が最高峰',
    demerit: '高レベルのスカウト網と最高額の派遣費が必要・環境順応に時間がかかる',
    first: ['サミュエル','ムサ','イブラヒム','クワメ','ユセフ','サディオ','ヴィクター','アマドゥ','コフィ','イスマイラ','パプ','タリク'],
    last: ['ディアロ','メンサー','トラオレ','オカフォー','クヤテ','ンディアイエ','バンバ','サール','コネ','シセ','ツィエク','カマラ'],
  },
  EAS: {
    name: '日本・東亜',
    hOff: -3.5,
    flavor: { agility: 3, stamina: 3, shortPass: 3 },
    scoutCostEurM: 1.4,
    paBonus: 2.0,
    geniusBonus: 0.03,
    tendency: '高意識・大器晩成',
    merit: 'プロ意識が全地域最高クラスで伸びやすい・敏捷性・スタミナ・短パスに優れ、晩成・持続型が多い・潜在能力も高い',
    demerit: '高レベルのスカウト網と高い派遣費が必要・小柄な傾向で空中戦は苦手',
    first: ['翔太','蓮','悠斗','颯太','陸','陽向','大地','健太','海斗','拓海','悠真','蒼太','陽太','結翔','奏汰','大和'],
    last: ['高橋','佐藤','橘','黒瀬','中村','田中','鈴木','森田','小林','渡辺','伊藤','山本','吉田','斉藤','加藤','松本'],
    subPools: [
      {
        weight: 0.72,
        sep: ' ',
        familyFirst: true,
        first: ['翔太','蓮','悠斗','颯太','陸','陽向','大地','健太','海斗','拓海','悠真','蒼太','陽太','結翔','奏汰','大和'],
        last: ['高橋','佐藤','橘','黒瀬','中村','田中','鈴木','森田','小林','渡辺','伊藤','山本','吉田','斉藤','加藤','松本'],
      },
      {
        weight: 0.28,
        sep: '・',
        familyFirst: true,
        first: ['ミンジェ','ヒョヌ','ジフン','ジュンホ','ソンミン','テヒョン','ドヒョン','スンウ','ジェソン','カンイン'],
        last: ['キム','パク','イ','チェ','チョン','カン','チョ','ユン','ソン','ファン'],
      },
    ],
  },
  NAM: {
    name: '北中米',
    hOff: 0.5,
    flavor: { speed: 3, stamina: 3, agility: 2 },
    scoutCostEurM: 1.1,
    paBonus: 1.5,
    geniusBonus: 0.02,
    tendency: '快足・潜在高め',
    merit: 'スピード・スタミナ・敏捷性を兼ね備えた快足アスリートが多い・潜在能力も高め',
    demerit: 'スカウト網の拡張が必要・繊細な戦術眼や技術は標準的',
    first: ['タイラー','クリスチャン','ディエゴ','ウェストン','アルフォンソ','ジョナサン','ケイレブ','リカルド','ブレンデン','ジオヴァニ'],
    last: ['ブルックス','ラミレス','ミラー','アダムス','レイナ','デイヴィッド','ロサノ','マッケニー','アーロンソン','バルガス'],
  },
};

/** 資金（内部単位: 1M = 1億円換算）を自然な日本語表記へ整形 */
export function formatMoney(m: number, showSign = false): string {
  const v = Number(m) || 0;
  const sign = showSign ? (v >= 0 ? '+' : '-') : v < 0 ? '-' : '';
  const abs = Math.abs(v);
  if (abs < 1) {
    const man = Math.round((abs * 10000) / 100) * 100;
    return `${sign}${man.toLocaleString('ja-JP')}万円`;
  }
  const oku = Math.round(abs * 10) / 10;
  return `${sign}${Number.isInteger(oku) ? oku.toLocaleString('ja-JP') : oku.toFixed(1)}億円`;
}

export const DIVISION_LABELS: Record<Division, string> = {
  D1: '1部（D1・プレミア）',
  D2: '2部（D2・チャンピオンシップ）',
  D3: '3部（D3・リーグ1）',
  D4: '4部（D4・リーグ2）',
  INTL: '海外強豪（国際）',
};

export const DIVISION_SHORT_LABELS: Record<Division, string> = {
  D1: '1部リーグ',
  D2: '2部リーグ',
  D3: '3部リーグ',
  D4: '4部リーグ',
  INTL: '海外強豪',
};

import {
  ALL_CLUB_MASTERS,
  LEAGUE_CONFIGS,
  LEAGUE_ORDER,
  calcInitialReputation,
  generateRandomClubMaster,
} from './leagues';
import type { DomesticDivision, LeagueId } from './types';

export interface ClubMaster {
  id: string;
  leagueId: LeagueId;
  division: DomesticDivision;
  reputation?: number;
  country?: string;
  homeRegion?: Region;
  name: string;
  shortName: string;
  regionName: string;
  baseOvr: number;
  budgetEurM: number;
  color: string;
  accent: string;
  founded: number;
  stadium: string;
  expectation: string;
  logo: ClubLogoConfig;
  desc: string;
  history: string;
  isCustom?: boolean;
  defaultTactics: Omit<Tactics, 'lineupIds' | 'benchIds'>;
}

export {
  ALL_CLUB_MASTERS,
  LEAGUE_CONFIGS,
  LEAGUE_ORDER,
  calcInitialReputation,
  generateRandomClubMaster,
};

/** 互換用：イングランド36クラブ */
export const CLUB_MASTERS: ClubMaster[] = ALL_CLUB_MASTERS.filter((m) => m.leagueId === 'ENG');

/** 互換用：旧INTL 12クラブ相当のID集合 */
const LEGACY_INTL_IDS = new Set([
  'rmad', 'bmun', 'bcat', 'psgl', 'intn', 'milr', 'amdr', 'bvbd', 'jtur', 'bnfl', 'ajxa', 'olmr',
]);
export const INTL_CLUB_MASTERS: ClubMaster[] = ALL_CLUB_MASTERS.filter((m) => LEGACY_INTL_IDS.has(m.id));

export const CLUB_PALETTES: [string, string][] = [
  ['#2563eb', '#f8fafc'], ['#dc2626', '#fef08a'], ['#16a34a', '#f8fafc'], ['#7c3aed', '#fde047'],
  ['#0891b2', '#f8fafc'], ['#ea580c', '#111827'], ['#db2777', '#f8fafc'], ['#0f766e', '#fde68a'],
  ['#4f46e5', '#38bdf8'], ['#b45309', '#fef3c7'], ['#be123c', '#e2e8f0'], ['#1e293b', '#38bdf8'],
];
export const CLUB_LOGO_SHAPES: ClubLogoConfig['shape'][] = ['shield', 'circle', 'crest', 'diamond'];
export const CLUB_LOGO_PATTERNS: ClubLogoConfig['pattern'][] = ['solid', 'stripes', 'halves', 'sash', 'hoops'];
export const CLUB_LOGO_ICONS: ClubLogoConfig['icon'][] = [
  'crown', 'lion', 'anchor', 'rose', 'star', 'dragon', 'bridge', 'anvil', 'hawk', 'wave', 'oak', 'book', 'bolt', 'castle',
];

/** キャリブレーション済み試合エンジン係数（10,000試合検証済み） */
export const MATCH_PARAMS = {
  homeBoost: 2.6,
  baseAtk: 0.285,
  midSlope: 0.030,
  attSlope: 0.021,
  gkSlope: 0.015,
  baseXg: 0.107,
};

/** アカデミー育成方針 */
export const ACADEMY_FOCUS_LABELS = {
  balanced:    { label: '総合育成', desc: '基礎能力をバランス良く底上げ（成長標準）', keys: ['shortPass', 'stamina', 'positioning', 'dribbling'] as AttributeKey[] },
  technical:   { label: '技術・足元特化', desc: 'パス・ドリブル・決定力・視野を重点育成', keys: ['dribbling', 'shortPass', 'finishing', 'vision', 'crossing'] as AttributeKey[] },
  physical:    { label: 'フィジカル・走力', desc: '10代のうちにスピード・敏捷性・体格を強化', keys: ['speed', 'agility', 'stamina', 'strength', 'aerial'] as AttributeKey[] },
  mental:      { label: '戦術知性・判断力', desc: 'ポジショニング・読み・冷静さを早期習得', keys: ['positioning', 'vision', 'composure', 'interception'] as AttributeKey[] },
  match_ready: { label: '実戦即戦力化', desc: 'トップ早期デビュー向け。実戦経験値が伸びやすい', keys: ['composure', 'stamina', 'shortPass', 'tackling', 'finishing'] as AttributeKey[] },
} as const;

/** アカデミー・スカウト発掘タイプ */
export const SCOUT_STYLE_LABELS = {
  any:            { label: 'オールラウンド（指定なし）', positions: ['GK', 'CB', 'SB', 'DMF', 'CMF', 'OMF', 'WG', 'CF'] as Position[] },
  speedster:      { label: '快足アタッカー（WG/CF/SB）', positions: ['WG', 'CF', 'SB', 'WB'] as Position[] },
  technician:     { label: '技巧派司令塔（OMF/CMF/WG）', positions: ['OMF', 'CMF', 'WG', 'SM'] as Position[] },
  physical_beast: { label: 'フィジカル怪物（CF/CB/DMF）', positions: ['CF', 'CB', 'DMF'] as Position[] },
  defender:       { label: '守備の要（CB/SB/DMF）', positions: ['CB', 'SB', 'DMF'] as Position[] },
  goalkeeper:     { label: '守護神発掘（GK特化）', positions: ['GK'] as Position[] },
} as const;

/** 4種施設のアップグレード費用（現在Lv → 次Lvへの投資額 €M） */
export const FACILITY_UPGRADE_COSTS: Record<number, number> = {
  1: 12,
  2: 30,
  3: 65,
  4: 120,
};

/** 地域ごとの開放に必要なスカウト網Lv（アカデミー・世界移籍共通） */
export const REGION_UNLOCK_LV: Record<Region, number> = {
  ENG: 1,
  WEU: 1,
  EEU: 2,
  SAM: 2,
  NAM: 2,
  AFR: 3,
  EAS: 3,
};

