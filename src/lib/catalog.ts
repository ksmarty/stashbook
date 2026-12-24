import type { Catalog, Product, ProductVariant } from '../types';
import { fuzzyWordDistance, maxFuzzyDistance, type FuzzyMatch } from './fuzzy';

export type CatalogSort = 'relevance' | 'newest' | 'price-asc' | 'price-desc' | 'name';

export type CatalogSearchOptions = {
  q: string;
  type: string;
  sort: CatalogSort;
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
const barcodeIndexes = new WeakMap<Catalog, Map<string, BarcodeMatch[]>>();

export type BarcodeMatch = {
  product: Product;
  variant: ProductVariant;
};

function ocsProductFromUrl(catalog: Catalog, input: string): Product | null {
  const urlMatch = input.match(/https?:\/\/[^\s]+/i);
  if (!urlMatch) return null;
  let url: URL;
  try {
    url = new URL(urlMatch[0]);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (host !== 'ocs.ca' && !host.endsWith('.ocs.ca')) return null;

  const segments = url.pathname.split('/').filter(Boolean);
  const productIndex = segments.findIndex((segment) => segment.toLowerCase() === 'products');
  if (productIndex === -1) return null;
  let handle = segments[productIndex + 1];
  if (!handle) return null;
  try {
    handle = decodeURIComponent(handle);
  } catch {
    // Use the raw path segment; handles are plain ASCII in the OCS catalog.
  }
  const needle = handle.toLowerCase();
  return catalog.products.find((product) => product.handle.toLowerCase() === needle) ?? null;
}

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

type ScoreResult = {
  score: number;
  exact: boolean;
};

function scoreEntry(entry: IndexedProduct, tokens: string[], phrase: string, alternatives: Map<string, FuzzyMatch[]>): ScoreResult {
  let total = 0;
  let exact = true;
  for (const token of tokens) {
    const exactScore = tokenScore(entry, token);
    let best = exactScore;
    if (exactScore === 0) {
      exact = false;
      for (const alt of alternatives.get(token) ?? []) {
        const altScore = tokenScore(entry, alt.word);
        if (altScore <= 0) continue;
        const weight = alt.distance <= 1 ? 0.7 : 0.45;
        best = Math.max(best, altScore * weight);
      }
    }
    if (best <= 0) return { score: 0, exact: false };
    total += best;
  }
  if (phrase.length >= 3) {
    if (entry.title.includes(phrase)) total += 34;
    else if (entry.brand.includes(phrase)) total += 18;
    else if (entry.haystack.includes(phrase)) total += 7;
  }
  return { score: total, exact };
}

function ensureVocabulary(catalog: Catalog, entries: IndexedProduct[]): string[] {
  let vocabulary = vocabularies.get(catalog);
  if (!vocabulary) {
    const words = new Set<string>();
    for (const entry of entries) {
      const searchable = `${entry.title} ${entry.brand} ${entry.type} ${entry.category} ${entry.variantText} ${entry.terpeneText}`;
      for (const word of searchable.split(' ')) {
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
): Map<string, FuzzyMatch[]> {
  const vocab = ensureVocabulary(catalog, entries);
  const alternatives = new Map<string, FuzzyMatch[]>();
  for (const token of tokens) {
    const maxDistance = maxFuzzyDistance(token.length);
    if (maxDistance === 0) continue;
    const scored: FuzzyMatch[] = [];
    for (const word of vocab) {
      if (Math.abs(word.length - token.length) > maxDistance) continue;
      const distance = fuzzyWordDistance(token, word);
      if (distance !== null) scored.push({ word, distance });
    }
    scored.sort((a, b) => a.distance - b.distance || a.word.length - b.word.length);
    if (scored.length) alternatives.set(token, scored.slice(0, 4));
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
    sorted.sort((a, b) => b.score - a.score || compareNewest(a.product, b.product));
  } else {
    sorted.sort(
      (a, b) =>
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
    if (typeFilter && product.type.toLowerCase() !== typeFilter) return false;
    if (options.savedOnly && (!savedIds || !savedIds.has(product.id))) return false;
    return true;
  };

  type Collected = { product: Product; score: number; exact: boolean };
  const collect = (alternatives: Map<string, FuzzyMatch[]>): Collected[] => {
    const out: Collected[] = [];
    for (const entry of entries) {
      if (!passesFilters(entry.product)) continue;
      if (hasQuery) {
        const match = scoreEntry(entry, tokens, phrase, alternatives);
        if (match.score <= 0) continue;
        out.push({ product: entry.product, score: match.score, exact: match.exact });
      } else {
        out.push({ product: entry.product, score: 0, exact: true });
      }
    }
    return out;
  };

  const alternatives = hasQuery ? fuzzyAlternatives(tokens, entries, catalog) : new Map<string, FuzzyMatch[]>();
  const matches = collect(alternatives);
  const fuzzy = hasQuery && matches.length > 0 && !matches.some((match) => match.exact);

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

/**
 * Canonical GTIN form: digits only, left-padded to 14. OCS stores the same
 * package as GTIN-14, UPC-A (12) or EAN-8 (8), and phone scanners report
 * whichever format they read — padding makes all of them compare equal.
 * GS1 package codes (DataMatrix, Code 128, DataBar) carry the GTIN under
 * application identifier 01, often with batch/expiry fields after it, so pull
 * that 14-digit value out before comparing.
 */
function canonicalGtin(digits: string): string {
  if (digits.length === 14) return digits;
  if (digits.length === 8 || digits.length === 12 || digits.length === 13) return digits.padStart(14, '0');
  return '';
}

/**
 * GS1 Digital Link QR codes put the same GTIN in a URL path (or query):
 * `https://id.gs1.org/01/00800447003356/13/260915/10/PDP00009`.
 * Parsing the URL before scraping digits keeps domain names and Shopify
 * variant ids from being mistaken for a GTIN.
 */
function gs1DigitalLinkGtin(text: string): string | null {
  const urlMatch = text.match(/https?:\/\/[^\s]+/i);
  if (!urlMatch) return null;
  let url: URL;
  try {
    url = new URL(urlMatch[0]);
  } catch {
    return null;
  }
  const segments = url.pathname.split('/').filter(Boolean);
  for (let index = 0; index < segments.length - 1; index += 1) {
    const ai = segments[index];
    if (ai !== '01') continue;
    const raw = segments[index + 1] ?? '';
    let value = raw;
    try {
      value = decodeURIComponent(raw);
    } catch {
      // Keep the raw segment; an invalid escape simply won't match a GTIN.
    }
    const gtin = /^\d{8,14}$/.test(value) ? canonicalGtin(value) : '';
    if (gtin) return gtin;
  }
  const query = url.searchParams.get('01');
  if (query && /^\d{8,14}$/.test(query)) return canonicalGtin(query) || null;
  return null;
}

export function normaliseBarcode(input: string): string {
  const text = input.trim();
  if (!text) return '';

  const urlMatch = text.match(/https?:\/\/[^\s]+/i);
  if (urlMatch) return gs1DigitalLinkGtin(urlMatch[0]) ?? '';

  const parenthesised = text.match(/\(01\)\s*(\d{14})/);
  if (parenthesised?.[1]) return parenthesised[1];

  const digits = text.replace(/\D/g, '');
  if (!digits) return '';

  if (digits.length > 14) {
    const gs1 = digits.match(/01(\d{14})/);
    return gs1?.[1] ?? '';
  }
  if (digits.length >= 8) return digits.padStart(14, '0');
  return '';
}

function ensureBarcodeIndex(catalog: Catalog): Map<string, BarcodeMatch[]> {
  let index = barcodeIndexes.get(catalog);
  if (!index) {
    index = new Map();
    for (const product of catalog.products) {
      for (const variant of product.variants) {
        const key = normaliseBarcode(variant.barcode ?? '');
        if (!key) continue;
        const matches = index.get(key);
        if (matches) matches.push({ product, variant });
        else index.set(key, [{ product, variant }]);
      }
    }
    barcodeIndexes.set(catalog, index);
  }
  return index;
}

export function findBarcodeMatches(catalog: Catalog | null, scanned: string): BarcodeMatch[] {
  if (!catalog) return [];
  const key = normaliseBarcode(scanned);
  if (!key) return [];
  return ensureBarcodeIndex(catalog).get(key) ?? [];
}

/**
 * Any code a customer can scan from a package or a QR link: GS1 DataMatrix /
 * DataBar / Code 128 GTINs, GS1 Digital Link QR codes, and plain OCS product
 * QR links. A product link has no GTIN in it, so it matches by handle and
 * picks the default (first) variant.
 */
export function findCodeMatches(catalog: Catalog | null, scanned: string): BarcodeMatch[] {
  if (!catalog) return [];
  const barcodeMatches = findBarcodeMatches(catalog, scanned);
  if (barcodeMatches.length > 0) return barcodeMatches;

  const product = ocsProductFromUrl(catalog, scanned);
  if (!product) return [];
  const variant = product.variants[0];
  return variant ? [{ product, variant }] : [];
}

export const DISPLAY_IMAGE_WIDTH = 500;
export const ZOOM_IMAGE_WIDTH = 1200;

export function withWidth(src: string, width: number): string {
  if (!src) return '';
  return `${src}${src.includes('?') ? '&' : '?'}width=${width}`;
}

export function productImage(product: Pick<Product, 'images'>, width = DISPLAY_IMAGE_WIDTH): string {
  return withWidth(product.images[0] ?? '', width);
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
