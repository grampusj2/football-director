// ブラウザ永続化ユーティリティ（IndexedDBメイン保存 + 直列書き込みキュー + localStorage軽量サマリー）
import { getPendingEventLabel } from '../engine/competitions';
import { LEAGUE_CONFIGS } from '../engine/constants';
import type { GameState, LeagueId, LiveMatchState } from '../engine/types';

export const STORAGE_KEY = 'football_director_save_v1'; // レガシー移行元
const SUMMARY_KEY = 'football_director_summary_v4';
const TAB_KEY = 'football_director_active_tab_v1';
const MATCH_KEY = 'football_director_active_match_v1';
const EXPLICIT_TITLE_KEY = 'football_director_on_title';

const IDB_NAME = 'football_director_idb';
const IDB_STORE = 'saves';
const IDB_KEY = 'primary';

export interface SavedCareerSummary {
  clubName: string;
  leagueId?: LeagueId;
  division: string;
  season: number;
  round: number;
  pendingLabel?: string;
}

let writeQueue: Promise<void> = Promise.resolve();

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function writeIdbOnce(json: string): Promise<void> {
  return openIdb().then((db) => {
    if (!db) return;
    return new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(json, IDB_KEY);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        try {
          db.close();
        } catch {
          // ignore
        }
        resolve();
      }
    });
  });
}

/** 連打時の競合を防ぐ直列キュー付きIndexedDB保存 */
export function saveToIndexedDb(json: string): Promise<void> {
  writeQueue = writeQueue.then(() => writeIdbOnce(json)).catch(() => {});
  return writeQueue;
}

export async function loadFromIndexedDb(): Promise<string | null> {
  await writeQueue;
  const db = await openIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => {
        db.close();
        resolve(typeof req.result === 'string' ? req.result : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      try {
        db.close();
      } catch {
        // ignore
      }
      resolve(null);
    }
  });
}

export function clearLegacyLocalSave(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function setExplicitTitleFlag(onTitle: boolean): void {
  try {
    if (onTitle) sessionStorage.setItem(EXPLICIT_TITLE_KEY, '1');
    else sessionStorage.removeItem(EXPLICIT_TITLE_KEY);
  } catch {
    // ignore
  }
}

export function isExplicitTitleFlag(): boolean {
  try {
    return sessionStorage.getItem(EXPLICIT_TITLE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveActiveTabStorage(tab: string): void {
  try {
    localStorage.setItem(TAB_KEY, tab);
  } catch {
    // ignore
  }
}

export function loadActiveTabStorage(): string | null {
  try {
    return localStorage.getItem(TAB_KEY);
  } catch {
    return null;
  }
}

export function saveActiveMatchStorage(match: LiveMatchState | null): void {
  try {
    if (!match) {
      localStorage.removeItem(MATCH_KEY);
      return;
    }
    const snapshot: LiveMatchState = {
      ...match,
      activeHighlight: null,
      lastBanner: null,
    };
    localStorage.setItem(MATCH_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore
  }
}

export function loadActiveMatchStorage(): LiveMatchState | null {
  try {
    const raw = localStorage.getItem(MATCH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LiveMatchState;
    if (!parsed || !parsed.fixtureId || !Array.isArray(parsed.hXI) || !Array.isArray(parsed.aXI)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function extractSummaryFromGame(g: GameState | null | undefined): SavedCareerSummary | null {
  if (!g || !g.clubs || !g.playerClubId) return null;
  const club = g.clubs[g.playerClubId];
  if (!club) return null;
  const lgId = g.activeLeagueId ?? club.leagueId ?? 'ENG';
  const cupName = LEAGUE_CONFIGS[lgId]?.cupName;
  return {
    clubName: club.name,
    leagueId: lgId,
    division: club.division,
    season: g.season || 1,
    round: g.round || 1,
    pendingLabel: g.pendingEvent ? getPendingEventLabel(g.pendingEvent, cupName) : undefined,
  };
}

export function saveSummaryStorage(summary: SavedCareerSummary | null): void {
  try {
    if (!summary) {
      localStorage.removeItem(SUMMARY_KEY);
      return;
    }
    localStorage.setItem(SUMMARY_KEY, JSON.stringify(summary));
  } catch {
    // ignore
  }
}

export function readSavedSummarySync(): SavedCareerSummary | null {
  try {
    const v4 = localStorage.getItem(SUMMARY_KEY);
    if (v4) return JSON.parse(v4) as SavedCareerSummary;
    const legacy = localStorage.getItem(STORAGE_KEY);
    if (!legacy) return null;
    const parsed = JSON.parse(legacy) as GameState;
    return extractSummaryFromGame(parsed);
  } catch {
    return null;
  }
}
