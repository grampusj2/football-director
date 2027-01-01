// コアゲームデータ型定義（UI非依存・純粋TypeScript）

export type DomesticDivision = 'D1' | 'D2' | 'D3' | 'D4';
export type Division = DomesticDivision | 'INTL';
export type LeagueId = 'ENG' | 'ESP' | 'GER' | 'ITA' | 'FRA' | 'EUR';
export type TransferWindowStatus = 'summer' | 'winter' | 'closed';
export type SquadRole = 'key' | 'rotation' | 'prospect';
export type WageTier = 'low' | 'standard' | 'high' | 'super';
export type CompetitionType = 'league' | 'cup' | 'intl';
export type CupStage = 'R1' | 'R32' | 'R16' | 'QF' | 'SF' | 'F';
export type IntlStage = 'GS1' | 'GS2' | 'GS3' | 'QF' | 'SF' | 'F';

export interface PendingMidweekEvent {
  competition: 'cup' | 'intl';
  stage: CupStage | IntlStage;
  anchorRound: number;
}

export type Position =
  | 'GK'
  | 'CB'
  | 'SB'
  | 'WB'
  | 'DMF'
  | 'CMF'
  | 'SM'
  | 'OMF'
  | 'WG'
  | 'CF';

export type AptitudeRank = 'S' | 'A' | 'B' | 'C';

export type GrowthType =
  | 'early'
  | 'standard'
  | 'late'
  | 'persistent'
  | 'genius';

export type Region = 'ENG' | 'WEU' | 'EEU' | 'SAM' | 'AFR' | 'EAS' | 'NAM';

export type AttributeKey =
  | 'speed'
  | 'agility'
  | 'stamina'
  | 'strength'
  | 'aerial'
  | 'finishing'
  | 'shotPower'
  | 'shortPass'
  | 'longPass'
  | 'crossing'
  | 'dribbling'
  | 'setPiece'
  | 'tackling'
  | 'interception'
  | 'positioning'
  | 'vision'
  | 'composure'
  | 'gkSaving'
  | 'gkHandling'
  | 'gkKicking';

export type PlayerAttributes = Record<AttributeKey, number>;

export type FormationName = '4-3-3' | '4-2-3-1' | '4-4-2' | '3-5-2' | '5-3-2';
export type AttackStyle = 'possession' | 'balanced' | 'short_counter' | 'long_counter';
export type AttackRoute = 'balanced' | 'center' | 'wings';
export type DefenseLine = 'high' | 'mid' | 'low';
export type PressIntensity = 'high' | 'mid' | 'low';
export type BuildupStyle = 'short' | 'direct';

export type TeamTrainingType = 'balanced' | 'attack' | 'defense' | 'physical' | 'tactics' | 'rest';

export type IndividualFocusId =
  | 'balanced'
  | 'line_breaker'
  | 'target_man'
  | 'playmaker'
  | 'winger_cross'
  | 'ball_hunter'
  | 'box_to_box'
  | 'buildup_df'
  | 'stopper_cb'
  | 'sweeper_gk';

export interface Tactics {
  formation: FormationName;
  attack: AttackStyle;
  route: AttackRoute;
  line: DefenseLine;
  press: PressIntensity;
  build: BuildupStyle;
  /** 11名のスタメン選手ID（フォーメーションスロット順） */
  lineupIds: string[];
  /** 最大7名のベンチ選手ID */
  benchIds: string[];
}

export interface PlayerSeasonStats {
  season: number;
  division: Division;
  leagueId?: LeagueId;
  clubName?: string;
  ovr: number;
  apps: number;
  goals: number;
  assists: number;
  avgRating: number;
}

export interface Player {
  id: string;
  clubId: string;
  number: number;
  name: string;
  region: Region;
  isHomegrown: boolean;
  age: number;
  heightCm: number;
  preferredFoot: 'R' | 'L';
  weakFoot: 1 | 2 | 3 | 4 | 5;
  mainPosition: Position;
  positionAptitude: Partial<Record<Position, AptitudeRank>>;
  archetype: string;
  attributes: PlayerAttributes;
  /** シーズン開幕時の能力スナップショット（伸び・衰えの可視化用） */
  seasonStartAttributes: PlayerAttributes;
  /** 各能力0〜99の内部成長ゲージ */
  attributeExp: PlayerAttributes;
  ovr: number;
  potentialAbility: number;
  seasonStartPa?: number;
  growthType: GrowthType;
  skills: string[];
  injuryProne: number; // 1〜10
  professionalism: number; // 1〜10
  fatigue: number; // 0〜100
  injuryWeeks: number; // 0なら健康
  form: -2 | -1 | 0 | 1 | 2;
  chemistry: number; // 0〜100
  trainingFocus: IndividualFocusId;
  convertTarget?: Position;
  convertProgress: number; // 0〜100
  awakened: boolean;
  awakenedWeeksLeft: number;
  recentRatings: number[]; // 直近試合の評価点履歴（覚醒判定用）
  wageAnnualEurM: number;
  contractYearsLeft: number;
  squadRole?: SquadRole;
  /** 今シーズンの出場成績 */
  seasonApps: number;
  seasonGoals: number;
  seasonAssists: number;
  seasonRatingSum: number;
  history: PlayerSeasonStats[];
  /** クラブ間レンタル情報（clubId=貸出先、loanFromClubId=保有元） */
  loanFromClubId?: string;
  loanBuyOptionEurM?: number;
  /** 互換：旧レンタル武者修行中フラグと成績 */
  isLoanedOut?: boolean;
  loanClubName?: string;
  loanApps?: number;
  loanGoals?: number;
  loanRatingSum?: number;
  /** U-18アカデミー所属情報・U-18リーグ成績・スカウト判明レベル（0〜3） */
  isAcademy?: boolean;
  scoutReveal?: number; // 0〜3（3でPA・成長型まで完全判明）
  u18Apps?: number;
  u18Goals?: number;
  u18Assists?: number;
  u18RatingSum?: number;
}

export interface MentoringPair {
  id: string;
  mentorId: string;
  menteeId: string;
}

export interface ClubFacilities {
  trainingLv: number; // 1〜5
  youthLv: number;    // 1〜5
  scoutLv: number;    // 1〜5
  stadiumLv: number;  // 1〜5
}

export interface ClubLogoConfig {
  shape: 'shield' | 'circle' | 'crest' | 'diamond';
  pattern: 'solid' | 'stripes' | 'halves' | 'sash' | 'hoops';
  icon:
    | 'crown' | 'lion' | 'anchor' | 'rose' | 'star' | 'dragon' | 'bridge'
    | 'anvil' | 'hawk' | 'wave' | 'oak' | 'book' | 'skull' | 'bolt' | 'castle';
}

export interface Club {
  id: string;
  name: string;
  shortName: string;
  regionName: string;
  leagueId: LeagueId;
  division: Division;
  reputation: number; // 30〜99
  country?: string;
  homeRegion?: Region;
  color: string;
  accent?: string;
  founded?: number;
  stadium?: string;
  expectation?: string;
  history?: string;
  logo?: ClubLogoConfig;
  isCustom?: boolean;
  baseOvr: number;
  desc: string;
  budgetEurM: number;
  tactics: Tactics;
  weeklyTraining: TeamTrainingType;
  facilities: ClubFacilities;
  mentoringPairs: MentoringPair[];
}

export type MatchEventType =
  | 'info'
  | 'play'
  | 'chance'
  | 'save'
  | 'woodwork'
  | 'miss'
  | 'goal'
  | 'setpiece'
  | 'tackle'
  | 'card'
  | 'pk'
  | 'sub'
  | 'ft';

export interface MatchEventLog {
  minute: number;
  minuteText?: string;
  side?: 'home' | 'away';
  type: MatchEventType;
  text: string;
}

export interface MatchPlayerState {
  playerId: string;
  name: string;
  number: number;
  slotPos: Position;
  mainPosition: Position;
  ovr: number;
  baseOvr?: number;
  positionAptitude?: Partial<Record<Position, AptitudeRank>>;
  staminaNow: number;
  subBonus: number;
  skills: string[];
  attributes: PlayerAttributes;
  rating: number;
  goals: number;
  assists: number;
  shots: number;
  saves: number;
  minutesPlayed: number;
  yellowCard?: boolean;
}

export interface Coord2D {
  x: number;
  y: number;
  tx: number;
  ty: number;
}

export interface BallPlayStep {
  x: number;
  y: number;
  loft?: number;
  kind?: 'pass' | 'dribble' | 'cross' | 'shot' | 'save' | 'woodwork' | 'reset';
  side?: 'home' | 'away';
  playerIdx?: number;
  playerName?: string;
}

export interface MatchBanner {
  text: string;
  sub?: string;
  tone: 'goal' | 'save' | 'post' | 'counter' | 'setpiece' | 'card' | 'sub';
  color?: string;
  untilMs: number;
}

export type LiveMentality = 'defensive' | 'balanced' | 'attacking';

export type MatchWatchMode = 'highlight' | 'full';

export interface HighlightFrame {
  t: number; // 0.0〜1.0
  bx: number;
  by: number;
  loft?: number;
  kind?: 'dribble' | 'pass' | 'through' | 'cross' | 'shot' | 'save' | 'woodwork' | 'goal' | 'tackle';
  side?: 'home' | 'away';
  carrierIdx?: number;
  carrierName?: string;
  caption?: string;
  hPos: [number, number][];
  aPos: [number, number][];
}

export interface HighlightClip {
  id: string;
  minute: number;
  minuteText: string;
  tag: string; // 例: 'サイド突破' | '高速カウンター' | '中央崩し' | 'ミドル弾' | 'コーナーキック' | '直接FK' | 'ドリブル勝負'
  outcome: 'goal' | 'save' | 'woodwork' | 'miss' | 'tackle' | 'dribble';
  side: 'home' | 'away';
  durationMs: number; // 基準再生時間（ms）
  startedAtMs: number;
  frames: HighlightFrame[];
  finalHeadline: string;
  banner?: MatchBanner | null;
}

export interface PenaltyKickRecord {
  side: 'home' | 'away';
  takerName: string;
  scored: boolean;
  round: number;
}

export interface LiveMatchState {
  fixtureId: string;
  division: Division;
  round: number;
  competition?: CompetitionType;
  stageLabel?: string;
  isKnockout?: boolean;
  neutralVenue?: boolean;
  extraTime?: boolean;
  addedTimeET?: number;
  penalties?: {
    homeScore: number;
    awayScore: number;
    kicks: PenaltyKickRecord[];
  } | null;
  winnerClubId?: string;
  homeClubId: string;
  awayClubId: string;
  homeColor: string;
  awayColor: string;
  homeName: string;
  awayName: string;
  hTac: Tactics;
  aTac: Tactics;
  hMentality?: LiveMentality;
  aMentality?: LiveMentality;
  minute: number;
  addedTime?: number;
  finished: boolean;
  hXI: MatchPlayerState[];
  hBench: MatchPlayerState[];
  hSubbedOut: MatchPlayerState[];
  hSubsLeft: number;
  aXI: MatchPlayerState[];
  aBench: MatchPlayerState[];
  aSubbedOut: MatchPlayerState[];
  aSubsLeft: number;
  hGoals: number;
  aGoals: number;
  hShots: number;
  aShots: number;
  hOnTarget: number;
  aOnTarget: number;
  hXg: number;
  aXg: number;
  hPossTicks: number;
  aPossTicks: number;
  hCorners?: number;
  aCorners?: number;
  hTackles?: number;
  aTackles?: number;
  hYellows?: number;
  aYellows?: number;
  momentum?: number; // -100(アウェイ)〜+100(ホーム)
  homeStadiumLv?: number;
  possSide?: 'home' | 'away';
  carrierIdx?: number;
  carrierName?: string;
  phase?: 'kickoff' | 'buildup' | 'midfield' | 'wing' | 'counter' | 'setpiece' | 'chance' | 'goal';
  headline?: string;
  logs: MatchEventLog[];
  ball: {
    x: number;
    y: number;
    tx: number;
    ty: number;
    trail: { x: number; y: number }[];
  };
  playSeq?: BallPlayStep[];
  activeHighlight?: HighlightClip | null;
  highlightCount?: number;
  tickStartMs?: number;
  tickDurationMs?: number;
  hCoords: Coord2D[];
  aCoords: Coord2D[];
  goalFlashUntil: number;
  goalNetSide?: 'home' | 'away' | null;
  lastBanner?: MatchBanner | null;
}

export interface Fixture {
  id: string;
  season: number;
  competition?: CompetitionType;
  division?: Division;
  stage?: CupStage | IntlStage;
  groupName?: 'A' | 'B' | 'C' | 'D';
  round: number; // リーグ戦は1〜22、カップ/国際はアンカー節
  homeClubId: string;
  awayClubId: string;
  played: boolean;
  isKnockout?: boolean;
  neutralVenue?: boolean;
  extraTime?: boolean;
  homeGoals?: number;
  awayGoals?: number;
  homePenalties?: number;
  awayPenalties?: number;
  winnerClubId?: string;
  homeXg?: number;
  awayXg?: number;
}

export interface StandingsRow {
  clubId: string;
  clubName: string;
  color: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  gd: number;
  points: number;
}

export interface NewsItem {
  id: string;
  season: number;
  round: number;
  category: 'match' | 'growth' | 'injury' | 'season' | 'youth' | 'transfer' | 'academy';
  title: string;
  detail: string;
}

export interface DomesticCupState {
  season: number;
  name: string;
  leagueId?: LeagueId;
  stageOrder?: CupStage[];
  byeClubIds: string[];
  activeClubIds: string[];
  currentStage: CupStage | 'DONE';
  championId?: string;
  championName?: string;
  runnerUpId?: string;
  runnerUpName?: string;
}

export interface IntlGroup {
  name: 'A' | 'B' | 'C' | 'D';
  clubIds: string[];
}

export interface InternationalCupState {
  season: number;
  name: string;
  domesticQualifierIds: string[];
  qualifierIds?: string[];
  groups: IntlGroup[];
  currentStage: IntlStage | 'DONE';
  championId?: string;
  championName?: string;
  runnerUpId?: string;
  runnerUpName?: string;
}

export interface SeasonArchive {
  season: number;
  leagueId?: LeagueId;
  d1ChampionId: string;
  d1ChampionName: string;
  d2ChampionId: string;
  d2ChampionName: string;
  d3ChampionId?: string;
  d3ChampionName?: string;
  d4ChampionId?: string;
  d4ChampionName?: string;
  cupChampionId?: string;
  cupChampionName?: string;
  intlChampionId?: string;
  intlChampionName?: string;
  leagueChampions?: Partial<Record<LeagueId, { clubId: string; clubName: string }>>;
  playerDivision: DomesticDivision;
  playerRank: number;
  playerCupResult?: string;
  playerIntlResult?: string;
  topScorerName: string;
  topScorerGoals: number;
}

export type AcademyFocusType = 'balanced' | 'technical' | 'physical' | 'mental' | 'match_ready';
export type ScoutSearchStyle = 'any' | 'speedster' | 'technician' | 'physical_beast' | 'defender' | 'goalkeeper';

export interface AcademyScoutMission {
  id: string;
  region: Region;
  style: ScoutSearchStyle;
  weeksLeft: number;
}

export interface AcademyProspect {
  id: string;
  player: Player;
  estOvrMin: number;
  estOvrMax: number;
  estPaMin: number;
  estPaMax: number;
  scoutComment: string;
  discoveredRound: number;
}

export interface TransferOffer {
  id: string;
  playerId: string;
  fromClubId: string;
  fromClubName: string;
  offerEurM: number;
  roundCreated: number;
}

export interface MarketCandidate {
  id: string;
  player: Player;
  scoutLevel: 0 | 1 | 2 | 3;
  askingEurM: number;
  isFreeAgent?: boolean;
  watchlisted?: boolean;
  negotiationStatus?: 'none' | 'counter' | 'rejected';
  counterEurM?: number;
}

export interface PendingTransfer {
  id: string;
  kind: 'buy' | 'loan_in' | 'market_buy';
  playerId: string;
  playerName: string;
  fromClubId: string;
  fromClubName: string;
  toClubId: string;
  feeEurM: number;
  wageEurM: number;
  squadRole?: SquadRole;
  buyOptionEurM?: number;
  marketCandidate?: MarketCandidate;
  agreedSeason: number;
  agreedRound: number;
  targetWindow: 'winter' | 'summer';
}

export interface TransferRecord {
  id: string;
  season: number;
  round: number;
  window: 'summer' | 'winter';
  kind: 'permanent' | 'loan' | 'buy_option' | 'free';
  playerId: string;
  playerName: string;
  pos: Position;
  age: number;
  ovr: number;
  fromClubId: string;
  fromClubName: string;
  fromLeagueId?: LeagueId;
  toClubId: string;
  toClubName: string;
  toLeagueId?: LeagueId;
  feeEurM: number;
}

export interface LightMatchResult {
  round: number;
  homeClubId: string;
  awayClubId: string;
  homeGoals: number;
  awayGoals: number;
}

export interface LightDivisionState {
  division: DomesticDivision;
  standings: StandingsRow[];
  schedule: [string, string][][];
  recentResults: LightMatchResult[];
}

export interface LightLeagueState {
  leagueId: LeagueId;
  season: number;
  divisions: Partial<Record<DomesticDivision, LightDivisionState>>;
  cupChampionId?: string;
  cupChampionName?: string;
}

export interface ManagerOffer {
  id: string;
  clubId: string;
  clubName: string;
  leagueId: LeagueId;
  division: DomesticDivision;
  country: string;
  reputation: number;
  budgetEurM: number;
  baseOvr: number;
  expectation: string;
  reason: string;
}

export interface ManagerHistoryEntry {
  season: number;
  clubId: string;
  clubName: string;
  leagueId: LeagueId;
  division: DomesticDivision;
  rank: number;
  titles: string[];
}

export interface AutoSimDigest {
  season: number;
  fromRound: number;
  toRound: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  rankBefore: number;
  rankAfter: number;
  topGrowers: {
    id: string;
    name: string;
    pos: Position;
    ovrBefore: number;
    ovrAfter: number;
    isAcademy?: boolean;
  }[];
  highlights: string[];
  seasonFinished: boolean;
}

export interface GameState {
  version: number;
  season: number;
  round: number; // 1〜22、23はシーズン終了画面
  activeLeagueId: LeagueId;
  playerClubId: string;
  clubs: Record<string, Club>;
  players: Record<string, Player>;
  fixtures: Fixture[];
  lightLeagues: Partial<Record<LeagueId, LightLeagueState>>;
  news: NewsItem[];
  archives: SeasonArchive[];
  currentRoundPlayed: boolean;
  /** 国内カップ戦・国際大会の進行管理 */
  cupState: DomesticCupState;
  intlState: InternationalCupState;
  pendingEvent: PendingMidweekEvent | null;
  /** オフシーズン追加昇格候補（レガシー互換＋追加枠） */
  youthCandidates: Player[];
  /** 常設U-18アカデミー関連 */
  academyFocus: AcademyFocusType;
  academyPlayers: Player[];
  academyMissions: AcademyScoutMission[];
  academyProspects: AcademyProspect[];
  /** 世界移籍市場・引き抜きオファー・事前合意・移籍履歴・スカウト調査管理 */
  transferMarket: MarketCandidate[];
  incomingOffers: TransferOffer[];
  pendingTransfers: PendingTransfer[];
  transferLog: TransferRecord[];
  freeScoutsLeft?: number;
  clubScoutLevels?: Record<string, 1 | 2 | 3>;
  /** 監督キャリア（名声・就任オファー・経歴） */
  managerReputation: number;
  managerOffers: ManagerOffer[];
  managerHistory: ManagerHistoryEntry[];
  /** オート進行設定＆直近ダイジェスト */
  autoRotateOnSim: boolean;
  lastAutoDigest: AutoSimDigest | null;
}
