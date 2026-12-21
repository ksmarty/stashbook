import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConsumptionEntry } from '../types';

type StorageModule = typeof import('./storage');

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => {
      data.delete(key);
    },
    setItem: (key, value) => {
      data.set(key, String(value));
    },
  };
}

async function freshStore(storage: Storage = memoryStorage()): Promise<StorageModule> {
  vi.resetModules();
  const fakeWindow = {
    localStorage: storage,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  (globalThis as unknown as { window: unknown }).window = fakeWindow;
  return import('./storage');
}

const draft = {
  productId: 'p1',
  productHandle: 'sour-diesel',
  productTitle: 'Sour Diesel',
  productBrand: 'Spinach',
  productType: 'Flower',
  productImage: 'https://cdn.shopify.com/a.jpg',
  variantTitle: '3.5g',
  rating: 4.5,
  comment: 'Gassy.',
  purchasedFrom: ' OCS ',
  dosage: ' 10 mg ',
  consumedOn: '2026-03-10',
};

let storage: StorageModule;

beforeEach(async () => {
  storage = await freshStore();
});

describe('validation helpers', () => {
  it('clamps ratings to half-star steps between 0 and 5', () => {
    expect(storage.clampRating(4.3)).toBe(4.5);
    expect(storage.clampRating(4.2)).toBe(4);
    expect(storage.clampRating(9)).toBe(5);
    expect(storage.clampRating(-2)).toBe(0);
    expect(storage.clampRating('3.5')).toBe(3.5);
    expect(storage.clampRating('nope')).toBeNull();
    expect(storage.clampRating(null)).toBeNull();
    expect(storage.clampRating(undefined)).toBeNull();
    expect(storage.clampRating('')).toBeNull();
  });

  it('validates real ISO calendar dates only', () => {
    expect(storage.isIsoDate('2026-02-28')).toBe(true);
    expect(storage.isIsoDate('2024-02-29')).toBe(true);
    expect(storage.isIsoDate('2025-02-29')).toBe(false);
    expect(storage.isIsoDate('2026-13-01')).toBe(false);
    expect(storage.isIsoDate('2026-3-1')).toBe(false);
    expect(storage.isIsoDate(20260310)).toBe(false);
  });

  it('sanitizes entries and rejects unusable records', () => {
    const clean = storage.sanitizeEntry({
      id: ' e1 ',
      productId: 'p1',
      productTitle: 'Sour Diesel',
      rating: 4.3,
      comment: 'x'.repeat(storage.MAX_COMMENT_LENGTH + 50),
      consumedOn: '2026-03-10',
    });
    expect(clean).not.toBeNull();
    expect(clean?.id).toBe('e1');
    expect(clean?.rating).toBe(4.5);
    expect(clean?.comment).toHaveLength(storage.MAX_COMMENT_LENGTH);
    expect(clean?.productBrand).toBe('');
    expect(clean?.purchasedFrom).toBe('');
    expect(clean?.dosage).toBe('');
    expect(storage.sanitizeEntry({ id: 'e1', productId: 'p1', productTitle: 'X', consumedOn: 'bad' })).toBeNull();
    expect(storage.sanitizeEntry({ id: '', productId: 'p1', productTitle: 'X', consumedOn: '2026-03-10' })).toBeNull();
    expect(storage.sanitizeEntry(null)).toBeNull();
  });
});

describe('entry and saved mutations', () => {
  it('adds an entry, persists it, and emits a change', () => {
    const listener = vi.fn();
    const unsubscribe = storage.subscribe(listener);
    const outcome = storage.addEntry(draft);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.value.rating).toBe(4.5);
    expect(outcome.value.purchasedFrom).toBe('OCS');
    expect(outcome.value.dosage).toBe('10 mg');
    expect(outcome.value.id).toBeTruthy();
    expect(storage.getSnapshot().entries).toHaveLength(1);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(storage.ENTRIES_KEY)).toContain('Sour Diesel');
    unsubscribe();
  });

  it('updates an entry and rejects unknown ids', () => {
    const added = storage.addEntry(draft);
    if (!added.ok) throw new Error('add failed');
    const updated = storage.updateEntry(added.value.id, {
      rating: 3.2,
      comment: 'Less punchy today.',
      purchasedFrom: ' Local shop ',
      dosage: ' 2 puffs ',
    });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.value.rating).toBe(3);
    expect(updated.value.comment).toBe('Less punchy today.');
    expect(updated.value.purchasedFrom).toBe('Local shop');
    expect(updated.value.dosage).toBe('2 puffs');
    expect(updated.value.updatedAt >= added.value.updatedAt).toBe(true);
    expect(storage.updateEntry('missing', { rating: 5 }).ok).toBe(false);
  });

  it('deletes an entry and reports missing ids', () => {
    const added = storage.addEntry(draft);
    if (!added.ok) throw new Error('add failed');
    expect(storage.deleteEntry(added.value.id).ok).toBe(true);
    expect(storage.getSnapshot().entries).toHaveLength(0);
    expect(storage.deleteEntry(added.value.id).ok).toBe(false);
  });

  it('toggles saved products on and off without duplicates', () => {
    expect(storage.toggleSaved('p1')).toEqual({ ok: true, value: true });
    expect(storage.toggleSaved('p1')).toEqual({ ok: true, value: false });
    expect(storage.getSnapshot().saved).toEqual([]);
    storage.toggleSaved('p2');
    storage.toggleSaved('p3');
    expect(storage.getSnapshot().saved).toEqual(['p2', 'p3']);
  });

  it('clears all data', () => {
    storage.addEntry(draft);
    storage.toggleSaved('p1');
    expect(storage.clearAll().ok).toBe(true);
    expect(storage.getSnapshot()).toEqual({ entries: [], saved: [] });
  });

  it('leaves state untouched and reports an error when storage throws', () => {
    const failing = memoryStorage();
    const baseSetItem = failing.setItem.bind(failing);
    failing.setItem = (key, value) => {
      if (key === 'stashbook.entries.v2') throw new Error('QuotaExceededError');
      baseSetItem(key, value);
    };
    return freshStore(failing).then((mod) => {
      const outcome = mod.addEntry(draft);
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) expect(outcome.error).toMatch(/storage is full or blocked/i);
      expect(mod.getSnapshot().entries).toEqual([]);
    });
  });
});

describe('export and import', () => {
  it('round-trips entries and saved ids through JSON', () => {
    const added = storage.addEntry(draft);
    if (!added.ok) throw new Error('add failed');
    storage.toggleSaved('p9');
    const payload = storage.buildExport();
    expect(payload.app).toBe('stashbook');
    expect(payload.version).toBe(2);
    const parsed = storage.parseImport(JSON.stringify(payload));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.entries).toHaveLength(1);
    expect(parsed.value.entries[0]?.productTitle).toBe('Sour Diesel');
    expect(parsed.value.saved).toEqual(['p9']);
  });

  it('migrates v1 entries so old zero ratings become unrated, while new zero stars persist', async () => {
    const legacy = memoryStorage();
    legacy.setItem(
      'stashbook.entries.v1',
      JSON.stringify([{ ...draft, id: 'old-1', rating: 0 }]),
    );
    const migrated = await freshStore(legacy);
    expect(migrated.getSnapshot().entries[0]?.rating).toBeNull();

    const updated = migrated.updateEntry('old-1', { rating: 0 });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.value.rating).toBe(0);
    expect(legacy.getItem('stashbook.entries.v2')).toContain('"rating":0');

    const reloaded = await freshStore(legacy);
    expect(reloaded.getSnapshot().entries[0]?.rating).toBe(0);
  });

  it('reads version 1 exports with zero as unrated and version 2 zero as zero stars', () => {
    const raw = { ...draft, id: 'old-1', rating: 0, consumedOn: '2026-03-10' };
    const v1 = storage.parseImport(JSON.stringify({ app: 'stashbook', version: 1, entries: [raw] }));
    expect(v1.ok).toBe(true);
    if (!v1.ok) return;
    expect(v1.value.entries[0]?.rating).toBeNull();

    const v2 = storage.parseImport(
      JSON.stringify({ app: 'stashbook', version: 2, entries: [{ ...raw, rating: 0 }] }),
    );
    expect(v2.ok).toBe(true);
    if (!v2.ok) return;
    expect(v2.value.entries[0]?.rating).toBe(0);
  });

  it('rejects malformed or non-Stashbook files', () => {
    expect(storage.parseImport('{')).toEqual({ ok: false, error: 'That file is not valid JSON.' });
    expect(storage.parseImport('[]').ok).toBe(false);
    expect(storage.parseImport(JSON.stringify({ app: 'other', entries: [] })).ok).toBe(false);
    const badEntry = storage.parseImport(
      JSON.stringify({ app: 'stashbook', entries: [{ id: 'x', productId: 'p', productTitle: 'T', consumedOn: 'nope' }] }),
    );
    expect(badEntry.ok).toBe(false);
    if (!badEntry.ok) expect(badEntry.error).toMatch(/Nothing was imported/);
  });

  it('merges imports, adds new entries, and keeps the newer version of duplicates', () => {
    const existing = storage.addEntry(draft);
    if (!existing.ok) throw new Error('add failed');
    const newer: ConsumptionEntry = {
      ...existing.value,
      id: existing.value.id,
      rating: 2,
      updatedAt: '2099-01-01T00:00:00.000Z',
    };
    const older: ConsumptionEntry = {
      ...existing.value,
      id: existing.value.id,
      rating: 5,
      updatedAt: '2000-01-01T00:00:00.000Z',
    };
    const incoming: ConsumptionEntry = {
      ...existing.value,
      id: 'imported-1',
      productId: 'p2',
      productTitle: 'Imported Product',
    };
    const result = storage.importData([newer, older, incoming], ['p7']);
    expect(result).toEqual({ ok: true, value: { added: 1, updated: 1 } });
    const entries = storage.getSnapshot().entries;
    expect(entries).toHaveLength(2);
    expect(entries.find((e) => e.id === existing.value.id)?.rating).toBe(2);
    expect(entries.find((e) => e.id === 'imported-1')?.productTitle).toBe('Imported Product');
    expect(storage.getSnapshot().saved).toEqual(['p7']);
  });
});
