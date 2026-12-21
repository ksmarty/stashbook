import type { Catalog, Product } from '../types';
import { normaliseText, tokenize } from './catalog';

const STOP_WORDS = new Set(['a', 'an', 'and', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with']);

// Words that describe the format rather than the flavour or strain. Sharing
// them makes two products the same kind of thing, not the same product line.
const FORM_WORDS = new Set([
  '510',
  'aio',
  'capsule',
  'capsules',
  'cartridge',
  'cartridges',
  'chew',
  'chews',
  'concentrate',
  'concentrates',
  'diamonds',
  'disposable',
  'distillate',
  'distillates',
  'dominant',
  'dried',
  'edible',
  'edibles',
  'extract',
  'extracts',
  'flower',
  'fse',
  'ground',
  'gummies',
  'gummy',
  'hash',
  'hybrid',
  'indica',
  'infused',
  'isolate',
  'isolates',
  'kief',
  'liquid',
  'live',
  'mg',
  'oil',
  'oils',
  'pack',
  'pen',
  'pens',
  'pre',
  'pre-roll',
  'pre-rolls',
  'resin',
  'roll',
  'rolls',
  'rosin',
  'sativa',
  'shatter',
  'single',
  'strain',
  'thread',
  'topical',
  'topicals',
  'vape',
  'vapes',
  'whole',
]) as ReadonlySet<string>;

type TitleProfile = {
  tokens: Set<string>;
  flavourTokens: Set<string>;
};

function profileTitle(product: Product): TitleProfile {
  const brandTokens = new Set([...tokenize(product.brand), ...tokenize(product.licensedProducer)]);
  const tokens = new Set(
    tokenize(product.title).filter((token) => !brandTokens.has(token) && !STOP_WORDS.has(token)),
  );
  const flavourTokens = new Set([...tokens].filter((token) => !FORM_WORDS.has(token)));
  return { tokens, flavourTokens };
}

function producerKey(product: Product): string {
  return normaliseText(product.brand) || normaliseText(product.licensedProducer);
}

function terpeneSet(product: Product): Set<string> {
  return new Set(product.terpenes.map((terpene) => normaliseText(terpene)).filter(Boolean));
}

function overlapCount(a: Set<string>, b: Set<string>): number {
  let count = 0;
  for (const value of a) {
    if (b.has(value)) count += 1;
  }
  return count;
}

type ScoredProduct = {
  product: Product;
  score: number;
};

export type RelatedProductGroups = {
  /** Same line, same brand, or the same strain in another format. */
  primary: Product[];
  /** Distinct, interesting picks that share a flavour or terpene. */
  suggestions: Product[];
};

function compareScored(a: ScoredProduct, b: ScoredProduct): number {
  return (
    b.score - a.score ||
    b.product.publishedAt.localeCompare(a.product.publishedAt) ||
    a.product.title.localeCompare(b.product.title, 'en-CA')
  );
}

/**
 * Picks two short lists for a product page: close siblings (the same brand or
 * strain in another format) and up to three suggestions from other brands
 * that share a flavour or terpene, so the second row shows something new.
 */
export function getRelatedProductGroups(
  catalog: Catalog | null,
  product: Product | null,
  primaryLimit = 6,
  suggestionLimit = 3,
): RelatedProductGroups {
  if (!catalog || !product || (primaryLimit <= 0 && suggestionLimit <= 0)) {
    return { primary: [], suggestions: [] };
  }

  const own = profileTitle(product);
  const ownBrand = producerKey(product);
  const ownTitle = normaliseText(product.title);
  const ownTerpenes = terpeneSet(product);

  const sameBrandMatches: ScoredProduct[] = [];
  const otherBrandMatches: ScoredProduct[] = [];
  const suggestionPool: ScoredProduct[] = [];

  for (const candidate of catalog.products) {
    if (candidate.id === product.id) continue;
    if (normaliseText(candidate.title) === ownTitle) continue;

    const other = profileTitle(candidate);
    const otherTerpenes = terpeneSet(candidate);
    const sameBrand = ownBrand !== '' && producerKey(candidate) === ownBrand;
    const sameType = candidate.type === product.type;
    const sameSubcategory = candidate.subcategory !== '' && candidate.subcategory === product.subcategory;
    const sameSubsubcategory =
      candidate.subsubcategory !== '' && candidate.subsubcategory === product.subsubcategory;

    const sharedFlavourTokens = overlapCount(own.flavourTokens, other.flavourTokens);
    const sharedFormTokens = overlapCount(own.tokens, other.tokens) - sharedFlavourTokens;
    const sharedTerpenes = overlapCount(ownTerpenes, otherTerpenes);

    const isBrandSibling =
      sameBrand && (sameType || sameSubcategory || sharedFlavourTokens >= 2);
    const isCategoryMatch =
      !sameBrand &&
      sameSubcategory &&
      (sharedFlavourTokens >= 1 ||
        (sharedTerpenes >= 2 && candidate.plantType === product.plantType));

    if (isBrandSibling || isCategoryMatch) {
      let score = 0;
      if (sameBrand) score += 90;
      if (sameType) score += 35;
      if (sameSubcategory) score += 28;
      if (sameSubsubcategory) score += 10;
      if (product.plantType && candidate.plantType === product.plantType) score += 6;
      if (product.cannabinoidRatio && candidate.cannabinoidRatio === product.cannabinoidRatio) score += 3;
      if (sameSubsubcategory && product.potency && candidate.potency === product.potency) score += 2;
      score += Math.min(3, sharedTerpenes) * 3;

      for (const token of own.tokens) {
        if (!other.tokens.has(token)) continue;
        if (own.flavourTokens.has(token) && other.flavourTokens.has(token)) score += 9;
        else score += 3;
      }
      // Shared format words still count, but a shared flavour or strain word is
      // the stronger signal that two products belong to the same line.
      score += Math.min(3, Math.max(0, sharedFormTokens));

      const scored = { product: candidate, score };
      if (sameBrand) sameBrandMatches.push(scored);
      else otherBrandMatches.push(scored);
    }

    if (!sameBrand && (sharedFlavourTokens >= 1 || sharedTerpenes >= 1)) {
      let score = sharedFlavourTokens * 16 + Math.min(3, sharedTerpenes) * 5;
      if (sameSubcategory) score += 12;
      if (sameSubsubcategory) score += 8;
      if (sameType) score += 5;
      if (product.plantType && candidate.plantType === product.plantType) score += 3;
      if (sharedFormTokens > 0) score += 2;
      if (score > 0) suggestionPool.push({ product: candidate, score });
    }
  }

  sameBrandMatches.sort(compareScored);
  otherBrandMatches.sort(compareScored);
  const primaryMatches = [...sameBrandMatches, ...otherBrandMatches].slice(0, Math.max(0, primaryLimit));
  const primary = primaryMatches.map((match) => match.product);
  const primaryIds = new Set(primary.map((item) => item.id));

  suggestionPool.sort(compareScored);

  const suggestions: Product[] = [];
  const seenTitles = new Set<string>();
  const seenBrands = new Set<string>();
  const pushUnique = (item: Product, enforceBrand: boolean): void => {
    if (suggestions.length >= suggestionLimit) return;
    if (primaryIds.has(item.id)) return;
    const titleKey = normaliseText(item.title);
    if (seenTitles.has(titleKey)) return;
    const brandKey = producerKey(item);
    if (enforceBrand && brandKey && seenBrands.has(brandKey)) return;
    suggestions.push(item);
    seenTitles.add(titleKey);
    if (brandKey) seenBrands.add(brandKey);
  };

  // First pass keeps brands distinct; a second pass fills any remaining slots
  // from the same pool when the catalog has no other brand to offer.
  for (const match of suggestionPool) pushUnique(match.product, true);
  if (suggestions.length < suggestionLimit) {
    for (const match of suggestionPool) pushUnique(match.product, false);
  }

  return { primary, suggestions };
}

/** Flat list of the primary matches, kept for callers that only need one row. */
export function getRelatedProducts(
  catalog: Catalog | null,
  product: Product | null,
  limit = 6,
): Product[] {
  return getRelatedProductGroups(catalog, product, limit, 0).primary;
}
