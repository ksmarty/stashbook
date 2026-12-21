import type { Catalog, Product } from '../types';

export type CatalogSort = 'relevance' | 'newest' | 'price-asc' | 'price-desc' | 'name';

export type CatalogSearchOptions = {
  q: string;
  type: string;
  sort: CatalogSort;
  inStockOnly: boolean;
  savedIds?: ReadonlySet<string>;
  savedOnly?: boolean;
};

export type CatalogSearchResult = {
  items: Product[];
  total: number;
  fuzzy: boolean;
  tookMs: number;
};

type IndexedProduct = {
  product: Product;
  title: string;
  brand: string;
  type: string;
  category: string;
  description: string;
  variantText: string;
  terpeneText: string;
  extraText: string;
  haystack: string;
};

let catalogPromise: Promise<Catalog> | null = null;
const indexes = new WeakMap<Catalog, IndexedProduct[]>();
const vocabularies = new WeakMap<Catalog, string[]>();

export function loadCatalog(): Promise<Catalog> {
  if (!catalogPromise) {
    catalogPromise = fetch(`${import.meta.env.BASE_URL}catalog.json`)
      .then(async (response) => {
        if (!response.ok) throw new Error(`Catalog request failed (HTTP ${response.status}).`);
        const data = (await response.json()) as Catalog;
        if (!data || !Array.isArray(data.products) || !data.meta) {
          throw new Error('Catalog file is malformed.');
        }
        return data;
      })
      .catch((error: unknown) => {
        catalogPromise = null;
        throw error instanceof Error ? error : new Error('Could not load the OCS catalog.');
      });
  }
  return catalogPromise;
}

export function normaliseText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function tokenize(input: string): string[] {
  const normalised = normaliseText(input);
  return normalised ? normalised.split(' ').filter(Boolean) : [];
}

function buildIndex(products: Product[]): IndexedProduct[] {
  return products.map((product) => {
    const title = normaliseText(product.title);
    const brand = normaliseText(product.brand);
    const type = normaliseText(product.type);
    const category = normaliseText(`${product.subcategory} ${product.subsubcategory}`);
    const description = normaliseText(product.description);
    const variantText = normaliseText(product.variants.map((v) => v.title).join(' '));
    const terpeneText = normaliseText(product.terpenes.join(' '));
    const extraText = normaliseText(
      [
        product.plantType,
        product.potency,
        product.cannabinoidRatio,
        product.licensedProducer,
        product.ontarioGrown ? 'ontario grown' : '',
        product.available ? 'in stock available' : 'out of stock',
      ].join(' '),
    );
    return {
      product,
      title,
      brand,
      type,
      category,
      description,
      variantText,
      terpeneText,
      extraText,
      haystack: `${title} ${brand} ${type} ${category} ${variantText} ${terpeneText} ${extraText} ${description}`,
    };
  });
}

function ensureIndex(catalog: Catalog): IndexedProduct[] {
  let index = indexes.get(catalog);
  if (!index) {
    index = buildIndex(catalog.products);
    indexes.set(catalog, index);
  }
  return index;
}

function tokenScore(entry: IndexedProduct, token: string): number {
  let score = 0;
  if (entry.title === token) score += 70;
  else if (entry.title.startsWith(token)) score += 28;
  else if (entry.title.split(' ').some((w) => w.startsWith(token))) score += 24;
  else if (entry.title.includes(token)) score += 18;

  if (entry.brand === token) score += 48;
  else if (entry.brand.startsWith(token)) score += 28;
  else if (entry.brand.split(' ').some((w) => w.startsWith(token))) score += 24;
  else if (entry.brand.includes(token)) score += 15;

  if (entry.category.split(' ').some((w) => w === token || w.startsWith(token))) score += 13;
  else if (entry.category.includes(token)) score += 8;

  if (entry.type.includes(token)) score += 9;
  if (entry.variantText.split(' ').some((w) => w === token || w.startsWith(token))) score += 9;
  else if (entry.variantText.includes(token)) score += 4;

  if (entry.terpeneText.split(' ').some((w) => w.startsWith(token))) score += 11;
  else if (entry.terpeneText.includes(token)) score += 5;

  if (entry.extraText.includes(token)) score += 5;
  if (entry.description.includes(token)) score += 2;

  return score;
}

function scoreEntry(entry: IndexedProduct, tokens: string[], phrase: string, alternatives: Map<string, string[]>): number {
  let total = 0;
  for (const token of tokens) {
    let best = tokenScore(entry, token);
    if (best === 0) {
      for (const alt of alternatives.get(token) ?? []) {
        best = Math.max(best, tokenScore(entry, alt) * 0.35);
      }
    }
    if (best <= 0) return 0;
    total += best;
  }
  if (phrase.length >= 3) {
    if (entry.title.includes(phrase)) total += 34;
    else if (entry.brand.includes(phrase)) total += 18;
    else if (entry.haystack.includes(phrase)) total += 7;
  }
  // Prefer things someone can actually buy today, without letting stock swamp relevance.
  if (entry.product.available) total += 1.5;
  return total;
}

function boundedLevenshtein(a: string, b: string, maxDistance: number): number {
  if (Math.abs(a.length - b.length) > maxDistance) return maxDistance + 1;
  const rows = a.length + 1;
  const cols = b.length + 1;
  let previous = new Array<number>(cols);
  let current = new Array<number>(cols);
  for (let j = 0; j < cols; j += 1) previous[j] = j;
  for (let i = 1; i < rows; i += 1) {
    current[0] = i;
    let rowMin = i;
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const deletion = (previous[j] ?? 0) + 1;
      const insertion = (current[j - 1] ?? 0) + 1;
      const substitution = (previous[j - 1] ?? 0) + cost;
      const value = Math.min(deletion, insertion, substitution);
      current[j] = value;
      if (value < rowMin) rowMin = value;
    }
    if (rowMin > maxDistance) return maxDistance + 1;
    [previous, current] = [current, previous];
  }
  return previous[b.length] ?? maxDistance + 1;
}

function ensureVocabulary(catalog: Catalog, entries: IndexedProduct[]): string[] {
  let vocabulary = vocabularies.get(catalog);
  if (!vocabulary) {
    const words = new Set<string>();
    for (const entry of entries) {
      for (const word of `${entry.title} ${entry.brand}`.split(' ')) {
        if (word.length >= 3) words.add(word);
      }
    }
    vocabulary = [...words];
    vocabularies.set(catalog, vocabulary);
  }
  return vocabulary;
}

function fuzzyAlternatives(
  tokens: string[],
  entries: IndexedProduct[],
  catalog: Catalog,
): Map<string, string[]> {
  const vocab = ensureVocabulary(catalog, entries);
  const alternatives = new Map<string, string[]>();
  for (const token of tokens) {
    if (token.length < 4) continue;
    const maxDistance = token.length >= 8 ? 2 : 1;
    const scored: Array<{ word: string; distance: number }> = [];
    for (const word of vocab) {
      const distance = boundedLevenshtein(token, word, maxDistance);
      if (distance <= maxDistance) scored.push({ word, distance });
    }
    scored.sort((a, b) => a.distance - b.distance || a.word.length - b.word.length);
    if (scored.length) alternatives.set(token, scored.slice(0, 4).map((s) => s.word));
  }
  return alternatives;
}

function compareNewest(a: Product, b: Product): number {
  return b.publishedAt.localeCompare(a.publishedAt);
}

function sortProducts(items: Array<{ product: Product; score: number }>, sort: CatalogSort, hasQuery: boolean): Product[] {
  const sorted = [...items];
  if (sort === 'price-asc') sorted.sort((a, b) => a.product.price - b.product.price || a.product.title.localeCompare(b.product.title));
  else if (sort === 'price-desc') sorted.sort((a, b) => b.product.price - a.product.price || a.product.title.localeCompare(b.product.title));
  else if (sort === 'name') sorted.sort((a, b) => a.product.title.localeCompare(b.product.title));
  else if (sort === 'newest') sorted.sort((a, b) => compareNewest(a.product, b.product));
  else if (hasQuery) {
    sorted.sort(
      (a, b) =>
        b.score - a.score ||
        Number(b.product.available) - Number(a.product.available) ||
        compareNewest(a.product, b.product),
    );
  } else {
    sorted.sort(
      (a, b) =>
        Number(b.product.available) - Number(a.product.available) ||
        compareNewest(a.product, b.product) ||
        a.product.title.localeCompare(b.product.title),
    );
  }
  return sorted.map((item) => item.product);
}

export function searchCatalog(catalog: Catalog, options: CatalogSearchOptions): CatalogSearchResult {
  const started = performance.now();
  const entries = ensureIndex(catalog);
  const tokens = tokenize(options.q);
  const phrase = normaliseText(options.q);
  const hasQuery = tokens.length > 0;
  const savedIds = options.savedIds;
  const typeFilter = options.type.toLowerCase();

  const passesFilters = (product: Product): boolean => {
    if (options.inStockOnly && !product.available) return false;
    if (typeFilter && product.type.toLowerCase() !== typeFilter) return false;
    if (options.savedOnly && (!savedIds || !savedIds.has(product.id))) return false;
    return true;
  };

  const collect = (alternatives: Map<string, string[]>): Array<{ product: Product; score: number }> => {
    const out: Array<{ product: Product; score: number }> = [];
    for (const entry of entries) {
      if (!passesFilters(entry.product)) continue;
      if (hasQuery) {
        const score = scoreEntry(entry, tokens, phrase, alternatives);
        if (score <= 0) continue;
        out.push({ product: entry.product, score });
      } else {
        out.push({ product: entry.product, score: 0 });
      }
    }
    return out;
  };

  let fuzzy = false;
  let matches = collect(new Map());
  if (hasQuery && matches.length === 0) {
    const alternatives = fuzzyAlternatives(tokens, entries, catalog);
    if (alternatives.size > 0) {
      matches = collect(alternatives);
      fuzzy = matches.length > 0;
    }
  }

  const items = sortProducts(matches, options.sort, hasQuery);
  return {
    items,
    total: items.length,
    fuzzy,
    tookMs: Math.round((performance.now() - started) * 10) / 10,
  };
}

export function getProductById(catalog: Catalog | null, id: string | undefined): Product | null {
  if (!catalog || !id) return null;
  return catalog.products.find((p) => p.id === id) ?? null;
}

export function productImage(product: Pick<Product, 'images'>, width = 400): string {
  const src = product.images[0] ?? '';
  if (!src) return '';
  return `${src}${src.includes('?') ? '&' : '?'}width=${width}`;
}

export function formatPrice(value: number): string {
  return new Intl.NumberFormat('en-CA', {
    style: 'currency',
    currency: 'CAD',
    minimumFractionDigits: 2,
  }).format(value);
}

export function formatPriceRange(product: Pick<Product, 'price' | 'priceMax'>): string {
  if (product.priceMax > product.price) return `${formatPrice(product.price)}–${formatPrice(product.priceMax)}`;
  return formatPrice(product.price);
}

export type PotencySummary = { thc: string; cbd: string };

export function potencySummary(product: Product): PotencySummary {
  let thc = '';
  if (product.thcMax > 0) {
    thc =
      product.thcMin > 0 && product.thcMin !== product.thcMax
        ? `${product.thcMin}–${product.thcMax}% THC`
        : `${product.thcMax}% THC`;
  } else if (product.thcMg > 0) {
    thc = `${product.thcMg} mg THC`;
  }
  let cbd = '';
  if (product.cbdMax > 0) {
    cbd =
      product.cbdMin > 0 && product.cbdMin !== product.cbdMax
        ? `${product.cbdMin}–${product.cbdMax}% CBD`
        : `${product.cbdMax}% CBD`;
  } else if (product.cbdMg > 0) {
    cbd = `${product.cbdMg} mg CBD`;
  }
  return { thc, cbd };
}

export function typeLabel(type: string): string {
  if (type === 'Vapes') return 'Vapes';
  return type || 'Other';
}

// Accessories and topicals are not things you consume, so they are kept out of the catalog.
export const CATALOG_TYPE_ORDER = ['Flower', 'Vapes', 'Extracts', 'Edibles'];
