// ブラウザ永続化ユーティリティ（最大2スロット IndexedDBメイン保存 + 直列書き込みキュー + localStorage軽量サマリー）
import { getPendingEventLabel } from '../engine/competitions';
import { LEAGUE_CONFIGS } from '../engine/constants';
import type { GameState, LeagueId, LiveMatchState } from '../engine/types';

export type SaveSlotId = 1 | 2;
export const SAVE_SLOTS: SaveSlotId[] = [1, 2];

export const STORAGE_KEY = 'football_director_save_v1'; // レガシー移行元
const LEGACY_SUMMARY_KEY = 'football_director_summary_v4';
const SLOTS_SUMMARY_KEY = 'football_director_slots_v5';
const ACTIVE_SLOT_KEY = 'football_director_active_slot_v5';
const TAB_KEY = 'football_director_active_tab_v1';
const MATCH_KEY = 'football_director_active_match_v1';
const EXPLICIT_TITLE_KEY = 'football_director_on_title';

const IDB_NAME = 'football_director_idb';
const IDB_STORE = 'saves';
const LEGACY_IDB_KEY = 'primary';

function idbKeyForSlot(slot: SaveSlotId): string {
  return `slot_${slot}`;
}

export interface SavedCareerSummary {
  clubName: string;
  leagueId?: LeagueId;
  division: string;
  season: number;
  round: number;
  pendingLabel?: string;
  updatedAt?: number;
}

export type SlotSummaries = Record<SaveSlotId, SavedCareerSummary | null>;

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

function writeIdbOnce(key: string, json: string): Promise<void> {
  return openIdb().then((db) => {
    if (!db) return;
    return new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(json, key);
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

function deleteIdbKeysOnce(keys: string[]): Promise<void> {
  return openIdb().then((db) => {
    if (!db) return;
    return new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const store = tx.objectStore(IDB_STORE);
        for (const k of keys) store.delete(k);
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

function readIdbKeyOnce(key: string): Promise<string | null> {
  return openIdb().then((db) => {
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(key);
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
  });
}

/** 連打時の競合を防ぐ直列キュー付きIndexedDB保存（スロット指定） */
export function saveToIndexedDb(json: string, slot: SaveSlotId = 1): Promise<void> {
  const key = idbKeyForSlot(slot);
  writeQueue = writeQueue.then(() => writeIdbOnce(key, json)).catch(() => {});
  return writeQueue;
}

/** IndexedDBから指定スロットを読み込み（スロット1は旧primaryキーへフォールバック） */
export async function loadFromIndexedDb(slot: SaveSlotId = 1): Promise<string | null> {
  await writeQueue;
  const direct = await readIdbKeyOnce(idbKeyForSlot(slot));
  if (direct) return direct;
  if (slot === 1) {
    return readIdbKeyOnce(LEGACY_IDB_KEY);
  }
  return null;
}

/** 指定スロットをIndexedDBから削除（スロット1は旧primaryキーも同時削除） */
export function deleteFromIndexedDb(slot: SaveSlotId): Promise<void> {
  const keys = slot === 1 ? [idbKeyForSlot(1), LEGACY_IDB_KEY] : [idbKeyForSlot(slot)];
  writeQueue = writeQueue.then(() => deleteIdbKeysOnce(keys)).catch(() => {});
  return writeQueue;
}

export function clearLegacyLocalSave(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(LEGACY_SUMMARY_KEY);
  } catch {
    // ignore
  }
}

export function saveActiveSlotStorage(slot: SaveSlotId): void {
  try {
    localStorage.setItem(ACTIVE_SLOT_KEY, String(slot));
  } catch {
    // ignore
  }
}

export function loadActiveSlotStorage(): SaveSlotId {
  try {
    const raw = localStorage.getItem(ACTIVE_SLOT_KEY);
    return raw === '2' ? 2 : 1;
  } catch {
    return 1;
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
    updatedAt: Date.now(),
  };
}

export function readSlotSummariesSync(): SlotSummaries {
  const empty: SlotSummaries = { 1: null, 2: null };
  try {
    const raw = localStorage.getItem(SLOTS_SUMMARY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Record<'1' | '2', SavedCareerSummary | null>>;
      return {
        1: parsed['1'] ?? null,
        2: parsed['2'] ?? null,
      };
    }
    const v4 = localStorage.getItem(LEGACY_SUMMARY_KEY);
    if (v4) {
      return { 1: JSON.parse(v4) as SavedCareerSummary, 2: null };
    }
    const legacy = localStorage.getItem(STORAGE_KEY);
    if (legacy) {
      const parsed = JSON.parse(legacy) as GameState;
      return { 1: extractSummaryFromGame(parsed), 2: null };
    }
  } catch {
    // ignore
  }
  return empty;
}

export function saveSlotSummariesStorage(summaries: SlotSummaries): void {
  try {
    localStorage.setItem(SLOTS_SUMMARY_KEY, JSON.stringify(summaries));
  } catch {
    // ignore
  }
}

export function saveSlotSummaryStorage(slot: SaveSlotId, summary: SavedCareerSummary | null): SlotSummaries {
  const cur = readSlotSummariesSync();
  const next: SlotSummaries = { ...cur, [slot]: summary };
  saveSlotSummariesStorage(next);
  return next;
}
