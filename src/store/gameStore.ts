import {
  CLUB_MASTERS,
  INTL_CLUB_MASTERS,
  REGION_CONFIG,
  REGION_UNLOCK_LV,
  formatMoney,
} from "../engine/constants";
import { create } from 'zustand';
import {
  createInitialAcademySquad,
  MAX_ACADEMY_MISSIONS,
  MAX_ACADEMY_PLAYERS,
} from '../engine/academy';
import {
  getNextUserFixture,
  initDomesticCup,
  initInternationalCup,
  MIDWEEK_SCHEDULE,
  selectInitialIntlQualifiers,
} from '../engine/competitions';
import {
  assignUniqueSquadNumber,
  autoPickLineup,
  createClubAndSquadFromMaster,
  estimateValueEurM,
  estimateWageEurM,
  nextId,
} from '../engine/generator';
import { sanitizeMentoringPairs } from '../engine/growth';
import { simulateFixtureFast } from '../engine/match';
import { normalizeSkills } from '../engine/skills';
import {
  autoSimulateRounds,
  commitRoundResults,
  createNewGame,
  generateDoubleRoundRobin,
  resolveMidweekStage,
  startNextSeason,
} from '../engine/season';
import {
  evaluateMarketNegotiation,
  evaluateRivalTransferBid,
  generateTransferMarket,
  mergeMarketWithWatchlist,
  upgradeClubFacility,
} from '../engine/transfer';
import type {
  AcademyFocusType,
  ClubFacilities,
  DomesticDivision,
  Fixture,
  FormationName,
  GameState,
  IndividualFocusId,
  LiveMatchState,
  Position,
  Region,
  ScoutSearchStyle,
  Tactics,
  TeamTrainingType,
} from '../engine/types';

import {
  extractSummaryFromGame,
  isExplicitTitleFlag,
  loadActiveMatchStorage,
  loadActiveTabStorage,
  loadFromIndexedDb,
  readSavedSummarySync,
  saveActiveMatchStorage,
  saveActiveTabStorage,
  saveToIndexedDb,
  setExplicitTitleFlag,
  STORAGE_KEY,
  type SavedCareerSummary,
} from './saveStorage';

export type NavTab = 'home' | 'squad' | 'roster' | 'training' | 'academy' | 'transfer' | 'league' | 'match';

const VALID_TABS: NavTab[] = ['home', 'squad', 'roster', 'training', 'academy', 'transfer', 'league', 'match'];

interface StoreState {
  game: GameState | null;
  activeTab: NavTab;
  selectedPlayerId: string | null;
  hasSavedGame: boolean;
  savedSummary: SavedCareerSummary | null;
  activeMatch: LiveMatchState | null;

  setActiveTab: (tab: NavTab) => void;
  setSelectedPlayerId: (id: string | null) => void;
  setActiveMatch: (match: LiveMatchState | null) => void;
  hydrateFromBackup: () => Promise<void>;

  startNewCareer: (clubId: string, customClub?: import('../engine/constants').ClubMaster) => void;
  loadSavedCareer: () => boolean;
  importSaveJson: (jsonText: string) => { ok: boolean; error?: string };
  exportSaveJson: () => string;
  returnToTitle: () => void;

  // 戦術・編成
  updateTactics: (partial: Partial<Tactics>) => void;
  changeFormation: (formation: FormationName) => void;
  applyTacticsPreset: (
    preset: Omit<Tactics, 'lineupIds' | 'benchIds'>,
    applyFormationAndLineup: boolean
  ) => void;
  autoSelectBestLineup: () => void;
  swapSquadPlayers: (playerIdA: string, playerIdB: string) => void;

  // 育成・練習
  setWeeklyTraining: (t: TeamTrainingType) => void;
  setPlayerFocus: (playerId: string, focus: IndividualFocusId) => void;
  setPlayerConvert: (playerId: string, pos: Position | undefined) => void;
  addMentoringPair: (mentorId: string, menteeId: string) => void;
  removeMentoringPair: (pairId: string) => void;

  // アカデミー（U-18）
  setAcademyFocus: (focus: AcademyFocusType) => void;
  dispatchAcademyScout: (region: Region, style: ScoutSearchStyle) => { ok: boolean; error?: string };
  signAcademyProspect: (prospectId: string) => { ok: boolean; error?: string };
  dismissAcademyProspect: (prospectId: string) => void;
  promoteAcademyPlayer: (academyPlayerId: string) => { ok: boolean; error?: string };
  releaseAcademyPlayer: (academyPlayerId: string) => void;
  setAcademyPlayerFocus: (academyPlayerId: string, focus: IndividualFocusId) => void;
  setAcademyPlayerConvert: (academyPlayerId: string, pos: Position | undefined) => void;

  // 移籍・レンタル・経営・施設投資
  scoutMarketCandidate: (candidateId: string) => { ok: boolean; usedFree?: boolean; error?: string };
  scoutMarketBatch: (candidateIds: string[]) => { ok: boolean; count: number; freeUsed: number; costEurM: number; error?: string };
  toggleMarketWatchlist: (candidateId: string) => void;
  negotiateMarketCandidate: (
    candidateId: string,
    discountPct: number
  ) => { ok: boolean; outcome?: 'accepted' | 'counter' | 'rejected'; finalPrice?: number; message?: string; error?: string };
  buyMarketCandidate: (candidateId: string, overridePriceEurM?: number) => { ok: boolean; error?: string };
  refreshTransferMarket: () => { ok: boolean; error?: string };
  scoutClubPlayer: (playerId: string) => { ok: boolean; usedFree?: boolean; error?: string };
  offerClubPlayer: (playerId: string, offerEurM: number) => { ok: boolean; accepted?: boolean; message?: string; error?: string };
  sendPlayerOnLoan: (playerId: string) => { ok: boolean; error?: string };
  respondTransferOffer: (offerId: string, accept: boolean) => { ok: boolean; error?: string };
  sellOwnPlayerQuick: (playerId: string) => { ok: boolean; error?: string };
  upgradeFacility: (key: keyof ClubFacilities) => { ok: boolean; error?: string };

  // 試合・高速オート進行
  setAutoRotateOnSim: (enabled: boolean) => void;
  runAutoSim: (rounds: number) => void;
  clearAutoDigest: () => void;
  finishRoundWithMatch: (completedMatch: LiveMatchState) => void;
  proceedToNextSeason: (promotedYouthIds: string[]) => void;
}

function compactGameState(game: GameState, cpuHistCap = 4, newsCap = 30): GameState {
  const players: GameState['players'] = {};
  for (const [pid, p] of Object.entries(game.players)) {
    players[pid] = {
      ...p,
      history:
        p.clubId !== game.playerClubId && p.history.length > cpuHistCap
          ? p.history.slice(-cpuHistCap)
          : p.history,
    };
  }
  return {
    ...game,
    players,
    fixtures: (game.fixtures || []).filter((f) => f.season === game.season),
    news: (game.news || []).slice(0, newsCap),
  };
}

function persistGame(game: GameState | null): void {
  if (!game) return;
  let serialized = '';
  try {
    serialized = JSON.stringify(game);
    localStorage.setItem(STORAGE_KEY, serialized);
  } catch {
    try {
      const compacted = compactGameState(game, 4, 30);
      serialized = JSON.stringify(compacted);
      localStorage.setItem(STORAGE_KEY, serialized);
    } catch (err) {
      console.warn('セーブデータの保存に失敗しました（容量上限など）:', err);
    }
  }
  if (serialized) {
    void saveToIndexedDb(serialized);
  }
}

function checkHasSave(): boolean {
  try {
    return Boolean(localStorage.getItem(STORAGE_KEY));
  } catch {
    return false;
  }
}

function roundPlayerExp(exp: GameState['players'][string]['attributeExp']): GameState['players'][string]['attributeExp'] {
  if (!exp) return exp;
  const out = { ...exp };
  for (const k of Object.keys(out) as (keyof typeof out)[]) {
    if (typeof out[k] === 'number' && Number.isFinite(out[k])) {
      out[k] = Math.round(out[k] * 10) / 10;
    } else {
      out[k] = 0;
    }
  }
  return out;
}

function isLiveMatchInProgress(match: LiveMatchState | null): boolean {
  return Boolean(match && match.minute > 0 && !match.finished);
}

/** v1/v2セーブデータをv3構造へ安全マイグレーション（D3・INTLクラブ追加・カップ/国際生成・過去fixtures間引き） */
export function migrateGameState(raw: GameState): GameState {
  const sanitizedPlayers: GameState['players'] = {};
  for (const [pid, p] of Object.entries(raw.players || {})) {
    if (!p) continue;
    const hist = Array.isArray(p.history) ? p.history : [];
    sanitizedPlayers[pid] = {
      ...p,
      skills: normalizeSkills(p.skills),
      attributeExp: roundPlayerExp(p.attributeExp),
      seasonStartAttributes: p.seasonStartAttributes ?? { ...p.attributes },
      seasonStartPa: p.seasonStartPa ?? p.potentialAbility,
      history: p.clubId !== raw.playerClubId && hist.length > 8 ? hist.slice(-8) : hist,
    };
  }
  const sanitizedClubs: GameState['clubs'] = {};
  for (const [cid, c] of Object.entries(raw.clubs || {})) {
    sanitizedClubs[cid] = {
      ...c,
      country: c.country ?? 'イングランド',
      homeRegion: c.homeRegion ?? 'ENG',
      mentoringPairs: sanitizeMentoringPairs(c, sanitizedPlayers),
    };
  }

  // v2以前からの移行：D3クラブ（12）が無ければ追加
  let addedD3 = false;
  if (!Object.values(sanitizedClubs).some((c) => c.division === 'D3')) {
    addedD3 = true;
    for (const m of CLUB_MASTERS.filter((cm) => cm.division === 'D3')) {
      if (sanitizedClubs[m.id]) continue;
      const res = createClubAndSquadFromMaster(m, 25);
      sanitizedClubs[res.club.id] = res.club;
      for (const p of res.players) sanitizedPlayers[p.id] = p;
    }
  }

  // v2以前からの移行：海外強豪INTLクラブ（12）が無ければ追加
  if (!Object.values(sanitizedClubs).some((c) => c.division === 'INTL')) {
    for (const m of INTL_CLUB_MASTERS) {
      if (sanitizedClubs[m.id]) continue;
      const res = createClubAndSquadFromMaster(m, 22);
      sanitizedClubs[res.club.id] = res.club;
      for (const p of res.players) sanitizedPlayers[p.id] = p;
    }
  }

  const club = sanitizedClubs[raw.playerClubId];
  const validOffers = (raw.incomingOffers ?? []).filter((o) => {
    const target = sanitizedPlayers[o.playerId];
    return target && target.clubId === raw.playerClubId && !target.isLoanedOut;
  });
  const normPlayer = (p: GameState['players'][string]) => ({
    ...p,
    skills: normalizeSkills(p.skills),
    attributeExp: roundPlayerExp(p.attributeExp),
    seasonStartAttributes: p.seasonStartAttributes ?? { ...p.attributes },
    seasonStartPa: p.seasonStartPa ?? p.potentialAbility,
  });

  const rawFixtures = Array.isArray(raw.fixtures) ? raw.fixtures : [];
  let fixtures: Fixture[] = (rawFixtures.filter((f) => f.season === raw.season).length > 0
    ? rawFixtures.filter((f) => f.season === raw.season)
    : rawFixtures
  ).map((f) => ({
    ...f,
    competition: f.competition ?? 'league',
  }));

  // D3日程を新規追加した場合は経過済みの節を高速消化して整合させる
  if (addedD3) {
    const d3Ids = Object.values(sanitizedClubs).filter((c) => c.division === 'D3').map((c) => c.id);
    const d3Fx = generateDoubleRoundRobin(raw.season, 'D3', d3Ids);
    for (const fx of d3Fx) {
      if (fx.round < raw.round) {
        const sim = simulateFixtureFast(fx, sanitizedClubs, sanitizedPlayers);
        fx.played = true;
        fx.homeGoals = sim.hGoals;
        fx.awayGoals = sim.aGoals;
        fx.homeXg = Math.round(sim.hXg * 100) / 100;
        fx.awayXg = Math.round(sim.aXg * 100) / 100;
      }
    }
    fixtures = [...fixtures, ...d3Fx];
  }

  // 国内カップ戦・国際大会の補完と過去アンカー節の自動消化
  let cupState = raw.cupState;
  let intlState = raw.intlState;
  let needsMidweekCatchup = false;
  if (!cupState || cupState.season !== raw.season) {
    const initCup = initDomesticCup(raw.season, sanitizedClubs);
    cupState = initCup.cupState;
    fixtures = [
      ...fixtures.filter((f) => f.competition !== 'cup'),
      ...initCup.fixtures,
    ];
    needsMidweekCatchup = true;
  }
  if (!intlState || intlState.season !== raw.season) {
    const initIntl = initInternationalCup(
      raw.season,
      selectInitialIntlQualifiers(sanitizedClubs),
      sanitizedClubs
    );
    intlState = initIntl.intlState;
    fixtures = [
      ...fixtures.filter((f) => f.competition !== 'intl'),
      ...initIntl.fixtures,
    ];
    needsMidweekCatchup = true;
  }

  if (needsMidweekCatchup) {
    const dummyNews: GameState['news'] = [];
    for (const r of Object.keys(MIDWEEK_SCHEDULE).map(Number).sort((a, b) => a - b)) {
      if (r >= raw.round) break;
      const slot = MIDWEEK_SCHEDULE[r];
      const resolved = resolveMidweekStage({
        slot,
        clubs: sanitizedClubs,
        players: sanitizedPlayers,
        fixtures,
        cupState,
        intlState,
        season: raw.season,
        playerClubId: raw.playerClubId,
        newsOut: dummyNews,
      });
      cupState = resolved.cupState;
      intlState = resolved.intlState;
    }
  }

  const myDomDiv: DomesticDivision = club && club.division !== 'INTL' ? club.division : 'D1';

  return {
    ...raw,
    clubs: sanitizedClubs,
    players: sanitizedPlayers,
    fixtures,
    cupState,
    intlState,
    pendingEvent: raw.pendingEvent ?? null,
    news: (raw.news ?? []).slice(0, 80),
    archives: raw.archives ?? [],
    version: 3,
    academyFocus: raw.academyFocus ?? 'balanced',
    academyPlayers: (raw.academyPlayers ?? (club ? createInitialAcademySquad(club) : [])).map(normPlayer),
    academyMissions: raw.academyMissions ?? [],
    academyProspects: (raw.academyProspects ?? []).map((ap) => ({ ...ap, player: normPlayer(ap.player) })),
    transferMarket: (
      raw.transferMarket ??
      (club ? generateTransferMarket(club.facilities.scoutLv, myDomDiv) : [])
    ).map((mc) => ({ ...mc, player: normPlayer(mc.player) })),
    incomingOffers: validOffers,
    freeScoutsLeft: raw.freeScoutsLeft ?? (club ? club.facilities.scoutLv : 1),
    clubScoutLevels: raw.clubScoutLevels ?? {},
    autoRotateOnSim: raw.autoRotateOnSim ?? true,
    lastAutoDigest: raw.lastAutoDigest ?? null,
  };
}

function syncTacticsAfterDeparture(
  club: GameState['clubs'][string],
  departedId: string,
  nextPlayers: GameState['players']
): { lineupIds: string[]; benchIds: string[] } {
  const wasInLineup = club.tactics.lineupIds.includes(departedId);
  const wasInBench = club.tactics.benchIds.includes(departedId);
  if (!wasInLineup && !wasInBench) {
    return { lineupIds: club.tactics.lineupIds, benchIds: club.tactics.benchIds };
  }
  const squad = Object.values(nextPlayers).filter((x) => x.clubId === club.id && !x.isLoanedOut);
  const auto = autoPickLineup(squad, club.tactics.formation);
  let lineupIds = club.tactics.lineupIds.filter((id) => id !== departedId && nextPlayers[id] && !nextPlayers[id].isLoanedOut);
  let benchIds = club.tactics.benchIds.filter((id) => id !== departedId && nextPlayers[id] && !nextPlayers[id].isLoanedOut && !lineupIds.includes(id));

  if (lineupIds.length < 11) {
    // 欠けた枠のみ自動選出から補完（既存配置を最大限維持）
    const existingSet = new Set(lineupIds);
    const fillPool = [...benchIds, ...auto.lineupIds, ...auto.benchIds].filter((id) => !existingSet.has(id));
    for (const id of fillPool) {
      if (lineupIds.length >= 11) break;
      lineupIds.push(id);
      existingSet.add(id);
    }
    benchIds = benchIds.filter((id) => !existingSet.has(id));
  }
  if (benchIds.length < 7) {
    const usedSet = new Set([...lineupIds, ...benchIds]);
    for (const id of [...auto.benchIds, ...auto.lineupIds]) {
      if (benchIds.length >= 7) break;
      if (!usedSet.has(id)) {
        benchIds.push(id);
        usedSet.add(id);
      }
    }
  }
  return { lineupIds, benchIds };
}

function parseAndMigrateRaw(raw: string | null): GameState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as GameState;
    if (!parsed || !parsed.clubs || !parsed.players || !parsed.playerClubId || !parsed.clubs[parsed.playerClubId]) {
      return null;
    }
    return migrateGameState(parsed);
  } catch {
    return null;
  }
}

function restoreValidActiveMatch(g: GameState): LiveMatchState | null {
  const storedMatch = loadActiveMatchStorage();
  const curFx = getNextUserFixture(g);
  const valid =
    storedMatch &&
    curFx &&
    storedMatch.fixtureId === curFx.id &&
    !curFx.played &&
    storedMatch.minute > 0
      ? storedMatch
      : null;
  if (!valid && storedMatch) saveActiveMatchStorage(null);
  return valid;
}

function getInitialBootState(): {
  game: GameState | null;
  activeTab: NavTab;
  hasSavedGame: boolean;
  savedSummary: SavedCareerSummary | null;
  activeMatch: LiveMatchState | null;
} {
  let savedGame: GameState | null = null;
  try {
    savedGame = parseAndMigrateRaw(localStorage.getItem(STORAGE_KEY));
  } catch {
    savedGame = null;
  }
  const hasSave = Boolean(savedGame);
  const summary = savedGame ? extractSummaryFromGame(savedGame) : readSavedSummarySync();
  if (!savedGame || isExplicitTitleFlag()) {
    return {
      game: null,
      activeTab: 'home',
      hasSavedGame: hasSave,
      savedSummary: summary,
      activeMatch: null,
    };
  }
  const savedTabRaw = loadActiveTabStorage();
  const activeTab: NavTab =
    savedTabRaw && VALID_TABS.includes(savedTabRaw as NavTab) ? (savedTabRaw as NavTab) : 'home';
  const activeMatch = restoreValidActiveMatch(savedGame);
  return {
    game: savedGame,
    activeTab,
    hasSavedGame: true,
    savedSummary: summary,
    activeMatch,
  };
}

const initialBoot = getInitialBootState();

export const useGameStore = create<StoreState>((set, get) => ({
  game: initialBoot.game,
  activeTab: initialBoot.activeTab,
  selectedPlayerId: null,
  hasSavedGame: initialBoot.hasSavedGame,
  savedSummary: initialBoot.savedSummary,
  activeMatch: initialBoot.activeMatch,

  setActiveTab: (tab) => {
    saveActiveTabStorage(tab);
    set({ activeTab: tab });
  },
  setSelectedPlayerId: (id) => set({ selectedPlayerId: id }),
  setActiveMatch: (match) => {
    saveActiveMatchStorage(match);
    set({ activeMatch: match });
  },

  hydrateFromBackup: async () => {
    const cur = get();
    if (cur.game) return;
    const idbRaw = await loadFromIndexedDb();
    const restored = parseAndMigrateRaw(idbRaw);
    if (!restored) return;
    persistGame(restored);
    const summary = extractSummaryFromGame(restored);
    if (isExplicitTitleFlag()) {
      set({ hasSavedGame: true, savedSummary: summary });
      return;
    }
    const savedTabRaw = loadActiveTabStorage();
    const activeTab: NavTab =
      savedTabRaw && VALID_TABS.includes(savedTabRaw as NavTab) ? (savedTabRaw as NavTab) : 'home';
    const activeMatch = restoreValidActiveMatch(restored);
    set({
      game: restored,
      activeTab,
      selectedPlayerId: null,
      hasSavedGame: true,
      savedSummary: summary,
      activeMatch,
    });
  },

  startNewCareer: (clubId, customClub) => {
    setExplicitTitleFlag(false);
    saveActiveTabStorage('home');
    saveActiveMatchStorage(null);
    const g = createNewGame(clubId, customClub);
    persistGame(g);
    set({
      game: g,
      activeTab: 'home',
      selectedPlayerId: null,
      hasSavedGame: true,
      savedSummary: extractSummaryFromGame(g),
      activeMatch: null,
    });
  },

  loadSavedCareer: () => {
    try {
      const migrated = parseAndMigrateRaw(localStorage.getItem(STORAGE_KEY));
      if (!migrated) return false;
      setExplicitTitleFlag(false);
      persistGame(migrated);
      const activeMatch = restoreValidActiveMatch(migrated);
      const savedTabRaw = loadActiveTabStorage();
      const activeTab: NavTab =
        savedTabRaw && VALID_TABS.includes(savedTabRaw as NavTab) ? (savedTabRaw as NavTab) : 'home';
      set({
        game: migrated,
        activeTab,
        selectedPlayerId: null,
        hasSavedGame: true,
        savedSummary: extractSummaryFromGame(migrated),
        activeMatch,
      });
      return true;
    } catch {
      return false;
    }
  },

  importSaveJson: (jsonText) => {
    try {
      const migrated = parseAndMigrateRaw(jsonText);
      if (!migrated) {
        return { ok: false, error: '有効なセーブデータJSONではありません。' };
      }
      setExplicitTitleFlag(false);
      saveActiveTabStorage('home');
      saveActiveMatchStorage(null);
      persistGame(migrated);
      set({
        game: migrated,
        activeTab: 'home',
        selectedPlayerId: null,
        hasSavedGame: true,
        savedSummary: extractSummaryFromGame(migrated),
        activeMatch: null,
      });
      return { ok: true };
    } catch {
      return { ok: false, error: 'JSONの解析に失敗しました。' };
    }
  },

  exportSaveJson: () => {
    const g = get().game;
    return g ? JSON.stringify(g, null, 2) : '';
  },

  returnToTitle: () => {
    const cur = get().game;
    if (cur) persistGame(cur);
    const curMatch = get().activeMatch;
    if (curMatch) saveActiveMatchStorage(curMatch);
    setExplicitTitleFlag(true);
    set({
      game: null,
      selectedPlayerId: null,
      hasSavedGame: checkHasSave() || Boolean(cur),
      savedSummary: cur ? extractSummaryFromGame(cur) : readSavedSummarySync(),
    });
  },

  updateTactics: (partial) => {
    const g = get().game;
    if (!g) return;
    const club = g.clubs[g.playerClubId];
    const nextGame = { ...g, clubs: { ...g.clubs, [club.id]: { ...club, tactics: { ...club.tactics, ...partial } } } };
    persistGame(nextGame);
    const curMatch = get().activeMatch;
    if (curMatch && curMatch.minute === 0) {
      saveActiveMatchStorage(null);
      set({ game: nextGame, activeMatch: null });
    } else {
      set({ game: nextGame });
    }
  },

  changeFormation: (formation) => {
    const g = get().game;
    if (!g) return;
    const club = g.clubs[g.playerClubId];
    const squad = Object.values(g.players).filter((p) => p.clubId === club.id);
    const { lineupIds, benchIds } = autoPickLineup(squad, formation);
    const nextGame = {
      ...g,
      clubs: { ...g.clubs, [club.id]: { ...club, tactics: { ...club.tactics, formation, lineupIds, benchIds } } },
    };
    persistGame(nextGame);
    const curMatch = get().activeMatch;
    if (curMatch && curMatch.minute === 0) {
      saveActiveMatchStorage(null);
      set({ game: nextGame, activeMatch: null });
    } else {
      set({ game: nextGame });
    }
  },

  applyTacticsPreset: (preset, applyFormationAndLineup) => {
    const g = get().game;
    if (!g) return;
    const club = g.clubs[g.playerClubId];
    const squad = Object.values(g.players).filter((p) => p.clubId === club.id);
    const curMatch = get().activeMatch;
    const clearMatch = Boolean(curMatch && curMatch.minute === 0);
    if (clearMatch) saveActiveMatchStorage(null);
    if (applyFormationAndLineup) {
      const { lineupIds, benchIds } = autoPickLineup(squad, preset.formation);
      const nextGame = {
        ...g,
        clubs: {
          ...g.clubs,
          [club.id]: { ...club, tactics: { ...preset, lineupIds, benchIds } },
        },
      };
      persistGame(nextGame);
      set(clearMatch ? { game: nextGame, activeMatch: null } : { game: nextGame });
    } else {
      const nextGame = {
        ...g,
        clubs: {
          ...g.clubs,
          [club.id]: {
            ...club,
            tactics: {
              ...club.tactics,
              attack: preset.attack,
              route: preset.route,
              line: preset.line,
              press: preset.press,
              build: preset.build,
            },
          },
        },
      };
      persistGame(nextGame);
      set(clearMatch ? { game: nextGame, activeMatch: null } : { game: nextGame });
    }
  },

  autoSelectBestLineup: () => {
    const g = get().game;
    if (!g) return;
    const club = g.clubs[g.playerClubId];
    const squad = Object.values(g.players).filter((p) => p.clubId === club.id);
    const { lineupIds, benchIds } = autoPickLineup(squad, club.tactics.formation);
    const nextGame = {
      ...g,
      clubs: { ...g.clubs, [club.id]: { ...club, tactics: { ...club.tactics, lineupIds, benchIds } } },
    };
    persistGame(nextGame);
    const curMatch = get().activeMatch;
    if (curMatch && curMatch.minute === 0) {
      saveActiveMatchStorage(null);
      set({ game: nextGame, activeMatch: null });
    } else {
      set({ game: nextGame });
    }
  },

  swapSquadPlayers: (idA, idB) => {
    const g = get().game;
    if (!g || idA === idB) return;
    const pA = g.players[idA];
    const pB = g.players[idB];
    if (!pA || !pB) return;
    const club = g.clubs[g.playerClubId];
    if (pA.clubId !== club.id || pB.clubId !== club.id || pA.isLoanedOut || pB.isLoanedOut) return;
    const lineup = [...club.tactics.lineupIds];
    const bench = [...club.tactics.benchIds];

    const posAInLine = lineup.indexOf(idA);
    const posBInLine = lineup.indexOf(idB);
    const posAInBench = bench.indexOf(idA);
    const posBInBench = bench.indexOf(idB);

    if (posAInLine >= 0 && posBInLine >= 0) [lineup[posAInLine], lineup[posBInLine]] = [lineup[posBInLine], lineup[posAInLine]];
    else if (posAInLine >= 0 && posBInBench >= 0) { lineup[posAInLine] = idB; bench[posBInBench] = idA; }
    else if (posBInLine >= 0 && posAInBench >= 0) { lineup[posBInLine] = idA; bench[posAInBench] = idB; }
    else if (posAInLine >= 0 && posBInBench < 0) lineup[posAInLine] = idB;
    else if (posBInLine >= 0 && posAInBench < 0) lineup[posBInLine] = idA;
    else if (posAInBench >= 0 && posBInBench < 0) bench[posAInBench] = idB;
    else if (posBInBench >= 0 && posAInBench < 0) bench[posBInBench] = idA;

    const uniqLine = Array.from(new Set(lineup));
    const lineSet = new Set(uniqLine);
    const uniqBench = Array.from(new Set(bench.filter((id) => !lineSet.has(id))));

    const nextGame = {
      ...g,
      clubs: { ...g.clubs, [club.id]: { ...club, tactics: { ...club.tactics, lineupIds: uniqLine, benchIds: uniqBench } } },
    };
    persistGame(nextGame);
    const curMatch = get().activeMatch;
    if (curMatch && curMatch.minute === 0) {
      saveActiveMatchStorage(null);
      set({ game: nextGame, activeMatch: null });
    } else {
      set({ game: nextGame });
    }
  },

  setWeeklyTraining: (t) => {
    const g = get().game;
    if (!g) return;
    const club = g.clubs[g.playerClubId];
    const nextGame = { ...g, clubs: { ...g.clubs, [club.id]: { ...club, weeklyTraining: t } } };
    persistGame(nextGame);
    set({ game: nextGame });
  },

  setPlayerFocus: (playerId, focus) => {
    const g = get().game;
    if (!g || !g.players[playerId]) return;
    const nextGame = { ...g, players: { ...g.players, [playerId]: { ...g.players[playerId], trainingFocus: focus } } };
    persistGame(nextGame);
    set({ game: nextGame });
  },

  setPlayerConvert: (playerId, pos) => {
    const g = get().game;
    if (!g || !g.players[playerId]) return;
    const p = g.players[playerId];
    const nextGame = {
      ...g,
      players: { ...g.players, [playerId]: { ...p, convertTarget: pos, convertProgress: pos === p.convertTarget ? p.convertProgress : 0 } },
    };
    persistGame(nextGame);
    set({ game: nextGame });
  },

  addMentoringPair: (mentorId, menteeId) => {
    const g = get().game;
    if (!g) return;
    if (!mentorId || !menteeId || mentorId === menteeId) return;
    const club = g.clubs[g.playerClubId];
    const validPairs = sanitizeMentoringPairs(club, g.players);
    if (validPairs.length >= 3) return;
    const mentor = g.players[mentorId];
    const mentee = g.players[menteeId];
    if (!mentor || !mentee) return;
    if (mentor.clubId !== club.id || mentee.clubId !== club.id) return;
    if (mentor.isLoanedOut || mentee.isLoanedOut) return;
    if (mentor.age < 28 || mentee.age > 22) return;
    if (validPairs.some((mp) => mp.mentorId === mentorId || mp.menteeId === menteeId)) return;
    const nextGame = {
      ...g,
      clubs: {
        ...g.clubs,
        [club.id]: {
          ...club,
          mentoringPairs: [...validPairs, { id: nextId('mp'), mentorId, menteeId }],
        },
      },
    };
    persistGame(nextGame);
    set({ game: nextGame });
  },

  removeMentoringPair: (pairId) => {
    const g = get().game;
    if (!g) return;
    const club = g.clubs[g.playerClubId];
    const filtered = sanitizeMentoringPairs(
      { ...club, mentoringPairs: club.mentoringPairs.filter((mp) => mp.id !== pairId) },
      g.players
    );
    const nextGame = {
      ...g,
      clubs: { ...g.clubs, [club.id]: { ...club, mentoringPairs: filtered } },
    };
    persistGame(nextGame);
    set({ game: nextGame });
  },

  // ---------- アカデミー ----------
  setAcademyFocus: (focus) => {
    const g = get().game;
    if (!g) return;
    const nextGame = { ...g, academyFocus: focus };
    persistGame(nextGame);
    set({ game: nextGame });
  },

  dispatchAcademyScout: (region, style) => {
    const g = get().game;
    if (!g) return { ok: false, error: 'ゲーム未開始' };
    if (g.academyMissions.length >= MAX_ACADEMY_MISSIONS) {
      return { ok: false, error: `同時派遣は最大${MAX_ACADEMY_MISSIONS}枠までです。` };
    }
    const club = g.clubs[g.playerClubId];
    if (REGION_UNLOCK_LV[region] > club.facilities.scoutLv) {
      return {
        ok: false,
        error: `${REGION_CONFIG[region].name}の調査にはスカウト網 Lv.${REGION_UNLOCK_LV[region]} が必要です。`,
      };
    }
    const cost = REGION_CONFIG[region].scoutCostEurM;
    if (club.budgetEurM < cost) return { ok: false, error: `スカウト派遣費（${formatMoney(cost)}）が不足しています。` };

    const nextClub = { ...club, budgetEurM: Math.round((club.budgetEurM - cost) * 10) / 10 };
    const mission = {
      id: nextId('am'),
      region,
      style,
      weeksLeft: club.facilities.scoutLv >= 4 ? 1 : 2,
    };
    const nextGame: GameState = {
      ...g,
      clubs: { ...g.clubs, [club.id]: nextClub },
      academyMissions: [...g.academyMissions, mission],
    };
    persistGame(nextGame);
    set({ game: nextGame });
    return { ok: true };
  },

  signAcademyProspect: (prospectId) => {
    const g = get().game;
    if (!g) return { ok: false, error: 'ゲーム未開始' };
    if (g.academyPlayers.length >= MAX_ACADEMY_PLAYERS) {
      return { ok: false, error: `アカデミー定員（${MAX_ACADEMY_PLAYERS}名）がいっぱいです。昇格または整理してください。` };
    }
    const target = g.academyProspects.find((p) => p.id === prospectId);
    if (!target) return { ok: false, error: '候補が見つかりません。' };

    const nextGame: GameState = {
      ...g,
      academyPlayers: [structuredClone(target.player), ...g.academyPlayers],
      academyProspects: g.academyProspects.filter((p) => p.id !== prospectId),
      news: [
        {
          id: nextId('news'),
          season: g.season,
          round: Math.min(22, g.round),
          category: 'academy' as const,
          title: `アカデミー入団：${target.player.name}（${target.player.mainPosition}・${target.player.age}歳）`,
          detail: `U-18アカデミーへ加入しました。個別ロールやコンバートを設定してトップ昇格を目指しましょう。`,
        },
        ...g.news,
      ].slice(0, 80),
    };
    persistGame(nextGame);
    set({ game: nextGame });
    return { ok: true };
  },

  dismissAcademyProspect: (prospectId) => {
    const g = get().game;
    if (!g) return;
    const nextGame = { ...g, academyProspects: g.academyProspects.filter((p) => p.id !== prospectId) };
    persistGame(nextGame);
    set({ game: nextGame });
  },

  promoteAcademyPlayer: (academyPlayerId) => {
    const g = get().game;
    if (!g) return { ok: false, error: 'ゲーム未開始' };
    if (isLiveMatchInProgress(get().activeMatch)) {
      return { ok: false, error: '試合進行中は選手の移籍・昇格・レンタル操作を行えません。試合を終了してから実行してください。' };
    }
    const target = g.academyPlayers.find((p) => p.id === academyPlayerId);
    if (!target) return { ok: false, error: '対象の選手が見つかりません。' };
    const clubPlayers = Object.values(g.players).filter((p) => p.clubId === g.playerClubId);
    if (clubPlayers.length >= 40) {
      return { ok: false, error: 'トップチーム登録上限（40名）に達しています。整理してから昇格させてください。' };
    }
    const promoted = structuredClone(target);
    promoted.isAcademy = false;
    promoted.scoutReveal = 3;
    promoted.clubId = g.playerClubId;
    promoted.isHomegrown = true;
    promoted.isLoanedOut = false;
    promoted.number = assignUniqueSquadNumber(clubPlayers, promoted.number);
    promoted.wageAnnualEurM = estimateWageEurM(promoted);
    promoted.contractYearsLeft = 4;
    promoted.seasonStartAttributes = { ...promoted.attributes };
    promoted.seasonStartPa = promoted.potentialAbility;
    promoted.seasonApps = 0;
    promoted.seasonGoals = 0;
    promoted.seasonAssists = 0;
    promoted.seasonRatingSum = 0;

    const nextGame: GameState = {
      ...g,
      players: { ...g.players, [promoted.id]: promoted },
      academyPlayers: g.academyPlayers.filter((p) => p.id !== academyPlayerId),
      news: [
        {
          id: nextId('news'),
          season: g.season,
          round: Math.min(22, g.round),
          category: 'youth' as const,
          title: `トップ昇格：${promoted.name}（#${promoted.number} ${promoted.mainPosition}・${promoted.age}歳 / 総合${Math.round(promoted.ovr)}）`,
          detail: `アカデミーからトップチームへ昇格しました（ホームグロウン枠対象）！`,
        },
        ...g.news,
      ].slice(0, 80),
    };
    persistGame(nextGame);
    set({ game: nextGame });
    return { ok: true };
  },

  releaseAcademyPlayer: (academyPlayerId) => {
    const g = get().game;
    if (!g) return;
    const nextGame = { ...g, academyPlayers: g.academyPlayers.filter((p) => p.id !== academyPlayerId) };
    persistGame(nextGame);
    set({ game: nextGame });
  },

  setAcademyPlayerFocus: (academyPlayerId, focus) => {
    const g = get().game;
    if (!g) return;
    const nextGame = {
      ...g,
      academyPlayers: g.academyPlayers.map((p) =>
        p.id === academyPlayerId ? { ...p, trainingFocus: focus } : p
      ),
    };
    persistGame(nextGame);
    set({ game: nextGame });
  },

  setAcademyPlayerConvert: (academyPlayerId, pos) => {
    const g = get().game;
    if (!g) return;
    const nextGame = {
      ...g,
      academyPlayers: g.academyPlayers.map((p) =>
        p.id === academyPlayerId
          ? { ...p, convertTarget: pos, convertProgress: pos === p.convertTarget ? p.convertProgress : 0 }
          : p
      ),
    };
    persistGame(nextGame);
    set({ game: nextGame });
  },

  // ---------- 移籍・レンタル・経営 ----------
  scoutMarketCandidate: (candidateId) => {
    const g = get().game;
    if (!g) return { ok: false, error: 'ゲーム未開始' };
    const target = g.transferMarket.find((c) => c.id === candidateId);
    if (!target) return { ok: false, error: '対象の候補が見つかりません。' };
    if (target.scoutLevel >= 3) return { ok: false, error: 'すでに精密調査済み（最高Lv.3）です。' };
    const club = g.clubs[g.playerClubId];
    const freeLeft = g.freeScoutsLeft ?? club.facilities.scoutLv;
    const useFree = freeLeft > 0;
    if (!useFree && club.budgetEurM < 0.3) {
      return { ok: false, error: `無料調査枠がなく、追加調査費（${formatMoney(0.3)}）も不足しています。` };
    }
    const nextMarket = g.transferMarket.map((c) =>
      c.id === candidateId ? { ...c, scoutLevel: Math.min(3, c.scoutLevel + 1) as 0 | 1 | 2 | 3 } : c
    );
    const nextClub = useFree
      ? club
      : { ...club, budgetEurM: Math.round((club.budgetEurM - 0.3) * 10) / 10 };
    const nextGame: GameState = {
      ...g,
      clubs: { ...g.clubs, [club.id]: nextClub },
      transferMarket: nextMarket,
      freeScoutsLeft: useFree ? freeLeft - 1 : freeLeft,
    };
    persistGame(nextGame);
    set({ game: nextGame });
    return { ok: true, usedFree: useFree };
  },

  scoutMarketBatch: (candidateIds) => {
    const g = get().game;
    if (!g) return { ok: false, count: 0, freeUsed: 0, costEurM: 0, error: 'ゲーム未開始' };
    const club = g.clubs[g.playerClubId];
    const idSet = new Set(candidateIds);
    const targets = g.transferMarket.filter((c) => idSet.has(c.id) && c.scoutLevel < 3);
    if (targets.length === 0) {
      return { ok: false, count: 0, freeUsed: 0, costEurM: 0, error: '調査できる候補がありません（すべて精密調査済み）。' };
    }
    let freeLeft = g.freeScoutsLeft ?? club.facilities.scoutLv;
    let budget = club.budgetEurM;
    const upgradedIds = new Set<string>();
    let freeUsed = 0;
    let costEurM = 0;

    for (const c of targets) {
      if (freeLeft > 0) {
        freeLeft--;
        freeUsed++;
        upgradedIds.add(c.id);
      } else if (budget >= 0.3) {
        budget = Math.round((budget - 0.3) * 10) / 10;
        costEurM = Math.round((costEurM + 0.3) * 10) / 10;
        upgradedIds.add(c.id);
      } else {
        break;
      }
    }
    if (upgradedIds.size === 0) {
      return { ok: false, count: 0, freeUsed: 0, costEurM: 0, error: `予算不足のため一括調査できません（1名 ${formatMoney(0.3)}）。` };
    }
    const nextMarket = g.transferMarket.map((c) =>
      upgradedIds.has(c.id) ? { ...c, scoutLevel: Math.min(3, c.scoutLevel + 1) as 0 | 1 | 2 | 3 } : c
    );
    const nextGame: GameState = {
      ...g,
      clubs: { ...g.clubs, [club.id]: { ...club, budgetEurM: budget } },
      transferMarket: nextMarket,
      freeScoutsLeft: freeLeft,
    };
    persistGame(nextGame);
    set({ game: nextGame });
    return { ok: true, count: upgradedIds.size, freeUsed, costEurM };
  },

  toggleMarketWatchlist: (candidateId) => {
    const g = get().game;
    if (!g) return;
    const nextMarket = g.transferMarket.map((c) =>
      c.id === candidateId ? { ...c, watchlisted: !c.watchlisted } : c
    );
    const nextGame = { ...g, transferMarket: nextMarket };
    persistGame(nextGame);
    set({ game: nextGame });
  },

  negotiateMarketCandidate: (candidateId, discountPct) => {
    const g = get().game;
    if (!g) return { ok: false, error: 'ゲーム未開始' };
    const cand = g.transferMarket.find((c) => c.id === candidateId);
    if (!cand) return { ok: false, error: '選手が見つかりません。' };
    if (cand.negotiationStatus === 'rejected') {
      return { ok: false, error: '先方が交渉を打ち切っています（提示額での即決獲得のみ可能）。' };
    }
    const club = g.clubs[g.playerClubId];
    const res = evaluateMarketNegotiation(cand, discountPct, club.facilities.scoutLv);
    if (res.outcome === 'accepted') {
      const nextMarket = g.transferMarket.map((c) =>
        c.id === candidateId
          ? { ...c, askingEurM: res.finalPriceEurM, negotiationStatus: 'none' as const, counterEurM: undefined }
          : c
      );
      const nextGame = { ...g, transferMarket: nextMarket };
      persistGame(nextGame);
      set({ game: nextGame });
      return {
        ok: true,
        outcome: 'accepted',
        finalPrice: res.finalPriceEurM,
        message: `交渉成功！${cand.player.name} の移籍金が ${formatMoney(res.finalPriceEurM)} へ引き下げられました！`,
      };
    }
    if (res.outcome === 'counter') {
      const nextMarket = g.transferMarket.map((c) =>
        c.id === candidateId
          ? { ...c, negotiationStatus: 'counter' as const, counterEurM: res.finalPriceEurM }
          : c
      );
      const nextGame = { ...g, transferMarket: nextMarket };
      persistGame(nextGame);
      set({ game: nextGame });
      return {
        ok: true,
        outcome: 'counter',
        finalPrice: res.finalPriceEurM,
        message: `先方から歩み寄り案：${formatMoney(res.finalPriceEurM)} なら合意可能との回答が届きました。`,
      };
    }
    const nextMarket = g.transferMarket.map((c) =>
      c.id === candidateId ? { ...c, negotiationStatus: 'rejected' as const, counterEurM: undefined } : c
    );
    const nextGame = { ...g, transferMarket: nextMarket };
    persistGame(nextGame);
    set({ game: nextGame });
    return {
      ok: true,
      outcome: 'rejected',
      finalPrice: cand.askingEurM,
      message: `値引き交渉は決裂しました。獲得するには提示額（${formatMoney(cand.askingEurM)}）での即決が必要です。`,
    };
  },

  buyMarketCandidate: (candidateId, overridePriceEurM) => {
    const g = get().game;
    if (!g) return { ok: false, error: 'ゲーム未開始' };
    if (isLiveMatchInProgress(get().activeMatch)) {
      return { ok: false, error: '試合進行中は選手の移籍・昇格・レンタル操作を行えません。試合を終了してから実行してください。' };
    }
    const cand = g.transferMarket.find((c) => c.id === candidateId);
    if (!cand) return { ok: false, error: '選手が見つかりません。' };
    const club = g.clubs[g.playerClubId];
    const price = overridePriceEurM ?? cand.askingEurM;
    if (club.budgetEurM < price) {
      return { ok: false, error: `予算が不足しています（必要: ${formatMoney(price)}）。` };
    }

    const clubPlayers = Object.values(g.players).filter((p) => p.clubId === club.id);
    if (clubPlayers.length >= 40) {
      return { ok: false, error: 'トップチーム登録上限（40名）に達しています。整理してから獲得してください。' };
    }
    const signed = structuredClone(cand.player);
    signed.clubId = club.id;
    signed.isLoanedOut = false;
    signed.number = assignUniqueSquadNumber(clubPlayers, 26);
    signed.seasonStartAttributes = { ...signed.attributes };
    signed.seasonStartPa = signed.potentialAbility;
    signed.seasonApps = 0;
    signed.seasonGoals = 0;
    signed.seasonAssists = 0;
    signed.seasonRatingSum = 0;
    signed.contractYearsLeft = 4;

    const nextClub = { ...club, budgetEurM: Math.round((club.budgetEurM - price) * 10) / 10 };
    const nextGame: GameState = {
      ...g,
      clubs: { ...g.clubs, [club.id]: nextClub },
      players: { ...g.players, [signed.id]: signed },
      transferMarket: g.transferMarket.filter((c) => c.id !== candidateId),
      news: [
        {
          id: nextId('news'),
          season: g.season,
          round: Math.min(22, g.round),
          category: 'transfer' as const,
          title: `完全移籍獲得：${signed.name}（#${signed.number} / ${formatMoney(price)}）`,
          detail: `${signed.mainPosition}・${signed.age}歳・総合${Math.round(signed.ovr)} が新加入しました！`,
        },
        ...g.news,
      ].slice(0, 80),
    };
    persistGame(nextGame);
    set({ game: nextGame });
    return { ok: true };
  },

  refreshTransferMarket: () => {
    const g = get().game;
    if (!g) return { ok: false, error: 'ゲーム未開始' };
    const club = g.clubs[g.playerClubId];
    if (club.budgetEurM < 0.8) {
      return { ok: false, error: `市場更新費（${formatMoney(0.8)}）が不足しています。` };
    }
    const domDiv: DomesticDivision = club.division === 'INTL' ? 'D1' : club.division;
    const nextGame = {
      ...g,
      clubs: { ...g.clubs, [club.id]: { ...club, budgetEurM: Math.round((club.budgetEurM - 0.8) * 10) / 10 } },
      transferMarket: mergeMarketWithWatchlist(
        g.transferMarket,
        generateTransferMarket(club.facilities.scoutLv, domDiv)
      ),
    };
    persistGame(nextGame);
    set({ game: nextGame });
    return { ok: true };
  },

  scoutClubPlayer: (playerId) => {
    const g = get().game;
    if (!g) return { ok: false, error: 'ゲーム未開始' };
    const p = g.players[playerId];
    if (!p || p.clubId === g.playerClubId) return { ok: false, error: '対象の他クラブ選手が見つかりません。' };
    const club = g.clubs[g.playerClubId];
    const baseLv: 1 | 2 | 3 = club.facilities.scoutLv >= 5 ? 2 : 1;
    const curLv = g.clubScoutLevels?.[playerId] ?? baseLv;
    if (curLv >= 3) return { ok: false, error: 'すでに精密調査済み（最高Lv.3）です。' };
    const freeLeft = g.freeScoutsLeft ?? club.facilities.scoutLv;
    const useFree = freeLeft > 0;
    if (!useFree && club.budgetEurM < 0.3) {
      return { ok: false, error: `無料調査枠がなく、追加調査費（${formatMoney(0.3)}）も不足しています。` };
    }
    const nextLv = Math.min(3, curLv + 1) as 1 | 2 | 3;
    const nextClub = useFree
      ? club
      : { ...club, budgetEurM: Math.round((club.budgetEurM - 0.3) * 10) / 10 };
    const nextGame: GameState = {
      ...g,
      clubs: { ...g.clubs, [club.id]: nextClub },
      freeScoutsLeft: useFree ? freeLeft - 1 : freeLeft,
      clubScoutLevels: { ...(g.clubScoutLevels || {}), [playerId]: nextLv },
    };
    persistGame(nextGame);
    set({ game: nextGame });
    return { ok: true, usedFree: useFree };
  },

  offerClubPlayer: (playerId, offerEurM) => {
    const g = get().game;
    if (!g) return { ok: false, error: 'ゲーム未開始' };
    if (isLiveMatchInProgress(get().activeMatch)) {
      return { ok: false, error: '試合進行中は選手の移籍・昇格・レンタル操作を行えません。試合を終了してから実行してください。' };
    }
    const target = g.players[playerId];
    if (!target || target.clubId === g.playerClubId) {
      return { ok: false, error: '対象の選手が見つかりません。' };
    }
    const myClub = g.clubs[g.playerClubId];
    const sellerClub = g.clubs[target.clubId];
    if (!sellerClub) return { ok: false, error: '所属クラブが見つかりません。' };
    if (myClub.budgetEurM < offerEurM) {
      return { ok: false, error: `予算が不足しています（提示額: ${formatMoney(offerEurM)}）。` };
    }
    const mySquad = Object.values(g.players).filter((p) => p.clubId === myClub.id);
    if (mySquad.length >= 40) {
      return { ok: false, error: 'トップチーム登録上限（40名）に達しています。整理してから獲得してください。' };
    }
    const sellerSquad = Object.values(g.players).filter((p) => p.clubId === sellerClub.id && !p.isLoanedOut);
    const evalRes = evaluateRivalTransferBid({
      player: target,
      sellerClub,
      buyerClub: myClub,
      sellerSquad,
      offerEurM,
      scoutLv: myClub.facilities.scoutLv,
    });
    if (!evalRes.accepted) {
      return { ok: true, accepted: false, message: evalRes.reason };
    }

    const signed = structuredClone(target);
    signed.clubId = myClub.id;
    signed.isLoanedOut = false;
    signed.number = assignUniqueSquadNumber(mySquad, target.number);
    signed.seasonStartAttributes = { ...signed.attributes };
    signed.seasonStartPa = signed.potentialAbility;
    signed.contractYearsLeft = 4;

    const nextPlayers = { ...g.players, [signed.id]: signed };
    const nextSellerSquad = Object.values(nextPlayers).filter((p) => p.clubId === sellerClub.id);
    const sellerAuto = autoPickLineup(nextSellerSquad, sellerClub.tactics.formation);
    const nextSellerClub = {
      ...sellerClub,
      budgetEurM: Math.round((sellerClub.budgetEurM + offerEurM) * 10) / 10,
      tactics: { ...sellerClub.tactics, lineupIds: sellerAuto.lineupIds, benchIds: sellerAuto.benchIds },
      mentoringPairs: sanitizeMentoringPairs(sellerClub, nextPlayers),
    };
    const nextMyClub = {
      ...myClub,
      budgetEurM: Math.round((myClub.budgetEurM - offerEurM) * 10) / 10,
    };
    const nextScoutLevels = { ...(g.clubScoutLevels || {}) };
    delete nextScoutLevels[signed.id];

    const nextGame: GameState = {
      ...g,
      clubs: { ...g.clubs, [myClub.id]: nextMyClub, [sellerClub.id]: nextSellerClub },
      players: nextPlayers,
      clubScoutLevels: nextScoutLevels,
      news: [
        {
          id: nextId('news'),
          season: g.season,
          round: Math.min(22, g.round),
          category: 'transfer' as const,
          title: `リーグ内移籍成立：${signed.name}（${sellerClub.shortName} → ${myClub.shortName} / ${formatMoney(offerEurM)}）`,
          detail: `${sellerClub.name}から ${signed.mainPosition}・${signed.age}歳・総合${Math.round(signed.ovr)} を獲得しました！`,
        },
        ...g.news,
      ].slice(0, 80),
    };
    persistGame(nextGame);
    set({ game: nextGame });
    return {
      ok: true,
      accepted: true,
      message: `${sellerClub.name}から ${signed.name} を ${formatMoney(offerEurM)} で獲得しました！`,
    };
  },

  sendPlayerOnLoan: (playerId) => {
    const g = get().game;
    if (!g) return { ok: false, error: 'ゲーム未開始' };
    if (isLiveMatchInProgress(get().activeMatch)) {
      return { ok: false, error: '試合進行中は選手の移籍・昇格・レンタル操作を行えません。試合を終了してから実行してください。' };
    }
    const p = g.players[playerId];
    if (!p || p.clubId !== g.playerClubId) return { ok: false, error: '選手が見つかりません。' };
    if (p.age > 23) return { ok: false, error: 'レンタル武者修行は23歳以下の若手が対象です。' };
    if (p.isLoanedOut) return { ok: false, error: 'すでにレンタル中です。' };

    const activeSquad = Object.values(g.players).filter((x) => x.clubId === g.playerClubId && !x.isLoanedOut);
    if (activeSquad.length <= 16) return { ok: false, error: 'トップ登録人数が16名以下になるため放出できません。' };
    if (p.mainPosition === 'GK' && activeSquad.filter((x) => x.mainPosition === 'GK').length <= 1) {
      return { ok: false, error: '最後のGKはレンタルに出せません（先にGKを獲得・昇格してください）。' };
    }

    const updated = { ...p, isLoanedOut: true, loanClubName: '提携下部クラブ', loanApps: 0, loanGoals: 0, loanRatingSum: 0 };
    const nextPlayers = { ...g.players, [p.id]: updated };
    const club = g.clubs[g.playerClubId];
    const { lineupIds, benchIds } = syncTacticsAfterDeparture(club, p.id, nextPlayers);

    const nextClub = {
      ...club,
      tactics: { ...club.tactics, lineupIds, benchIds },
      mentoringPairs: sanitizeMentoringPairs(club, nextPlayers),
    };
    const nextGame: GameState = {
      ...g,
      players: nextPlayers,
      clubs: { ...g.clubs, [club.id]: nextClub },
      incomingOffers: g.incomingOffers.filter((o) => o.playerId !== p.id),
      news: [
        {
          id: nextId('news'),
          season: g.season,
          round: Math.min(22, g.round),
          category: 'transfer' as const,
          title: `武者修行へ出発：${p.name}（1シーズン期限付き移籍）`,
          detail: `実戦経験を積んで急成長させ、シーズン終了後にトップへ呼び戻します。`,
        },
        ...g.news,
      ].slice(0, 80),
    };
    persistGame(nextGame);
    set({ game: nextGame });
    return { ok: true };
  },

  respondTransferOffer: (offerId, accept) => {
    const g = get().game;
    if (!g) return { ok: false, error: 'ゲーム未開始' };
    const offer = g.incomingOffers.find((o) => o.id === offerId);
    if (!offer) return { ok: false, error: 'オファーが見つかりません。' };
    const remainingOffers = g.incomingOffers.filter((o) => o.id !== offerId);

    if (!accept) {
      const nextGame = { ...g, incomingOffers: remainingOffers };
      persistGame(nextGame);
      set({ game: nextGame });
      return { ok: true };
    }

    if (isLiveMatchInProgress(get().activeMatch)) {
      return { ok: false, error: '試合進行中は選手の移籍・昇格・レンタル操作を行えません。試合を終了してから実行してください。' };
    }

    const p = g.players[offer.playerId];
    if (!p || p.clubId !== g.playerClubId || p.isLoanedOut) return { ok: false, error: '対象の選手が見つかりません。' };
    const club = g.clubs[g.playerClubId];
    const activeSquad = Object.values(g.players).filter((x) => x.clubId === club.id && !x.isLoanedOut);
    if (activeSquad.length <= 16) {
      return { ok: false, error: 'トップ登録が16名以下になるため売却できません。' };
    }
    if (p.mainPosition === 'GK' && activeSquad.filter((x) => x.mainPosition === 'GK').length <= 1) {
      return { ok: false, error: '最後のGKは売却できません（先にGKを獲得・昇格してください）。' };
    }
    const buyerPlayers = Object.values(g.players).filter((x) => x.clubId === offer.fromClubId);
    const soldPlayer = {
      ...p,
      clubId: offer.fromClubId,
      isLoanedOut: false,
      number: assignUniqueSquadNumber(buyerPlayers, p.number),
    };
    const nextPlayers = { ...g.players, [p.id]: soldPlayer };
    const { lineupIds, benchIds } = syncTacticsAfterDeparture(club, p.id, nextPlayers);

    const nextClub = {
      ...club,
      budgetEurM: Math.round((club.budgetEurM + offer.offerEurM) * 10) / 10,
      tactics: { ...club.tactics, lineupIds, benchIds },
      mentoringPairs: sanitizeMentoringPairs(club, nextPlayers),
    };
    const nextClubs = { ...g.clubs, [club.id]: nextClub };
    const buyerClub = g.clubs[offer.fromClubId];
    if (buyerClub) {
      const nextBuyerSquad = Object.values(nextPlayers).filter((x) => x.clubId === buyerClub.id && !x.isLoanedOut);
      const buyerAuto = autoPickLineup(nextBuyerSquad, buyerClub.tactics.formation);
      nextClubs[buyerClub.id] = {
        ...buyerClub,
        budgetEurM: Math.max(4, Math.round((buyerClub.budgetEurM - offer.offerEurM) * 10) / 10),
        tactics: { ...buyerClub.tactics, lineupIds: buyerAuto.lineupIds, benchIds: buyerAuto.benchIds },
      };
    }

    const nextGame: GameState = {
      ...g,
      clubs: nextClubs,
      players: nextPlayers,
      incomingOffers: remainingOffers.filter((o) => o.playerId !== p.id),
      news: [
        {
          id: nextId('news'),
          season: g.season,
          round: Math.min(22, g.round),
          category: 'transfer' as const,
          title: `移籍成立：${p.name} → ${offer.fromClubName}（+${formatMoney(offer.offerEurM)}）`,
          detail: `移籍金 ${formatMoney(offer.offerEurM)} を獲得しました！施設投資や次世代補強に活用できます。`,
        },
        ...g.news,
      ].slice(0, 80),
    };
    persistGame(nextGame);
    set({ game: nextGame });
    return { ok: true };
  },

  sellOwnPlayerQuick: (playerId) => {
    const g = get().game;
    if (!g) return { ok: false, error: 'ゲーム未開始' };
    if (isLiveMatchInProgress(get().activeMatch)) {
      return { ok: false, error: '試合進行中は選手の移籍・昇格・レンタル操作を行えません。試合を終了してから実行してください。' };
    }
    const p = g.players[playerId];
    if (!p || p.clubId !== g.playerClubId) return { ok: false, error: '選手が見つかりません。' };
    if (p.isLoanedOut) return { ok: false, error: 'レンタル修行中の選手は売却できません。' };
    const activeSquad = Object.values(g.players).filter((x) => x.clubId === g.playerClubId && !x.isLoanedOut);
    if (activeSquad.length <= 16) return { ok: false, error: '登録人数が16名以下になるため売却できません。' };
    if (p.mainPosition === 'GK' && activeSquad.filter((x) => x.mainPosition === 'GK').length <= 1) {
      return { ok: false, error: '最後のGKは売却できません（先にGKを獲得・昇格してください）。' };
    }

    const fee = Math.max(0.4, Math.round(estimateValueEurM(p) * 0.85 * 10) / 10);
    const nextPlayers = { ...g.players };
    delete nextPlayers[p.id];
    const club = g.clubs[g.playerClubId];
    const { lineupIds, benchIds } = syncTacticsAfterDeparture(club, p.id, nextPlayers);

    const nextClub = {
      ...club,
      budgetEurM: Math.round((club.budgetEurM + fee) * 10) / 10,
      tactics: { ...club.tactics, lineupIds, benchIds },
      mentoringPairs: sanitizeMentoringPairs(club, nextPlayers),
    };
    const nextGame: GameState = {
      ...g,
      clubs: { ...g.clubs, [club.id]: nextClub },
      players: nextPlayers,
      incomingOffers: g.incomingOffers.filter((o) => o.playerId !== p.id),
      news: [
        {
          id: nextId('news'),
          season: g.season,
          round: Math.min(22, g.round),
          category: 'transfer' as const,
          title: `移籍放出：${p.name}（+${formatMoney(fee)}）`,
          detail: `移籍市場へ売却し、${formatMoney(fee)} の強化資金を得ました。`,
        },
        ...g.news,
      ].slice(0, 80),
    };
    persistGame(nextGame);
    set({ game: nextGame });
    return { ok: true };
  },

  upgradeFacility: (key) => {
    const g = get().game;
    if (!g) return { ok: false, error: 'ゲーム未開始' };
    const club = structuredClone(g.clubs[g.playerClubId]);
    const res = upgradeClubFacility(club, key);
    if (!res.ok) return { ok: false, error: res.error };

    const labels: Record<keyof ClubFacilities, string> = {
      trainingLv: '練習施設',
      youthLv: 'アカデミー施設',
      scoutLv: 'スカウト網',
      stadiumLv: 'スタジアム・商業施設',
    };
    const domDiv: DomesticDivision = club.division === 'INTL' ? 'D1' : club.division;
    const nextMarket =
      key === 'scoutLv'
        ? mergeMarketWithWatchlist(
            g.transferMarket,
            generateTransferMarket(club.facilities.scoutLv, domDiv),
          )
        : g.transferMarket;
    const nextFreeScouts =
      key === 'scoutLv'
        ? (g.freeScoutsLeft ?? Math.max(1, club.facilities.scoutLv - 1)) + 1
        : g.freeScoutsLeft;

    const nextGame: GameState = {
      ...g,
      clubs: { ...g.clubs, [club.id]: club },
      transferMarket: nextMarket,
      freeScoutsLeft: nextFreeScouts,
      news: [
        {
          id: nextId('news'),
          season: g.season,
          round: Math.min(22, g.round),
          category: 'season' as const,
          title: `施設強化完了：${labels[key]} Lv.${club.facilities[key]}`,
          detail: `${formatMoney(res.cost)} を投資しました。育成・発掘・経営の基盤が強化されました！`,
        },
        ...g.news,
      ].slice(0, 80),
    };
    persistGame(nextGame);
    set({ game: nextGame });
    return { ok: true };
  },

  // ---------- 試合・オート進行 ----------
  setAutoRotateOnSim: (enabled) => {
    const g = get().game;
    if (!g) return;
    const nextGame = { ...g, autoRotateOnSim: enabled };
    persistGame(nextGame);
    set({ game: nextGame });
  },

  runAutoSim: (rounds) => {
    const g = get().game;
    if (!g || (g.round > 22 && !g.pendingEvent)) return;
    const nextGame = autoSimulateRounds(g, rounds);
    saveActiveTabStorage('home');
    saveActiveMatchStorage(null);
    persistGame(nextGame);
    set({
      game: nextGame,
      activeTab: 'home',
      activeMatch: null,
      savedSummary: extractSummaryFromGame(nextGame),
    });
  },

  clearAutoDigest: () => {
    const g = get().game;
    if (!g) return;
    const nextGame = { ...g, lastAutoDigest: null };
    persistGame(nextGame);
    set({ game: nextGame });
  },

  finishRoundWithMatch: (completedMatch) => {
    const g = get().game;
    if (!g) return;
    const nextGame = commitRoundResults(g, completedMatch);
    saveActiveTabStorage('home');
    saveActiveMatchStorage(null);
    persistGame(nextGame);
    set({
      game: nextGame,
      activeTab: 'home',
      activeMatch: null,
      savedSummary: extractSummaryFromGame(nextGame),
    });
  },

  proceedToNextSeason: (promotedYouthIds) => {
    const g = get().game;
    if (!g) return;
    const nextGame = startNextSeason(g, promotedYouthIds);
    saveActiveTabStorage('home');
    saveActiveMatchStorage(null);
    persistGame(nextGame);
    set({
      game: nextGame,
      activeTab: 'home',
      activeMatch: null,
      savedSummary: extractSummaryFromGame(nextGame),
    });
  },
}));
