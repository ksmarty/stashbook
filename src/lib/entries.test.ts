import { describe, expect, it } from 'vitest';
import type { ConsumptionEntry } from '../types';
import {
  entryImage,
  filterEntries,
  formatEntryDate,
  formatLongDate,
  formatRating,
  journalStats,
  todayIso,
} from './entries';

function entry(overrides: Partial<ConsumptionEntry> = {}): ConsumptionEntry {
  return {
    id: 'e1',
    productId: 'p1',
    productHandle: 'sour-diesel',
    productTitle: 'Sour Diesel',
    productBrand: 'Spinach',
    productType: 'Flower',
    productImage: 'https://cdn.shopify.com/a.jpg',
    variantTitle: '3.5g',
    rating: 4.5,
    comment: 'Gassy and bright.',
    purchasedFrom: 'OCS',
    dosage: '0.3 g',
    consumedOn: '2026-03-10',
    createdAt: '2026-03-10T10:00:00.000Z',
    updatedAt: '2026-03-10T10:00:00.000Z',
    ...overrides,
  };
}

const baseQuery = { q: '', type: '', rating: 'all' as const, sort: 'newest' as const };

describe('filterEntries', () => {
  const entries = [
    entry(),
    entry({
      id: 'e2',
      productId: 'p2',
      productTitle: 'Live Resin 510 Cart',
      productBrand: 'BOXHOT',
      productType: 'Vapes',
      rating: 3,
      comment: 'Smooth but mellow.',
      consumedOn: '2026-03-12',
    }),
    entry({
      id: 'e3',
      productId: 'p3',
      productTitle: 'CBD Peach Gummies',
      productBrand: 'Vybes',
      productType: 'Edibles',
      rating: null,
      comment: '',
      consumedOn: '2026-03-08',
    }),
  ];

  it('searches title, brand, type, variant, and comments with AND tokens', () => {
    expect(filterEntries(entries, { ...baseQuery, q: 'gassy' }).map((e) => e.id)).toEqual(['e1']);
    expect(filterEntries(entries, { ...baseQuery, q: 'boxhot cart' }).map((e) => e.id)).toEqual(['e2']);
    expect(filterEntries(entries, { ...baseQuery, q: 'flower 3.5g' }).map((e) => e.id)).toEqual(['e1']);
    expect(filterEntries(entries, { ...baseQuery, q: 'peach' }).map((e) => e.id)).toEqual(['e3']);
    expect(filterEntries(entries, { ...baseQuery, q: 'gassy peach' })).toEqual([]);
  });

  it('tolerates typos in journal searches', () => {
    expect(filterEntries(entries, { ...baseQuery, q: 'gasssy' }).map((e) => e.id)).toEqual(['e1']);
    expect(filterEntries(entries, { ...baseQuery, q: 'boxhott' }).map((e) => e.id)).toEqual(['e2']);
    expect(filterEntries(entries, { ...baseQuery, q: 'peacch' }).map((e) => e.id)).toEqual(['e3']);
    expect(filterEntries(entries, { ...baseQuery, q: 'gasssy peacch' })).toEqual([]);
  });

  it('filters by product type', () => {
    expect(filterEntries(entries, { ...baseQuery, type: 'Vapes' }).map((e) => e.id)).toEqual(['e2']);
    expect(filterEntries(entries, { ...baseQuery, type: 'flower' }).map((e) => e.id)).toEqual(['e1']);
  });

  it('filters by rating thresholds and unrated', () => {
    expect(filterEntries(entries, { ...baseQuery, rating: '4.5' }).map((e) => e.id)).toEqual(['e1']);
    expect(filterEntries(entries, { ...baseQuery, rating: '4' }).map((e) => e.id)).toEqual(['e1']);
    expect(filterEntries(entries, { ...baseQuery, rating: '3' }).map((e) => e.id)).toEqual(['e2', 'e1']);
    expect(filterEntries(entries, { ...baseQuery, rating: 'unrated' }).map((e) => e.id)).toEqual(['e3']);
  });

  it('keeps zero stars distinct from unrated', () => {
    const withZero = [
      ...entries,
      entry({ id: 'e4', productId: 'p4', rating: 0, consumedOn: '2026-03-09' }),
    ];
    expect(filterEntries(withZero, { ...baseQuery, rating: '0' }).map((e) => e.id)).toEqual(['e4']);
    expect(filterEntries(withZero, { ...baseQuery, rating: 'unrated' }).map((e) => e.id)).toEqual(['e3']);
    expect(filterEntries(withZero, { ...baseQuery, rating: '3' }).map((e) => e.id)).toEqual(['e2', 'e1']);
    expect(filterEntries(withZero, { ...baseQuery, sort: 'rating-desc' }).map((e) => e.id)).toEqual([
      'e1',
      'e2',
      'e4',
      'e3',
    ]);
    expect(filterEntries(withZero, { ...baseQuery, sort: 'rating-asc' }).map((e) => e.id)).toEqual([
      'e4',
      'e2',
      'e1',
      'e3',
    ]);
  });

  it('sorts newest, oldest, rating, and title', () => {
    expect(filterEntries(entries, { ...baseQuery, sort: 'newest' }).map((e) => e.id)).toEqual(['e2', 'e1', 'e3']);
    expect(filterEntries(entries, { ...baseQuery, sort: 'oldest' }).map((e) => e.id)).toEqual(['e3', 'e1', 'e2']);
    expect(filterEntries(entries, { ...baseQuery, sort: 'rating-desc' }).map((e) => e.id)).toEqual([
      'e1',
      'e2',
      'e3',
    ]);
    expect(filterEntries(entries, { ...baseQuery, sort: 'rating-asc' }).map((e) => e.id)).toEqual([
      'e2',
      'e1',
      'e3',
    ]);
    expect(filterEntries(entries, { ...baseQuery, sort: 'title' }).map((e) => e.id)).toEqual(['e3', 'e2', 'e1']);
  });
});

describe('journalStats', () => {
  it('computes totals, average, unique products, top type, and favourites', () => {
    const stats = journalStats([
      entry(),
      entry({ id: 'e2', productId: 'p2', productType: 'Vapes', rating: 3 }),
      entry({ id: 'e3', productId: 'p1', productType: 'Flower', rating: 5 }),
      entry({ id: 'e4', productId: 'p4', productType: 'Flower', rating: null }),
    ]);
    expect(stats).toEqual({
      total: 4,
      rated: 3,
      averageRating: 4.2,
      uniqueProducts: 3,
      topType: { type: 'Flower', count: 3 },
      favourites: 2,
    });
  });

  it('counts zero-star entries as rated but keeps unrated out of the average', () => {
    const stats = journalStats([
      entry({ id: 'z1', rating: 0 }),
      entry({ id: 'z2', rating: 4 }),
      entry({ id: 'z3', rating: null }),
    ]);
    expect(stats.rated).toBe(2);
    expect(stats.averageRating).toBe(2);
    expect(stats.favourites).toBe(0);
  });

  it('returns nulls for an empty journal', () => {
    expect(journalStats([])).toEqual({
      total: 0,
      rated: 0,
      averageRating: null,
      uniqueProducts: 0,
      topType: null,
      favourites: 0,
    });
  });
});

describe('formatting helpers', () => {
  it('formats ratings', () => {
    expect(formatRating(null)).toBe('Unrated');
    expect(formatRating(0)).toBe('0 / 5');
    expect(formatRating(4)).toBe('4 / 5');
    expect(formatRating(4.5)).toBe('4.5 / 5');
  });

  it('appends a width parameter to image urls', () => {
    expect(entryImage(entry())).toBe('https://cdn.shopify.com/a.jpg?width=500');
    expect(entryImage(entry(), 600)).toBe('https://cdn.shopify.com/a.jpg?width=600');
    expect(entryImage(entry({ productImage: 'https://x.test/a.jpg?foo=1' }), 240)).toBe(
      'https://x.test/a.jpg?foo=1&width=240',
    );
    expect(entryImage(entry({ productImage: '' }))).toBe('');
  });

  it('formats relative and absolute dates', () => {
    expect(formatEntryDate(todayIso())).toBe('Today');
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const iso = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
    expect(formatEntryDate(iso)).toBe('Yesterday');
    expect(formatEntryDate('2024-02-29')).toMatch(/2024/);
    expect(formatEntryDate('not-a-date')).toBe('not-a-date');
    expect(formatLongDate('2024-02-29')).toBe('Feb 29, 2024');
    expect(formatLongDate('not-a-date')).toBe('not-a-date');
  });
});
