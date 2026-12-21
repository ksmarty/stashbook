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

/**
 * Ranks products that belong beside the given product: same brand and format
 * first (the other flavours of a vape line), then the same strain in another
 * format, then close matches from the same category.
 */
export function getRelatedProducts(
  catalog: Catalog | null,
  product: Product | null,
  limit = 6,
): Product[] {
  if (!catalog || !product || limit <= 0) return [];

  const own = profileTitle(product);
  const ownBrand = producerKey(product);
  const ownTitle = normaliseText(product.title);
  const ownTerpenes = new Set(product.terpenes.map((terpene) => normaliseText(terpene)).filter(Boolean));

  const sameBrandMatches: ScoredProduct[] = [];
  const otherBrandMatches: ScoredProduct[] = [];

  for (const candidate of catalog.products) {
    if (candidate.id === product.id) continue;
    if (normaliseText(candidate.title) === ownTitle) continue;

    const other = profileTitle(candidate);
    const sameBrand = ownBrand !== '' && producerKey(candidate) === ownBrand;
    const sameType = candidate.type === product.type;
    const sameSubcategory = candidate.subcategory !== '' && candidate.subcategory === product.subcategory;
    const sameSubsubcategory =
      candidate.subsubcategory !== '' && candidate.subsubcategory === product.subsubcategory;

    const sharedFlavourTokens = overlapCount(own.flavourTokens, other.flavourTokens);
    const sharedFormTokens = overlapCount(own.tokens, other.tokens) - sharedFlavourTokens;
    const sharedTerpenes = overlapCount(ownTerpenes, new Set(candidate.terpenes.map((terpene) => normaliseText(terpene))));

    const isBrandSibling = sameBrand && (sameType || sameSubcategory || sharedFlavourTokens >= 2);
    const isCategoryMatch =
      !sameBrand &&
      sameSubcategory &&
      (sharedFlavourTokens >= 1 || (sharedTerpenes >= 2 && candidate.plantType === product.plantType));

    if (!isBrandSibling && !isCategoryMatch) continue;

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
    score += Math.min(3, Math.max(0, sharedFormTokens)) * 1;

    const scored = { product: candidate, score };
    if (sameBrand) sameBrandMatches.push(scored);
    else otherBrandMatches.push(scored);
  }

  const compare = (a: ScoredProduct, b: ScoredProduct) =>
    b.score - a.score ||
    Number(b.product.available) - Number(a.product.available) ||
    a.product.title.localeCompare(b.product.title, 'en-CA');

  sameBrandMatches.sort(compare);
  otherBrandMatches.sort(compare);

  return [...sameBrandMatches, ...otherBrandMatches].slice(0, limit).map((match) => match.product);
}
