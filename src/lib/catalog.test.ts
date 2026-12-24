import { describe, expect, it } from 'vitest';
import {
  CATALOG_TYPE_ORDER,
  findBarcodeMatches,
  findCodeMatches,
  formatPrice,
  formatPriceRange,
  getProductById,
  normaliseBarcode,
  normaliseText,
  potencySummary,
  productImage,
  searchCatalog,
  tokenize,
  typeLabel,
  withWidth,
} from './catalog';
import type { Catalog, Product } from '../types';

function product(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p1',
    handle: 'sour-diesel',
    title: 'Sour Diesel',
    brand: 'Spinach',
    type: 'Flower',
    subcategory: 'Flower',
    subsubcategory: 'Sativa',
    description: 'A bright, gassy sativa with diesel notes.',
    images: ['https://cdn.shopify.com/s/files/1/a.jpg'],
    variants: [{ title: '3.5g', price: 24.99, grams: 3.5 }],
    price: 24.99,
    priceMax: 24.99,
    thcMin: 20,
    thcMax: 24,
    cbdMin: 0,
    cbdMax: 0,
    thcMg: 0,
    cbdMg: 0,
    plantType: 'Sativa',
    potency: 'High',
    terpenes: ['Terpinolene', 'Limonene'],
    cannabinoidRatio: '',
    licensedProducer: 'Organigram',
    ontarioGrown: true,
    publishedAt: '2026-01-10T00:00:00Z',
    ...overrides,
  };
}

function catalog(products: Product[]): Catalog {
  return {
    meta: {
      schemaVersion: 1,
      source: 'https://ocs.ca',
      sourceName: 'OCS',
      fetchedAt: '2026-01-01T00:00:00Z',
      productCount: products.length,
      brandCount: new Set(products.map((p) => p.brand)).size,
      typeCounts: {},
    },
    products,
  };
}

const baseOptions = { q: '', type: '', sort: 'relevance' as const };

describe('normaliseText / tokenize', () => {
  it('strips accents, punctuation, and case', () => {
    expect(normaliseText('  Étoile — Rosé #1! ')).toBe('etoile rose 1');
    expect(tokenize('Sour Diesel 3.5g')).toEqual(['sour', 'diesel', '3', '5g']);
    expect(tokenize('   ')).toEqual([]);
  });
});

describe('searchCatalog', () => {
  const flower = product();
  const vape = product({
    id: 'p2',
    handle: 'live-resin-cart',
    title: 'Live Resin 510 Cart',
    brand: 'BOXHOT',
    type: 'Vapes',
    subcategory: 'Vapes',
    subsubcategory: '510 Thread',
    description: 'Full-spectrum live resin in a 510 cartridge.',
    variants: [{ title: '1g', price: 42.5, grams: 1 }],
    price: 42.5,
    priceMax: 42.5,
    terpenes: ['Myrcene', 'Caryophyllene'],
    plantType: 'Hybrid',
    publishedAt: '2026-02-01T00:00:00Z',
  });
  const edible = product({
    id: 'p3',
    handle: 'cbd-gummies',
    title: 'CBD Peach Gummies',
    brand: 'Vybes',
    type: 'Edibles',
    subcategory: 'Edibles',
    subsubcategory: 'Gummies',
    description: 'Juicy peach gummies with 10 mg CBD each.',
    variants: [{ title: '10-pack', price: 18, grams: 0 }],
    price: 18,
    priceMax: 18,
    thcMin: 0,
    thcMax: 0,
    cbdMin: 0,
    cbdMax: 0,
    thcMg: 2,
    cbdMg: 10,
    plantType: '',
    terpenes: [],
    publishedAt: '2025-12-01T00:00:00Z',
  });
  const data = catalog([flower, vape, edible]);

  it('returns newest products first when there is no query', () => {
    const result = searchCatalog(data, baseOptions);
    expect(result.total).toBe(3);
    expect(result.items.map((p) => p.id)).toEqual(['p2', 'p1', 'p3']);
  });

  it('matches title, brand, terpene, variant, and description tokens', () => {
    expect(searchCatalog(data, { ...baseOptions, q: 'diesel' }).items.map((p) => p.id)).toEqual(['p1']);
    expect(searchCatalog(data, { ...baseOptions, q: 'boxhot' }).items.map((p) => p.id)).toEqual(['p2']);
    expect(searchCatalog(data, { ...baseOptions, q: 'myrcene' }).items.map((p) => p.id)).toEqual(['p2']);
    expect(searchCatalog(data, { ...baseOptions, q: '3.5g' }).items.map((p) => p.id)).toEqual(['p1']);
    expect(searchCatalog(data, { ...baseOptions, q: 'peach gummies' }).items.map((p) => p.id)).toEqual(['p3']);
  });

  it('requires every token to match', () => {
    expect(searchCatalog(data, { ...baseOptions, q: 'sour cart' }).total).toBe(0);
  });

  it('fuzzy-matches typos and flags them', () => {
    const result = searchCatalog(data, { ...baseOptions, q: 'sour diesl' });
    expect(result.fuzzy).toBe(true);
    expect(result.items.map((p) => p.id)).toEqual(['p1']);
  });

  it('corrects typos in any searchable field without requiring an exact fallback', () => {
    const brandTypo = searchCatalog(data, { ...baseOptions, q: 'spinich' });
    expect(brandTypo.fuzzy).toBe(true);
    expect(brandTypo.items.map((p) => p.id)).toEqual(['p1']);

    const edibleTypo = searchCatalog(data, { ...baseOptions, q: 'peach gummis' });
    expect(edibleTypo.fuzzy).toBe(true);
    expect(edibleTypo.items.map((p) => p.id)).toEqual(['p3']);

    const exact = searchCatalog(data, { ...baseOptions, q: 'sour diesel' });
    expect(exact.fuzzy).toBe(false);
    expect(exact.items.map((p) => p.id)).toEqual(['p1']);
  });

  it('applies type filters', () => {
    expect(searchCatalog(data, { ...baseOptions, type: 'Vapes' }).items.map((p) => p.id)).toEqual(['p2']);
    expect(searchCatalog(data, { ...baseOptions, type: 'Edibles' }).items.map((p) => p.id)).toEqual(['p3']);
    expect(searchCatalog(data, { ...baseOptions, type: 'Flower' }).items.map((p) => p.id)).toEqual(['p1']);
  });

  it('restricts to saved ids when savedOnly is set', () => {
    const result = searchCatalog(data, {
      ...baseOptions,
      savedOnly: true,
      savedIds: new Set(['p2']),
    });
    expect(result.items.map((p) => p.id)).toEqual(['p2']);
    expect(searchCatalog(data, { ...baseOptions, savedOnly: true }).total).toBe(0);
  });

  it('sorts by price and name', () => {
    expect(searchCatalog(data, { ...baseOptions, sort: 'price-asc' }).items.map((p) => p.id)).toEqual([
      'p3',
      'p1',
      'p2',
    ]);
    expect(searchCatalog(data, { ...baseOptions, sort: 'price-desc' }).items.map((p) => p.id)).toEqual([
      'p2',
      'p1',
      'p3',
    ]);
    expect(searchCatalog(data, { ...baseOptions, sort: 'name' }).items.map((p) => p.id)).toEqual([
      'p3',
      'p2',
      'p1',
    ]);
  });

  it('does not reuse an index across different catalogs', () => {
    const other = catalog([product({ id: 'other', title: 'Northern Lights', brand: 'Canaca' })]);
    expect(searchCatalog(data, { ...baseOptions, q: 'northern' }).total).toBe(0);
    expect(searchCatalog(other, { ...baseOptions, q: 'northern' }).items.map((p) => p.id)).toEqual(['other']);
    expect(searchCatalog(data, { ...baseOptions, q: 'sour' }).total).toBe(1);
  });
});

describe('catalog helpers', () => {
  it('finds products by id and tolerates missing input', () => {
    const item = product();
    const data = catalog([item]);
    expect(getProductById(data, 'p1')?.title).toBe('Sour Diesel');
    expect(getProductById(data, 'nope')).toBeNull();
    expect(getProductById(null, 'p1')).toBeNull();
    expect(getProductById(data, undefined)).toBeNull();
  });

  it('summarises potency ranges and mg products', () => {
    expect(potencySummary(product())).toEqual({ thc: '20–24% THC', cbd: '' });
    expect(
      potencySummary(product({ thcMin: 0, thcMax: 0, thcMg: 5, cbdMin: 0, cbdMax: 0, cbdMg: 10 })),
    ).toEqual({ thc: '5 mg THC', cbd: '10 mg CBD' });
    expect(potencySummary(product({ thcMin: 22, thcMax: 22, cbdMin: 1, cbdMax: 2 }))).toEqual({
      thc: '22% THC',
      cbd: '1–2% CBD',
    });
  });

  it('formats prices and price ranges in CAD', () => {
    expect(formatPrice(24.99)).toBe('$24.99');
    expect(formatPriceRange(product())).toBe('$24.99');
    expect(formatPriceRange(product({ price: 20, priceMax: 35 }))).toBe('$20.00–$35.00');
  });

  it('exposes type order and fallback labels', () => {
    expect(CATALOG_TYPE_ORDER).toEqual(['Flower', 'Vapes', 'Extracts', 'Edibles']);
    expect(CATALOG_TYPE_ORDER).not.toContain('Accessories');
    expect(CATALOG_TYPE_ORDER).not.toContain('Topicals');
    expect(typeLabel('Vapes')).toBe('Vapes');
    expect(typeLabel('')).toBe('Other');
  });
});

describe('barcode matching', () => {
  const multi = product({
    id: 'multi',
    variants: [
      { title: '3.5g', price: 24.99, grams: 3.5, barcode: '00694144021627' },
      { title: '14g', price: 72.95, grams: 14, barcode: '00694144021634' },
    ],
  });
  const shared = product({
    id: 'shared',
    variants: [
      { title: '5.5g', price: 30, grams: 5.5, barcode: '00628639002938' },
      { title: '7.3g', price: 36, grams: 7.3, barcode: '00628639002938' },
    ],
  });
  const data = catalog([multi, shared]);

  it('normalises GTIN-14, EAN-13, UPC-A and EAN-8 scans to one key', () => {
    expect(normaliseBarcode('00694144021627')).toBe('00694144021627');
    expect(normaliseBarcode('0694144021627')).toBe('00694144021627');
    expect(normaliseBarcode('694144021627')).toBe('00694144021627');
    expect(normaliseBarcode(' 0069-4144 021627 ')).toBe('00694144021627');
    expect(normaliseBarcode('01234565')).toBe('00000001234565');
    expect(normaliseBarcode('123')).toBe('');
    expect(normaliseBarcode('123456789012345')).toBe('');
    expect(normaliseBarcode('not-a-barcode')).toBe('');
  });

  it('pulls the GTIN out of GS1 DataMatrix, Code 128 and DataBar strings', () => {
    const gtin = '00841432014087';
    expect(normaliseBarcode('(01)00841432014087(13)260730(10)033953')).toBe(gtin);
    expect(normaliseBarcode(']C101008414320140871326073010033953')).toBe(gtin);
    expect(normaliseBarcode(']d201008414320140871326073010033953')).toBe(gtin);
    expect(normaliseBarcode(']Q30100841432014087')).toBe(gtin);
    expect(normaliseBarcode('\u001d01008414320140871326073010033953')).toBe(gtin);
    expect(normaliseBarcode('01008414320140871326073010033953')).toBe(gtin);
    expect(normaliseBarcode('(10)033953(01)00841432014087')).toBe(gtin);
    expect(normaliseBarcode('0100841432014087')).toBe(gtin);
  });

  it('normalises GS1 Digital Link QR URLs without mistaking other URLs for GTINs', () => {
    expect(normaliseBarcode('https://id.gs1.org/01/00694144021627/13/260730/10/ABC')).toBe('00694144021627');
    expect(normaliseBarcode('https://ocs.ca/01/0694144021627?10=ABC')).toBe('00694144021627');
    expect(normaliseBarcode('https://id.gs1.org/01/00694144021627?01=00694144021627')).toBe('00694144021627');
    expect(normaliseBarcode('https://ocs.ca/products/sour-diesel?variant=694144021627')).toBe('');
    expect(normaliseBarcode('https://example.com/01/not-a-gtin')).toBe('');
  });

  it('normalises the raw values ZXing reports for each supported format', () => {
    // EAN-13, GS1 DataMatrix (leading FNC1 becomes GS), GS1-128, DataBar Expanded.
    expect(normaliseBarcode('671148601727')).toBe('00671148601727');
    expect(normaliseBarcode('\u001d01008414320140871326073010033953')).toBe('00841432014087');
    expect(normaliseBarcode('\u001d0100841432014087\u001d13260730\u001d10033953')).toBe('00841432014087');
    expect(normaliseBarcode('01008414320140871326073010033953')).toBe('00841432014087');
    expect(normaliseBarcode('(01)00841432014087(13)260730(10)033953')).toBe('00841432014087');
  });

  it('matches OCS product QR links by handle to the default variant', () => {
    const linked = product({
      id: 'linked',
      handle: 'linked-product',
      variants: [
        { title: '3.5g', price: 24.99, grams: 3.5, barcode: '00694144021627' },
        { title: '14g', price: 72.95, grams: 14, barcode: '00694144021634' },
      ],
    });
    const linkData = catalog([linked]);

    expect(findCodeMatches(linkData, 'https://ocs.ca/products/linked-product?variant=12345678901234')).toEqual([
      { product: linked, variant: linked.variants[0] },
    ]);
    expect(findCodeMatches(linkData, 'https://www.ocs.ca/en-ca/products/linked-product')).toEqual([
      { product: linked, variant: linked.variants[0] },
    ]);
    expect(findCodeMatches(linkData, 'https://id.gs1.org/01/00694144021634')).toEqual([
      { product: linked, variant: linked.variants[1] },
    ]);
    expect(findCodeMatches(linkData, 'https://ocs.ca/products/missing')).toEqual([]);
    expect(findCodeMatches(linkData, 'https://example.com/products/linked-product')).toEqual([]);
  });

  it('finds the matching product and variant for any supported scan format', () => {
    expect(findBarcodeMatches(data, '694144021627').map((match) => [match.product.id, match.variant.title])).toEqual([
      ['multi', '3.5g'],
    ]);
    expect(findBarcodeMatches(data, '0694144021634').map((match) => match.variant.title)).toEqual(['14g']);
    expect(findBarcodeMatches(data, '00694144021627')).toHaveLength(1);
    expect(findBarcodeMatches(data, ']C101006941440216271326073010033953')).toHaveLength(1);
    expect(findBarcodeMatches(data, '(01)00694144021627(13)260730')).toHaveLength(1);
    expect(findBarcodeMatches(data, '99999999999999')).toEqual([]);
    expect(findBarcodeMatches(data, '')).toEqual([]);
    expect(findBarcodeMatches(null, '694144021627')).toEqual([]);
  });

  it('uses one canonical display width for product images', () => {
    expect(productImage(product())).toBe('https://cdn.shopify.com/s/files/1/a.jpg?width=500');
    expect(productImage(product(), 1200)).toBe('https://cdn.shopify.com/s/files/1/a.jpg?width=1200');
    expect(withWidth('', 500)).toBe('');
  });

  it('returns every variant when one barcode is shared by two sizes', () => {
    const matches = findBarcodeMatches(data, '628639002938');
    expect(matches.map((match) => match.variant.title)).toEqual(['5.5g', '7.3g']);
  });
});
