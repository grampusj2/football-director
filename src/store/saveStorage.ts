// ブラウザ永続化ユーティリティ（localStorage + IndexedDB二重保存 + 進行中試合・タブ復元）
import { getPendingEventLabel } from '../engine/competitions';
import type { GameState, LiveMatchState } from '../engine/types';

export const STORAGE_KEY = 'football_director_save_v1';
const TAB_KEY = 'football_director_active_tab_v1';
const MATCH_KEY = 'football_director_active_match_v1';
const EXPLICIT_TITLE_KEY = 'football_director_on_title';

const IDB_NAME = 'football_director_idb';
const IDB_STORE = 'saves';
const IDB_KEY = 'primary';

export interface SavedCareerSummary {
  clubName: string;
  division: string;
  season: number;
  round: number;
  pendingLabel?: string;
}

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

export async function saveToIndexedDb(json: string): Promise<void> {
  const db = await openIdb();
  if (!db) return;
  return new Promise((resolve) => {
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
}

export async function loadFromIndexedDb(): Promise<string | null> {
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
    // ハイライト演出用の一時クリップは再読み込み時に不要なため除いて軽量保存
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
  return {
    clubName: club.name,
    division: club.division,
    season: g.season || 1,
    round: g.round || 1,
    pendingLabel: g.pendingEvent ? getPendingEventLabel(g.pendingEvent) : undefined,
  };
}

export function readSavedSummarySync(): SavedCareerSummary | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GameState;
    return extractSummaryFromGame(parsed);
  } catch {
    return null;
  }
}
