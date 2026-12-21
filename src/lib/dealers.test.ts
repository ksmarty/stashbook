import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Dealer, DealerList } from './dealers';
import {
  OCS_ONLINE,
  buildDealerIndex,
  foldDealerText,
  matchDealerValue,
  searchDealers,
} from './dealers';

const store = (name: string, city: string, address = ''): Dealer => ({ name, city, address });

describe('foldDealerText', () => {
  it('ignores case, accents, apostrophes and punctuation', () => {
    expect(foldDealerText("  Alex’s Joint — St. Catharines! ")).toBe('alexs joint st catharines');
    expect(foldDealerText('Café Étoile')).toBe('cafe etoile');
  });
});

describe('buildDealerIndex', () => {
  it('keeps unique shop names bare and qualifies chains with their city', () => {
    const entries = buildDealerIndex([
      store('1922', 'Toronto', '120 Sherbourne Street'),
      store('Tokyo Smoke', 'Aurora', '14800 Yonge St'),
      store('Tokyo Smoke', 'Brampton', '11795 Bramble Rd'),
    ]);
    const values = entries.map((entry) => entry.value);
    expect(values).toContain('1922');
    expect(values).toContain('Tokyo Smoke — Aurora');
    expect(values).toContain('Tokyo Smoke — Brampton');
  });

  it('adds the street when two shops share a name and city', () => {
    const entries = buildDealerIndex([
      store('The Hunny Pot', 'Toronto', '100 King St W'),
      store('The Hunny Pot', 'Toronto', '200 Queen St W'),
    ]);
    expect(entries.map((entry) => entry.value)).toEqual([
      OCS_ONLINE.value,
      'The Hunny Pot — Toronto (100 King St W)',
      'The Hunny Pot — Toronto (200 Queen St W)',
    ]);
  });

  it('includes the online OCS store and drops incomplete rows', () => {
    const entries = buildDealerIndex([
      store('', 'Toronto'),
      store('No City', ''),
      store('OCS.ca', 'Online', 'ocs.ca'),
    ]);
    expect(entries.map((entry) => entry.value)).toEqual(['OCS.ca']);
  });
});

describe('searchDealers', () => {
  const index = buildDealerIndex([
    store('Tokyo Smoke', 'Aurora', '14800 Yonge St'),
    store('Tokyo Smoke', 'Brampton', '11795 Bramble Rd'),
    store('Tokyo Smoke', 'Etobicoke', '164 Evans Ave'),
    store('Ganjika House', 'Brampton', '22 Main St N'),
    store('Café Étoile', 'Montréal', '1 Rue Principale'),
  ]);

  it('matches every typed token across name, city and address', () => {
    const results = searchDealers(index, 'tokyo bram');
    expect(results.map((entry) => entry.value)).toEqual(['Tokyo Smoke — Brampton']);
    expect(searchDealers(index, 'evans')).toEqual([
      expect.objectContaining({ value: 'Tokyo Smoke — Etobicoke' }),
    ]);
  });

  it('ranks prefix matches and tolerates punctuation or accents', () => {
    const results = searchDealers(index, 'cafe etoile');
    expect(results[0]?.value).toBe('Café Étoile');
    expect(searchDealers(index, 'brampton')[0]?.city).toBe('Brampton');
  });

  it('returns the start of the list for an empty query and respects the limit', () => {
    expect(searchDealers(index, '   ', 2)).toHaveLength(2);
    expect(searchDealers(index, 'tokyo', 2)).toHaveLength(2);
  });
});

describe('matchDealerValue', () => {
  const index = buildDealerIndex([
    store('1922', 'Toronto', '120 Sherbourne Street'),
    store('Tokyo Smoke', 'Aurora', '14800 Yonge St'),
    store('Tokyo Smoke', 'Brampton', '11795 Bramble Rd'),
  ]);

  it('matches a saved suggestion value back to its store', () => {
    const matched = matchDealerValue(index, 'Tokyo Smoke — Aurora');
    expect(matched?.city).toBe('Aurora');
    expect(matched?.address).toBe('14800 Yonge St');
  });

  it('matches a unique shop name but not an ambiguous chain or free text', () => {
    expect(matchDealerValue(index, '1922')?.city).toBe('Toronto');
    expect(matchDealerValue(index, 'Tokyo Smoke')).toBeNull();
    expect(matchDealerValue(index, 'My friend’s place')).toBeNull();
    expect(matchDealerValue(index, 'OCS.ca')?.value).toBe(OCS_ONLINE.value);
  });
});

describe('published OCS dealer snapshot', () => {
  const dealers = JSON.parse(
    readFileSync(resolve(process.cwd(), 'public/dealers.json'), 'utf8'),
  ) as DealerList;

  it('contains a large, well-formed, deduplicated store list', () => {
    expect(dealers.meta.storeCount).toBe(dealers.stores.length);
    expect(dealers.stores.length).toBeGreaterThan(1000);
    for (const entry of dealers.stores) {
      expect(entry.name.length).toBeGreaterThan(0);
      expect(entry.city.length).toBeGreaterThan(0);
      expect(typeof entry.address).toBe('string');
    }
    expect(new Set(dealers.stores.map((entry) => `${entry.name}|${entry.city}|${entry.address}`)).size).toBe(
      dealers.stores.length,
    );
  });

  it('produces a unique suggestion value for every store', () => {
    const index = buildDealerIndex(dealers.stores);
    expect(new Set(index.map((entry) => entry.value)).size).toBe(index.length);
    expect(searchDealers(index, 'tokyo smoke').length).toBeGreaterThan(0);
    expect(searchDealers(index, 'toronto').length).toBeGreaterThan(0);
  });
});
