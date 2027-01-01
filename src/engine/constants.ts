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
  D3: '3部（D3・リーグワン）',
  INTL: '海外強豪（国際）',
};

export const DIVISION_SHORT_LABELS: Record<Division, string> = {
  D1: '1部リーグ',
  D2: '2部リーグ',
  D3: '3部リーグ',
  INTL: '海外強豪',
};

export interface ClubMaster {
  id: string;
  division: Division;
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

export const CLUB_MASTERS: ClubMaster[] = [
  // D1 (12クラブ)
  { id:'mroy', division:'D1', name:'マンチェスター・ロイヤルFC', shortName:'MRO', regionName:'マンチェスター', baseOvr:83.5, budgetEurM:320, color:'#38bdf8', accent:'#0c4a6e', founded:1880, stadium:'ロイヤル・アリーナ', expectation:'リーグ優勝', logo:{ shape:'circle', pattern:'sash', icon:'crown' }, desc:'超ポゼッション・巨大資本・優勝最有力', history:'2010年代の資本刷新を機に欧州屈指のメガクラブへと飛躍した北西部の王者。圧倒的なボール保持と緻密なポジショナルプレーで相手を押し込み、潤沢な予算と最先端の育成設備で連覇を至上命題としている。', defaultTactics:{ formation:'4-3-3', attack:'possession', route:'balanced', line:'high', press:'high', build:'short' } },
  { id:'nlcr', division:'D1', name:'ノースロンドン・クラウンFC', shortName:'NLC', regionName:'ロンドン北部', baseOvr:82.5, budgetEurM:260, color:'#ef4444', accent:'#f8fafc', founded:1886, stadium:'クラウン・パーク', expectation:'リーグ優勝争い', logo:{ shape:'shield', pattern:'halves', icon:'crown' }, desc:'ハイプレス組織攻撃・若手と技術の融合', history:'華麗なパスワークと規律あるハイプレスを伝統とする北ロンドンの名門。生え抜き若手と完成度の高い組織戦術が噛み合い、悲願のリーグ王座奪還まであと一歩の黄金期を迎えている。', defaultTactics:{ formation:'4-3-3', attack:'possession', route:'wings', line:'high', press:'high', build:'short' } },
  { id:'mhfc', division:'D1', name:'マージー・ハーバーFC', shortName:'MHF', regionName:'リヴァプール', baseOvr:82.0, budgetEurM:250, color:'#dc2626', accent:'#fbbf24', founded:1892, stadium:'ハーバー・ロード', expectation:'リーグ優勝争い', logo:{ shape:'crest', pattern:'solid', icon:'anchor' }, desc:'超高速トランジション・熱狂的ホーム要塞', history:'港町の熱狂的な声援に支えられ、数々の逆転劇を生んできた歴史的強豪。奪った瞬間に両翼へ突き刺す超高速トランジションとタフなプレス強度で、ホームでは無類の強さを誇る。', defaultTactics:{ formation:'4-3-3', attack:'short_counter', route:'wings', line:'high', press:'high', build:'direct' } },
  { id:'wlbf', division:'D1', name:'ウエストロンドン・ブルーFC', shortName:'WLB', regionName:'ロンドン西部', baseOvr:80.5, budgetEurM:240, color:'#2563eb', accent:'#f8fafc', founded:1905, stadium:'ブルーム・ブリッジ', expectation:'TOP4（欧州圏）', logo:{ shape:'circle', pattern:'hoops', icon:'lion' }, desc:'超若手タレント集団・積極投資クラブ', history:'西ロンドンの高級住宅街に本拠を構え、近年は世界中の20歳前後の逸材を積極獲得して次世代王朝の構築を進める革新派。圧倒的なポテンシャルを戦術で束ねられれば一気に頂点へ駆け上がれる。', defaultTactics:{ formation:'4-2-3-1', attack:'balanced', route:'balanced', line:'mid', press:'high', build:'short' } },
  { id:'miron', division:'D1', name:'マンチェスター・アイアンズ', shortName:'MIR', regionName:'マンチェスター', baseOvr:80.0, budgetEurM:240, color:'#b91c1c', accent:'#111827', founded:1878, stadium:'アイアン・シアター', expectation:'TOP4（欧州圏）', logo:{ shape:'shield', pattern:'stripes', icon:'anvil' }, desc:'伝統のメガクラブ・個人技カウンター', history:'19世紀末の鉄道労働者クラブを起源とし、国内最多クラスの優勝回数を誇る絶対的伝統名門。近年は栄光の再建途上にあるが、世界的ブランド力と巨大な収益基盤、個の打開力で復権を狙う。', defaultTactics:{ formation:'4-2-3-1', attack:'long_counter', route:'wings', line:'mid', press:'mid', build:'direct' } },
  { id:'thwk', division:'D1', name:'タインサイド・ホークス', shortName:'THK', regionName:'ニューカッスル', baseOvr:79.5, budgetEurM:200, color:'#475569', accent:'#f8fafc', founded:1892, stadium:'ホークス・ハイツ', expectation:'TOP4挑戦', logo:{ shape:'crest', pattern:'stripes', icon:'hawk' }, desc:'フィジカル＆ハイプレス・新興資本勢力', history:'北東部の熱狂的な炭鉱・造船の街が誇る白黒の誇り。新オーナー体制下で着実に戦力を底上げし、強靭なフィジカルと容赦ない前線プレスで上位勢を飲み込む新興勢力として恐れられている。', defaultTactics:{ formation:'4-3-3', attack:'short_counter', route:'balanced', line:'mid', press:'high', build:'direct' } },
  { id:'mlio', division:'D1', name:'ミッドランド・ライオンズ', shortName:'MLI', regionName:'バーミンガム', baseOvr:78.5, budgetEurM:170, color:'#9f1239', accent:'#38bdf8', founded:1874, stadium:'ライオン・パーク', expectation:'上位フィニッシュ', logo:{ shape:'shield', pattern:'halves', icon:'lion' }, desc:'緻密な組織戦術・欧州杯常連の実力派', history:'フットボールリーグ創設メンバーの一角を担う古豪。ハイラインと緻密なオフサイドトラップを武器に欧州舞台へ返り咲き、伝統のえんじ×水色のユニフォームに新たな栄光を刻もうとしている。', defaultTactics:{ formation:'4-4-2', attack:'balanced', route:'center', line:'high', press:'mid', build:'short' } },
  { id:'scwv', division:'D1', name:'サウスコースト・ウェーブFC', shortName:'SCW', regionName:'ブライトン', baseOvr:77.5, budgetEurM:145, color:'#0284c7', accent:'#f8fafc', founded:1901, stadium:'ウェーブ・スタジアム', expectation:'中位上位・育成黒字', logo:{ shape:'circle', pattern:'stripes', icon:'wave' }, desc:'世界スカウト＆育成売却の名門データクラブ', history:'南海岸の海辺の街から独自のデータ分析と世界規模のスカウト網で躍進した現代サッカーの象徴。無名の原石を発掘・育成してビッグクラブへ送り出しながら、美しいビルドアップで強豪を撃破する。', defaultTactics:{ formation:'4-2-3-1', attack:'possession', route:'balanced', line:'mid', press:'mid', build:'short' } },
  { id:'elfg', division:'D1', name:'イーストロンドン・フォージFC', shortName:'ELF', regionName:'ロンドン東部', baseOvr:76.5, budgetEurM:140, color:'#881337', accent:'#38bdf8', founded:1895, stadium:'フォージ・ボウル', expectation:'中位安定', logo:{ shape:'crest', pattern:'solid', icon:'anvil' }, desc:'パワー＆空中戦・セットプレーの脅威', history:'造船所の鍛冶職人たちが創設した東ロンドンの労働者クラブ。屈強な体格を活かしたセットプレーと鋭いロングカウンターが代名詞で、アカデミーからも数々のイングランド代表を輩出してきた。', defaultTactics:{ formation:'4-2-3-1', attack:'long_counter', route:'wings', line:'low', press:'low', build:'direct' } },
  { id:'tgrf', division:'D1', name:'テムズ・グリフィンズFC', shortName:'TGR', regionName:'ロンドン南西', baseOvr:76.0, budgetEurM:130, color:'#475569', accent:'#e2e8f0', founded:1879, stadium:'テムズ・リバーサイド', expectation:'中位安定', logo:{ shape:'shield', pattern:'sash', icon:'hawk' }, desc:'技巧派中盤・手堅い中位キープ型', history:'テムズ川沿いの趣ある歴史的スタジアムを本拠とするロンドン最古級クラブ。落ち着いた中盤のゲームメイクと堅実なクラブ経営で、1部リーグにしぶとく定着し続ける玄人好みのチーム。', defaultTactics:{ formation:'4-2-3-1', attack:'balanced', route:'balanced', line:'mid', press:'mid', build:'short' } },
  { id:'lval', division:'D1', name:'ランカシャー・ヴァレーFC', shortName:'LVA', regionName:'バーンリー近郊', baseOvr:74.5, budgetEurM:115, color:'#9a3412', accent:'#fed7aa', founded:1882, stadium:'ヴァレー・グラウンド', expectation:'D1残留', logo:{ shape:'shield', pattern:'hoops', icon:'castle' }, desc:'鉄壁ローブロック・粘り強い残留巧者', history:'北部の工業渓谷に根付く質実剛健な地域密着クラブ。限られた予算を最大限に活かす5バックの鉄壁ブロックと泥臭い球際で、格上相手の勝ち点を奪い取り続けるサバイバルの達人。', defaultTactics:{ formation:'5-3-2', attack:'long_counter', route:'balanced', line:'low', press:'low', build:'direct' } },
  { id:'yros', division:'D1', name:'ヨークシャー・ローズFC', shortName:'YRO', regionName:'ヨークシャー', baseOvr:73.5, budgetEurM:110, color:'#ca8a04', accent:'#fef9c3', founded:1908, stadium:'ローズ・パーク', expectation:'D1残留', logo:{ shape:'circle', pattern:'solid', icon:'rose' }, desc:'全員プレス＆走力・昇格組の挑戦者', history:'昨季2部を熱狂の中で制して悲願の1部昇格を果たした挑戦者。90分間止まらない全員プレスと縦に速い攻撃で、残留の壁を突き破りトップリーグ定着を目指す。', defaultTactics:{ formation:'4-4-2', attack:'short_counter', route:'wings', line:'high', press:'high', build:'direct' } },
  // D2 (12クラブ)
  { id:'emkg', division:'D2', name:'イーストミッドランド・キングス', shortName:'EMK', regionName:'レスター', baseOvr:72.0, budgetEurM:55, color:'#1d4ed8', accent:'#facc15', founded:1884, stadium:'キングス・ウェイ', expectation:'D2優勝・1年復帰', logo:{ shape:'shield', pattern:'solid', icon:'crown' }, desc:'降格組筆頭・1年でのD1復帰が至上命題', history:'かつて奇跡の1部制覇を成し遂げた東ミッドランドの雄。無念の降格を経て再起を誓う今季は、2部随一の戦力と予算を背景に「1年での1部即時復帰」を絶対ノルマとして突きつけられている。', defaultTactics:{ formation:'4-3-3', attack:'possession', route:'wings', line:'high', press:'mid', build:'short' } },
  { id:'hprt', division:'D2', name:'ハンプシャー・ポートFC', shortName:'HPR', regionName:'サウサンプトン', baseOvr:71.5, budgetEurM:48, color:'#e11d48', accent:'#f8fafc', founded:1885, stadium:'ポート・マリーナ', expectation:'自動昇格（TOP2）', logo:{ shape:'crest', pattern:'stripes', icon:'anchor' }, desc:'名門ユース・繋ぐ攻撃サッカーの育成枠', history:'英国屈指の育成機関を誇り、数々の世界的スターを輩出してきた南部の港湾クラブ。後方から繋ぐ攻撃的なポゼッションサッカーを貫き、自慢のアカデミー生たちと共に1部復帰を目指す。', defaultTactics:{ formation:'4-3-3', attack:'possession', route:'balanced', line:'high', press:'high', build:'short' } },
  { id:'wyut', division:'D2', name:'ウェストヨーク・ユナイテッド', shortName:'WYU', regionName:'リーズ', baseOvr:71.0, budgetEurM:46, color:'#eab308', accent:'#1e3a8a', founded:1919, stadium:'ヨーク・ロード', expectation:'自動昇格（TOP2）', logo:{ shape:'shield', pattern:'sash', icon:'rose' }, desc:'熱狂的ホーム・ハイプレス＆縦の速さ', history:'70年代に一世を風靡した白と黄の熱血名門。スタジアムを揺らす巨大なサポーター基盤を持ち、前線からのハイプレスと電光石火のサイドアタックで2部を席巻するポテンシャルを秘める。', defaultTactics:{ formation:'4-2-3-1', attack:'short_counter', route:'wings', line:'high', press:'high', build:'direct' } },
  { id:'noak', division:'D2', name:'ノッティンガム・オークFC', shortName:'NOK', regionName:'ノッティンガム', baseOvr:70.5, budgetEurM:42, color:'#dc2626', accent:'#f8fafc', founded:1865, stadium:'オーク・グラウンド', expectation:'昇格争い', logo:{ shape:'circle', pattern:'solid', icon:'oak' }, desc:'古豪復活を狙う堅守速攻クラブ', history:'1865年創設、かつて欧州王者にも輝いた伝説の古豪。堅い守備ブロックから一撃で仕留める伝統のカウンターを武器に、古き良き栄光の時代を現代に蘇らせようとしている。', defaultTactics:{ formation:'4-2-3-1', attack:'long_counter', route:'wings', line:'low', press:'low', build:'direct' } },
  { id:'wdrg', division:'D2', name:'ウェールズ・ドラゴンズSC', shortName:'WDR', regionName:'カーディフ', baseOvr:70.0, budgetEurM:40, color:'#b91c1c', accent:'#16a34a', founded:1899, stadium:'ドラゴン・シティ', expectation:'昇格争い', logo:{ shape:'crest', pattern:'halves', icon:'dragon' }, desc:'フィジカル＆空中戦の難攻不落ホーム', history:'ウェールズの誇りを背負いイングランドリーグへ挑む越境クラブ。屈強な3バックと空中戦の破壊力、そして国歌が響くホームの要塞ぶりを武器に、1部昇格の切符を狙う。', defaultTactics:{ formation:'3-5-2', attack:'balanced', route:'wings', line:'mid', press:'mid', build:'direct' } },
  { id:'bbrg', division:'D2', name:'ブリストル・ブリッジFC', shortName:'BBR', regionName:'ブリストル', baseOvr:69.5, budgetEurM:36, color:'#f97316', accent:'#1e293b', founded:1894, stadium:'サスペンション・ゲート', expectation:'上位フィニッシュ', logo:{ shape:'shield', pattern:'hoops', icon:'bridge' }, desc:'バランス型・昇格プレーオフ常連候補', history:'吊り橋で有名な南西部の商都を代表する実力派。攻守のバランスに優れた4-4-2で毎年昇格争いに絡むが、あと一歩で届かない「永遠のチャレンジャー」の殻を破る名将を待っている。', defaultTactics:{ formation:'4-4-2', attack:'balanced', route:'balanced', line:'mid', press:'mid', build:'short' } },
  { id:'shst', division:'D2', name:'シェフィールド・スティールFC', shortName:'SHS', regionName:'シェフィールド', baseOvr:69.5, budgetEurM:36, color:'#991b1b', accent:'#e2e8f0', founded:1889, stadium:'スティール・レーン', expectation:'上位フィニッシュ', logo:{ shape:'shield', pattern:'stripes', icon:'anvil' }, desc:'3バック堅守・セットプレー職人集団', history:'近代サッカー発祥の地・鉄鋼の街シェフィールドに生まれた闘魂クラブ。CBがオーバーラップする独特の3バックとセットプレーの精度で、相手のゲームプランを粉砕する。', defaultTactics:{ formation:'3-5-2', attack:'long_counter', route:'wings', line:'low', press:'mid', build:'direct' } },
  { id:'nfgr', division:'D2', name:'ノーフォーク・グリーンFC', shortName:'NFG', regionName:'ノリッジ', baseOvr:69.0, budgetEurM:34, color:'#16a34a', accent:'#facc15', founded:1902, stadium:'グリーン・ロード', expectation:'中位上位・育成重視', logo:{ shape:'circle', pattern:'halves', icon:'oak' }, desc:'ポゼッション志向・若手育成と再売却', history:'イングランド東部の緑豊かな田園地帯に愛される市民クラブ。無理な借金をしない健全経営と丁寧なパスサッカーを掲げ、若手を育ててステップアップさせる育成手腕に定評がある。', defaultTactics:{ formation:'4-2-3-1', attack:'possession', route:'center', line:'mid', press:'mid', build:'short' } },
  { id:'nbay', division:'D2', name:'ノースベイ・ユナイテッド', shortName:'NBY', regionName:'サンダーランド近郊', baseOvr:68.5, budgetEurM:33, color:'#f43f5e', accent:'#0f172a', founded:1879, stadium:'ベイ・オブ・ライト', expectation:'若手育成＆中位', logo:{ shape:'crest', pattern:'stripes', icon:'star' }, desc:'超若手中心・高PA原石が眠る再建クラブ', history:'かつての1部常連が下部リーグの苦難を乗り越え、超若手主体の育成モデルで復活を遂げたロマン溢れるクラブ。平均年齢の若さと高い潜在能力を伸ばせば数年後に大化けする。', defaultTactics:{ formation:'4-3-3', attack:'short_counter', route:'wings', line:'mid', press:'high', build:'short' } },
  { id:'csky', division:'D2', name:'コヴェントリー・スカイFC', shortName:'CSK', regionName:'コヴェントリー', baseOvr:68.0, budgetEurM:30, color:'#0ea5e9', accent:'#f8fafc', founded:1883, stadium:'スカイ・アリーナ', expectation:'中位安定', logo:{ shape:'shield', pattern:'sash', icon:'bolt' }, desc:'機動力＆ショートカウンターの中堅', history:'自動車産業の街から幾度もの経営危機を乗り越えて這い上がってきた不屈のクラブ。軽快な機動力と連動したショートカウンターを武器に、再びトップリーグの舞台を夢見る。', defaultTactics:{ formation:'4-4-2', attack:'short_counter', route:'balanced', line:'mid', press:'high', build:'direct' } },
  { id:'dpir', division:'D2', name:'デヴォン・パイレーツFC', shortName:'DPI', regionName:'プリマス', baseOvr:67.0, budgetEurM:26, color:'#15803d', accent:'#111827', founded:1886, stadium:'パイレーツ・パーク', expectation:'D2残留・下剋上', logo:{ shape:'crest', pattern:'solid', icon:'skull' }, desc:'小規模予算・熱狂ホームの下剋上クラブ', history:'南西端の港町から毎試合長距離遠征を戦う小規模クラブ。資金力では下位だが、団結力と割り切ったカウンター戦術で格上を次々と喰らうジャイアントキリングが持ち味。', defaultTactics:{ formation:'5-3-2', attack:'long_counter', route:'wings', line:'low', press:'low', build:'direct' } },
  { id:'oxsc', division:'D2', name:'オックスフォード・スカラーズFC', shortName:'OXS', regionName:'オックスフォード', baseOvr:66.0, budgetEurM:23, color:'#d97706', accent:'#1e3a8a', founded:1893, stadium:'カレッジ・グラウンド', expectation:'D2残留（挑戦者）', logo:{ shape:'shield', pattern:'halves', icon:'book' }, desc:'最下位予想・知略と育成で挑む最難関', history:'世界的学園都市を本拠に、リーグ最小規模の予算と戦力で2部へ挑む最下位予想のダークホース。データと育成と知略を駆使して大番狂わせを起こす、監督の腕が最も試されるクラブ。', defaultTactics:{ formation:'4-2-3-1', attack:'possession', route:'center', line:'mid', press:'mid', build:'short' } },
  // D3 (12クラブ)
  { id:'bham', division:'D3', name:'バーミンガム・カナルFC', shortName:'BHM', regionName:'バーミンガム', baseOvr:65.5, budgetEurM:21, color:'#1e40af', accent:'#f8fafc', founded:1875, stadium:'カナル・アンドリュース', expectation:'D3優勝・即時昇格', logo:{ shape:'shield', pattern:'sash', icon:'bridge' }, desc:'3部最大の予算と名門の誇り', history:'運河網が張り巡らされた工業都市の古豪。悔しい3部降格を経験したが、圧倒的な動員力と3部トップクラスの予算で1年での2部復帰を至上命題とする。', defaultTactics:{ formation:'4-2-3-1', attack:'possession', route:'wings', line:'high', press:'mid', build:'short' } },
  { id:'bolw', division:'D3', name:'ランカシャー・ミルズFC', shortName:'BMW', regionName:'ボルトン', baseOvr:65.0, budgetEurM:20, color:'#334155', accent:'#38bdf8', founded:1874, stadium:'ミルズ・スタジアム', expectation:'自動昇格（TOP2）', logo:{ shape:'circle', pattern:'solid', icon:'star' }, desc:'堅守と組織力で再起を期す古豪', history:'かつて1部リーグを長年戦った北西部の名門クラブ。堅実な3バックと球際の強さを軸に、再びトップリーグの舞台へ戻る長い航海を続けている。', defaultTactics:{ formation:'3-5-2', attack:'balanced', route:'wings', line:'mid', press:'mid', build:'direct' } },
  { id:'pors', division:'D3', name:'ソレント・ネイビーFC', shortName:'SNV', regionName:'ポーツマス', baseOvr:64.5, budgetEurM:19, color:'#1d4ed8', accent:'#fde047', founded:1898, stadium:'ソレント・パーク', expectation:'自動昇格（TOP2）', logo:{ shape:'crest', pattern:'halves', icon:'anchor' }, desc:'港町の熱狂・縦に速い攻撃', history:'海軍の街として栄えた南海岸の伝統クラブ。狭いスタンドに響き渡る大声援を背に、奪って即座に縦へ突き刺すダイナミックな攻撃で昇格を狙う。', defaultTactics:{ formation:'4-4-2', attack:'short_counter', route:'wings', line:'mid', press:'high', build:'direct' } },
  { id:'blkp', division:'D3', name:'シーサイド・タンジェリンFC', shortName:'SST', regionName:'ブラックプール', baseOvr:64.0, budgetEurM:18, color:'#ea580c', accent:'#f8fafc', founded:1887, stadium:'ブルーム・フィールド', expectation:'昇格争い', logo:{ shape:'shield', pattern:'solid', icon:'wave' }, desc:'海風のサイドアタック・歴史的強豪', history:'アイリッシュ海沿いのリゾート地に根付く鮮やかなオレンジの古豪。スピード豊かな両翼と積極的なクロス攻撃で相手の守備網を揺さぶる。', defaultTactics:{ formation:'4-3-3', attack:'balanced', route:'wings', line:'mid', press:'mid', build:'short' } },
  { id:'petb', division:'D3', name:'フェンランド・ユナイテッド', shortName:'FLU', regionName:'ピーターバラ', baseOvr:63.5, budgetEurM:17, color:'#0369a1', accent:'#f8fafc', founded:1934, stadium:'フェンランド・ロード', expectation:'昇格争い', logo:{ shape:'diamond', pattern:'stripes', icon:'bolt' }, desc:'攻撃全振り・若手発掘の名巧', history:'下部リーグから才能ある攻撃的若手を次々に掘り起こし、上位クラブへ輩出し続けてきた育成型アタッキングクラブ。打ち合い上等の攻撃サッカーが信条。', defaultTactics:{ formation:'4-2-3-1', attack:'short_counter', route:'center', line:'high', press:'high', build:'short' } },
  { id:'barc', division:'D3', name:'サウスヨーク・マイナーズ', shortName:'SYM', regionName:'バーンズリー', baseOvr:63.0, budgetEurM:16, color:'#be123c', accent:'#f8fafc', founded:1887, stadium:'オーク・ウェル', expectation:'上位フィニッシュ', logo:{ shape:'crest', pattern:'solid', icon:'anvil' }, desc:'走力と闘争心・データ育成クラブ', history:'炭鉱の街の誇りを胸に、データ分析を活用した若手獲得と運動量豊富なハイプレスで上位勢を脅かす実力派クラブ。', defaultTactics:{ formation:'3-5-2', attack:'short_counter', route:'balanced', line:'mid', press:'high', build:'direct' } },
  { id:'read', division:'D3', name:'バークシャー・クラウンズ', shortName:'BKC', regionName:'レディング', baseOvr:62.5, budgetEurM:15, color:'#2563eb', accent:'#f8fafc', founded:1871, stadium:'クラウン・フィールド', expectation:'上位フィニッシュ', logo:{ shape:'circle', pattern:'hoops', icon:'crown' }, desc:'育成中心・青白ボーダーの古豪', history:'1871年創設の長い歴史を誇る南部の古豪。近年はアカデミー出身の若い選手たちを積極起用し、丁寧なパスワークで再建を進めている。', defaultTactics:{ formation:'4-3-3', attack:'possession', route:'balanced', line:'mid', press:'mid', build:'short' } },
  { id:'wycm', division:'D3', name:'チルターン・ワンダラーズ', shortName:'CTW', regionName:'ハイウィコム', baseOvr:62.0, budgetEurM:14, color:'#0f766e', accent:'#bae6fd', founded:1887, stadium:'ヒルズ・パーク', expectation:'中位安定', logo:{ shape:'shield', pattern:'halves', icon:'oak' }, desc:'堅固ブロックとセットプレーの達人', history:'丘陵地帯の小さな街からプロの舞台へ定着した粘り強いクラブ。肉弾戦と緻密なセットプレーで格上を幾度も苦しめる。', defaultTactics:{ formation:'4-4-2', attack:'long_counter', route:'wings', line:'low', press:'low', build:'direct' } },
  { id:'linc', division:'D3', name:'リンカンシャー・インプス', shortName:'LCI', regionName:'リンカン', baseOvr:61.5, budgetEurM:13, color:'#b91c1c', accent:'#e2e8f0', founded:1884, stadium:'キャッスル・バンク', expectation:'中位安定', logo:{ shape:'crest', pattern:'stripes', icon:'castle' }, desc:'規律ある守備と電光石火の反撃', history:'大聖堂と古城の街に愛される情熱的な市民クラブ。統率された守備陣形と素早いサイドチェンジで国内カップ戦でのジャイアントキリングも得意とする。', defaultTactics:{ formation:'4-4-2', attack:'long_counter', route:'balanced', line:'low', press:'mid', build:'direct' } },
  { id:'exet', division:'D3', name:'エクセター・グレシアンズ', shortName:'EXG', regionName:'エクセター', baseOvr:61.0, budgetEurM:12, color:'#dc2626', accent:'#1e293b', founded:1901, stadium:'セント・パーク', expectation:'D3定着・育成', logo:{ shape:'shield', pattern:'stripes', icon:'star' }, desc:'サポーター所有・地域密着のポゼッション', history:'ファンがクラブを所有する稀有な市民クラブ。潤沢な資金はないが、揺るぎないアカデミー育成とボールを大切にする攻撃思想を貫く。', defaultTactics:{ formation:'3-5-2', attack:'possession', route:'center', line:'mid', press:'mid', build:'short' } },
  { id:'shrw', division:'D3', name:'セヴァーン・タウンFC', shortName:'SVT', regionName:'シュルーズベリー', baseOvr:60.5, budgetEurM:11, color:'#1e3a8a', accent:'#facc15', founded:1886, stadium:'リバー・メドウ', expectation:'D3残留', logo:{ shape:'circle', pattern:'stripes', icon:'lion' }, desc:'泥臭い堅守で生き残る労働者クラブ', history:'セヴァーン川に抱かれた市場町の質実剛健なクラブ。5バックでゴール前を固める割り切った戦い方で、予算差を覆すしぶとさを誇る。', defaultTactics:{ formation:'5-3-2', attack:'long_counter', route:'balanced', line:'low', press:'low', build:'direct' } },
  { id:'carl', division:'D3', name:'ボーダー・フォートレスFC', shortName:'BDF', regionName:'カーライル', baseOvr:59.5, budgetEurM:10, color:'#0284c7', accent:'#ef4444', founded:1904, stadium:'フォート・パーク', expectation:'D3残留（最難関挑戦）', logo:{ shape:'crest', pattern:'sash', icon:'castle' }, desc:'最北部・最小予算からの下剋上物語', history:'スコットランド国境の要塞都市に本拠を構える国内3部最小クラスの挑戦者。資金も戦力も底辺だが、ここから1部・欧州制覇へ駆け上がれば伝説となる。', defaultTactics:{ formation:'5-3-2', attack:'long_counter', route:'wings', line:'low', press:'low', build:'direct' } },
];

/** 国際大会（チャンピオンズカップ）参戦・海外強豪12クラブ */
export const INTL_CLUB_MASTERS: ClubMaster[] = [
  { id:'rmad', division:'INTL', country:'スペイン', homeRegion:'WEU', name:'マドリード・ブランコCF', shortName:'RMB', regionName:'マドリード', baseOvr:85.5, budgetEurM:360, color:'#f8fafc', accent:'#eab308', founded:1902, stadium:'エスタディオ・ブランコ', expectation:'欧州制覇', logo:{ shape:'circle', pattern:'solid', icon:'crown' }, desc:'欧州最多王座を誇る白い絶対王者', history:'歴史・資本・個の圧倒的クオリティすべてが世界最高峰に君臨するスペインのメガクラブ。土壇場での勝負強さとスター軍団の決定力で欧州の頂点に居続ける。', defaultTactics:{ formation:'4-3-3', attack:'balanced', route:'wings', line:'mid', press:'mid', build:'short' } },
  { id:'bmun', division:'INTL', country:'ドイツ', homeRegion:'WEU', name:'ミュンヘン・バイエルンSC', shortName:'MBY', regionName:'ミュンヘン', baseOvr:85.0, budgetEurM:330, color:'#dc2626', accent:'#f8fafc', founded:1900, stadium:'バイエルン・アレーナ', expectation:'欧州制覇', logo:{ shape:'circle', pattern:'halves', icon:'star' }, desc:'圧倒的組織力とハイプレスのドイツ王者', history:'精密機械のような組織プレスと縦への破壊力を備えたブンデス絶対王者。容赦ない得点力と盤石の経営力で欧州タイトルを常に狙う。', defaultTactics:{ formation:'4-2-3-1', attack:'short_counter', route:'wings', line:'high', press:'high', build:'short' } },
  { id:'bcat', division:'INTL', country:'スペイン', homeRegion:'WEU', name:'バルセロナ・アスルFC', shortName:'BAS', regionName:'バルセロナ', baseOvr:84.5, budgetEurM:300, color:'#1d4ed8', accent:'#be123c', founded:1899, stadium:'カンプ・アスル', expectation:'欧州制覇', logo:{ shape:'shield', pattern:'stripes', icon:'star' }, desc:'世界最高峰の育成と超ポゼッション', history:'伝説的アカデミーから湧き出る天才たちと芸術的なパスサッカーで世界を魅了するカタルーニャの巨人。ボール支配と中央崩しで相手を完全に封じ込める。', defaultTactics:{ formation:'4-3-3', attack:'possession', route:'center', line:'high', press:'high', build:'short' } },
  { id:'psgl', division:'INTL', country:'フランス', homeRegion:'WEU', name:'パリ・ルミエールSG', shortName:'PSG', regionName:'パリ', baseOvr:84.0, budgetEurM:340, color:'#0f172a', accent:'#ef4444', founded:1970, stadium:'パルク・ルミエール', expectation:'欧州制覇', logo:{ shape:'circle', pattern:'sash', icon:'crown' }, desc:'光の都のメガ資本・超高速アタック', history:'莫大な資本と華麗な攻撃タレントを擁するフランスの絶対強豪。圧倒的なスピードと突破力で一瞬のうちに試合を決め切る。', defaultTactics:{ formation:'4-3-3', attack:'short_counter', route:'wings', line:'high', press:'high', build:'short' } },
  { id:'intn', division:'INTL', country:'イタリア', homeRegion:'WEU', name:'インテル・ロンバルディア', shortName:'ILB', regionName:'ミラノ', baseOvr:83.5, budgetEurM:250, color:'#1e3a8a', accent:'#0f172a', founded:1908, stadium:'ロンバルディア・アリーナ', expectation:'欧州上位', logo:{ shape:'circle', pattern:'stripes', icon:'dragon' }, desc:'洗練された3-5-2と鉄壁の切り替え', history:'イタリア伝統の戦術美を極めた3バックの達人。緻密な守備ブロックからWBと2トップが一気に襲いかかる欧州屈指の難敵。', defaultTactics:{ formation:'3-5-2', attack:'short_counter', route:'balanced', line:'mid', press:'mid', build:'short' } },
  { id:'milr', division:'INTL', country:'イタリア', homeRegion:'WEU', name:'ミラノ・ロッソネリAC', shortName:'MRN', regionName:'ミラノ', baseOvr:83.0, budgetEurM:245, color:'#991b1b', accent:'#0f172a', founded:1899, stadium:'サン・ロッソ', expectation:'欧州上位', logo:{ shape:'shield', pattern:'stripes', icon:'bolt' }, desc:'欧州杯の伝説を刻む赤黒の名門', history:'数多の欧州王座を勝ち取ってきた伝統の赤黒軍団。鋭いサイドアタックとエレガントな中盤支配で再び頂点を窺う。', defaultTactics:{ formation:'4-2-3-1', attack:'balanced', route:'wings', line:'mid', press:'high', build:'short' } },
  { id:'amdr', division:'INTL', country:'スペイン', homeRegion:'WEU', name:'アトレティコ・カスティーリャ', shortName:'AMC', regionName:'マドリード', baseOvr:82.5, budgetEurM:235, color:'#dc2626', accent:'#1e3a8a', founded:1903, stadium:'エスタディオ・メトロ', expectation:'欧州上位', logo:{ shape:'shield', pattern:'stripes', icon:'castle' }, desc:'鉄血の堅守速攻・欧州屈指の難攻不落', history:'闘志と献身を体現する堅守速攻の申し子。強固なブロックと一撃必殺のカウンターで、いかなる強豪をも地獄へ引きずり込む。', defaultTactics:{ formation:'4-4-2', attack:'long_counter', route:'balanced', line:'low', press:'mid', build:'direct' } },
  { id:'bvbd', division:'INTL', country:'ドイツ', homeRegion:'WEU', name:'ドルトムント・ゲルプBV', shortName:'DGB', regionName:'ドルトムント', baseOvr:82.0, budgetEurM:215, color:'#eab308', accent:'#0f172a', founded:1909, stadium:'ゲルプ・パルク', expectation:'GL突破', logo:{ shape:'circle', pattern:'solid', icon:'bolt' }, desc:'黄色い壁と超絶スピードの若手軍団', history:'熱狂的な大観衆と世界最高クラスの若手育成・発掘力を持つドイツの雄。目にも留まらぬ高速カウンターで欧州強豪を撃破する。', defaultTactics:{ formation:'4-2-3-1', attack:'short_counter', route:'wings', line:'high', press:'high', build:'direct' } },
  { id:'jtur', division:'INTL', country:'イタリア', homeRegion:'WEU', name:'トリノ・ビアンコネリFC', shortName:'TBN', regionName:'トリノ', baseOvr:82.0, budgetEurM:230, color:'#334155', accent:'#f8fafc', founded:1897, stadium:'ビアンコ・スタジアム', expectation:'GL突破', logo:{ shape:'crest', pattern:'stripes', icon:'lion' }, desc:'勝利への執念と重厚なゲーム管理', history:'イタリア最多クラスの国内王座を誇る白黒の老貴婦人。試合運びの巧みさと堅い守備組織はトーナメントで無類の強さを誇る。', defaultTactics:{ formation:'3-5-2', attack:'balanced', route:'balanced', line:'low', press:'mid', build:'short' } },
  { id:'bnfl', division:'INTL', country:'ポルトガル', homeRegion:'WEU', name:'リスボン・アギアスSL', shortName:'LBA', regionName:'リスボン', baseOvr:81.0, budgetEurM:190, color:'#b91c1c', accent:'#f8fafc', founded:1904, stadium:'エスタディオ・ダ・ルス', expectation:'GL突破', logo:{ shape:'crest', pattern:'solid', icon:'hawk' }, desc:'南米ルートと屈指のアカデミーの宝庫', history:'欧州と南米を結ぶスカウト網と最高峰の育成組織で世界基準のテクニシャンを絶え間なく生み出すポルトガルの名門。', defaultTactics:{ formation:'4-2-3-1', attack:'possession', route:'wings', line:'high', press:'high', build:'short' } },
  { id:'ajxa', division:'INTL', country:'オランダ', homeRegion:'WEU', name:'アムステルダム・オラニエFC', shortName:'AOF', regionName:'アムステルダム', baseOvr:80.5, budgetEurM:185, color:'#ef4444', accent:'#f8fafc', founded:1900, stadium:'オラニエ・アレーナ', expectation:'GL突破', logo:{ shape:'circle', pattern:'sash', icon:'oak' }, desc:'トータルフットボールの系譜を継ぐ名門', history:'美しく攻撃的なパスワークと若手の抜擢で一時代を築き続けてきたオランダの象徴。創造性あふれる中盤と高いラインが武器。', defaultTactics:{ formation:'4-3-3', attack:'possession', route:'balanced', line:'high', press:'high', build:'short' } },
  { id:'olmr', division:'INTL', country:'フランス', homeRegion:'WEU', name:'マルセイユ・アズールOM', shortName:'MAO', regionName:'マルセイユ', baseOvr:80.0, budgetEurM:180, color:'#0ea5e9', accent:'#f8fafc', founded:1899, stadium:'ヴェロ・アズール', expectation:'GL突破', logo:{ shape:'shield', pattern:'sash', icon:'anchor' }, desc:'地中海の熱狂と不屈の闘争心', history:'フランス屈指の熱狂的サポーターに支えられる港町の名門。アグレッシブなハイプレスと激しい球際でホームの戦いに絶対の自信を持つ。', defaultTactics:{ formation:'4-3-3', attack:'short_counter', route:'wings', line:'mid', press:'high', build:'direct' } },
];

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

const RAND_CITIES: [string, string][] = [
  ['ケンブリッジ', 'CAM'], ['バース', 'BTH'], ['コーンウォール', 'CNW'], ['チェスター', 'CHS'],
  ['ダラム', 'DUR'], ['カンブリア', 'CMB'], ['サセックス', 'SSX'], ['エセックス', 'ESX'],
  ['バークシャー', 'BRK'], ['リンカン', 'LNC'], ['グロスター', 'GLO'], ['ヘレフォード', 'HFD'],
  ['ダービーシャー', 'DBY'], ['サマセット', 'SMS'], ['シュロップシャー', 'SHR'], ['ケント', 'KNT'],
];
const RAND_SUFFIXES: [string, string][] = [
  ['アスレチック', 'ATH'], ['ワンダラーズ', 'WND'], ['ローヴァーズ', 'RVR'], ['アルビオン', 'ALB'],
  ['シティFC', 'CTY'], ['タウンFC', 'TWN'], ['ユナイテッド', 'UTD'], ['レンジャーズ', 'RNG'],
  ['フェニックスFC', 'PHX'], ['ヴァイキングス', 'VIK'], ['レガシーFC', 'LGC'], ['スターズFC', 'STR'],
];
const RAND_STADIUMS = ['パーク', 'アリーナ', 'グラウンド', 'スタジアム', 'ロード', 'ゲート', 'フィールド'];
const ATTACK_LABELS_JP: Record<Tactics['attack'], string> = {
  possession: 'ポゼッション',
  short_counter: 'ショートカウンター',
  long_counter: 'ロングカウンター',
  balanced: 'バランス攻撃',
};

export function generateRandomClubMaster(division: import('./types').DomesticDivision = 'D3'): ClubMaster {
  const pickOne = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
  const [city, cCode] = pickOne(RAND_CITIES);
  const [suf, sCode] = pickOne(RAND_SUFFIXES);
  const [color, accent] = pickOne(CLUB_PALETTES);
  const name = `${city}・${suf}`;
  const shortName = `${cCode.slice(0, 2)}${sCode.slice(0, 1)}`.toUpperCase();
  const baseOvr =
    division === 'D1'
      ? Math.round((73.5 + Math.random() * 6.0) * 2) / 2
      : division === 'D2'
      ? Math.round((66.0 + Math.random() * 5.5) * 2) / 2
      : Math.round((59.5 + Math.random() * 5.0) * 2) / 2;
  const budgetEurM =
    division === 'D1'
      ? Math.round(110 + (baseOvr - 73.5) * 18 + (Math.random() * 20 - 10))
      : division === 'D2'
      ? Math.round(23 + (baseOvr - 66.0) * 4.2 + (Math.random() * 4 - 2))
      : Math.round(10 + (baseOvr - 59.5) * 1.8 + (Math.random() * 2 - 1));
  const formation = pickOne<FormationName>(['4-3-3', '4-2-3-1', '4-4-2', '3-5-2', '5-3-2']);
  const attack = pickOne<Tactics['attack']>(['possession', 'short_counter', 'long_counter', 'balanced']);
  const line = pickOne<Tactics['line']>(['high', 'mid', 'low']);
  const press = pickOne<Tactics['press']>(['high', 'mid', 'low']);
  const build: Tactics['build'] = attack === 'possession' ? 'short' : pickOne(['short', 'direct']);
  const route = pickOne<Tactics['route']>(['balanced', 'wings', 'center']);
  const histories = [
    `${city}の地元サポーターと若手実業家たちが「ゼロから欧州王者を創る」と掲げて2026年に創設した新興クラブ。歴史はまだ真っ白だが、最新データ育成とアカデミー投資を軸にリーグへ新風を吹き込む。`,
    `長らくアマチュアリーグで愛されてきた${city}の地域クラブが、市民出資プロジェクトを経てついにプロリーグ参入を果たした。${name}の名のもと、生え抜き若手とともに下剋上の物語を紡ぐ。`,
    `世界各国の埋もれた原石を発掘・育成する新コンセプトで誕生した${city}の野心派クラブ。既存の常識にとらわれない戦術と大胆な選手起用で、名門クラブの牙城を脅かす存在を目指す。`,
  ];
  const expectation =
    division === 'D1'
      ? baseOvr >= 78 ? '上位フィニッシュ' : baseOvr >= 75.5 ? '中位安定' : 'D1残留'
      : division === 'D2'
      ? baseOvr >= 70.5 ? '昇格争い' : baseOvr >= 68.5 ? '中位上位・育成' : 'D2残留・新興挑戦'
      : baseOvr >= 63.5 ? 'D2昇格挑戦' : baseOvr >= 61.5 ? '中位安定・育成' : 'D3残留・ゼロから再建';
  return {
    id: `custom_${Date.now().toString(36).slice(-4)}_${Math.floor(Math.random() * 99)}`,
    isCustom: true,
    division,
    country: 'イングランド',
    homeRegion: 'ENG',
    name,
    shortName,
    regionName: city,
    baseOvr,
    budgetEurM: Math.max(8, budgetEurM),
    color,
    accent,
    founded: 2026,
    stadium: `${city}・${pickOne(RAND_STADIUMS)}`,
    expectation,
    logo: {
      shape: pickOne(CLUB_LOGO_SHAPES),
      pattern: pickOne(CLUB_LOGO_PATTERNS),
      icon: pickOne(CLUB_LOGO_ICONS),
    },
    desc: `${ATTACK_LABELS_JP[attack]}・新規創設`,
    history: pickOne(histories),
    defaultTactics: { formation, attack, route, line, press, build },
  };
}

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

