// FC 26 プレイスタイル＆特性を参考にした厳選29種スキル体系（通常：銀 / プラス＋：金 / 性格・特性）
import type { PlayerAttributes, Position, Region } from './types';

export type SkillCategory = 'shooting' | 'passing' | 'defense' | 'control' | 'gk' | 'trait';

export interface SkillDefinition {
  name: string;
  /** レア（金色）上位版の固有名称（性格・特性はなし） */
  rareName?: string;
  category: SkillCategory;
  /** 通常(銀)→レア(金)の上位版を持つか（性格・特性はfalse） */
  hasPlus: boolean;
  /** 通常版の効果説明（具体的な内部倍率・確率は伏せた表現） */
  desc: string;
  /** レア(金)の効果説明 */
  plusDesc?: string;
  /** 出やすい地域（スカウト・地域色付け用） */
  preferredRegions?: Region[];
  /** 自然付与時の適性条件 */
  gate: (p: { mainPosition: Position; age: number; attributes: PlayerAttributes }) => boolean;
}

export const SKILL_CATEGORY_LABELS: Record<SkillCategory, string> = {
  shooting: 'シュート',
  passing: 'パス',
  defense: 'ディフェンス',
  control: 'コントロール＆運動量',
  gk: 'ゴールキーパー',
  trait: '性格・特性',
};

/** 厳選29種（プレイスタイル24種＋性格・特性5種、負傷癖なし） */
export const SKILL_DEFS: SkillDefinition[] = [
  // ===== シュート (5) =====
  {
    name: '高精度',
    rareName: 'スナイパー',
    category: 'shooting',
    hasPlus: true,
    desc: 'ペナルティエリア内外からコースを突く正確なシュートを放ち、決定力が高まる。',
    plusDesc: '圧巻の精度とカーブでGKの手が届かない隅へ確実に流し込む極上のフィニッシュ。',
    preferredRegions: ['WEU', 'SAM'],
    gate: (p) => p.mainPosition !== 'GK' && p.attributes.finishing >= 71,
  },
  {
    name: 'パワーシュート',
    rareName: 'キャノン砲',
    category: 'shooting',
    hasPlus: true,
    desc: 'エリア外からでも強烈な弾道のミドルシュートを撃ち込み、遠目からの得点を狙える。',
    plusDesc: 'GKが弾ききれない規格外の弾丸ミドル。エリア外がそのまま得点圏になる。',
    preferredRegions: ['EEU', 'ENG', 'AFR'],
    gate: (p) => p.mainPosition !== 'GK' && p.attributes.shotPower >= 73,
  },
  {
    name: '精密ヘディング',
    rareName: '空中の覇者',
    category: 'shooting',
    hasPlus: true,
    desc: 'クロスやコーナーキックからのヘディング精度と威力が高まる。',
    plusDesc: '空中戦で競り勝ち、叩きつけるような決定的なヘッドを量産する。',
    preferredRegions: ['EEU', 'ENG'],
    gate: (p) => p.mainPosition !== 'GK' && p.attributes.aerial >= 72 && p.attributes.finishing >= 62,
  },
  {
    name: 'セッター',
    rareName: '魔球キッカー',
    category: 'shooting',
    hasPlus: true,
    desc: '直接フリーキックやコーナーキックの精度・変化が高まり、セットプレーの脅威が増す。',
    plusDesc: '壁を越えて鋭く落ちる極上のセットプレー。一振りで試合を動かせる名手。',
    preferredRegions: ['SAM', 'WEU', 'EAS'],
    gate: (p) => p.mainPosition !== 'GK' && p.attributes.setPiece >= 72,
  },
  {
    name: 'ゲームチェンジャー',
    rareName: '千両役者',
    category: 'shooting',
    hasPlus: true,
    desc: '試合終盤や接戦の局面で勝負強さを発揮し、トリッキーな一撃で流れを変える。',
    plusDesc: '大一番や土壇場で劇的な決勝弾を生み出す稀代の勝負師。',
    preferredRegions: ['SAM', 'AFR'],
    gate: (p) => p.mainPosition !== 'GK' && p.attributes.composure >= 72 && (p.attributes.finishing >= 68 || p.attributes.dribbling >= 72),
  },

  // ===== パス (5) =====
  {
    name: '鋭いパス',
    rareName: '針穴の魔術師',
    category: 'passing',
    hasPlus: true,
    desc: 'DFラインの背後を突き刺すスルーパスの精度が高く、高速カウンターの起点になる。',
    plusDesc: '針の穴を通すような極上のスルーパスで、味方をGKとの1対1へ導く。',
    preferredRegions: ['WEU', 'EAS', 'SAM'],
    gate: (p) => p.mainPosition !== 'GK' && p.attributes.vision >= 72 && p.attributes.shortPass >= 70,
  },
  {
    name: 'ティキタカ',
    rareName: 'マエストロ',
    category: 'passing',
    hasPlus: true,
    desc: '狭い局面でもダイレクトなショートパスを正確に繋ぎ、中盤支配と中央崩しを強化。',
    plusDesc: '息を呑むワンタッチ連携で相手のプレスを完全に無効化し、中央をこじ開ける。',
    preferredRegions: ['WEU', 'EAS'],
    gate: (p) => p.mainPosition !== 'GK' && p.attributes.shortPass >= 73,
  },
  {
    name: 'ロブの達人',
    rareName: '神眼フィード',
    category: 'passing',
    hasPlus: true,
    desc: '正確なロングフィードと浮き球パスで一気にサイドや前線へ展開できる。',
    plusDesc: '自陣深くからピンポイントで前線へ届ける極上のロングパスで局面を一変させる。',
    preferredRegions: ['ENG', 'WEU', 'EEU'],
    gate: (p) => p.mainPosition !== 'GK' && p.attributes.longPass >= 73,
  },
  {
    name: '大胆なパス',
    rareName: '黄金のクロス',
    category: 'passing',
    hasPlus: true,
    desc: '速く曲がる高精度クロスを供給し、サイド攻撃からの決定機を大きく増やす。',
    plusDesc: 'GKとDFの間の最も危険なコースへ鋭いクロスを連発するサイドの支配者。',
    preferredRegions: ['ENG', 'NAM', 'WEU'],
    gate: (p) => p.mainPosition !== 'GK' && p.attributes.crossing >= 72,
  },
  {
    name: '独創',
    rareName: 'ファンタジスタ',
    category: 'passing',
    hasPlus: true,
    desc: '相手の意表を突く創造的なラストパスで、堅い守備ブロックに風穴を開ける。',
    plusDesc: '誰にも見えないパスコースを切り拓く天才的な閃きで決定機を創り出す。',
    preferredRegions: ['SAM', 'WEU'],
    gate: (p) => p.mainPosition !== 'GK' && p.attributes.vision >= 74 && p.attributes.dribbling >= 70,
  },

  // ===== ディフェンス (5) =====
  {
    name: '予測',
    rareName: '鉄壁の読み',
    category: 'defense',
    hasPlus: true,
    desc: '相手の動きを先読みしたクリーンなタックルで、確実に足元からボールを奪い取る。',
    plusDesc: '1対1でほぼ抜かれない鉄壁の読みと奪取力。奪った瞬間から攻撃に転じられる。',
    preferredRegions: ['WEU', 'ENG', 'EAS'],
    gate: (p) => p.mainPosition !== 'GK' && p.attributes.tackling >= 72,
  },
  {
    name: 'パスカット',
    rareName: '完全遮断',
    category: 'defense',
    hasPlus: true,
    desc: '広い予測範囲で相手のパスコースを遮断し、中盤・最終ラインでインターセプトを量産。',
    plusDesc: '相手の縦パスやスルーパスを次々と刈り取り、攻撃の芽を完全に摘み取る。',
    preferredRegions: ['EAS', 'WEU', 'AFR'],
    gate: (p) => p.mainPosition !== 'GK' && p.attributes.interception >= 72,
  },
  {
    name: 'ブロック',
    rareName: '不落の防波堤',
    category: 'defense',
    hasPlus: true,
    desc: 'シュートコースへ素早く身体を投げ出し、決定的な一撃をゴール前で防ぐ。',
    plusDesc: 'ゴールマウス前に立ちはだかる防波堤。枠内シュートを執念のブロックで弾き返す。',
    preferredRegions: ['ENG', 'EEU'],
    gate: (p) => ['CB', 'DMF', 'SB', 'WB'].includes(p.mainPosition) && p.attributes.tackling >= 70 && p.attributes.interception >= 68,
  },
  {
    name: '空中要塞',
    rareName: '絶対制空',
    category: 'defense',
    hasPlus: true,
    desc: '守備時の空中戦で圧倒的な高さを誇り、相手のクロスやセットプレーを跳ね返す。',
    plusDesc: 'ペナルティエリアの制空権を完全掌握。ハイボールからの失点リスクを大幅に抑える。',
    preferredRegions: ['EEU', 'ENG', 'AFR'],
    gate: (p) => ['CB', 'DMF', 'SB'].includes(p.mainPosition) && p.attributes.aerial >= 73,
  },
  {
    name: 'ブルーザー',
    rareName: '鋼鉄の潰し屋',
    category: 'defense',
    hasPlus: true,
    desc: '力強いボディコンタクトでボールホルダーを押し出し、フィジカル勝負で奪い切る。',
    plusDesc: '圧倒的なフィジカルで相手アタッカーを吹き飛ばす無双のボールハンター。',
    preferredRegions: ['AFR', 'ENG', 'EEU'],
    gate: (p) => p.mainPosition !== 'GK' && p.attributes.strength >= 74 && p.attributes.tackling >= 68,
  },

  // ===== コントロール＆運動量 (5) =====
  {
    name: 'テクニカル',
    rareName: '魔術ドリブル',
    category: 'control',
    hasPlus: true,
    desc: '細かなボールタッチと鋭い切り返しで、狭いエリアでも相手DFをかわして運べる。',
    plusDesc: '足元に吸い付くような極上のドリブルで複数人を翻弄し、決定機へ持ち込む。',
    preferredRegions: ['SAM', 'WEU', 'EAS'],
    gate: (p) => p.mainPosition !== 'GK' && p.attributes.dribbling >= 73,
  },
  {
    name: '迅速',
    rareName: '電光石火',
    category: 'control',
    hasPlus: true,
    desc: 'トップスピードに乗った縦へのドリブル突破で相手DFを置き去りにする。',
    plusDesc: '一瞬の加速で裏へ抜け出し、誰も追いつけない独走カウンターを仕掛ける。',
    preferredRegions: ['AFR', 'NAM', 'SAM'],
    gate: (p) => p.mainPosition !== 'GK' && p.attributes.speed >= 75 && p.attributes.agility >= 70,
  },
  {
    name: 'トラッパー',
    rareName: '至高のトラップ',
    category: 'control',
    hasPlus: true,
    desc: '難しいパスもピタリと足元に収め、次のシュートやパスへ滑らかに移行できる。',
    plusDesc: 'ファーストタッチ一つで相手DFを置き去りにする至高のボールコントロール。',
    preferredRegions: ['EAS', 'WEU', 'SAM'],
    gate: (p) => p.mainPosition !== 'GK' && p.attributes.dribbling >= 70 && p.attributes.composure >= 70,
  },
  {
    name: 'シールド',
    rareName: '不動のキープ',
    category: 'control',
    hasPlus: true,
    desc: '相手の激しいプレスを受けても身体を上手く使ってボールを失わずキープできる。',
    plusDesc: '囲まれても奪われない抜群のキープ力で、チームの攻撃に確かな時間を作る。',
    preferredRegions: ['WEU', 'AFR', 'SAM'],
    gate: (p) => p.mainPosition !== 'GK' && p.attributes.strength >= 70 && p.attributes.composure >= 70,
  },
  {
    name: '容赦なし',
    rareName: '鉄の心臓',
    category: 'control',
    hasPlus: true,
    desc: '試合終盤までスタミナが落ちにくく、ハイプレスや攻守の往復を支え続ける。',
    plusDesc: '90分フル稼働しても運動量が衰えない鉄のエンジン。チーム全体のプレス強度も高まる。',
    preferredRegions: ['EAS', 'ENG', 'NAM', 'AFR'],
    gate: (p) => p.mainPosition !== 'GK' && p.attributes.stamina >= 74,
  },

  // ===== ゴールキーパー (4) =====
  {
    name: '1v1接近戦',
    rareName: '至近距離の壁',
    category: 'gk',
    hasPlus: true,
    desc: '抜け出された相手へ果敢に間合いを詰め、至近距離のシュートを身体を張って防ぐ。',
    plusDesc: '絶体絶命の1対1を驚異的な反応と飛び出しで何度も止める守護の要。',
    preferredRegions: ['WEU', 'SAM', 'EAS'],
    gate: (p) => p.mainPosition === 'GK' && p.attributes.gkSaving >= 72,
  },
  {
    name: '守護神',
    rareName: '難攻不落',
    category: 'gk',
    hasPlus: true,
    desc: '鋭いダイビングでコースを突くミドルシュートや直接FKを指先で弾き出す。',
    plusDesc: '入ったと思われた一撃をことごとく防ぐ超人的なセービング範囲。',
    preferredRegions: ['EEU', 'WEU', 'ENG'],
    gate: (p) => p.mainPosition === 'GK' && p.attributes.gkSaving >= 74,
  },
  {
    name: 'クロス対応',
    rareName: 'エリアの支配者',
    category: 'gk',
    hasPlus: true,
    desc: 'エリア内へのクロスやコーナーキックに力強く飛び出し、確実にキャッチ・クリアする。',
    plusDesc: 'ハイボールとセットプレーの脅威を完全に封じ込める圧倒的なエリア支配力。',
    preferredRegions: ['EEU', 'ENG'],
    gate: (p) => p.mainPosition === 'GK' && p.attributes.gkHandling >= 72,
  },
  {
    name: '遠方スロー',
    rareName: '電撃フィード',
    category: 'gk',
    hasPlus: true,
    desc: 'キャッチ直後から素早く遠くへボールを配球し、相手の陣形が整う前に反撃を開始できる。',
    plusDesc: '守備から一瞬で決定的な高速カウンターへ繋げる正確無比なロングフィード＆スロー。',
    preferredRegions: ['SAM', 'WEU', 'NAM'],
    gate: (p) => p.mainPosition === 'GK' && p.attributes.gkKicking >= 71,
  },

  // ===== 性格・特性 (5) ※通常ティアのみ =====
  {
    name: 'リーダーシップ',
    category: 'trait',
    hasPlus: false,
    desc: 'ピッチ上でチームを鼓舞・統率し、試合全体のパフォーマンスと安定感を底上げする。',
    preferredRegions: ['ENG', 'WEU', 'EAS'],
    gate: (p) => p.age >= 25 && p.attributes.composure >= 72,
  },
  {
    name: '鉄人',
    category: 'trait',
    hasPlus: false,
    desc: '頑強な身体と高い自己管理で怪我をしにくく、連戦での疲労回復も早い。試合中の消耗も抑える。',
    preferredRegions: ['ENG', 'EAS', 'EEU'],
    gate: (p) => p.attributes.stamina >= 70,
  },
  {
    name: 'スーパーサブ',
    category: 'trait',
    hasPlus: false,
    desc: '後半からの途中出場で真価を発揮し、疲れた相手守備陣を切り裂く切り札。',
    preferredRegions: ['SAM', 'EAS', 'AFR', 'NAM'],
    gate: (p) => p.mainPosition !== 'GK',
  },
  {
    name: 'チームプレイヤー',
    category: 'trait',
    hasPlus: false,
    desc: '献身的な振る舞いでチームへの順応が早く、ピッチ上の連携力を高める。',
    preferredRegions: ['EAS', 'WEU', 'ENG'],
    gate: (p) => p.attributes.composure >= 66,
  },
  {
    name: 'クラブの象徴',
    category: 'trait',
    hasPlus: false,
    desc: 'クラブへの強い愛着を持ち、ホーム戦や接戦で底力を発揮。他クラブへの移籍も選びにくい。',
    preferredRegions: ['ENG', 'WEU'],
    gate: (p) => p.age >= 24 && p.attributes.composure >= 70,
  },
];

export const SKILL_DEF_MAP: Record<string, SkillDefinition> = Object.fromEntries(
  SKILL_DEFS.map((d) => [d.name, d])
);

/** 旧スキル名 → 新スキル名マッピング（過去セーブデータのシームレス移行用） */
const LEGACY_SKILL_MAP: Record<string, string> = {
  決定機の鬼: '高精度',
  ミドル砲: 'パワーシュート',
  ピンポイントクロス: '大胆なパス',
  エアバトルの覇者: '精密ヘディング',
  ファーストタッチの魔術師: 'トラッパー',
  スピードスター: '迅速',
  FK職人: 'セッター',
  キラーパス: '鋭いパス',
  ロングフィード名人: 'ロブの達人',
  インターセプト職人: 'パスカット',
  対人の壁: '予測',
  スライディング名人: 'ブロック',
  無尽蔵の肺: '容赦なし',
  プレスリーダー: '容赦なし',
  ライン統率: '空中要塞',
  PKストッパー: '1v1接近戦',
  神セーブ: '守護神',
  ハイボールの守護神: 'クロス対応',
  キャプテンシー: 'リーダーシップ',
  ビッグマッチ男: 'ゲームチェンジャー',
  ムードメーカー: 'チームプレイヤー',
  クラッチプレーヤー: 'ゲームチェンジャー',
};

export const RARE_TO_BASE_MAP: Record<string, string> = {};
export const BASE_TO_RARE_MAP: Record<string, string> = {};
for (const def of SKILL_DEFS) {
  if (def.hasPlus && def.rareName) {
    RARE_TO_BASE_MAP[def.rareName] = def.name;
    BASE_TO_RARE_MAP[def.name] = def.rareName;
  }
}

/** 旧セーブデータの `*＋` 表記マイグレーション専用サフィックス */
export const PLUS_SUFFIX = '＋';

export function isPlusSkill(skill: string): boolean {
  if (typeof skill !== 'string') return false;
  return Boolean(RARE_TO_BASE_MAP[skill]) || skill.endsWith(PLUS_SUFFIX);
}

export function baseSkillName(skill: string): string {
  if (typeof skill !== 'string') return '';
  if (RARE_TO_BASE_MAP[skill]) return RARE_TO_BASE_MAP[skill];
  return skill.endsWith(PLUS_SUFFIX) ? skill.slice(0, -PLUS_SUFFIX.length) : skill;
}

export function toPlusSkill(baseName: string): string {
  const b = baseSkillName(baseName);
  return BASE_TO_RARE_MAP[b] || b;
}

export function getSkillDef(skill: string): SkillDefinition | undefined {
  return SKILL_DEF_MAP[baseSkillName(skill)];
}

export function getSkillTier(skill: string): 'plus' | 'normal' | 'trait' {
  if (isPlusSkill(skill)) return 'plus';
  const def = getSkillDef(skill);
  return def?.category === 'trait' ? 'trait' : 'normal';
}

export function getSkillDescription(skill: string): string {
  const def = getSkillDef(skill);
  if (!def) return '';
  if (isPlusSkill(skill) && def.plusDesc) return def.plusDesc;
  return def.desc;
}

/** 特定スキルの所持レベルを返す（0: なし / 1: 通常(銀) / 2: レア(金)） */
export function getSkillLevel(skills: string[] | undefined, baseName: string): 0 | 1 | 2 {
  if (!skills || skills.length === 0) return 0;
  const rare = BASE_TO_RARE_MAP[baseName];
  if ((rare && skills.includes(rare)) || skills.includes(`${baseName}${PLUS_SUFFIX}`)) return 2;
  if (skills.includes(baseName)) return 1;
  return 0;
}

/** 特定スキルの非線形パワー係数（0: なし / 1.0: 通常(銀) / 2.8: レア(金)） */
export function getSkillPower(skills: string[] | undefined, baseName: string): number {
  const lv = getSkillLevel(skills, baseName);
  return lv === 2 ? 2.8 : lv === 1 ? 1.0 : 0;
}

/** チームXI内の特定スキル合計パワー（通常=1.0, レア(金)=2.8） */
export function sumSkillPower(xi: { skills?: string[] }[], baseName: string): number {
  let sum = 0;
  for (const p of xi) sum += getSkillPower(p.skills, baseName);
  return sum;
}

export function countPlusSkills(skills: string[] | undefined): number {
  return (skills || []).filter(isPlusSkill).length;
}

/**
 * スキル配列を正規化・旧スキル移行（旧名称および旧`*＋`表記→新レア名称）・重複除去
 * レア(金)を先頭、通常(銀)、特性の順で見やすく整列する
 */
export function normalizeSkills(raw: string[] | undefined): string[] {
  if (!Array.isArray(raw)) return [];
  const bestByBase = new Map<string, string>();
  for (const item of raw) {
    if (typeof item !== 'string' || !item.trim()) continue;
    const plus = isPlusSkill(item);
    const rawBase = baseSkillName(item);
    const mappedBase = LEGACY_SKILL_MAP[rawBase] || rawBase;
    const def = SKILL_DEF_MAP[mappedBase];
    if (!def) continue;
    const finalName = plus && def.hasPlus ? toPlusSkill(mappedBase) : mappedBase;
    const prev = bestByBase.get(mappedBase);
    if (!prev || (!isPlusSkill(prev) && isPlusSkill(finalName))) {
      bestByBase.set(mappedBase, finalName);
    }
  }
  const order = (s: string) => (isPlusSkill(s) ? 0 : getSkillTier(s) === 'normal' ? 1 : 2);
  return Array.from(bestByBase.values()).sort((a, b) => order(a) - order(b));
}

export interface InheritableSkillOption {
  /** 師匠が持つ元のスキル名 */
  mentorSkill: string;
  /** ベーススキル名 */
  baseName: string;
  /**
   * - upgrade_plus: 弟子が既に下位スキルを持っており、レアスキルへの継承確率UP
   * - from_plus: 師匠がレアスキルを持ち、弟子は未所持（下位なしでも低確率で直接継承）
   * - normal: 師匠が通常(銀)を持ち、弟子は未所持
   * - trait: 性格・特性の継承
   */
  kind: 'upgrade_plus' | 'from_plus' | 'normal' | 'trait';
  /** プレビュー表示用のわかりやすいラベル */
  previewLabel: string;
}

/** 師弟関係の継承確率（内部計算用：UIには具体値を露出しない） */
export function getMentoringInheritRate(
  kind: InheritableSkillOption['kind'],
  sameGroup: boolean
): number {
  if (kind === 'from_plus') return sameGroup ? 0.09 : 0.07;
  if (kind === 'upgrade_plus') return sameGroup ? 0.17 : 0.13;
  return sameGroup ? 0.22 : 0.17;
}

/**
 * 師弟関係で継承・進化可能なスキル一覧を算出（師弟で増える分は上限なし）
 */
export function getInheritableSkillOptions(
  mentorSkills: string[] | undefined,
  menteeSkills: string[] | undefined
): InheritableSkillOption[] {
  const mNorm = normalizeSkills(mentorSkills);
  const yNorm = normalizeSkills(menteeSkills);
  const list: InheritableSkillOption[] = [];

  for (const ms of mNorm) {
    const base = baseSkillName(ms);
    const mLv = isPlusSkill(ms) ? 2 : 1;
    const yLv = getSkillLevel(yNorm, base);
    const def = SKILL_DEF_MAP[base];
    if (!def) continue;

    if (mLv === 2) {
      if (yLv === 2) continue; // 既にレア所持
      const rareName = toPlusSkill(base);
      if (yLv === 1) {
        list.push({
          mentorSkill: ms,
          baseName: base,
          kind: 'upgrade_plus',
          previewLabel: `${base} → ${rareName}（下位所持・継承率UP）`,
        });
      } else {
        list.push({
          mentorSkill: ms,
          baseName: base,
          kind: 'from_plus',
          previewLabel: `${rareName}（レア直接継承・低確率）`,
        });
      }
    } else {
      if (yLv >= 1) continue; // 既に通常以上所持
      list.push({
        mentorSkill: ms,
        baseName: base,
        kind: def.category === 'trait' ? 'trait' : 'normal',
        previewLabel: base,
      });
    }
  }
  return list;
}

/** 弟子に継承・進化スキルを1つ付与して、正規化済み配列と付与結果メッセージを返す */
export function applyInheritedSkill(
  menteeSkills: string[],
  option: InheritableSkillOption,
  _unusedRoll = 0
): { nextSkills: string[]; gainedSkill: string; upgraded: boolean; directPlus: boolean } {
  const next = [...normalizeSkills(menteeSkills)];
  if (option.kind === 'upgrade_plus') {
    const rareName = toPlusSkill(option.baseName);
    const filtered = next.filter((s) => baseSkillName(s) !== option.baseName);
    filtered.push(rareName);
    return { nextSkills: normalizeSkills(filtered), gainedSkill: rareName, upgraded: true, directPlus: false };
  }
  if (option.kind === 'from_plus') {
    const rareName = toPlusSkill(option.baseName);
    next.push(rareName);
    return { nextSkills: normalizeSkills(next), gainedSkill: rareName, upgraded: false, directPlus: true };
  }
  next.push(option.baseName);
  return { nextSkills: normalizeSkills(next), gainedSkill: option.baseName, upgraded: false, directPlus: false };
}

/** 選手生成時の自然スキル抽選（自然枠は最大4個まで、レア(金)は限られた選手のみ） */
export function rollGeneratedSkills(params: {
  mainPosition: Position;
  age: number;
  ovr: number;
  potentialAbility: number;
  growthType: string;
  region: Region;
  attributes: PlayerAttributes;
  /** 移籍市場の目玉枠・熟練師匠枠など強制レア度ヒント */
  allowRarePlusBoost?: boolean;
  isAcademy?: boolean;
}): string[] {
  const { mainPosition, age, ovr, potentialAbility, growthType, region, attributes, allowRarePlusBoost, isAcademy } = params;
  const maxNatural = 4;
  const ageCap = isAcademy
    ? growthType === 'genius' ? 2 : 1
    : age <= 19
    ? growthType === 'genius' ? 2 : 1
    : age <= 24
    ? 2
    : age <= 30
    ? 3
    : 4;
  const ovrBonus = ovr >= 82 ? 1 : ovr >= 76 && Math.random() < 0.5 ? 1 : 0;
  const targetCount = Math.min(maxNatural, ageCap, Math.floor(Math.random() * (ageCap + 1)) + ovrBonus);

  // 適性条件を満たす候補（地域ゆかりのスキルは出やすく重み付け）
  const eligible = SKILL_DEFS.filter((d) => d.gate({ mainPosition, age, attributes }));
  const weighted: SkillDefinition[] = [];
  for (const d of eligible) {
    weighted.push(d);
    if (d.preferredRegions?.includes(region)) weighted.push(d);
  }

  const pickedDefs: SkillDefinition[] = [];
  const usedNames = new Set<string>();
  let guard = 0;
  while (pickedDefs.length < targetCount && weighted.length > 0 && guard < 40) {
    guard++;
    const idx = Math.floor(Math.random() * weighted.length);
    const cand = weighted[idx];
    if (usedNames.has(cand.name)) continue;
    usedNames.add(cand.name);
    pickedDefs.push(cand);
  }

  // ===== レア(金)スキル抽選（限られた選手のみ） =====
  let plusChance = 0;
  if (isAcademy) {
    // アカデミーはごく稀に「世代の宝」としてレア(金)持ちが誕生（天才型や超逸材に限定）
    if (growthType === 'genius' && potentialAbility >= 85) plusChance = 0.08;
    else if (potentialAbility >= 88) plusChance = 0.04;
    else if (potentialAbility >= 83) plusChance = 0.015;
  } else {
    // 一般トップ選手：D1トップスター・熟練名手・天才型のみ限定的に所持
    if (ovr >= 85) plusChance = 0.55;
    else if (ovr >= 81) plusChance = 0.28;
    else if (ovr >= 78 && age >= 27) plusChance = 0.14;
    else if (growthType === 'genius' && potentialAbility >= 87) plusChance = 0.16;
    if (allowRarePlusBoost) plusChance = Math.max(plusChance, 0.72);
  }

  const result: string[] = [];
  let plusAssigned = 0;
  // 最大レア(金)数（通常1個、OVR86以上の超ワールドクラスのみ極稀に2個）
  const maxPlus = !isAcademy && ovr >= 86 ? 2 : 1;

  for (const def of pickedDefs) {
    if (def.hasPlus && plusAssigned < maxPlus && Math.random() < plusChance) {
      result.push(toPlusSkill(def.name));
      plusAssigned++;
      plusChance *= 0.22; // 2個目は極めて希少
    } else {
      result.push(def.name);
    }
  }

  // アカデミー超逸材・市場目玉でスキル0個だったがレア抽選に当選した場合は適性プレイスタイルを1つレアで付与
  if (plusAssigned === 0 && plusChance > 0 && Math.random() < plusChance * 0.45 && result.length < maxNatural) {
    const plusCands = eligible.filter((d) => d.hasPlus && !usedNames.has(d.name));
    if (plusCands.length > 0) {
      const chosen = plusCands[Math.floor(Math.random() * plusCands.length)];
      result.push(toPlusSkill(chosen.name));
    }
  }

  return normalizeSkills(result);
}
