import type { ConsumptionEntry } from '../types';
import { DISPLAY_IMAGE_WIDTH, normaliseText, withWidth } from './catalog';
import { fuzzyTokenInText } from './fuzzy';

export type EntrySort = 'newest' | 'oldest' | 'rating-desc' | 'rating-asc' | 'title';
export type RatingFilter = 'all' | 'unrated' | '0' | '4.5' | '4' | '3';

export type EntryQuery = {
  q: string;
  type: string;
  rating: RatingFilter;
  sort: EntrySort;
};

export function filterEntries(entries: ConsumptionEntry[], query: EntryQuery): ConsumptionEntry[] {
  const tokens = normaliseText(query.q).split(' ').filter(Boolean);
  const typeFilter = query.type.toLowerCase();

  const filtered = entries.filter((entry) => {
    if (typeFilter && entry.productType.toLowerCase() !== typeFilter) return false;
    if (query.rating === 'unrated' && entry.rating !== null) return false;
    if (query.rating === '0' && entry.rating !== 0) return false;
    const minimum =
      query.rating === '4.5' ? 4.5 : query.rating === '4' ? 4 : query.rating === '3' ? 3 : null;
    if (minimum !== null && (entry.rating === null || entry.rating < minimum)) return false;
    if (tokens.length) {
      const haystack = normaliseText(
        `${entry.productTitle} ${entry.productBrand} ${entry.productType} ${entry.variantTitle} ${entry.comment}`,
      );
      if (!tokens.every((token) => fuzzyTokenInText(token, haystack))) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    switch (query.sort) {
      case 'oldest':
        return a.consumedOn.localeCompare(b.consumedOn) || a.createdAt.localeCompare(b.createdAt);
      case 'rating-desc':
        // Unrated entries sort below every rated entry, including zero stars.
        return (b.rating ?? -1) - (a.rating ?? -1) || b.consumedOn.localeCompare(a.consumedOn);
      case 'rating-asc':
        return (a.rating ?? 99) - (b.rating ?? 99) || b.consumedOn.localeCompare(a.consumedOn);
      case 'title':
        return a.productTitle.localeCompare(b.productTitle);
      case 'newest':
      default:
        return b.consumedOn.localeCompare(a.consumedOn) || b.createdAt.localeCompare(a.createdAt);
    }
  });
}

export type JournalStats = {
  total: number;
  rated: number;
  averageRating: number | null;
  uniqueProducts: number;
  topType: { type: string; count: number } | null;
  favourites: number;
};

export function journalStats(entries: ConsumptionEntry[]): JournalStats {
  const rated = entries.filter((e) => e.rating !== null);
  const typeCounts = new Map<string, number>();
  for (const entry of entries) {
    if (!entry.productType) continue;
    typeCounts.set(entry.productType, (typeCounts.get(entry.productType) ?? 0) + 1);
  }
  let topType: JournalStats['topType'] = null;
  for (const [type, count] of typeCounts) {
    if (!topType || count > topType.count) topType = { type, count };
  }
  const average =
    rated.length > 0
      ? Math.round((rated.reduce((sum, e) => sum + (e.rating ?? 0), 0) / rated.length) * 10) / 10
      : null;
  return {
    total: entries.length,
    rated: rated.length,
    averageRating: average,
    uniqueProducts: new Set(entries.map((e) => e.productId)).size,
    topType,
    favourites: entries.filter((e) => e.rating !== null && e.rating >= 4.5).length,
  };
}

export function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseIsoDate(iso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  return new Date(y, m - 1, d);
}

export function formatEntryDate(iso: string): string {
  const date = parseIsoDate(iso);
  if (!date) return iso;
  const today = parseIsoDate(todayIso());
  if (today) {
    const diff = Math.round((today.getTime() - date.getTime()) / 86_400_000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    if (diff > 1 && diff < 7) return `${diff} days ago`;
  }
  return new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
}

export function formatLongDate(iso: string): string {
  const date = parseIsoDate(iso);
  if (!date) return iso;
  return new Intl.DateTimeFormat('en-CA', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

export function formatRating(rating: number | null): string {
  if (rating === null) return 'Unrated';
  return `${Number.isInteger(rating) ? rating.toFixed(0) : rating.toFixed(1)} / 5`;
}

export function entryImage(entry: Pick<ConsumptionEntry, 'productImage'>, width = DISPLAY_IMAGE_WIDTH): string {
  return withWidth(entry.productImage, width);
}
