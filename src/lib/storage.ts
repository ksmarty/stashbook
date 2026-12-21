import type { ConsumptionEntry, ExportPayload, Result, StashState } from '../types';

export const ENTRIES_KEY = 'stashbook.entries.v2';
export const LEGACY_ENTRIES_KEY = 'stashbook.entries.v1';
export const SAVED_KEY = 'stashbook.saved.v1';
export const MAX_COMMENT_LENGTH = 2000;
export const MAX_PURCHASED_FROM_LENGTH = 120;
export const MAX_DOSAGE_LENGTH = 60;

export const EMPTY_STATE: StashState = { entries: [], saved: [] };

function hasLocalStorage(): boolean {
  try {
    const probe = '__stashbook_probe__';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

export function clampRating(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  const clamped = Math.min(5, Math.max(0, n));
  return Math.round(clamped * 2) / 2;
}

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (y === undefined || m === undefined || d === undefined) return false;
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

export function sanitizeEntry(raw: unknown, legacyRatingZeroAsUnrated = false): ConsumptionEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = asString(r.id).trim();
  const productId = asString(r.productId).trim();
  const productTitle = asString(r.productTitle).trim();
  if (!id || !productId || !productTitle) return null;
  if (!isIsoDate(r.consumedOn)) return null;
  const now = new Date().toISOString();
  const rating = clampRating(r.rating);
  return {
    id,
    productId,
    productHandle: asString(r.productHandle),
    productTitle,
    productBrand: asString(r.productBrand),
    productType: asString(r.productType),
    productImage: asString(r.productImage),
    variantTitle: asString(r.variantTitle),
    // Version 1 used 0 for "unrated"; version 2 stores null for unrated and
    // treats 0 as a real zero-star rating.
    rating: legacyRatingZeroAsUnrated && rating === 0 ? null : rating,
    comment: asString(r.comment).slice(0, MAX_COMMENT_LENGTH),
    purchasedFrom: asString(r.purchasedFrom).trim().slice(0, MAX_PURCHASED_FROM_LENGTH),
    dosage: asString(r.dosage).trim().slice(0, MAX_DOSAGE_LENGTH),
    consumedOn: r.consumedOn,
    createdAt: asString(r.createdAt, now),
    updatedAt: asString(r.updatedAt, now),
  };
}

function parseEntries(raw: string | null, legacyRatingZeroAsUnrated = false): ConsumptionEntry[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const entries: ConsumptionEntry[] = [];
    for (const item of parsed) {
      const entry = sanitizeEntry(item, legacyRatingZeroAsUnrated);
      if (!entry || seen.has(entry.id)) continue;
      seen.add(entry.id);
      entries.push(entry);
    }
    return entries;
  } catch {
    return [];
  }
}

function parseSaved(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((v): v is string => typeof v === 'string' && v.length > 0))];
  } catch {
    return [];
  }
}

export function loadState(): StashState {
  if (typeof window === 'undefined') return EMPTY_STATE;
  try {
    const storedEntries = window.localStorage.getItem(ENTRIES_KEY);
    return {
      entries:
        storedEntries !== null
          ? parseEntries(storedEntries)
          : parseEntries(window.localStorage.getItem(LEGACY_ENTRIES_KEY), true),
      saved: parseSaved(window.localStorage.getItem(SAVED_KEY)),
    };
  } catch {
    return EMPTY_STATE;
  }
}

function persist(state: StashState): Result {
  if (!hasLocalStorage()) {
    return {
      ok: false,
      error: 'Browser storage is unavailable. Turn off private browsing or allow site data, then try again.',
    };
  }
  try {
    window.localStorage.setItem(ENTRIES_KEY, JSON.stringify(state.entries));
    window.localStorage.setItem(SAVED_KEY, JSON.stringify(state.saved));
    return { ok: true, value: undefined };
  } catch {
    return {
      ok: false,
      error: 'Could not save — this browser’s storage is full or blocked. Export your data and free up space.',
    };
  }
}

let state: StashState = loadState();
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function commit(next: StashState): Result {
  const result = persist(next);
  if (!result.ok) return result;
  state = next;
  emit();
  return { ok: true, value: undefined };
}

function onStorage(event: StorageEvent): void {
  if (
    event.key !== null &&
    event.key !== ENTRIES_KEY &&
    event.key !== LEGACY_ENTRIES_KEY &&
    event.key !== SAVED_KEY
  ) {
    return;
  }
  state = loadState();
  emit();
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener('storage', onStorage);
  };
}

export function getSnapshot(): StashState {
  return state;
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `e_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function addEntry(draft: Omit<ConsumptionEntry, 'id' | 'createdAt' | 'updatedAt'>): Result<ConsumptionEntry> {
  const now = new Date().toISOString();
  const entry: ConsumptionEntry = {
    ...draft,
    rating: clampRating(draft.rating),
    comment: draft.comment.slice(0, MAX_COMMENT_LENGTH),
    purchasedFrom: draft.purchasedFrom.trim().slice(0, MAX_PURCHASED_FROM_LENGTH),
    dosage: draft.dosage.trim().slice(0, MAX_DOSAGE_LENGTH),
    id: newId(),
    createdAt: now,
    updatedAt: now,
  };
  const result = commit({ ...state, entries: [entry, ...state.entries] });
  return result.ok ? { ok: true, value: entry } : result;
}

export function updateEntry(
  id: string,
  patch: Partial<Pick<ConsumptionEntry, 'rating' | 'comment' | 'consumedOn' | 'variantTitle' | 'purchasedFrom' | 'dosage'>>,
): Result<ConsumptionEntry> {
  const existing = state.entries.find((e) => e.id === id);
  if (!existing) return { ok: false, error: 'That entry no longer exists.' };
  const updated: ConsumptionEntry = {
    ...existing,
    ...patch,
    rating: patch.rating === undefined ? existing.rating : clampRating(patch.rating),
    comment: patch.comment === undefined ? existing.comment : patch.comment.slice(0, MAX_COMMENT_LENGTH),
    purchasedFrom:
      patch.purchasedFrom === undefined
        ? existing.purchasedFrom
        : patch.purchasedFrom.trim().slice(0, MAX_PURCHASED_FROM_LENGTH),
    dosage:
      patch.dosage === undefined ? existing.dosage : patch.dosage.trim().slice(0, MAX_DOSAGE_LENGTH),
    updatedAt: new Date().toISOString(),
  };
  const result = commit({
    ...state,
    entries: state.entries.map((e) => (e.id === id ? updated : e)),
  });
  return result.ok ? { ok: true, value: updated } : result;
}

export function deleteEntry(id: string): Result {
  if (!state.entries.some((e) => e.id === id)) return { ok: false, error: 'That entry no longer exists.' };
  return commit({ ...state, entries: state.entries.filter((e) => e.id !== id) });
}

export function toggleSaved(productId: string): Result<boolean> {
  const isSaved = state.saved.includes(productId);
  const saved = isSaved ? state.saved.filter((id) => id !== productId) : [...state.saved, productId];
  const result = commit({ ...state, saved });
  return result.ok ? { ok: true, value: !isSaved } : result;
}

export function clearAll(): Result {
  return commit({ ...EMPTY_STATE });
}

export function buildExport(): ExportPayload {
  return {
    app: 'stashbook',
    version: 2,
    exportedAt: new Date().toISOString(),
    entries: state.entries,
    saved: state.saved,
  };
}

export function parseImport(raw: string): Result<{ entries: ConsumptionEntry[]; saved: string[] }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'That file is not valid JSON.' };
  }
  if (!parsed || typeof parsed !== 'object') return { ok: false, error: 'That file is not a Stashbook export.' };
  const p = parsed as Record<string, unknown>;
  if (p.app !== 'stashbook' || !Array.isArray(p.entries)) {
    return { ok: false, error: 'That file is not a Stashbook export.' };
  }
  if (p.version !== undefined && p.version !== 1 && p.version !== 2) {
    return { ok: false, error: 'That file is not a Stashbook export.' };
  }
  // Exports without a version came from version 1, where 0 meant unrated.
  const legacyRatingZeroAsUnrated = p.version !== 2;
  const entries: ConsumptionEntry[] = [];
  for (const item of p.entries) {
    const entry = sanitizeEntry(item, legacyRatingZeroAsUnrated);
    if (!entry) return { ok: false, error: 'The export contains an entry that could not be read. Nothing was imported.' };
    entries.push(entry);
  }
  const saved = Array.isArray(p.saved)
    ? p.saved.filter((v): v is string => typeof v === 'string' && v.length > 0)
    : [];
  return { ok: true, value: { entries, saved: [...new Set(saved)] } };
}

/** Merges an import into the current store. Newer entries win on matching ids. */
export function importData(entries: ConsumptionEntry[], saved: string[]): Result<{ added: number; updated: number }> {
  const byId = new Map(state.entries.map((e) => [e.id, e]));
  let added = 0;
  let updated = 0;
  for (const incoming of entries) {
    const existing = byId.get(incoming.id);
    if (!existing) {
      byId.set(incoming.id, incoming);
      added += 1;
    } else if (incoming.updatedAt > existing.updatedAt) {
      byId.set(incoming.id, incoming);
      updated += 1;
    }
  }
  const mergedSaved = [...new Set([...state.saved, ...saved])];
  const result = commit({ entries: [...byId.values()], saved: mergedSaved });
  return result.ok ? { ok: true, value: { added, updated } } : result;
}
