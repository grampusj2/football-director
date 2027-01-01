// 欧州5大リーグ＋欧州中堅選抜（計6リーグ・144クラブ）マスタ定義
import type { ClubLogoConfig, DomesticDivision, LeagueId, Region, Tactics } from './types';
import type { ClubMaster } from './constants';

export interface LeagueConfig {
  id: LeagueId;
  name: string;
  shortName: string;
  country: string;
  homeRegion: Region;
  divisions: DomesticDivision[];
  divisionLabels: Partial<Record<DomesticDivision, string>>;
  cupName: string;
  intlSlots: number;
  prestige: number; // 86〜100
  accentColor: string;
}

export const LEAGUE_ORDER: LeagueId[] = ['ENG', 'ESP', 'GER', 'ITA', 'FRA', 'EUR'];

export const LEAGUE_CONFIGS: Record<LeagueId, LeagueConfig> = {
  ENG: {
    id: 'ENG',
    name: 'イングランド',
    shortName: 'ENG',
    country: 'イングランド',
    homeRegion: 'ENG',
    divisions: ['D1', 'D2', 'D3', 'D4'],
    divisionLabels: { D1: 'プレミアリーグ', D2: 'チャンピオンシップ', D3: 'リーグ1', D4: 'リーグ2' },
    cupName: 'ロイヤルカップ',
    intlSlots: 3,
    prestige: 100,
    accentColor: '#38bdf8',
  },
  ESP: {
    id: 'ESP',
    name: 'スペイン',
    shortName: 'ESP',
    country: 'スペイン',
    homeRegion: 'WEU',
    divisions: ['D1', 'D2'],
    divisionLabels: { D1: 'リーガ1部', D2: 'リーガ2部' },
    cupName: 'コパ・デル・ソル',
    intlSlots: 3,
    prestige: 98,
    accentColor: '#f59e0b',
  },
  GER: {
    id: 'GER',
    name: 'ドイツ',
    shortName: 'GER',
    country: 'ドイツ',
    homeRegion: 'WEU',
    divisions: ['D1', 'D2'],
    divisionLabels: { D1: 'ブンデス1部', D2: 'ブンデス2部' },
    cupName: 'カイザーポカール',
    intlSlots: 3,
    prestige: 95,
    accentColor: '#ef4444',
  },
  ITA: {
    id: 'ITA',
    name: 'イタリア',
    shortName: 'ITA',
    country: 'イタリア',
    homeRegion: 'WEU',
    divisions: ['D1', 'D2'],
    divisionLabels: { D1: 'セリエA', D2: 'セリエB' },
    cupName: 'コッパ・イタリア',
    intlSlots: 3,
    prestige: 95,
    accentColor: '#22c55e',
  },
  FRA: {
    id: 'FRA',
    name: 'フランス',
    shortName: 'FRA',
    country: 'フランス',
    homeRegion: 'WEU',
    divisions: ['D1', 'D2'],
    divisionLabels: { D1: 'リーグ・アン', D2: 'リーグ・ドゥ' },
    cupName: 'クープ・ド・フランス',
    intlSlots: 2,
    prestige: 90,
    accentColor: '#818cf8',
  },
  EUR: {
    id: 'EUR',
    name: '欧州中堅',
    shortName: 'EUR',
    country: '欧州',
    homeRegion: 'WEU',
    divisions: ['D1'],
    divisionLabels: { D1: '欧州セレクト1部' },
    cupName: 'コンチネンタル杯',
    intlSlots: 2,
    prestige: 86,
    accentColor: '#14b8a6',
  },
};

export function calcInitialReputation(m: Pick<ClubMaster, 'leagueId' | 'division' | 'baseOvr' | 'reputation'>): number {
  if (typeof m.reputation === 'number') return m.reputation;
  const lgPrestige = LEAGUE_CONFIGS[m.leagueId]?.prestige ?? 90;
  const divAdj = m.division === 'D1' ? 0 : m.division === 'D2' ? -14 : m.division === 'D3' ? -24 : -32;
  const ovrScore = (m.baseOvr - 58) * 1.9 + 46;
  const raw = ovrScore * 0.78 + lgPrestige * 0.22 + divAdj * 0.65;
  return Math.max(30, Math.min(99, Math.round(raw)));
}

type TactPreset = Omit<Tactics, 'lineupIds' | 'benchIds'>;

const T = {
  pos433: { formation: '4-3-3', attack: 'possession', route: 'balanced', line: 'high', press: 'high', build: 'short' } as TactPreset,
  pos4231: { formation: '4-2-3-1', attack: 'possession', route: 'center', line: 'mid', press: 'mid', build: 'short' } as TactPreset,
  sc433: { formation: '4-3-3', attack: 'short_counter', route: 'wings', line: 'high', press: 'high', build: 'direct' } as TactPreset,
  sc4231: { formation: '4-2-3-1', attack: 'short_counter', route: 'wings', line: 'mid', press: 'high', build: 'short' } as TactPreset,
  sc442: { formation: '4-4-2', attack: 'short_counter', route: 'wings', line: 'mid', press: 'high', build: 'direct' } as TactPreset,
  sc352: { formation: '3-5-2', attack: 'short_counter', route: 'balanced', line: 'mid', press: 'mid', build: 'short' } as TactPreset,
  bal433: { formation: '4-3-3', attack: 'balanced', route: 'wings', line: 'mid', press: 'mid', build: 'short' } as TactPreset,
  bal4231: { formation: '4-2-3-1', attack: 'balanced', route: 'balanced', line: 'mid', press: 'mid', build: 'short' } as TactPreset,
  bal442: { formation: '4-4-2', attack: 'balanced', route: 'balanced', line: 'mid', press: 'mid', build: 'short' } as TactPreset,
  bal352: { formation: '3-5-2', attack: 'balanced', route: 'wings', line: 'mid', press: 'mid', build: 'direct' } as TactPreset,
  lc442: { formation: '4-4-2', attack: 'long_counter', route: 'balanced', line: 'low', press: 'mid', build: 'direct' } as TactPreset,
  lc4231: { formation: '4-2-3-1', attack: 'long_counter', route: 'wings', line: 'low', press: 'low', build: 'direct' } as TactPreset,
  lc532: { formation: '5-3-2', attack: 'long_counter', route: 'balanced', line: 'low', press: 'low', build: 'direct' } as TactPreset,
  lc352: { formation: '3-5-2', attack: 'long_counter', route: 'wings', line: 'low', press: 'mid', build: 'direct' } as TactPreset,
};

function makeClub(opts: {
  id: string;
  leagueId: LeagueId;
  division: DomesticDivision;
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
  tactics: TactPreset;
  country?: string;
  homeRegion?: Region;
}): ClubMaster {
  const cfg = LEAGUE_CONFIGS[opts.leagueId];
  return {
    id: opts.id,
    leagueId: opts.leagueId,
    division: opts.division,
    country: opts.country ?? cfg.country,
    homeRegion: opts.homeRegion ?? cfg.homeRegion,
    name: opts.name,
    shortName: opts.shortName,
    regionName: opts.regionName,
    baseOvr: opts.baseOvr,
    budgetEurM: opts.budgetEurM,
    color: opts.color,
    accent: opts.accent,
    founded: opts.founded,
    stadium: opts.stadium,
    expectation: opts.expectation,
    logo: opts.logo,
    desc: opts.desc,
    history: opts.history,
    defaultTactics: opts.tactics,
  };
}

/**
 * 全144クラブ（ENG 36 + ESP 24 + GER 24 + ITA 24 + FRA 24 + EUR 12）
 * 命名ルール：実在都市名＋一単語以内で短く統一（中黒「・」は最大1つ）
 */
export const ALL_CLUB_MASTERS: ClubMaster[] = [
  // ================= ENG（36クラブ：D1/D2/D3） =================
  // D1 (12)
  makeClub({ id:'mroy', leagueId:'ENG', division:'D1', name:'マンチェスター・ロイヤル', shortName:'MRO', regionName:'マンチェスター', baseOvr:83.5, budgetEurM:320, color:'#38bdf8', accent:'#0c4a6e', founded:1880, stadium:'ロイヤル・アリーナ', expectation:'リーグ優勝', logo:{ shape:'circle', pattern:'sash', icon:'crown' }, desc:'超ポゼッション・巨大資本・優勝最有力', history:'北西部の王者として圧倒的なボール保持と最先端の育成設備で連覇を狙う。', tactics:T.pos433 }),
  makeClub({ id:'nlcr', leagueId:'ENG', division:'D1', name:'ロンドン・クラウン', shortName:'LCR', regionName:'ロンドン北部', baseOvr:82.5, budgetEurM:260, color:'#ef4444', accent:'#f8fafc', founded:1886, stadium:'クラウン・パーク', expectation:'リーグ優勝争い', logo:{ shape:'shield', pattern:'halves', icon:'crown' }, desc:'ハイプレス組織攻撃・若手と技術の融合', history:'北ロンドンの名門。生え抜き若手と完成度の高い組織戦術で王座奪還へ挑む。', tactics:T.pos433 }),
  makeClub({ id:'mhfc', leagueId:'ENG', division:'D1', name:'リヴァプール・ハーバー', shortName:'LVH', regionName:'リヴァプール', baseOvr:82.0, budgetEurM:250, color:'#dc2626', accent:'#fbbf24', founded:1892, stadium:'ハーバー・ロード', expectation:'リーグ優勝争い', logo:{ shape:'crest', pattern:'solid', icon:'anchor' }, desc:'超高速トランジション・熱狂的ホーム要塞', history:'港町の熱狂を背に両翼へ突き刺す超高速トランジションで数々の逆転劇を生む強豪。', tactics:T.sc433 }),
  makeClub({ id:'wlbf', leagueId:'ENG', division:'D1', name:'チェルシー・ブルー', shortName:'CHB', regionName:'ロンドン西部', baseOvr:80.5, budgetEurM:240, color:'#2563eb', accent:'#f8fafc', founded:1905, stadium:'ブルーム・ブリッジ', expectation:'TOP3（欧州圏）', logo:{ shape:'circle', pattern:'hoops', icon:'lion' }, desc:'超若手タレント集団・積極投資クラブ', history:'西ロンドンの強豪。世界中の逸材を積極獲得して次世代王朝の構築を進める。', tactics:T.bal4231 }),
  makeClub({ id:'miron', leagueId:'ENG', division:'D1', name:'マンチェスター・アイアン', shortName:'MIR', regionName:'マンチェスター', baseOvr:80.0, budgetEurM:240, color:'#b91c1c', accent:'#111827', founded:1878, stadium:'アイアン・シアター', expectation:'TOP3（欧州圏）', logo:{ shape:'shield', pattern:'stripes', icon:'anvil' }, desc:'伝統のメガクラブ・個人技カウンター', history:'国内最多クラスの優勝を誇る名門。巨大な収益基盤と個の打開力で復権を狙う。', tactics:T.lc4231 }),
  makeClub({ id:'thwk', leagueId:'ENG', division:'D1', name:'ニューカッスル・ホーク', shortName:'NWH', regionName:'ニューカッスル', baseOvr:79.5, budgetEurM:200, color:'#475569', accent:'#f8fafc', founded:1892, stadium:'ホークス・ハイツ', expectation:'欧州圏挑戦', logo:{ shape:'crest', pattern:'stripes', icon:'hawk' }, desc:'フィジカル＆ハイプレス・新興勢力', history:'北東部の白黒の誇り。強靭なフィジカルと前線プレスで上位勢を飲み込む新興勢力。', tactics:T.sc433 }),
  makeClub({ id:'mlio', leagueId:'ENG', division:'D1', name:'バーミンガム・ライオン', shortName:'BML', regionName:'バーミンガム', baseOvr:78.5, budgetEurM:170, color:'#9f1239', accent:'#38bdf8', founded:1874, stadium:'ライオン・パーク', expectation:'上位フィニッシュ', logo:{ shape:'shield', pattern:'halves', icon:'lion' }, desc:'緻密な組織戦術・古豪の実力派', history:'創設メンバーの一角を担う古豪。ハイラインと組織守備で再び欧州の頂点を窺う。', tactics:T.bal442 }),
  makeClub({ id:'scwv', leagueId:'ENG', division:'D1', name:'ブライトン・ウェーブ', shortName:'BRW', regionName:'ブライトン', baseOvr:77.5, budgetEurM:145, color:'#0284c7', accent:'#f8fafc', founded:1901, stadium:'ウェーブ・スタジアム', expectation:'中位上位・育成黒字', logo:{ shape:'circle', pattern:'stripes', icon:'wave' }, desc:'世界スカウト＆育成売却のデータクラブ', history:'南海岸の革新派。無名の原石を発掘・育成し、美しいビルドアップで強豪を撃破する。', tactics:T.pos4231 }),
  makeClub({ id:'elfg', leagueId:'ENG', division:'D1', name:'ロンドン・フォージ', shortName:'LFG', regionName:'ロンドン東部', baseOvr:76.5, budgetEurM:140, color:'#881337', accent:'#38bdf8', founded:1895, stadium:'フォージ・ボウル', expectation:'中位安定', logo:{ shape:'crest', pattern:'solid', icon:'anvil' }, desc:'パワー＆空中戦・セットプレーの脅威', history:'東ロンドンの労働者クラブ。屈強なセットプレーと鋭いロングカウンターが代名詞。', tactics:T.lc4231 }),
  makeClub({ id:'tgrf', leagueId:'ENG', division:'D1', name:'フラム・グリフィン', shortName:'FLG', regionName:'ロンドン南西', baseOvr:76.0, budgetEurM:130, color:'#475569', accent:'#e2e8f0', founded:1879, stadium:'リバーサイド', expectation:'中位安定', logo:{ shape:'shield', pattern:'sash', icon:'hawk' }, desc:'技巧派中盤・手堅い中位キープ型', history:'テムズ川沿いの古豪。落ち着いた中盤のゲームメイクと堅実経営で1部に定着する。', tactics:T.bal4231 }),
  makeClub({ id:'lval', leagueId:'ENG', division:'D1', name:'バーンリー・ヴァレー', shortName:'BNV', regionName:'バーンリー', baseOvr:74.5, budgetEurM:115, color:'#9a3412', accent:'#fed7aa', founded:1882, stadium:'ヴァレー・グラウンド', expectation:'D1残留', logo:{ shape:'shield', pattern:'hoops', icon:'castle' }, desc:'鉄壁ローブロック・粘り強い残留巧者', history:'工業渓谷に根付く地域密着クラブ。5バックの鉄壁ブロックで格上から勝ち点を奪う。', tactics:T.lc532 }),
  makeClub({ id:'yros', leagueId:'ENG', division:'D1', name:'ヨーク・ローズ', shortName:'YKR', regionName:'ヨーク', baseOvr:73.5, budgetEurM:110, color:'#ca8a04', accent:'#fef9c3', founded:1908, stadium:'ローズ・パーク', expectation:'D1残留', logo:{ shape:'circle', pattern:'solid', icon:'rose' }, desc:'全員プレス＆走力・昇格組の挑戦者', history:'2部を制して1部へ挑む挑戦者。90分間止まらない全員プレスと縦の速さが武器。', tactics:T.sc442 }),

  // D2 (12)
  makeClub({ id:'emkg', leagueId:'ENG', division:'D2', name:'レスター・キングス', shortName:'LSK', regionName:'レスター', baseOvr:72.0, budgetEurM:55, color:'#1d4ed8', accent:'#facc15', founded:1884, stadium:'キングス・ウェイ', expectation:'D2優勝・1年復帰', logo:{ shape:'shield', pattern:'solid', icon:'crown' }, desc:'降格組筆頭・1年復帰が至上命題', history:'かつて奇跡の1部制覇を果たした雄。2部随一の戦力と予算で即時復帰を目指す。', tactics:T.pos433 }),
  makeClub({ id:'hprt', leagueId:'ENG', division:'D2', name:'サウサンプトンFC', shortName:'STH', regionName:'サウサンプトン', baseOvr:71.5, budgetEurM:48, color:'#e11d48', accent:'#f8fafc', founded:1885, stadium:'ポート・マリーナ', expectation:'自動昇格（TOP2）', logo:{ shape:'crest', pattern:'stripes', icon:'anchor' }, desc:'名門ユース・繋ぐ攻撃サッカー', history:'英国屈指の育成機関を誇る港湾クラブ。生え抜き若手と共に1部復帰を狙う。', tactics:T.pos433 }),
  makeClub({ id:'wyut', leagueId:'ENG', division:'D2', name:'リーズ・ユナイテッド', shortName:'LDU', regionName:'リーズ', baseOvr:71.0, budgetEurM:46, color:'#eab308', accent:'#1e3a8a', founded:1919, stadium:'ヨーク・ロード', expectation:'自動昇格（TOP2）', logo:{ shape:'shield', pattern:'sash', icon:'rose' }, desc:'熱狂的ホーム・ハイプレス＆縦の速さ', history:'巨大なサポーター基盤を持つ熱血名門。前線プレスと高速サイドアタックが武器。', tactics:T.sc4231 }),
  makeClub({ id:'noak', leagueId:'ENG', division:'D2', name:'ノッティンガムFC', shortName:'NTF', regionName:'ノッティンガム', baseOvr:70.5, budgetEurM:42, color:'#dc2626', accent:'#f8fafc', founded:1865, stadium:'オーク・グラウンド', expectation:'昇格争い', logo:{ shape:'circle', pattern:'solid', icon:'oak' }, desc:'古豪復活を狙う堅守速攻クラブ', history:'かつて欧州王者にも輝いた伝説の古豪。堅いブロックからのカウンターで復活を期す。', tactics:T.lc4231 }),
  makeClub({ id:'wdrg', leagueId:'ENG', division:'D2', name:'カーディフ・ドラゴン', shortName:'CRD', regionName:'カーディフ', baseOvr:70.0, budgetEurM:40, color:'#b91c1c', accent:'#16a34a', founded:1899, stadium:'ドラゴン・シティ', expectation:'昇格争い', logo:{ shape:'crest', pattern:'halves', icon:'dragon' }, desc:'フィジカル＆空中戦の難攻不落ホーム', history:'ウェールズの誇りを背負う越境クラブ。屈強な3バックと空中戦が最大の武器。', tactics:T.bal352 }),
  makeClub({ id:'bbrg', leagueId:'ENG', division:'D2', name:'ブリストルFC', shortName:'BRS', regionName:'ブリストル', baseOvr:69.5, budgetEurM:36, color:'#f97316', accent:'#1e293b', founded:1894, stadium:'ブリッジ・ゲート', expectation:'上位フィニッシュ', logo:{ shape:'shield', pattern:'hoops', icon:'bridge' }, desc:'バランス型・昇格プレーオフ常連候補', history:'南西部の商都を代表する実力派。攻守均衡の4-4-2で昇格争いに挑み続ける。', tactics:T.bal442 }),
  makeClub({ id:'shst', leagueId:'ENG', division:'D2', name:'シェフィールドFC', shortName:'SHF', regionName:'シェフィールド', baseOvr:69.5, budgetEurM:36, color:'#991b1b', accent:'#e2e8f0', founded:1889, stadium:'スティール・レーン', expectation:'上位フィニッシュ', logo:{ shape:'shield', pattern:'stripes', icon:'anvil' }, desc:'3バック堅守・セットプレー職人集団', history:'鉄鋼の街の闘魂クラブ。CBが上がる独特の3バックとセットプレーの精度が強み。', tactics:T.lc352 }),
  makeClub({ id:'nfgr', leagueId:'ENG', division:'D2', name:'ノリッジFC', shortName:'NRW', regionName:'ノリッジ', baseOvr:69.0, budgetEurM:34, color:'#16a34a', accent:'#facc15', founded:1902, stadium:'グリーン・ロード', expectation:'中位上位・育成重視', logo:{ shape:'circle', pattern:'halves', icon:'oak' }, desc:'ポゼッション志向・若手育成と再売却', history:'東部の田園地帯に愛される市民クラブ。健全経営と丁寧なパスサッカーを貫く。', tactics:T.pos4231 }),
  makeClub({ id:'nbay', leagueId:'ENG', division:'D2', name:'サンダーランドFC', shortName:'SND', regionName:'サンダーランド', baseOvr:68.5, budgetEurM:33, color:'#f43f5e', accent:'#0f172a', founded:1879, stadium:'ベイ・ライト', expectation:'若手育成＆中位', logo:{ shape:'crest', pattern:'stripes', icon:'star' }, desc:'超若手中心・高PA原石が眠る再建クラブ', history:'かつての1部常連。超若手主体の育成モデルで再びトップリーグを目指す。', tactics:T.sc433 }),
  makeClub({ id:'csky', leagueId:'ENG', division:'D2', name:'コヴェントリーFC', shortName:'COV', regionName:'コヴェントリー', baseOvr:68.0, budgetEurM:30, color:'#0ea5e9', accent:'#f8fafc', founded:1883, stadium:'スカイ・アリーナ', expectation:'中位安定', logo:{ shape:'shield', pattern:'sash', icon:'bolt' }, desc:'機動力＆ショートカウンターの中堅', history:'数々の危機を乗り越えた不屈のクラブ。機動力と連動したショートカウンターが武器。', tactics:T.sc442 }),
  makeClub({ id:'dpir', leagueId:'ENG', division:'D2', name:'プリマスFC', shortName:'PLY', regionName:'プリマス', baseOvr:67.0, budgetEurM:26, color:'#15803d', accent:'#111827', founded:1886, stadium:'パイレーツ・パーク', expectation:'D2残留・下剋上', logo:{ shape:'crest', pattern:'solid', icon:'skull' }, desc:'小規模予算・熱狂ホームの下剋上クラブ', history:'南西端の港町クラブ。団結力と割り切ったカウンター戦術で格上喰いを狙う。', tactics:T.lc532 }),
  makeClub({ id:'oxsc', leagueId:'ENG', division:'D2', name:'オックスフォードFC', shortName:'OXF', regionName:'オックスフォード', baseOvr:66.0, budgetEurM:23, color:'#d97706', accent:'#1e3a8a', founded:1893, stadium:'カレッジ・パーク', expectation:'D2残留（挑戦者）', logo:{ shape:'shield', pattern:'halves', icon:'book' }, desc:'最下位予想・知略と育成で挑む難関', history:'学園都市の小規模クラブ。データと育成と知略で大番狂わせを起こす。', tactics:T.pos4231 }),

  // D3 (12)
  makeClub({ id:'bham', leagueId:'ENG', division:'D3', name:'バーミンガムFC', shortName:'BHM', regionName:'バーミンガム', baseOvr:65.5, budgetEurM:21, color:'#1e40af', accent:'#f8fafc', founded:1875, stadium:'カナル・パーク', expectation:'D3優勝・即時昇格', logo:{ shape:'shield', pattern:'sash', icon:'bridge' }, desc:'3部最大の予算と名門の誇り', history:'工業都市の古豪。圧倒的な動員力と予算で1年での2部復帰を目指す。', tactics:T.pos4231 }),
  makeClub({ id:'bolw', leagueId:'ENG', division:'D3', name:'ボルトンFC', shortName:'BLT', regionName:'ボルトン', baseOvr:65.0, budgetEurM:20, color:'#334155', accent:'#38bdf8', founded:1874, stadium:'ミルズ・スタジアム', expectation:'自動昇格（TOP2）', logo:{ shape:'circle', pattern:'solid', icon:'star' }, desc:'堅守と組織力で再起を期す古豪', history:'北西部の伝統クラブ。堅実な3バックと球際の強さを軸にトップリーグ復帰を狙う。', tactics:T.bal352 }),
  makeClub({ id:'pors', leagueId:'ENG', division:'D3', name:'ポーツマスFC', shortName:'PMS', regionName:'ポーツマス', baseOvr:64.5, budgetEurM:19, color:'#1d4ed8', accent:'#fde047', founded:1898, stadium:'ソレント・パーク', expectation:'自動昇格（TOP2）', logo:{ shape:'crest', pattern:'halves', icon:'anchor' }, desc:'港町の熱狂・縦に速い攻撃', history:'海軍の街の伝統クラブ。大声援を背に縦へ突き刺すダイナミックな攻撃が信条。', tactics:T.sc442 }),
  makeClub({ id:'blkp', leagueId:'ENG', division:'D3', name:'ブラックプールFC', shortName:'BKP', regionName:'ブラックプール', baseOvr:64.0, budgetEurM:18, color:'#ea580c', accent:'#f8fafc', founded:1887, stadium:'ブルーム・フィールド', expectation:'昇格争い', logo:{ shape:'shield', pattern:'solid', icon:'wave' }, desc:'海風のサイドアタック・古豪', history:'鮮やかなオレンジを纏う古豪。スピード豊かな両翼と積極的なクロスが武器。', tactics:T.bal433 }),
  makeClub({ id:'petb', leagueId:'ENG', division:'D3', name:'ピーターバラFC', shortName:'PTB', regionName:'ピーターバラ', baseOvr:63.5, budgetEurM:17, color:'#0369a1', accent:'#f8fafc', founded:1934, stadium:'フェンランド・ロード', expectation:'昇格争い', logo:{ shape:'diamond', pattern:'stripes', icon:'bolt' }, desc:'攻撃全振り・若手発掘の名巧', history:'攻撃的若手を掘り起こし上位へ輩出してきた育成型アタッキングクラブ。', tactics:T.sc4231 }),
  makeClub({ id:'barc', leagueId:'ENG', division:'D3', name:'バーンズリーFC', shortName:'BNL', regionName:'バーンズリー', baseOvr:63.0, budgetEurM:16, color:'#be123c', accent:'#f8fafc', founded:1887, stadium:'オーク・ウェル', expectation:'上位フィニッシュ', logo:{ shape:'crest', pattern:'solid', icon:'anvil' }, desc:'走力と闘争心・データ育成クラブ', history:'データ活用と運動量豊富なハイプレスで上位勢を脅かす実力派クラブ。', tactics:T.sc352 }),
  makeClub({ id:'read', leagueId:'ENG', division:'D3', name:'レディングFC', shortName:'RDG', regionName:'レディング', baseOvr:62.5, budgetEurM:15, color:'#2563eb', accent:'#f8fafc', founded:1871, stadium:'クラウン・フィールド', expectation:'上位フィニッシュ', logo:{ shape:'circle', pattern:'hoops', icon:'crown' }, desc:'育成中心・青白ボーダーの古豪', history:'1871年創設の古豪。アカデミー出身の若手を軸に丁寧なパスワークで再建を進める。', tactics:T.pos433 }),
  makeClub({ id:'wycm', leagueId:'ENG', division:'D3', name:'ウィコムFC', shortName:'WYC', regionName:'ハイウィコム', baseOvr:62.0, budgetEurM:14, color:'#0f766e', accent:'#bae6fd', founded:1887, stadium:'ヒルズ・パーク', expectation:'中位安定', logo:{ shape:'shield', pattern:'halves', icon:'oak' }, desc:'堅固ブロックとセットプレーの達人', history:'肉弾戦と緻密なセットプレーで格上を幾度も苦しめる粘り強いクラブ。', tactics:T.lc442 }),
  makeClub({ id:'linc', leagueId:'ENG', division:'D3', name:'リンカンFC', shortName:'LNC', regionName:'リンカン', baseOvr:61.5, budgetEurM:13, color:'#b91c1c', accent:'#e2e8f0', founded:1884, stadium:'キャッスル・バンク', expectation:'中位安定', logo:{ shape:'crest', pattern:'stripes', icon:'castle' }, desc:'規律ある守備と電光石火の反撃', history:'統率された守備陣形と素早い反撃でカップ戦の波乱を起こす市民クラブ。', tactics:T.lc442 }),
  makeClub({ id:'exet', leagueId:'ENG', division:'D3', name:'エクセターFC', shortName:'EXT', regionName:'エクセター', baseOvr:61.0, budgetEurM:12, color:'#dc2626', accent:'#1e293b', founded:1901, stadium:'セント・パーク', expectation:'D3定着・育成', logo:{ shape:'shield', pattern:'stripes', icon:'star' }, desc:'サポーター所有・地域密着のパス戦術', history:'揺るぎないアカデミー育成とボールを大切にする攻撃思想を貫く市民クラブ。', tactics:T.bal352 }),
  makeClub({ id:'shrw', leagueId:'ENG', division:'D3', name:'シュルーズベリーFC', shortName:'SHR', regionName:'シュルーズベリー', baseOvr:60.5, budgetEurM:11, color:'#1e3a8a', accent:'#facc15', founded:1886, stadium:'リバー・メドウ', expectation:'D3残留', logo:{ shape:'circle', pattern:'stripes', icon:'lion' }, desc:'泥臭い堅守で生き残るクラブ', history:'5バックでゴール前を固める割り切った戦い方で予算差を覆すしぶとさを誇る。', tactics:T.lc532 }),
  makeClub({ id:'carl', leagueId:'ENG', division:'D3', name:'カーライルFC', shortName:'CRL', regionName:'カーライル', baseOvr:59.5, budgetEurM:10, color:'#0284c7', accent:'#ef4444', founded:1904, stadium:'フォート・パーク', expectation:'D3残留', logo:{ shape:'crest', pattern:'sash', icon:'castle' }, desc:'最北部・粘り強い地域クラブ', history:'国境都市に本拠を構える不屈のクラブ。限られた予算と団結力で上位勢に挑み続ける。', tactics:T.lc532 }),

  // D4 (12)
  makeClub({ id:'stkp', leagueId:'ENG', division:'D4', name:'ストックポートFC', shortName:'STK', regionName:'ストックポート', baseOvr:59.0, budgetEurM:9, color:'#1d4ed8', accent:'#f8fafc', founded:1883, stadium:'エッジリー・パーク', expectation:'D4優勝・即時昇格', logo:{ shape:'shield', pattern:'solid', icon:'crown' }, desc:'4部最大の戦力・積極投資で昇格最有力', history:'北西部の伝統クラブ。近年勢いを取り戻し、4部随一の戦力で3部昇格を狙う。', tactics:T.pos4231 }),
  makeClub({ id:'wrxh', leagueId:'ENG', division:'D4', name:'レクサムFC', shortName:'WRX', regionName:'レクサム', baseOvr:58.5, budgetEurM:9, color:'#dc2626', accent:'#f8fafc', founded:1864, stadium:'レースコース', expectation:'自動昇格（TOP2）', logo:{ shape:'crest', pattern:'solid', icon:'dragon' }, desc:'世界最古級の古豪・熱狂と資金力', history:'ウェールズ最古のクラブ。注目を集める躍進で4部から一気に上位カテゴリーを目指す。', tactics:T.bal352 }),
  makeClub({ id:'brad', leagueId:'ENG', division:'D4', name:'ブラッドフォードFC', shortName:'BRD', regionName:'ブラッドフォード', baseOvr:58.0, budgetEurM:8, color:'#7f1d1d', accent:'#f59e0b', founded:1903, stadium:'ヴァレー・パレード', expectation:'自動昇格（TOP2）', logo:{ shape:'shield', pattern:'stripes', icon:'hawk' }, desc:'4部屈指の大観衆・名門再建', history:'かつて1部でも戦った古豪。熱いサポーターの後押しを受け復活の狼煙を上げる。', tactics:T.sc442 }),
  makeClub({ id:'mkdn', leagueId:'ENG', division:'D4', name:'ミルトンキーンズFC', shortName:'MKD', regionName:'ミルトンキーンズ', baseOvr:57.5, budgetEurM:8, color:'#475569', accent:'#eab308', founded:2004, stadium:'MKスタジアム', expectation:'昇格争い', logo:{ shape:'diamond', pattern:'sash', icon:'bolt' }, desc:'近代施設とポゼッション重視の新興派', history:'近代的なスタジアムと丁寧な繋ぎを武器に、若手主体でステップアップを狙う。', tactics:T.pos433 }),
  makeClub({ id:'notc', leagueId:'ENG', division:'D4', name:'ノッツ・カウンティ', shortName:'NTC', regionName:'ノッティンガム', baseOvr:57.0, budgetEurM:7, color:'#1e293b', accent:'#f8fafc', founded:1862, stadium:'メドウ・レーン', expectation:'昇格争い', logo:{ shape:'shield', pattern:'stripes', icon:'star' }, desc:'世界最古のプロクラブ・攻撃的パスワーク', history:'1862年創設の世界最古参クラブ。白黒縦縞の誇りと果敢な攻撃サッカーが持ち味。', tactics:T.pos4231 }),
  makeClub({ id:'donc', leagueId:'ENG', division:'D4', name:'ドンカスターFC', shortName:'DNC', regionName:'ドンカスター', baseOvr:56.5, budgetEurM:7, color:'#e11d48', accent:'#f8fafc', founded:1879, stadium:'エコ・パワー', expectation:'上位フィニッシュ', logo:{ shape:'circle', pattern:'hoops', icon:'lion' }, desc:'赤白ボーダー・組織力と縦の推進力', history:'ヨークシャー南部の古豪。コンパクトな陣形と鋭いサイドアタックで上位を窺う。', tactics:T.sc4231 }),
  makeClub({ id:'wimb', leagueId:'ENG', division:'D4', name:'ウィンブルドンFC', shortName:'WMB', regionName:'ロンドン南部', baseOvr:56.0, budgetEurM:6, color:'#1e3a8a', accent:'#facc15', founded:2002, stadium:'プラウ・レーン', expectation:'中位上位', logo:{ shape:'crest', pattern:'halves', icon:'hawk' }, desc:'ファン創設の不屈の闘志・ハードワーク', history:'サポーターの手で再興された市民クラブ。球際の激しさと団結力で格上を苦しめる。', tactics:T.lc442 }),
  makeClub({ id:'gils', leagueId:'ENG', division:'D4', name:'ジリンガムFC', shortName:'GIL', regionName:'ジリンガム', baseOvr:55.5, budgetEurM:6, color:'#2563eb', accent:'#f8fafc', founded:1893, stadium:'プリーストフィールド', expectation:'中位安定', logo:{ shape:'shield', pattern:'solid', icon:'anchor' }, desc:'ケント州の雄・堅守とセットプレー', history:'南東部の堅実なクラブ。高さのある最終ラインとセットプレーで確実に勝ち点を積む。', tactics:T.lc4231 }),
  makeClub({ id:'swin', leagueId:'ENG', division:'D4', name:'スウィンドンFC', shortName:'SWN', regionName:'スウィンドン', baseOvr:55.5, budgetEurM:6, color:'#b91c1c', accent:'#f8fafc', founded:1879, stadium:'カウンティ・グラウンド', expectation:'中位安定', logo:{ shape:'circle', pattern:'solid', icon:'star' }, desc:'赤い攻撃陣・育成とスピード重視', history:'攻撃的な若手アタッカーを積極的に起用し、大胆な仕掛けで観客を沸かせる。', tactics:T.bal433 }),
  makeClub({ id:'colc', leagueId:'ENG', division:'D4', name:'コルチェスターFC', shortName:'COL', regionName:'コルチェスター', baseOvr:55.0, budgetEurM:5, color:'#0369a1', accent:'#f8fafc', founded:1937, stadium:'コミュニティ・パーク', expectation:'D4定着・育成', logo:{ shape:'shield', pattern:'stripes', icon:'hawk' }, desc:'東部アカデミー育成・粘り強い守備', history:'堅実な育成網から生え抜きを育て上げ、限られた予算でリーグ定着を目指す。', tactics:T.bal442 }),
  makeClub({ id:'grim', leagueId:'ENG', division:'D4', name:'グリムズビーFC', shortName:'GRM', regionName:'グリムズビー', baseOvr:54.5, budgetEurM:5, color:'#334155', accent:'#f8fafc', founded:1878, stadium:'ブランデル・パーク', expectation:'D4残留', logo:{ shape:'crest', pattern:'stripes', icon:'anchor' }, desc:'北海港町の闘魂・全員守備カウンター', history:'潮風吹く港町の伝統クラブ。泥臭い守備と一発のカウンターで下剋上を狙う。', tactics:T.lc532 }),
  makeClub({ id:'accr', leagueId:'ENG', division:'D4', name:'アクリントンFC', shortName:'ACC', regionName:'アクリントン', baseOvr:54.0, budgetEurM:4, color:'#991b1b', accent:'#f8fafc', founded:1968, stadium:'クラウン・グラウンド', expectation:'D4残留（最難関）', logo:{ shape:'circle', pattern:'solid', icon:'crown' }, desc:'4部最小予算・ゼロからの下剋上物語', history:'イングランド4部最小規模の挑戦者。ここから欧州王者へと導く究極のキャリアに挑め。', tactics:T.lc532 }),

  // ================= ESP（24クラブ：D1/D2） =================
  // D1 (12)
  makeClub({ id:'rmad', leagueId:'ESP', division:'D1', name:'マドリードCF', shortName:'RMC', regionName:'マドリード', baseOvr:85.5, budgetEurM:360, color:'#f8fafc', accent:'#eab308', founded:1902, stadium:'ブランコ・アリーナ', expectation:'リーグ・欧州制覇', logo:{ shape:'circle', pattern:'solid', icon:'crown' }, desc:'欧州最多王座を誇る白い絶対王者', history:'歴史・資本・個のクオリティすべてが世界最高峰に君臨するスペインの王者。', tactics:T.bal433 }),
  makeClub({ id:'bcat', leagueId:'ESP', division:'D1', name:'バルセロナFC', shortName:'BAR', regionName:'バルセロナ', baseOvr:84.5, budgetEurM:300, color:'#1d4ed8', accent:'#be123c', founded:1899, stadium:'カンプ・アスル', expectation:'リーグ・欧州制覇', logo:{ shape:'shield', pattern:'stripes', icon:'star' }, desc:'世界最高峰の育成と超ポゼッション', history:'名門アカデミーから湧く天才たちと芸術的なパスサッカーで世界を魅了する巨人。', tactics:T.pos433 }),
  makeClub({ id:'amdr', leagueId:'ESP', division:'D1', name:'マドリード・ロホ', shortName:'MRJ', regionName:'マドリード', baseOvr:82.5, budgetEurM:235, color:'#dc2626', accent:'#1e3a8a', founded:1903, stadium:'エスタディオ・メトロ', expectation:'TOP3（欧州圏）', logo:{ shape:'shield', pattern:'stripes', icon:'castle' }, desc:'鉄血の堅守速攻・難攻不落の強豪', history:'強固なブロックと一撃必殺のカウンターでいかなる強豪をも撃破する闘魂軍団。', tactics:T.lc442 }),
  makeClub({ id:'blbo', leagueId:'ESP', division:'D1', name:'ビルバオFC', shortName:'BLB', regionName:'ビルバオ', baseOvr:79.0, budgetEurM:145, color:'#b91c1c', accent:'#f8fafc', founded:1898, stadium:'サンクタム', expectation:'欧州圏挑戦', logo:{ shape:'shield', pattern:'stripes', icon:'lion' }, desc:'バスク純血主義と猛烈なハイプレス', history:'強固な地域アイデンティティとアカデミーの誇りで上位へ食い込む伝統名門。', tactics:T.sc4231 }),
  makeClub({ id:'sseb', leagueId:'ESP', division:'D1', name:'ソシエダ・ブルー', shortName:'SSB', regionName:'サン・セバスティアン', baseOvr:78.5, budgetEurM:135, color:'#0284c7', accent:'#f8fafc', founded:1909, stadium:'アノエタ・パーク', expectation:'欧州圏挑戦', logo:{ shape:'circle', pattern:'stripes', icon:'wave' }, desc:'緻密な育成と技術集団のパスワーク', history:'優れたカンテラ出身者と流動的な中盤支配でスペイン屈指の完成度を誇る。', tactics:T.pos433 }),
  makeClub({ id:'vlrl', leagueId:'ESP', division:'D1', name:'ビジャレアルFC', shortName:'VLR', regionName:'ビジャレアル', baseOvr:78.0, budgetEurM:125, color:'#facc15', accent:'#1e3a8a', founded:1923, stadium:'セラミカ', expectation:'上位フィニッシュ', logo:{ shape:'crest', pattern:'solid', icon:'crown' }, desc:'小さな町の欧州杯王者・技巧派集団', history:'人口規模を覆す緻密な経営と美しい攻撃サッカーで欧州の常連に定着した実力派。', tactics:T.bal442 }),
  makeClub({ id:'btis', leagueId:'ESP', division:'D1', name:'セビージャ・ベルデ', shortName:'SVB', regionName:'セビージャ', baseOvr:77.5, budgetEurM:120, color:'#16a34a', accent:'#f8fafc', founded:1907, stadium:'ベティス・パーク', expectation:'上位フィニッシュ', logo:{ shape:'diamond', pattern:'stripes', icon:'oak' }, desc:'情熱的なサポーターと技巧派サッカー', history:'アンダルシアの熱狂に支えられ、遊び心あふれる攻撃で魅了する緑白の名門。', tactics:T.pos4231 }),
  makeClub({ id:'svll', leagueId:'ESP', division:'D1', name:'セビージャFC', shortName:'SEV', regionName:'セビージャ', baseOvr:77.0, budgetEurM:130, color:'#e2e8f0', accent:'#dc2626', founded:1890, stadium:'ピスフアン', expectation:'中位上位', logo:{ shape:'shield', pattern:'sash', icon:'castle' }, desc:'国際カップ戦に異常に強い勝負師', history:'巧妙なスカウトとトーナメントでの無類の勝負強さで知られるアンダルシアの雄。', tactics:T.bal4231 }),
  makeClub({ id:'vlnc', leagueId:'ESP', division:'D1', name:'バレンシアCF', shortName:'VLC', regionName:'バレンシア', baseOvr:76.0, budgetEurM:110, color:'#f97316', accent:'#0f172a', founded:1919, stadium:'メスタージャ', expectation:'中位安定', logo:{ shape:'crest', pattern:'halves', icon:'hawk' }, desc:'伝統のサイドアタックと若手再生', history:'地中海沿岸の名門。幾度の逆境を若い才能の躍動で乗り越えてきた古豪。', tactics:T.sc442 }),
  makeClub({ id:'girn', leagueId:'ESP', division:'D1', name:'ジローナFC', shortName:'GIR', regionName:'ジローナ', baseOvr:75.5, budgetEurM:98, color:'#e11d48', accent:'#f8fafc', founded:1930, stadium:'モンティリビ', expectation:'中位安定', logo:{ shape:'circle', pattern:'stripes', icon:'star' }, desc:'超攻撃的ポジショナルの新興勢力', history:'大胆なビルドアップと波状攻撃でリーガの勢力図を揺さぶるカタルーニャの新鋭。', tactics:T.pos433 }),
  makeClub({ id:'cltv', leagueId:'ESP', division:'D1', name:'ビーゴRC', shortName:'VIG', regionName:'ビーゴ', baseOvr:74.5, budgetEurM:86, color:'#38bdf8', accent:'#f8fafc', founded:1923, stadium:'バライドス', expectation:'D1残留', logo:{ shape:'shield', pattern:'solid', icon:'anchor' }, desc:'ガリシアの誇り・技術主体の堅実派', history:'大西洋の港町に根付く水色のクラブ。華麗な前線の連携で強豪から白星を奪う。', tactics:T.bal352 }),
  makeClub({ id:'osas', leagueId:'ESP', division:'D1', name:'パンプローナFC', shortName:'PMP', regionName:'パンプローナ', baseOvr:74.0, budgetEurM:82, color:'#991b1b', accent:'#1e3a8a', founded:1920, stadium:'サダール', expectation:'D1残留', logo:{ shape:'crest', pattern:'solid', icon:'lion' }, desc:'球際とクロス攻撃の要塞ホーム', history:'熱狂的なスタンドとハードワークを武器にリーガ1部にしぶとく定着する古豪。', tactics:T.lc442 }),

  // D2 (12)
  makeClub({ id:'mlrc', leagueId:'ESP', division:'D2', name:'マヨルカFC', shortName:'MLR', regionName:'パルマ', baseOvr:72.0, budgetEurM:46, color:'#dc2626', accent:'#0f172a', founded:1916, stadium:'ソン・モイシュ', expectation:'D1即時復帰', logo:{ shape:'circle', pattern:'solid', icon:'crown' }, desc:'堅守速攻の島の要塞', history:'鉄壁のブロックと鋭いセットプレーで1部復帰を狙うバレアレス諸島の雄。', tactics:T.lc532 }),
  makeClub({ id:'espn', leagueId:'ESP', division:'D2', name:'エスパニョールFC', shortName:'ESP', regionName:'バルセロナ', baseOvr:71.5, budgetEurM:44, color:'#2563eb', accent:'#f8fafc', founded:1900, stadium:'コルネリャ', expectation:'自動昇格（TOP2）', logo:{ shape:'circle', pattern:'stripes', icon:'hawk' }, desc:'名門ユースを持つ青白の挑戦者', history:'バルセロナ第2の名門。優れた育成組織を軸に1年でのリーガ1部復帰を期す。', tactics:T.bal442 }),
  makeClub({ id:'grma', leagueId:'ESP', division:'D2', name:'グラナダFC', shortName:'GRN', regionName:'グラナダ', baseOvr:70.5, budgetEurM:38, color:'#e11d48', accent:'#f8fafc', founded:1931, stadium:'カルメネス', expectation:'昇格争い', logo:{ shape:'shield', pattern:'hoops', icon:'castle' }, desc:'南部の情熱と堅い守備組織', history:'アルハンブラの街に愛されるクラブ。機動力ある攻撃陣で1部昇格へ挑む。', tactics:T.sc4231 }),
  makeClub({ id:'vldl', leagueId:'ESP', division:'D2', name:'バジャドリードCF', shortName:'VLL', regionName:'バジャドリード', baseOvr:70.0, budgetEurM:36, color:'#7c3aed', accent:'#f8fafc', founded:1928, stadium:'ソリージャ', expectation:'昇格争い', logo:{ shape:'crest', pattern:'stripes', icon:'crown' }, desc:'紫白の伝統・堅実な昇格候補', history:'カスティーリャの古豪。1部と2部を行き来した経験を糧に定着を目指す。', tactics:T.bal4231 }),
  makeClub({ id:'zrgo', leagueId:'ESP', division:'D2', name:'サラゴサFC', shortName:'ZAR', regionName:'サラゴサ', baseOvr:69.5, budgetEurM:34, color:'#1d4ed8', accent:'#f8fafc', founded:1932, stadium:'ロマレダ', expectation:'上位フィニッシュ', logo:{ shape:'shield', pattern:'solid', icon:'lion' }, desc:'大観衆を抱えるアラゴンの名門', history:'かつて欧州杯を制した古豪。再びトップリーグの舞台に立つべく再建を進める。', tactics:T.pos433 }),
  makeClub({ id:'cadz', leagueId:'ESP', division:'D2', name:'カディスFC', shortName:'CAD', regionName:'カディス', baseOvr:69.0, budgetEurM:32, color:'#eab308', accent:'#1d4ed8', founded:1910, stadium:'ミランディージャ', expectation:'上位フィニッシュ', logo:{ shape:'crest', pattern:'solid', icon:'anchor' }, desc:'陽気な港町の粘り強い守備陣', history:'黄と青のユニフォームが象徴。格上を苦しめる団結力で昇格を狙う。', tactics:T.lc442 }),
  makeClub({ id:'spgj', leagueId:'ESP', division:'D2', name:'ヒホンFC', shortName:'GIJ', regionName:'ヒホン', baseOvr:68.5, budgetEurM:30, color:'#dc2626', accent:'#f8fafc', founded:1905, stadium:'モリノン', expectation:'中位上位', logo:{ shape:'shield', pattern:'stripes', icon:'star' }, desc:'スペイン最古級のカンテラ名門', history:'歴史ある育成機関から次々と技巧派を輩出し、古豪復活を虎視眈々と狙う。', tactics:T.pos4231 }),
  makeClub({ id:'ovdo', leagueId:'ESP', division:'D2', name:'オビエドFC', shortName:'OVD', regionName:'オビエド', baseOvr:68.0, budgetEurM:28, color:'#1e40af', accent:'#f8fafc', founded:1926, stadium:'タルティエレ', expectation:'中位上位', logo:{ shape:'circle', pattern:'solid', icon:'crown' }, desc:'アストゥリアスの堅守組織派', history:'幾度の危機からファンと共に甦った青き名門。組織力で悲願の1部昇格を追う。', tactics:T.bal4231 }),
  makeClub({ id:'eibr', leagueId:'ESP', division:'D2', name:'エイバルFC', shortName:'EIB', regionName:'エイバル', baseOvr:67.5, budgetEurM:26, color:'#991b1b', accent:'#1d4ed8', founded:1940, stadium:'イプルーア', expectation:'中位安定', logo:{ shape:'shield', pattern:'halves', icon:'anvil' }, desc:'小規模都市のハイプレス奇跡', history:'小さな工業町のクラブが規律あるハイプレスで1部定着を果たした努力の象徴。', tactics:T.sc442 }),
  makeClub({ id:'lvnv', leagueId:'ESP', division:'D2', name:'レバンテFC', shortName:'LEV', regionName:'バレンシア', baseOvr:67.0, budgetEurM:25, color:'#1e3a8a', accent:'#b91c1c', founded:1909, stadium:'シウダード', expectation:'中位安定', logo:{ shape:'crest', pattern:'stripes', icon:'bolt' }, desc:'縦に速いカウンターのダークホース', history:'バレンシア市最古のクラブ。鋭い前線への供給で上位陣を脅かす。', tactics:T.sc4231 }),
  makeClub({ id:'mlga', leagueId:'ESP', division:'D2', name:'マラガFC', shortName:'MLG', regionName:'マラガ', baseOvr:66.5, budgetEurM:22, color:'#0ea5e9', accent:'#f8fafc', founded:1948, stadium:'ロサレダ', expectation:'D2残留・育成', logo:{ shape:'shield', pattern:'stripes', icon:'wave' }, desc:'アンダルシアの若手再生クラブ', history:'豊かな動員力と温暖な地に恵まれた港町クラブ。若手中心で再躍進を誓う。', tactics:T.bal433 }),
  makeClub({ id:'tnrf', leagueId:'ESP', division:'D2', name:'テネリフェFC', shortName:'TNR', regionName:'テネリフェ', baseOvr:65.5, budgetEurM:20, color:'#0284c7', accent:'#f8fafc', founded:1922, stadium:'エリオドロ', expectation:'D2残留', logo:{ shape:'circle', pattern:'sash', icon:'star' }, desc:'カナリア諸島の堅実ホーム要塞', history:'長距離遠征を強いる離島の本拠地で手堅く勝ち点を積み上げる古豪。', tactics:T.lc442 }),

  // ================= GER（24クラブ：D1/D2） =================
  // D1 (12)
  makeClub({ id:'bmun', leagueId:'GER', division:'D1', name:'ミュンヘンFC', shortName:'BAY', regionName:'ミュンヘン', baseOvr:85.0, budgetEurM:330, color:'#dc2626', accent:'#f8fafc', founded:1900, stadium:'バイエルン・アレーナ', expectation:'リーグ・欧州制覇', logo:{ shape:'circle', pattern:'halves', icon:'star' }, desc:'圧倒的組織力とハイプレスのドイツ王者', history:'精密機械のようなプレスと破壊力でブンデスを席巻し続ける絶対王者。', tactics:T.sc4231 }),
  makeClub({ id:'bvbd', leagueId:'GER', division:'D1', name:'ドルトムントBV', shortName:'BVB', regionName:'ドルトムント', baseOvr:82.0, budgetEurM:215, color:'#eab308', accent:'#0f172a', founded:1909, stadium:'ゲルプ・パルク', expectation:'TOP3（欧州圏）', logo:{ shape:'circle', pattern:'solid', icon:'bolt' }, desc:'黄色い壁と超絶スピードの若手軍団', history:'世界最高クラスの若手育成・発掘力と熱狂的ホームで王座に挑み続ける雄。', tactics:T.sc4231 }),
  makeClub({ id:'lvks', leagueId:'GER', division:'D1', name:'レバークーゼンFC', shortName:'LEV', regionName:'レバークーゼン', baseOvr:81.5, budgetEurM:205, color:'#b91c1c', accent:'#0f172a', founded:1904, stadium:'バイ・アレーナ', expectation:'TOP3（欧州圏）', logo:{ shape:'shield', pattern:'stripes', icon:'lion' }, desc:'無敗級ポゼッションと高速サイド', history:'緻密なポジショナルプレーとWBの破壊力でドイツ頂点を争う新世代王者。', tactics:T.pos4231 }),
  makeClub({ id:'lpgz', leagueId:'GER', division:'D1', name:'ライプツィヒRB', shortName:'RBL', regionName:'ライプツィヒ', baseOvr:80.5, budgetEurM:195, color:'#f8fafc', accent:'#dc2626', founded:2009, stadium:'ザクセン・アレーナ', expectation:'欧州圏挑戦', logo:{ shape:'diamond', pattern:'sash', icon:'bolt' }, desc:'超高速ゲーゲンプレスの新興強豪', history:'データと若手に特化した現代的スタイルで一気にドイツ上位へ駆け上がった強豪。', tactics:T.sc442 }),
  makeClub({ id:'sttg', leagueId:'GER', division:'D1', name:'シュトゥットガルトFC', shortName:'STG', regionName:'シュトゥットガルト', baseOvr:78.5, budgetEurM:135, color:'#f8fafc', accent:'#ef4444', founded:1893, stadium:'ネッカー・アレーナ', expectation:'上位フィニッシュ', logo:{ shape:'crest', pattern:'sash', icon:'crown' }, desc:'流れるパスワークと育成の名門', history:'名門アカデミーと爽快な攻撃サッカーで再び上位常連へ返り咲いた古豪。', tactics:T.pos4231 }),
  makeClub({ id:'frkf', leagueId:'GER', division:'D1', name:'フランクフルトSG', shortName:'SGE', regionName:'フランクフルト', baseOvr:78.0, budgetEurM:140, color:'#1e293b', accent:'#dc2626', founded:1899, stadium:'ヴァルト・パーク', expectation:'上位フィニッシュ', logo:{ shape:'circle', pattern:'stripes', icon:'hawk' }, desc:'ダイナミックなカウンターと欧州経験', history:'熱狂的サポーターと俊足アタッカーの発掘力で欧州舞台でも輝く名門。', tactics:T.sc352 }),
  makeClub({ id:'wlfb', leagueId:'GER', division:'D1', name:'ヴォルフスブルクFC', shortName:'WOB', regionName:'ヴォルフスブルク', baseOvr:76.5, budgetEurM:120, color:'#16a34a', accent:'#f8fafc', founded:1945, stadium:'フォルクス・アレーナ', expectation:'中位安定', logo:{ shape:'circle', pattern:'solid', icon:'oak' }, desc:'屈強なフィジカルと縦の推進力', history:'潤沢な資本と堅実な戦力を備え、ブンデス1部の上位進出を狙う緑の狼。', tactics:T.bal4231 }),
  makeClub({ id:'frbg', leagueId:'GER', division:'D1', name:'フライブルクSC', shortName:'SCF', regionName:'フライブルク', baseOvr:76.0, budgetEurM:100, color:'#991b1b', accent:'#0f172a', founded:1904, stadium:'シュヴァルツ・パーク', expectation:'中位安定', logo:{ shape:'shield', pattern:'halves', icon:'hawk' }, desc:'育成と継続性が生む驚異の組織力', history:'長期政権と高いチーム規律でビッグクラブと互角に渡り合う南西部の良心。', tactics:T.bal442 }),
  makeClub({ id:'bmgl', leagueId:'GER', division:'D1', name:'グラートバッハFC', shortName:'BMG', regionName:'メンヘングラートバッハ', baseOvr:75.5, budgetEurM:105, color:'#334155', accent:'#22c55e', founded:1900, stadium:'ボルシア・パーク', expectation:'中位安定', logo:{ shape:'diamond', pattern:'stripes', icon:'star' }, desc:'70年代黄金期の血を引く攻撃派', history:'鋭い縦パスと高速ウイングで名勝負を繰り広げてきたドイツ伝統の古豪。', tactics:T.sc4231 }),
  makeClub({ id:'wbdm', leagueId:'GER', division:'D1', name:'ブレーメンSV', shortName:'SVW', regionName:'ブレーメン', baseOvr:74.5, budgetEurM:92, color:'#15803d', accent:'#f8fafc', founded:1899, stadium:'ヴェーザー', expectation:'D1残留', logo:{ shape:'diamond', pattern:'solid', icon:'anchor' }, desc:'港町の伝統・打ち合い上等の攻撃魂', history:'緑白の伝統クラブ。北ドイツらしいオープンで魅力的な攻撃サッカーが持ち味。', tactics:T.bal352 }),
  makeClub({ id:'hffh', leagueId:'GER', division:'D1', name:'ホッフェンハイムTSG', shortName:'TSG', regionName:'ジンスハイム', baseOvr:74.5, budgetEurM:95, color:'#0284c7', accent:'#f8fafc', founded:1899, stadium:'ネッカー・ライン', expectation:'D1残留', logo:{ shape:'shield', pattern:'halves', icon:'bolt' }, desc:'データとアカデミーで躍進する革新派', history:'最先端分析と若手育成を武器に1部定着を続けるモダンフットボールの体現者。', tactics:T.sc352 }),
  makeClub({ id:'unbl', leagueId:'GER', division:'D1', name:'ベルリン・アイゼン', shortName:'BLI', regionName:'ベルリン', baseOvr:73.5, budgetEurM:88, color:'#dc2626', accent:'#f8fafc', founded:1966, stadium:'アルテ・フェルステライ', expectation:'D1残留', logo:{ shape:'crest', pattern:'solid', icon:'anvil' }, desc:'鉄の団結・堅守とセットプレーの砦', history:'東ベルリンの労働者精神を受け継ぐ不屈のクラブ。ホームの声援で強豪を破る。', tactics:T.lc532 }),

  // D2 (12)
  makeClub({ id:'hmbv', leagueId:'GER', division:'D2', name:'ハンブルクSV', shortName:'HSV', regionName:'ハンブルク', baseOvr:72.0, budgetEurM:50, color:'#1d4ed8', accent:'#f8fafc', founded:1887, stadium:'エルベ・アレーナ', expectation:'D1即時復帰', logo:{ shape:'diamond', pattern:'solid', icon:'anchor' }, desc:'欧州杯制覇歴を持つ北の巨人', history:'巨大な動員力を誇る名門。念願のブンデス1部復帰へ圧倒的注目を浴びる。', tactics:T.pos433 }),
  makeClub({ id:'klnf', leagueId:'GER', division:'D2', name:'ケルンFC', shortName:'KOE', regionName:'ケルン', baseOvr:71.5, budgetEurM:46, color:'#dc2626', accent:'#f8fafc', founded:1948, stadium:'ライン・エネルギー', expectation:'自動昇格（TOP2）', logo:{ shape:'circle', pattern:'sash', icon:'castle' }, desc:'大聖堂の街の情熱と攻撃的プレス', history:'圧倒的ファンベースを持つ伝統名門。1部返り咲きを至上命題に掲げる。', tactics:T.sc442 }),
  makeClub({ id:'schk', leagueId:'GER', division:'D2', name:'ゲルゼンキルヒェンFC', shortName:'GZK', regionName:'ゲルゼンキルヒェン', baseOvr:70.5, budgetEurM:42, color:'#1e40af', accent:'#f8fafc', founded:1904, stadium:'フェルティンス', expectation:'昇格争い', logo:{ shape:'circle', pattern:'solid', icon:'anvil' }, desc:'鉱工業の熱狂と名門育成機関', history:'数多の代表選手を輩出してきたルール地方の巨人。王者の誇りを取り戻す戦いだ。', tactics:T.bal4231 }),
  makeClub({ id:'hrtB', leagueId:'GER', division:'D2', name:'ベルリン・ヘルタ', shortName:'BLH', regionName:'ベルリン', baseOvr:70.0, budgetEurM:40, color:'#2563eb', accent:'#f8fafc', founded:1892, stadium:'オリンピア', expectation:'昇格争い', logo:{ shape:'shield', pattern:'stripes', icon:'crown' }, desc:'首都の老舗・若手中心の再建期', history:'ドイツ首都の伝統クラブ。若手育成へと舵を切り、1部復帰の足場を固める。', tactics:T.bal4231 }),
  makeClub({ id:'dssd', leagueId:'GER', division:'D2', name:'デュッセルドルフFC', shortName:'DUS', regionName:'デュッセルドルフ', baseOvr:69.5, budgetEurM:35, color:'#e11d48', accent:'#f8fafc', founded:1895, stadium:'ライン・パルク', expectation:'上位フィニッシュ', logo:{ shape:'circle', pattern:'halves', icon:'wave' }, desc:'堅実な試合運びと鋭いカウンター', history:'ライン川沿いの人気クラブ。勝負強さと組織力で昇格争いに名を連ねる。', tactics:T.sc4231 }),
  makeClub({ id:'hnnv', leagueId:'GER', division:'D2', name:'ハノーファーFC', shortName:'H96', regionName:'ハノーファー', baseOvr:69.0, budgetEurM:33, color:'#16a34a', accent:'#0f172a', founded:1896, stadium:'ニーダーザクセン', expectation:'上位フィニッシュ', logo:{ shape:'shield', pattern:'solid', icon:'oak' }, desc:'均整の取れた実力派の古豪', history:'安定したホーム成績を武器に1部返り咲きを目指す北部の古豪。', tactics:T.bal352 }),
  makeClub({ id:'stpl', leagueId:'GER', division:'D2', name:'パウリFC', shortName:'STP', regionName:'ハンブルク', baseOvr:68.5, budgetEurM:31, color:'#78350f', accent:'#f8fafc', founded:1910, stadium:'ミラントーア', expectation:'中位上位', logo:{ shape:'crest', pattern:'solid', icon:'skull' }, desc:'熱狂と独創のカウンターカルチャー', history:'独自の哲学と揺るぎない団結力で上位陣を脅かす人気クラブ。', tactics:T.bal352 }),
  makeClub({ id:'krls', leagueId:'GER', division:'D2', name:'カールスルーエSC', shortName:'KSC', regionName:'カールスルーエ', baseOvr:68.0, budgetEurM:29, color:'#0284c7', accent:'#f8fafc', founded:1894, stadium:'ヴィルト・パルク', expectation:'中位上位', logo:{ shape:'circle', pattern:'solid', icon:'bolt' }, desc:'技術の高い中盤と前線への推進力', history:'攻撃的で魅力的なスタイルで2部を盛り上げる南西部の伝統クラブ。', tactics:T.bal442 }),
  makeClub({ id:'nrbg', leagueId:'GER', division:'D2', name:'ニュルンベルクFC', shortName:'FCN', regionName:'ニュルンベルク', baseOvr:67.5, budgetEurM:28, color:'#881337', accent:'#f8fafc', founded:1900, stadium:'マックス・パルク', expectation:'中位安定', logo:{ shape:'circle', pattern:'solid', icon:'castle' }, desc:'最多級の国内優勝歴を持つ古豪', history:'歴史的タイトル数を誇る名門。若手育成を軸に名門復活への道を歩む。', tactics:T.pos4231 }),
  makeClub({ id:'pdrb', leagueId:'GER', division:'D2', name:'パーダーボルンSC', shortName:'SCP', regionName:'パーダーボルン', baseOvr:67.0, budgetEurM:24, color:'#1d4ed8', accent:'#0f172a', founded:1907, stadium:'ベント・アレーナ', expectation:'中位安定', logo:{ shape:'shield', pattern:'stripes', icon:'bolt' }, desc:'怖れを知らぬ超攻撃的ビルドアップ', history:'小規模予算ながらリスクを恐れない攻める姿勢で何度も1部昇格を掴んできた。', tactics:T.sc352 }),
  makeClub({ id:'kslr', leagueId:'GER', division:'D2', name:'カイザースラウテルン', shortName:'FCK', regionName:'カイザースラウテルン', baseOvr:66.5, budgetEurM:23, color:'#b91c1c', accent:'#f8fafc', founded:1900, stadium:'フリッツ・パーク', expectation:'D2残留・再建', logo:{ shape:'circle', pattern:'solid', icon:'dragon' }, desc:'赤い悪魔の異名を持つ熱血古豪', history:'かつてのブンデス王者。丘の上の要塞で激しい闘争心を見せる。', tactics:T.lc442 }),
  makeClub({ id:'mgdb', leagueId:'GER', division:'D2', name:'マクデブルクFC', shortName:'FCM', regionName:'マクデブルク', baseOvr:65.5, budgetEurM:20, color:'#0ea5e9', accent:'#f8fafc', founded:1965, stadium:'エルベ・パルク', expectation:'D2残留', logo:{ shape:'crest', pattern:'halves', icon:'star' }, desc:'勇気あるポゼッションの挑戦者', history:'欧州タイトル歴を持つ東の古豪。徹底したパスワークで新時代を拓く。', tactics:T.pos433 }),

  // ================= ITA（24クラブ：D1/D2） =================
  // D1 (12)
  makeClub({ id:'intn', leagueId:'ITA', division:'D1', name:'インテル・ミラノ', shortName:'INT', regionName:'ミラノ', baseOvr:83.5, budgetEurM:250, color:'#1e3a8a', accent:'#0f172a', founded:1908, stadium:'ロンバルディア・アリーナ', expectation:'リーグ・欧州上位', logo:{ shape:'circle', pattern:'stripes', icon:'dragon' }, desc:'洗練された3-5-2と鉄壁の切り替え', history:'イタリア伝統の戦術美を極めた3バックの達人。緻密な守備と2トップが脅威。', tactics:T.sc352 }),
  makeClub({ id:'milr', leagueId:'ITA', division:'D1', name:'ミラノAC', shortName:'ACM', regionName:'ミラノ', baseOvr:83.0, budgetEurM:245, color:'#991b1b', accent:'#0f172a', founded:1899, stadium:'サン・ロッソ', expectation:'リーグ・欧州上位', logo:{ shape:'shield', pattern:'stripes', icon:'bolt' }, desc:'欧州杯の伝説を刻む赤黒の名門', history:'数多の欧州王座を勝ち取ってきた伝統軍団。鋭いサイドアタックで頂点を窺う。', tactics:T.bal4231 }),
  makeClub({ id:'jtur', leagueId:'ITA', division:'D1', name:'トリノ・ビアンコ', shortName:'JUV', regionName:'トリノ', baseOvr:82.0, budgetEurM:230, color:'#334155', accent:'#f8fafc', founded:1897, stadium:'ビアンコ・スタジアム', expectation:'TOP3（欧州圏）', logo:{ shape:'crest', pattern:'stripes', icon:'lion' }, desc:'勝利への執念と重厚なゲーム管理', history:'イタリア最多クラスの王座を誇る白黒の巨人。試合運びの巧みさは欧州屈指。', tactics:T.bal352 }),
  makeClub({ id:'napl', leagueId:'ITA', division:'D1', name:'ナポリAC', shortName:'NAP', regionName:'ナポリ', baseOvr:80.5, budgetEurM:190, color:'#0ea5e9', accent:'#f8fafc', founded:1926, stadium:'ヴェスヴィオ', expectation:'欧州圏挑戦', logo:{ shape:'circle', pattern:'solid', icon:'crown' }, desc:'熱狂の港町と電撃サイドアタック', history:'南イタリア最大の誇り。情熱的な声援と圧倒的な推進力でスクデットを争う。', tactics:T.sc433 }),
  makeClub({ id:'brgm', leagueId:'ITA', division:'D1', name:'ベルガモAC', shortName:'ATA', regionName:'ベルガモ', baseOvr:80.0, budgetEurM:165, color:'#1d4ed8', accent:'#0f172a', founded:1907, stadium:'ゲヴィス・パーク', expectation:'欧州圏挑戦', logo:{ shape:'crest', pattern:'stripes', icon:'bolt' }, desc:'全員マンツーマンと怒涛の波状攻撃', history:'欧州屈指の育成力と過激な攻撃的3バックで名門を撃破し続ける北部の雄。', tactics:T.sc352 }),
  makeClub({ id:'romg', leagueId:'ITA', division:'D1', name:'ローマ・ロッソ', shortName:'ASR', regionName:'ローマ', baseOvr:78.5, budgetEurM:160, color:'#9f1239', accent:'#facc15', founded:1927, stadium:'オリンピコ・ロマ', expectation:'上位フィニッシュ', logo:{ shape:'shield', pattern:'halves', icon:'lion' }, desc:'永遠の都の情熱と技術的ポゼッション', history:'黄金と深紅の象徴。熱狂的なティフォージを背に首都の栄光を取り戻す。', tactics:T.bal352 }),
  makeClub({ id:'roml', leagueId:'ITA', division:'D1', name:'ローマ・アズーロ', shortName:'LAZ', regionName:'ローマ', baseOvr:78.0, budgetEurM:140, color:'#38bdf8', accent:'#f8fafc', founded:1900, stadium:'フォーロ・イタリコ', expectation:'上位フィニッシュ', logo:{ shape:'shield', pattern:'solid', icon:'hawk' }, desc:'洗練された垂直パスと戦術規律', history:'水色と白の伝統を纏う首都のもう一方の雄。鋭い縦への連携が持ち味。', tactics:T.sc433 }),
  makeClub({ id:'flrn', leagueId:'ITA', division:'D1', name:'フィレンツェAC', shortName:'FIO', regionName:'フィレンツェ', baseOvr:77.0, budgetEurM:120, color:'#7c3aed', accent:'#f8fafc', founded:1926, stadium:'アルテミオ', expectation:'中位上位', logo:{ shape:'diamond', pattern:'solid', icon:'rose' }, desc:'芸術の都の美しい紫のサッカー', history:'エレガントな攻撃展開と若手抜擢で愛されるトスカーナの名門。', tactics:T.pos4231 }),
  makeClub({ id:'blgn', leagueId:'ITA', division:'D1', name:'ボローニャFC', shortName:'BOL', regionName:'ボローニャ', baseOvr:76.5, budgetEurM:110, color:'#1e3a8a', accent:'#dc2626', founded:1909, stadium:'ダッラーラ', expectation:'中位安定', logo:{ shape:'crest', pattern:'stripes', icon:'castle' }, desc:'流動的ビルドアップの新星古豪', history:'戦前に一世を風靡した赤青の古豪。緻密な現代戦術で欧州舞台へ返り咲く。', tactics:T.pos4231 }),
  makeClub({ id:'trgr', leagueId:'ITA', division:'D1', name:'トリノ・グランデ', shortName:'TOR', regionName:'トリノ', baseOvr:75.5, budgetEurM:95, color:'#881337', accent:'#f8fafc', founded:1906, stadium:'グランデ・パーク', expectation:'中位安定', logo:{ shape:'shield', pattern:'solid', icon:'lion' }, desc:'不屈の闘争心と硬質な3バック', history:'伝説の黄金時代を語り継ぐえび茶の名門。熱い球際でトリノの誇りを示す。', tactics:T.bal352 }),
  makeClub({ id:'udns', leagueId:'ITA', division:'D1', name:'ウーディネAC', shortName:'UDI', regionName:'ウーディネ', baseOvr:74.5, budgetEurM:88, color:'#1e293b', accent:'#f8fafc', founded:1896, stadium:'フリウリ', expectation:'D1残留', logo:{ shape:'circle', pattern:'stripes', icon:'star' }, desc:'世界規模スカウトと屈強カウンター', history:'世界中の原石をいち早く発掘して上位に定着し続ける北東部の名スカウトクラブ。', tactics:T.lc352 }),
  makeClub({ id:'gnoa', leagueId:'ITA', division:'D1', name:'ジェノヴァFC', shortName:'GEN', regionName:'ジェノヴァ', baseOvr:74.0, budgetEurM:84, color:'#b91c1c', accent:'#1e3a8a', founded:1893, stadium:'マラッシ', expectation:'D1残留', logo:{ shape:'shield', pattern:'halves', icon:'anchor' }, desc:'イタリア最古級の港町クラブ', history:'1893年創設の歴史あるクラブ。熱狂的な港町のホームで泥臭く勝ち点を奪う。', tactics:T.lc352 }),

  // D2 (12)
  makeClub({ id:'prma', leagueId:'ITA', division:'D2', name:'パルマAC', shortName:'PAR', regionName:'パルマ', baseOvr:71.5, budgetEurM:46, color:'#facc15', accent:'#1d4ed8', founded:1913, stadium:'タルディーニ', expectation:'D1即時復帰', logo:{ shape:'shield', pattern:'sash', icon:'crown' }, desc:'90年代欧州を湧かせた名門', history:'かつて数多のスターが集った黄青の古豪。若手主体の快足サッカーで復帰を狙う。', tactics:T.sc4231 }),
  makeClub({ id:'smpd', leagueId:'ITA', division:'D2', name:'サンプドリアUC', shortName:'SAM', regionName:'ジェノヴァ', baseOvr:71.0, budgetEurM:42, color:'#0284c7', accent:'#ef4444', founded:1946, stadium:'ルイジ・パーク', expectation:'自動昇格（TOP2）', logo:{ shape:'crest', pattern:'hoops', icon:'anchor' }, desc:'美しいユニフォームと伝統の技', history:'かつて欧州決勝を戦った港町の名門。誇りある青の胸章を再びセリエAへ。', tactics:T.bal433 }),
  makeClub({ id:'plrm', leagueId:'ITA', division:'D2', name:'パレルモFC', shortName:'PAL', regionName:'パレルモ', baseOvr:70.5, budgetEurM:40, color:'#ec4899', accent:'#0f172a', founded:1900, stadium:'バルベーラ', expectation:'昇格争い', logo:{ shape:'crest', pattern:'halves', icon:'hawk' }, desc:'シチリアの情熱とピンクの閃光', history:'南部の熱狂的な支持を集める島の名門。新投資を追い風に1部昇格へ挑む。', tactics:T.pos433 }),
  makeClub({ id:'vnez', leagueId:'ITA', division:'D2', name:'ヴェネツィアFC', shortName:'VEN', regionName:'ヴェネツィア', baseOvr:70.0, budgetEurM:36, color:'#0f766e', accent:'#f97316', founded:1907, stadium:'ラグーナ・パーク', expectation:'昇格争い', logo:{ shape:'circle', pattern:'stripes', icon:'lion' }, desc:'水の都の洗練スタイルと組織力', history:'芸術的なブランド力と現代戦術を併せ持つ個性派クラブ。', tactics:T.bal352 }),
  makeClub({ id:'cmoa', leagueId:'ITA', division:'D2', name:'コモFC', shortName:'COM', regionName:'コモ', baseOvr:69.5, budgetEurM:44, color:'#1d4ed8', accent:'#f8fafc', founded:1907, stadium:'ラーリオ', expectation:'上位フィニッシュ', logo:{ shape:'shield', pattern:'solid', icon:'wave' }, desc:'湖畔の新興資本と洗練ポゼッション', history:'美しい湖畔の街から野心的な補強と攻撃サッカーで急成長中の新勢力。', tactics:T.pos4231 }),
  makeClub({ id:'brsc', leagueId:'ITA', division:'D2', name:'ブレシアFC', shortName:'BRS', regionName:'ブレシア', baseOvr:69.0, budgetEurM:30, color:'#2563eb', accent:'#f8fafc', founded:1911, stadium:'リガモンティ', expectation:'上位フィニッシュ', logo:{ shape:'shield', pattern:'sash', icon:'lion' }, desc:'幾多の名手を育てた北部の古豪', history:'歴史的に名テクニシャンを輩出してきた青白のクラブ。昇格プレーオフ常連。', tactics:T.bal442 }),
  makeClub({ id:'crmn', leagueId:'ITA', division:'D2', name:'クレモナUS', shortName:'CRE', regionName:'クレモナ', baseOvr:68.5, budgetEurM:29, color:'#64748b', accent:'#dc2626', founded:1903, stadium:'ジーニ', expectation:'中位上位', logo:{ shape:'crest', pattern:'stripes', icon:'bolt' }, desc:'弦楽器の街の緻密な戦術派', history:'堅実な経営と3バックの組織美で1部復帰を虎視眈々と狙うロンバルディア勢。', tactics:T.bal352 }),
  makeClub({ id:'pisa', leagueId:'ITA', division:'D2', name:'ピサSC', shortName:'PIS', regionName:'ピサ', baseOvr:68.0, budgetEurM:27, color:'#1e3a8a', accent:'#0f172a', founded:1909, stadium:'ガルバルディ', expectation:'中位上位', logo:{ shape:'shield', pattern:'stripes', icon:'castle' }, desc:'トスカーナの堅守速攻ダークホース', history:'規律ある守備と鋭いサイドアタックで再びセリエAの舞台を目指す。', tactics:T.lc352 }),
  makeClub({ id:'bria', leagueId:'ITA', division:'D2', name:'バーリFC', shortName:'BAR', regionName:'バーリ', baseOvr:67.5, budgetEurM:28, color:'#e11d48', accent:'#f8fafc', founded:1908, stadium:'サン・ニコラ', expectation:'中位安定', logo:{ shape:'circle', pattern:'solid', icon:'star' }, desc:'アドリア海の大観衆と攻撃魂', history:'南イタリア随一の大スタジアムを擁する名門。再び熱狂の1部昇格を狙う。', tactics:T.sc4231 }),
  makeClub({ id:'spza', leagueId:'ITA', division:'D2', name:'スペツィアAC', shortName:'SPE', regionName:'ラ・スペツィア', baseOvr:67.0, budgetEurM:25, color:'#f8fafc', accent:'#0f172a', founded:1906, stadium:'ピッコ', expectation:'中位安定', logo:{ shape:'circle', pattern:'solid', icon:'hawk' }, desc:'港町のタフなプレスとホームの粘り', history:'白黒の縦志向クラブ。狭い要塞での激しい球際を武器に戦う。', tactics:T.sc352 }),
  makeClub({ id:'mdna', leagueId:'ITA', division:'D2', name:'モデナFC', shortName:'MOD', regionName:'モデナ', baseOvr:66.5, budgetEurM:22, color:'#eab308', accent:'#1e3a8a', founded:1912, stadium:'ブラリア', expectation:'D2残留', logo:{ shape:'crest', pattern:'halves', icon:'bolt' }, desc:'カナリア色の俊敏なカウンター勢', history:'エミリア地方の老舗。手堅い戦術と走力で上位陣を苦しめる。', tactics:T.lc442 }),
  makeClub({ id:'ctnz', leagueId:'ITA', division:'D2', name:'カタンザーロUS', shortName:'CAT', regionName:'カタンザーロ', baseOvr:65.5, budgetEurM:20, color:'#facc15', accent:'#dc2626', founded:1929, stadium:'チェラヴォロ', expectation:'D2残留', logo:{ shape:'shield', pattern:'stripes', icon:'hawk' }, desc:'カラブリアの攻撃的パスワーク', history:'恐れを知らないビルドアップと技術力で2部に旋風を巻き起こす南部の星。', tactics:T.pos4231 }),

  // ================= FRA（24クラブ：D1/D2） =================
  // D1 (12)
  makeClub({ id:'psgl', leagueId:'FRA', division:'D1', name:'パリSG', shortName:'PSG', regionName:'パリ', baseOvr:84.0, budgetEurM:340, color:'#0f172a', accent:'#ef4444', founded:1970, stadium:'パルク・ルミエール', expectation:'リーグ・欧州制覇', logo:{ shape:'circle', pattern:'sash', icon:'crown' }, desc:'光の都のメガ資本・超高速アタック', history:'莫大な資本と華麗な攻撃タレントを擁するフランスの絶対強豪。', tactics:T.sc433 }),
  makeClub({ id:'olmr', leagueId:'FRA', division:'D1', name:'マルセイユOM', shortName:'OLM', regionName:'マルセイユ', baseOvr:80.0, budgetEurM:180, color:'#0ea5e9', accent:'#f8fafc', founded:1899, stadium:'ヴェロ・アズール', expectation:'TOP2（欧州圏）', logo:{ shape:'shield', pattern:'sash', icon:'anchor' }, desc:'地中海の熱狂と不屈の闘争心', history:'アグレッシブなハイプレスと激しい球際でホームの戦いに絶対の自信を持つ港町の名門。', tactics:T.sc433 }),
  makeClub({ id:'mnco', leagueId:'FRA', division:'D1', name:'モナコAS', shortName:'MON', regionName:'モナコ', baseOvr:79.5, budgetEurM:175, color:'#dc2626', accent:'#f8fafc', founded:1924, stadium:'ルイ・パーク', expectation:'欧州圏挑戦', logo:{ shape:'shield', pattern:'sash', icon:'crown' }, desc:'公国の名門・若きワールドクラスの宝庫', history:'圧倒的な育成・売却実績を誇る公国クラブ。俊敏な攻撃陣でPSGに挑む。', tactics:T.sc442 }),
  makeClub({ id:'llos', leagueId:'FRA', division:'D1', name:'リールSC', shortName:'LIL', regionName:'リール', baseOvr:78.5, budgetEurM:135, color:'#b91c1c', accent:'#1e3a8a', founded:1944, stadium:'ピエール・アレーナ', expectation:'上位フィニッシュ', logo:{ shape:'diamond', pattern:'solid', icon:'lion' }, desc:'巧みな育成と緻密な堅守速攻', history:'限られた予算でリーグ優勝を掴み取った北部の実力派。育成と分析の優等生。', tactics:T.bal4231 }),
  makeClub({ id:'lyon', leagueId:'FRA', division:'D1', name:'リヨンOL', shortName:'LYO', regionName:'リヨン', baseOvr:78.0, budgetEurM:145, color:'#f8fafc', accent:'#1d4ed8', founded:1950, stadium:'パルク・リヨン', expectation:'上位フィニッシュ', logo:{ shape:'shield', pattern:'sash', icon:'lion' }, desc:'欧州屈指のアカデミーを持つ古豪', history:'2000年代に連覇を重ねた名門。自慢の生え抜き達と共に再び頂点を窺う。', tactics:T.pos433 }),
  makeClub({ id:'nice', leagueId:'FRA', division:'D1', name:'ニースOGC', shortName:'NIC', regionName:'ニース', baseOvr:77.0, budgetEurM:125, color:'#dc2626', accent:'#0f172a', founded:1904, stadium:'コート・ダジュール', expectation:'中位上位', logo:{ shape:'crest', pattern:'stripes', icon:'hawk' }, desc:'堅固な組織守備と南仏のモダン派', history:'コート・ダジュールの雄。統率された守備ブロックと若手の台頭で躍進する。', tactics:T.bal433 }),
  makeClub({ id:'lens', leagueId:'FRA', division:'D1', name:'ランスRC', shortName:'LEN', regionName:'ランス', baseOvr:76.5, budgetEurM:110, color:'#eab308', accent:'#dc2626', founded:1906, stadium:'ボラール', expectation:'中位安定', logo:{ shape:'shield', pattern:'stripes', icon:'anvil' }, desc:'炭鉱の魂と怒涛の3バックプレス', history:'熱いサポーター文化と止めない走力でビッグクラブを飲み込む北部の誇り。', tactics:T.sc352 }),
  makeClub({ id:'rnns', leagueId:'FRA', division:'D1', name:'レンヌSR', shortName:'REN', regionName:'レンヌ', baseOvr:76.0, budgetEurM:115, color:'#b91c1c', accent:'#0f172a', founded:1901, stadium:'ロアゾン', expectation:'中位安定', logo:{ shape:'circle', pattern:'halves', icon:'star' }, desc:'ブルターニュの育成工房', history:'国内トップ級のアカデミーから次々とスターを輩出する攻撃的クラブ。', tactics:T.pos433 }),
  makeClub({ id:'strb', leagueId:'FRA', division:'D1', name:'ストラスブールRC', shortName:'STR', regionName:'ストラスブール', baseOvr:74.5, budgetEurM:95, color:'#0284c7', accent:'#f8fafc', founded:1906, stadium:'メイナウ', expectation:'D1残留', logo:{ shape:'circle', pattern:'solid', icon:'castle' }, desc:'若き才能が集うアルザスの新鋭', history:'意欲的な若手投資で平均年齢を刷新。爽快なトランジションで上位を狙う。', tactics:T.sc4231 }),
  makeClub({ id:'brst', leagueId:'FRA', division:'D1', name:'ブレストSB', shortName:'BRS', regionName:'ブレスト', baseOvr:74.0, budgetEurM:78, color:'#e11d48', accent:'#f8fafc', founded:1950, stadium:'ル・ブレ', expectation:'D1残留', logo:{ shape:'crest', pattern:'solid', icon:'anchor' }, desc:'規律と一体感が生む大西洋の奇跡', history:'決して大きくない予算ながら全員守備と鋭い縦攻撃で欧州舞台へ挑む。', tactics:T.bal433 }),
  makeClub({ id:'tlse', leagueId:'FRA', division:'D1', name:'トゥールーズFC', shortName:'TLS', regionName:'トゥールーズ', baseOvr:73.5, budgetEurM:80, color:'#7c3aed', accent:'#f8fafc', founded:1937, stadium:'ガロンヌ', expectation:'D1残留', logo:{ shape:'shield', pattern:'stripes', icon:'bolt' }, desc:'データ分析特化の紫の野心派', history:'数値モデルを徹底活用した補強と育成で1部に定着する新時代のクラブ。', tactics:T.bal352 }),
  makeClub({ id:'nnts', leagueId:'FRA', division:'D1', name:'ナントFC', shortName:'NAN', regionName:'ナント', baseOvr:73.0, budgetEurM:82, color:'#facc15', accent:'#16a34a', founded:1943, stadium:'ボジョワール', expectation:'D1残留', logo:{ shape:'crest', pattern:'solid', icon:'star' }, desc:'伝統のカナリア色のパスサッカー', history:'輝かしい優勝歴を誇る西部の名門。粘り強い守備と伝統の育成で復活を目指す。', tactics:T.lc442 }),

  // D2 (12)
  makeClub({ id:'seti', leagueId:'FRA', division:'D2', name:'エティエンヌAS', shortName:'STE', regionName:'サン・テティエンヌ', baseOvr:70.5, budgetEurM:40, color:'#16a34a', accent:'#f8fafc', founded:1919, stadium:'ジェフロワ', expectation:'D1即時復帰', logo:{ shape:'shield', pattern:'solid', icon:'star' }, desc:'フランス随一の伝統を誇る緑の巨人', history:'かつて国内連覇を重ねた名門。熱狂的なホームを背に1部定着を目指す。', tactics:T.bal433 }),
  makeClub({ id:'bdrx', leagueId:'FRA', division:'D2', name:'ボルドーFC', shortName:'BDX', regionName:'ボルドー', baseOvr:70.0, budgetEurM:36, color:'#1e3a8a', accent:'#f8fafc', founded:1881, stadium:'アトランティック', expectation:'自動昇格（TOP2）', logo:{ shape:'shield', pattern:'sash', icon:'crown' }, desc:'名選手を輩出してきた港町の古豪', history:'深いワイン色の誇りを持つ名門。困難を乗り越え、再びリーグ・アンを目指す。', tactics:T.pos4231 }),
  makeClub({ id:'mttp', leagueId:'FRA', division:'D2', name:'モンペリエHSC', shortName:'MTP', regionName:'モンペリエ', baseOvr:69.5, budgetEurM:34, color:'#f97316', accent:'#1e3a8a', founded:1974, stadium:'モッソン', expectation:'昇格争い', logo:{ shape:'circle', pattern:'halves', icon:'bolt' }, desc:'奇跡の優勝歴を持つ南仏の個性派', history:'激しい球際と鋭いカウンターで何度も波乱を起こしてきた実力派。', tactics:T.lc4231 }),
  makeClub({ id:'reim', leagueId:'FRA', division:'D2', name:'スタッド・ランス', shortName:'SRM', regionName:'ランス市', baseOvr:69.0, budgetEurM:33, color:'#dc2626', accent:'#f8fafc', founded:1931, stadium:'オーギュスト', expectation:'昇格争い', logo:{ shape:'shield', pattern:'solid', icon:'crown' }, desc:'欧州杯黎明期の伝説的名門', history:'かつて欧州決勝の常連だった赤白の古豪。若手発掘力を武器に昇格へ挑む。', tactics:T.bal4231 }),
  makeClub({ id:'lori', leagueId:'FRA', division:'D2', name:'ロリアンFC', shortName:'LOR', regionName:'ロリアン', baseOvr:68.5, budgetEurM:30, color:'#ea580c', accent:'#0f172a', founded:1926, stadium:'ムストワール', expectation:'上位フィニッシュ', logo:{ shape:'crest', pattern:'stripes', icon:'wave' }, desc:'美しいショートパスを貫く港町', history:'オレンジと黒の攻撃派。流動的な中盤からの崩しで2部上位を争う。', tactics:T.pos433 }),
  makeClub({ id:'metz', leagueId:'FRA', division:'D2', name:'メスFC', shortName:'MTZ', regionName:'メス', baseOvr:68.0, budgetEurM:28, color:'#881337', accent:'#f8fafc', founded:1932, stadium:'サン・サンフォリアン', expectation:'上位フィニッシュ', logo:{ shape:'crest', pattern:'solid', icon:'dragon' }, desc:'アフリカ網の達人・昇降格の常連', history:'独自のスカウト網から数々の逸材を生み出してきた東部の名門。', tactics:T.sc442 }),
  makeClub({ id:'auxr', leagueId:'FRA', division:'D2', name:'オセールAJ', shortName:'AUX', regionName:'オセール', baseOvr:67.5, budgetEurM:27, color:'#0284c7', accent:'#f8fafc', founded:1905, stadium:'アベ・デシャン', expectation:'中位上位', logo:{ shape:'shield', pattern:'solid', icon:'oak' }, desc:'育成の名門・小さな町の伝統クラブ', history:'幾多の代表ストライカーを育てた老舗。堅実な試合運びで上位を伺う。', tactics:T.bal4231 }),
  makeClub({ id:'caen', leagueId:'FRA', division:'D2', name:'カーンSM', shortName:'CAE', regionName:'カーン', baseOvr:67.0, budgetEurM:25, color:'#1d4ed8', accent:'#dc2626', founded:1913, stadium:'ドルナノ', expectation:'中位安定', logo:{ shape:'shield', pattern:'stripes', icon:'anchor' }, desc:'ノルマンディーの育成・堅実派', history:'青と赤のストライプ。地元出身の若手と共に1部昇格の機会を窺う。', tactics:T.bal442 }),
  makeClub({ id:'grnb', leagueId:'FRA', division:'D2', name:'グルノーブルGF', shortName:'GRN', regionName:'グルノーブル', baseOvr:66.5, budgetEurM:22, color:'#0369a1', accent:'#f8fafc', founded:1997, stadium:'アルプ・パーク', expectation:'中位安定', logo:{ shape:'circle', pattern:'hoops', icon:'castle' }, desc:'アルプス山麓の堅守速攻チーム', history:'緻密なブロック守備と鋭い縦パスで上位勢から勝ち点を拾う堅実派。', tactics:T.lc4231 }),
  makeClub({ id:'gnng', leagueId:'FRA', division:'D2', name:'ギャンガンEA', shortName:'GNG', regionName:'ギャンガン', baseOvr:66.0, budgetEurM:21, color:'#dc2626', accent:'#0f172a', founded:1912, stadium:'ルドゥル', expectation:'中位安定', logo:{ shape:'circle', pattern:'solid', icon:'anvil' }, desc:'カップ戦を何度も制した町の奇跡', history:'人口数千の町から全国王者を生んだ団結の象徴。ホームの粘りは健在。', tactics:T.lc442 }),
  makeClub({ id:'prfc', leagueId:'FRA', division:'D2', name:'パリFC', shortName:'PFC', regionName:'パリ', baseOvr:66.0, budgetEurM:32, color:'#1e3a8a', accent:'#38bdf8', founded:1969, stadium:'シャルレティ', expectation:'昇格挑戦・新興', logo:{ shape:'circle', pattern:'solid', icon:'star' }, desc:'首都第2の雄・新投資で台頭中', history:'PSGの陰から台頭を目指すもう一つのパリクラブ。1部昇格でダービー実現へ。', tactics:T.pos4231 }),
  makeClub({ id:'bsta', leagueId:'FRA', division:'D2', name:'バスティアSC', shortName:'BAS', regionName:'バスティア', baseOvr:65.0, budgetEurM:19, color:'#0284c7', accent:'#f8fafc', founded:1905, stadium:'アルマン・パーク', expectation:'D2残留', logo:{ shape:'crest', pattern:'solid', icon:'castle' }, desc:'コルシカ島の熱狂的ホーム要塞', history:'島特有の激しい応援とタフなフィジカルで格上に屈しない誇り高きクラブ。', tactics:T.lc532 }),

  // ================= EUR（12クラブ：欧州中堅セレクト1部） =================
  makeClub({ id:'bnfl', leagueId:'EUR', division:'D1', name:'リスボンSL', shortName:'SLB', regionName:'リスボン', baseOvr:81.0, budgetEurM:190, color:'#b91c1c', accent:'#f8fafc', founded:1904, stadium:'エスタディオ・ダ・ルス', expectation:'リーグ・欧州上位', logo:{ shape:'crest', pattern:'solid', icon:'hawk' }, desc:'南米ルートと屈指のアカデミーの宝庫', history:'欧州と南米を結ぶスカウト網と最高峰の育成組織を持つポルトガルの名門。', tactics:T.pos4231, country:'ポルトガル' }),
  makeClub({ id:'prto', leagueId:'EUR', division:'D1', name:'ポルトFC', shortName:'FCP', regionName:'ポルト', baseOvr:80.5, budgetEurM:180, color:'#1d4ed8', accent:'#f8fafc', founded:1893, stadium:'ドラゴン・アレーナ', expectation:'リーグ優勝争い', logo:{ shape:'circle', pattern:'stripes', icon:'dragon' }, desc:'欧州杯常連・勝負強さの象徴', history:'鋭いスカウトとタフな守備組織でビッグクラブを何度も撃破してきた港町の雄。', tactics:T.sc442, country:'ポルトガル' }),
  makeClub({ id:'ajxa', leagueId:'EUR', division:'D1', name:'アムステルダムFC', shortName:'AJX', regionName:'アムステルダム', baseOvr:80.5, budgetEurM:185, color:'#ef4444', accent:'#f8fafc', founded:1900, stadium:'オラニエ・アレーナ', expectation:'リーグ優勝争い', logo:{ shape:'circle', pattern:'sash', icon:'oak' }, desc:'トータルフットボールの系譜を継ぐ名門', history:'美しく攻撃的なパスワークと若手の抜擢で世界を魅了し続けるオランダの象徴。', tactics:T.pos433, country:'オランダ' }),
  makeClub({ id:'sprt', leagueId:'EUR', division:'D1', name:'リスボン・ベルデ', shortName:'SCP', regionName:'リスボン', baseOvr:80.0, budgetEurM:165, color:'#16a34a', accent:'#f8fafc', founded:1906, stadium:'アルヴァラーデ', expectation:'欧州圏挑戦', logo:{ shape:'shield', pattern:'hoops', icon:'lion' }, desc:'世界的ウインガーを生み出す育成殿堂', history:'緻密な3バックと伝説的アカデミーから湧く超逸材で欧州上位を狙う緑白の名門。', tactics:T.sc352, country:'ポルトガル' }),
  makeClub({ id:'psve', leagueId:'EUR', division:'D1', name:'アイントホーフェンFC', shortName:'PSV', regionName:'アイントホーフェン', baseOvr:79.5, budgetEurM:160, color:'#dc2626', accent:'#f8fafc', founded:1913, stadium:'フィリップス・パーク', expectation:'欧州圏挑戦', logo:{ shape:'shield', pattern:'stripes', icon:'bolt' }, desc:'ハイプレス＆超攻撃的ウイング戦術', history:'圧倒的得点力とフィジカルでオランダを牽引する工業都市の伝統強豪。', tactics:T.pos433, country:'オランダ' }),
  makeClub({ id:'feyn', leagueId:'EUR', division:'D1', name:'ロッテルダムSC', shortName:'FEY', regionName:'ロッテルダム', baseOvr:78.5, budgetEurM:140, color:'#b91c1c', accent:'#f8fafc', founded:1908, stadium:'デ・カイプ', expectation:'上位フィニッシュ', logo:{ shape:'circle', pattern:'halves', icon:'anchor' }, desc:'欧州最大の熱狂と強度の高いプレス', history:'港町の労働者精神を受け継ぐ赤白の雄。激しいプレスで試合を支配する。', tactics:T.sc433, country:'オランダ' }),
  makeClub({ id:'brgg', leagueId:'EUR', division:'D1', name:'ブルッヘFC', shortName:'BRU', regionName:'ブルッヘ', baseOvr:77.5, budgetEurM:115, color:'#1d4ed8', accent:'#0f172a', founded:1891, stadium:'ブレイデル', expectation:'上位フィニッシュ', logo:{ shape:'shield', pattern:'stripes', icon:'castle' }, desc:'ベルギー最強の組織力と発掘網', history:'中世の運河都市を代表する王者。欧州舞台でも安定した実力を誇る。', tactics:T.bal4231, country:'ベルギー' }),
  makeClub({ id:'cltc', leagueId:'EUR', division:'D1', name:'グラスゴー・グリーン', shortName:'GLG', regionName:'グラスゴー', baseOvr:77.0, budgetEurM:120, color:'#15803d', accent:'#f8fafc', founded:1888, stadium:'パーク・ヘッド', expectation:'中位上位', logo:{ shape:'circle', pattern:'hoops', icon:'oak' }, desc:'欧州杯制覇歴と揺るがぬ大歓声', history:'世界有数の熱狂を誇るスコットランドの巨人。止まらない攻撃が代名詞。', tactics:T.sc433, country:'スコットランド' }),
  makeClub({ id:'slzb', leagueId:'EUR', division:'D1', name:'ザルツブルクFC', shortName:'SLZ', regionName:'ザルツブルク', baseOvr:76.5, budgetEurM:130, color:'#f8fafc', accent:'#dc2626', founded:1933, stadium:'アルプス・アレーナ', expectation:'中位安定・育成', logo:{ shape:'crest', pattern:'sash', icon:'bolt' }, desc:'欧州随一の若手育成スピード工場', history:'世界中の10代原石を集め、超高速プレスで鍛え上げて五大リーグへ送り出す。', tactics:T.sc442, country:'オーストリア' }),
  makeClub({ id:'glts', leagueId:'EUR', division:'D1', name:'イスタンブール・ロホ', shortName:'ISR', regionName:'イスタンブール', baseOvr:78.0, budgetEurM:145, color:'#b91c1c', accent:'#eab308', founded:1905, stadium:'ボスポラス', expectation:'上位挑戦', logo:{ shape:'shield', pattern:'halves', icon:'lion' }, desc:'地獄のホーム要塞とスター軍団', history:'欧州とアジアの境に君臨するトルコの名門。圧倒的熱狂の中で強豪を迎え撃つ。', tactics:T.sc4231, country:'トルコ' }),
  makeClub({ id:'andr', leagueId:'EUR', division:'D1', name:'ブリュッセルSC', shortName:'BRX', regionName:'ブリュッセル', baseOvr:75.5, budgetEurM:95, color:'#7c3aed', accent:'#f8fafc', founded:1908, stadium:'パルク・アストリド', expectation:'中位安定', logo:{ shape:'shield', pattern:'solid', icon:'crown' }, desc:'紫白の名門・技巧派アカデミー', history:'数多くのベルギー代表スターを輩出した伝統の技巧派クラブ。', tactics:T.pos433, country:'ベルギー' }),
  makeClub({ id:'rnjs', leagueId:'EUR', division:'D1', name:'グラスゴー・ブルー', shortName:'GLB', regionName:'グラスゴー', baseOvr:76.0, budgetEurM:105, color:'#1d4ed8', accent:'#dc2626', founded:1872, stadium:'アイブロックス', expectation:'中位安定', logo:{ shape:'circle', pattern:'solid', icon:'star' }, desc:'伝統の堅守と熱血ダービーの雄', history:'1872年創設の歴史的クラブ。誇りとフィジカルを武器に欧州強豪へ立ち向かう。', tactics:T.bal433, country:'スコットランド' }),
];

// 注意：icon 'bird' 等のタイポと tactics 'pos352'/'pos442' を含めないよう正規化済み
// （実行時検証のため CLUB_LOGO_ICONS チェック）
const RAND_CITIES_BY_LEAGUE: Record<LeagueId, [string, string][]> = {
  ENG: [
    ['ケンブリッジ', 'CAM'], ['バース', 'BTH'], ['チェスター', 'CHS'], ['ダラム', 'DUR'],
    ['グロスター', 'GLO'], ['ダービー', 'DBY'], ['ケント', 'KNT'], ['イプスウィッチ', 'IPS'],
  ],
  ESP: [
    ['コルドバ', 'COR'], ['アリカンテ', 'ALC'], ['パンプローナ', 'PMP'], ['ムルシア', 'MUR'],
    ['トレド', 'TOL'], ['サンタンデール', 'STD'], ['アルメリア', 'ALM'], ['ブルゴス', 'BRG'],
  ],
  GER: [
    ['アウクスブルク', 'AUG'], ['マインツ', 'MNZ'], ['ボーフム', 'BOC'], ['ドレスデン', 'DRE'],
    ['ロストック', 'ROS'], ['ダルムシュタット', 'DRM'], ['キール', 'KIE'], ['フュルト', 'FUR'],
  ],
  ITA: [
    ['ヴェローナ', 'VER'], ['レッチェ', 'LEC'], ['カリアリ', 'CAG'], ['ペルージャ', 'PER'],
    ['トリエステ', 'TRI'], ['アレッツォ', 'ARE'], ['レッジョ', 'REG'], ['ヴィチェンツァ', 'VIC'],
  ],
  FRA: [
    ['アンジェ', 'ANG'], ['ディジョン', 'DIJ'], ['トロワ', 'TRO'], ['ナンシー', 'NAN'],
    ['アジャクシオ', 'AJA'], ['アミアン', 'AMI'], ['ラヴァル', 'LAV'], ['ブールジュ', 'BRJ'],
  ],
  EUR: [
    ['チューリッヒ', 'ZUR'], ['バーゼル', 'BSL'], ['コペンハーゲン', 'CPH'], ['プラハ', 'PRG'],
    ['ウィーン', 'VIE'], ['アテネ', 'ATH'], ['ブラガ', 'BRG'], ['ヘント', 'GNT'],
  ],
};

const RAND_SUFFIXES_BY_LEAGUE: Record<LeagueId, [string, string][]> = {
  ENG: [['FC', 'F'], ['ユナイテッド', 'U'], ['シティ', 'C'], ['タウン', 'T'], ['アルビオン', 'A']],
  ESP: [['CF', 'C'], ['FC', 'F'], ['レアル', 'R'], ['スポルティング', 'S'], ['ロホ', 'J']],
  GER: [['FC', 'F'], ['SC', 'S'], ['SV', 'V'], ['BV', 'B'], ['TSG', 'T']],
  ITA: [['AC', 'A'], ['FC', 'F'], ['US', 'U'], ['SC', 'S'], ['ビアンコ', 'B']],
  FRA: [['FC', 'F'], ['AS', 'A'], ['SC', 'S'], ['RC', 'R'], ['OL', 'O']],
  EUR: [['FC', 'F'], ['SC', 'S'], ['SL', 'L'], ['SK', 'K'], ['ユナイテッド', 'U']],
};

const PALETTES: [string, string][] = [
  ['#2563eb', '#f8fafc'], ['#dc2626', '#fef08a'], ['#16a34a', '#f8fafc'], ['#7c3aed', '#fde047'],
  ['#0891b2', '#f8fafc'], ['#ea580c', '#111827'], ['#db2777', '#f8fafc'], ['#0f766e', '#fde68a'],
  ['#4f46e5', '#38bdf8'], ['#b45309', '#fef3c7'], ['#be123c', '#e2e8f0'], ['#1e293b', '#38bdf8'],
];
const SHAPES: ClubLogoConfig['shape'][] = ['shield', 'circle', 'crest', 'diamond'];
const PATTERNS: ClubLogoConfig['pattern'][] = ['solid', 'stripes', 'halves', 'sash', 'hoops'];
const ICONS: ClubLogoConfig['icon'][] = [
  'crown', 'lion', 'anchor', 'rose', 'star', 'dragon', 'bridge', 'anvil', 'hawk', 'wave', 'oak', 'book', 'bolt', 'castle',
];
const STADIUMS = ['パーク', 'アリーナ', 'グラウンド', 'スタジアム', 'ロード', 'ゲート', 'フィールド'];
const ATTACK_JP: Record<Tactics['attack'], string> = {
  possession: 'ポゼッション',
  short_counter: 'ショートカウンター',
  long_counter: 'ロングカウンター',
  balanced: 'バランス攻撃',
};

/** 選択された国・部に応じたランダム新規創設クラブマスタを生成（名称は都市名＋一単語以内） */
export function generateRandomClubMaster(
  division: DomesticDivision = 'D3',
  leagueId: LeagueId = 'ENG'
): ClubMaster {
  const cfg = LEAGUE_CONFIGS[leagueId];
  const validDiv: DomesticDivision = cfg.divisions.includes(division)
    ? division
    : cfg.divisions[cfg.divisions.length - 1];
  const pickOne = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
  const [city, cCode] = pickOne(RAND_CITIES_BY_LEAGUE[leagueId]);
  const [suf, sCode] = pickOne(RAND_SUFFIXES_BY_LEAGUE[leagueId]);
  const [color, accent] = pickOne(PALETTES);
  const sep = suf.length <= 3 && /^[A-Z]+$/.test(suf) ? '' : '・';
  const name = `${city}${sep}${suf}`;
  const shortName = `${cCode.slice(0, 2)}${sCode.slice(0, 1)}`.toUpperCase();
  const baseOvr =
    validDiv === 'D1'
      ? Math.round((73.5 + Math.random() * 5.5) * 2) / 2
      : validDiv === 'D2'
      ? Math.round((66.0 + Math.random() * 5.0) * 2) / 2
      : validDiv === 'D3'
      ? Math.round((59.5 + Math.random() * 5.0) * 2) / 2
      : Math.round((54.5 + Math.random() * 4.0) * 2) / 2;
  const budgetEurM =
    validDiv === 'D1'
      ? Math.round(95 + (baseOvr - 73.5) * 16 + (Math.random() * 18 - 9))
      : validDiv === 'D2'
      ? Math.round(22 + (baseOvr - 66.0) * 4.0 + (Math.random() * 4 - 2))
      : validDiv === 'D3'
      ? Math.round(10 + (baseOvr - 59.5) * 1.8 + (Math.random() * 2 - 1))
      : Math.round(5 + (baseOvr - 54.5) * 1.0 + (Math.random() * 1.2 - 0.6));
  const formation = pickOne<Tactics['formation']>(['4-3-3', '4-2-3-1', '4-4-2', '3-5-2', '5-3-2']);
  const attack = pickOne<Tactics['attack']>(['possession', 'short_counter', 'long_counter', 'balanced']);
  const line = pickOne<Tactics['line']>(['high', 'mid', 'low']);
  const press = pickOne<Tactics['press']>(['high', 'mid', 'low']);
  const build: Tactics['build'] = attack === 'possession' ? 'short' : pickOne(['short', 'direct']);
  const route = pickOne<Tactics['route']>(['balanced', 'wings', 'center']);
  const expectation =
    validDiv === 'D1'
      ? baseOvr >= 78 ? '上位フィニッシュ' : baseOvr >= 75.5 ? '中位安定' : 'D1残留'
      : validDiv === 'D2'
      ? baseOvr >= 70.0 ? '昇格争い' : baseOvr >= 67.5 ? '中位上位・育成' : 'D2残留'
      : validDiv === 'D3'
      ? baseOvr >= 63.0 ? 'D2昇格挑戦' : 'D3残留'
      : baseOvr >= 57.0 ? 'D3昇格挑戦' : 'D4残留・ゼロから再建';
  return {
    id: `custom_${Date.now().toString(36).slice(-4)}_${Math.floor(Math.random() * 999)}`,
    isCustom: true,
    leagueId,
    division: validDiv,
    country: cfg.country,
    homeRegion: cfg.homeRegion,
    name,
    shortName,
    regionName: city,
    baseOvr,
    budgetEurM: Math.max(4, budgetEurM),
    color,
    accent,
    founded: 2026,
    stadium: `${city}・${pickOne(STADIUMS)}`,
    expectation,
    logo: {
      shape: pickOne(SHAPES),
      pattern: pickOne(PATTERNS),
      icon: pickOne(ICONS),
    },
    desc: `${ATTACK_JP[attack]}・新規創設`,
    history: `${city}の地元ファンと若手出資者たちが「ゼロから欧州王者を創る」と掲げて創設した新興クラブ。${name}の名のもと、育成と戦術で下剋上の物語を紡ぐ。`,
    defaultTactics: { formation, attack, route, line, press, build },
  };
}
