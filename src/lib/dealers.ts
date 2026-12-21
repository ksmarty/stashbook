export type Dealer = {
  name: string;
  city: string;
  address: string;
};

export type DealerList = {
  meta: {
    schemaVersion: number;
    source: string;
    sourceName: string;
    fetchedAt: string;
    storeCount: number;
    chainCount: number;
    cityCount: number;
  };
  stores: Dealer[];
};

export type DealerSuggestion = {
  value: string;
  name: string;
  city: string;
  address: string;
};

export type DealerIndexEntry = DealerSuggestion & {
  nameKey: string;
  cityKey: string;
  searchKey: string;
};

export const OCS_ONLINE: DealerSuggestion = {
  value: 'OCS.ca',
  name: 'OCS.ca',
  city: 'Online',
  address: 'ocs.ca',
};

let dealersPromise: Promise<DealerList> | null = null;

/** Loads the OCS Authorized Cannabis Store snapshot once per page session. */
export function loadDealers(): Promise<DealerList> {
  if (!dealersPromise) {
    dealersPromise = fetch(`${import.meta.env.BASE_URL}dealers.json`)
      .then(async (response) => {
        if (!response.ok) throw new Error(`Dealer request failed (HTTP ${response.status}).`);
        const payload: unknown = await response.json();
        if (
          !payload ||
          typeof payload !== 'object' ||
          !Array.isArray((payload as DealerList).stores)
        ) {
          throw new Error('Dealer file is malformed.');
        }
        return payload as DealerList;
      })
      .catch((error: unknown) => {
        dealersPromise = null;
        throw error;
      });
  }
  return dealersPromise;
}

export function foldDealerText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Builds suggestion values that stay human-readable: a standalone shop keeps
 * its name, a chain adds its city, and two shops sharing name and city add the
 * street address. That keeps every suggestion value unique and under the
 * 120-character field limit.
 */
export function buildDealerIndex(stores: Dealer[], extra: DealerSuggestion[] = [OCS_ONLINE]): DealerIndexEntry[] {
  const nameCounts = new Map<string, number>();
  const placeCounts = new Map<string, number>();
  for (const store of stores) {
    const name = store.name.trim();
    const city = store.city.trim();
    if (!name || !city) continue;
    nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
    const place = `${name}\u0000${city}`;
    placeCounts.set(place, (placeCounts.get(place) ?? 0) + 1);
  }

  const seen = new Set<string>();
  const entries: DealerIndexEntry[] = [];
  for (const suggestion of extra) {
    if (seen.has(suggestion.value)) continue;
    seen.add(suggestion.value);
    entries.push(indexEntry(suggestion));
  }

  for (const store of stores) {
    const name = store.name.trim();
    const city = store.city.trim();
    const address = store.address.trim();
    if (!name || !city) continue;

    let value = name;
    if ((nameCounts.get(name) ?? 0) > 1) {
      value = `${name} — ${city}`;
      if ((placeCounts.get(`${name}\u0000${city}`) ?? 0) > 1 && address) {
        value = `${name} — ${city} (${address})`;
      }
    }
    if (seen.has(value)) continue;
    seen.add(value);
    entries.push(indexEntry({ value, name, city, address }));
  }

  return entries;
}

function indexEntry(suggestion: DealerSuggestion): DealerIndexEntry {
  return {
    ...suggestion,
    nameKey: foldDealerText(suggestion.name),
    cityKey: foldDealerText(suggestion.city),
    searchKey: foldDealerText(`${suggestion.name} ${suggestion.city} ${suggestion.address}`),
  };
}

function scoreDealer(entry: DealerIndexEntry, tokens: string[], queryKey: string): number {
  for (const token of tokens) {
    if (!entry.searchKey.includes(token)) return -1;
  }

  let score = 0;
  if (entry.nameKey === queryKey) score += 120;
  else if (entry.nameKey.startsWith(queryKey)) score += 85;
  else if (entry.nameKey.includes(queryKey)) score += 48;

  for (const token of tokens) {
    if (entry.nameKey === token) score += 30;
    else if (entry.nameKey.startsWith(token)) score += 26;
    else if (` ${entry.nameKey}`.includes(` ${token}`)) score += 22;
    else if (entry.nameKey.includes(token)) score += 15;
    else score += 4;

    if (entry.cityKey === token) score += 12;
    else if (entry.cityKey.startsWith(token)) score += 10;
    else if (` ${entry.cityKey}`.includes(` ${token}`)) score += 8;
    else score += 2;
  }
  return score;
}

export function searchDealers(
  index: DealerIndexEntry[],
  query: string,
  limit = 8,
): DealerIndexEntry[] {
  const queryKey = foldDealerText(query);
  if (!queryKey) return index.slice(0, limit);
  const tokens = queryKey.split(' ').filter(Boolean);

  return index
    .map((entry, order) => ({ entry, order, score: scoreDealer(entry, tokens, queryKey) }))
    .filter((item) => item.score >= 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.entry.name.localeCompare(b.entry.name, 'en-CA') ||
        a.entry.city.localeCompare(b.entry.city, 'en-CA') ||
        a.order - b.order,
    )
    .slice(0, limit)
    .map((item) => item.entry);
}
