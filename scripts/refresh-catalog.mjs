#!/usr/bin/env node
/**
 * Builds public/catalog.json from the public OCS Shopify catalog.
 *
 * Usage: npm run refresh-catalog
 *
 * OCS exposes its storefront catalog at https://ocs.ca/products.json (250 products
 * per page). This script walks every page, normalises the fields Stashbook uses,
 * and writes one compact snapshot the PWA precaches for offline search.
 */
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE = 'https://ocs.ca/products.json';
const PAGE_SIZE = 250;
const MAX_PAGES = 100;
const MAX_IMAGES = 6;
const EXCLUDED_TYPES = new Set(['Accessories', 'Topicals']);
// OCS leaves a few Shopify QA fixtures live at a couple of cents each. A real
// low-priced product is possible, so only "Test …" titles under $1 are dropped.
const TEST_FIXTURE_MAX_PRICE = 1;
const USER_AGENT = 'StashbookCatalogBuilder/1.0 (+local-first cannabis journal)';
const OUT_FILE = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'catalog.json');

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  ldquo: '“',
  rdquo: '”',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  trade: '™',
  reg: '®',
  copy: '©',
  deg: '°',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  times: '×',
};

function decodeEntities(input) {
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&([a-z][a-z0-9]+);/gi, (match, name) => NAMED_ENTITIES[name.toLowerCase()] ?? match);
}

function cleanText(input) {
  if (typeof input !== 'string') return '';
  return decodeEntities(
    input
      .replace(/<\s*(br|\/p|\/div|\/li|\/h[1-6])\s*\/?>/gi, ' ')
      .replace(/<[^>]*>/g, ' '),
  )
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tagValue(tags, key) {
  const prefix = `${key}--`;
  const hit = tags.find((t) => typeof t === 'string' && t.startsWith(prefix));
  return hit ? hit.slice(prefix.length).trim() : '';
}

function tagValues(tags, key) {
  const prefix = `${key}--`;
  return tags
    .filter((t) => typeof t === 'string' && t.startsWith(prefix))
    .map((t) => t.slice(prefix.length).trim())
    .filter(Boolean);
}

function toNumber(value) {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? n : 0;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

/**
 * OCS stores each variant's GTIN/UPC in the SKU column (e.g. "00694144021627").
 * Keep the digits as printed; matching strips leading zeros so a 12-digit UPC-A
 * scan still hits its zero-padded GTIN-14.
 */
function normaliseBarcode(value) {
  const digits = typeof value === 'string' ? value.replace(/\D/g, '') : '';
  return digits.length >= 8 && digits.length <= 14 ? digits : '';
}

function extractMg(text, cannabinoid) {
  const patterns = [
    new RegExp(`(\\d+(?:\\.\\d+)?)\\s*mg\\s*(?:of\\s*)?${cannabinoid}\\b`, 'i'),
    new RegExp(`\\b${cannabinoid}\\s*[:\\-]?\\s*(\\d+(?:\\.\\d+)?)\\s*mg\\b`, 'i'),
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      const value = Number.parseFloat(match[1]);
      if (Number.isFinite(value) && value > 0) return value;
    }
  }
  return 0;
}

function normaliseProduct(raw) {
  const tags = Array.isArray(raw.tags) ? raw.tags.filter((t) => typeof t === 'string') : [];
  const title = cleanText(raw.title);
  const brand = cleanText(raw.vendor);
  const description = cleanText(raw.body_html);
  const type = cleanText(raw.product_type) || tagValue(tags, 'category') || 'Other';
  const subcategory = tagValue(tags, 'subcategory');
  const subsubcategory = tagValue(tags, 'subsubcategory');
  const plantType = tagValue(tags, 'plant_type');
  const potency = tagValue(tags, 'potency_thc');
  const cannabinoidRatio = tagValue(tags, 'cannabinoid_ratio');
  const licensedProducer = tagValue(tags, 'licensed_producer');

  const variants = (Array.isArray(raw.variants) ? raw.variants : [])
    .map((v) => ({
      title: cleanText(v.title) || 'Default',
      price: round2(toNumber(v.price)),
      grams: Number.isFinite(Number(v.grams)) ? Number(v.grams) : 0,
      barcode: normaliseBarcode(v.sku),
    }))
    .filter((v) => v.price >= 0);

  if (!variants.length) return null;

  const prices = variants.map((v) => v.price);
  const images = (Array.isArray(raw.images) ? raw.images : [])
    .map((img) => (typeof img?.src === 'string' ? img.src : ''))
    .filter((src) => src.startsWith('https://'))
    .slice(0, MAX_IMAGES);

  const thcMin = toNumber(tagValue(tags, 'thc_content_min'));
  const thcMax = toNumber(tagValue(tags, 'thc_content_max'));
  const cbdMin = toNumber(tagValue(tags, 'cbd_content_min'));
  const cbdMax = toNumber(tagValue(tags, 'cbd_content_max'));
  const searchableForMg = `${title} ${description}`;

  const handle = typeof raw.handle === 'string' ? raw.handle.trim() : '';
  if (!handle || !title) return null;

  return {
    id: String(raw.id),
    handle,
    title,
    brand,
    type,
    subcategory,
    subsubcategory,
    description,
    images,
    variants,
    price: round2(Math.min(...prices)),
    priceMax: round2(Math.max(...prices)),
    thcMin,
    thcMax,
    cbdMin,
    cbdMax,
    thcMg: thcMax === 0 ? extractMg(searchableForMg, 'THC') : 0,
    cbdMg: cbdMax === 0 ? extractMg(searchableForMg, 'CBD') : 0,
    plantType,
    potency,
    terpenes: tagValues(tags, 'terpenes').slice(0, 8),
    cannabinoidRatio,
    licensedProducer,
    ontarioGrown: tags.includes('ontario_grown'),
    publishedAt: typeof raw.published_at === 'string' ? raw.published_at : '',
  };
}

function isTestFixture(product) {
  return product.price < TEST_FIXTURE_MAX_PRICE && /^test\b/i.test(product.title);
}

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

async function fetchPage(page) {
  const url = `${SOURCE}?limit=${PAGE_SIZE}&page=${page}`;
  let lastError;
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(30_000),
      });
      if (response.status === 429 || response.status >= 500) {
        const retryAfter = Number.parseFloat(response.headers.get('retry-after') ?? '');
        const waitMs = Number.isFinite(retryAfter) ? retryAfter * 1000 : attempt * 1500;
        console.warn(`  page ${page}: HTTP ${response.status}, retrying in ${Math.round(waitMs)}ms`);
        await sleep(waitMs);
        continue;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      if (!payload || !Array.isArray(payload.products)) {
        throw new Error('response did not contain a products array');
      }
      return payload.products;
    } catch (error) {
      lastError = error;
      console.warn(`  page ${page}: attempt ${attempt} failed (${error.message})`);
      if (attempt < 4) await sleep(attempt * 1200);
    }
  }
  throw new Error(`Failed to fetch ${url}: ${lastError?.message ?? 'unknown error'}`);
}

async function main() {
  console.log(`Fetching OCS catalog from ${SOURCE} ...`);
  const rawProducts = [];
  const seenIds = new Set();
  let emptyStreak = 0;

  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const products = await fetchPage(page);
    if (products.length === 0) {
      emptyStreak += 1;
      if (emptyStreak >= 2) break;
      continue;
    }
    emptyStreak = 0;
    let fresh = 0;
    for (const product of products) {
      const id = String(product?.id ?? '');
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);
      rawProducts.push(product);
      fresh += 1;
    }
    console.log(`  page ${page}: ${products.length} products (${fresh} new, ${rawProducts.length} total)`);
    if (products.length < PAGE_SIZE) {
      // A short page is the last page; one confirmation request avoids relying on it.
      continue;
    }
  }

  if (rawProducts.length < 100) {
    throw new Error(`Only ${rawProducts.length} products fetched — refusing to overwrite the catalog.`);
  }

  const normalised = rawProducts.map(normaliseProduct).filter(Boolean);
  if (normalised.length < rawProducts.length * 0.95) {
    throw new Error(`Too many products failed normalisation (${normalised.length}/${rawProducts.length}).`);
  }

  const products = normalised.filter(
    (product) => !EXCLUDED_TYPES.has(product.type) && !isTestFixture(product),
  );

  const typeCounts = {};
  for (const product of products) {
    typeCounts[product.type] = (typeCounts[product.type] ?? 0) + 1;
  }

  const catalog = {
    meta: {
      schemaVersion: 1,
      source: SOURCE,
      sourceName: 'Ontario Cannabis Store',
      fetchedAt: new Date().toISOString(),
      productCount: products.length,
      brandCount: new Set(products.map((p) => p.brand).filter(Boolean)).size,
      typeCounts,
    },
    products,
  };

  await mkdir(dirname(OUT_FILE), { recursive: true });
  await writeFile(OUT_FILE, JSON.stringify(catalog), 'utf8');
  console.log(
    `Wrote ${products.length} products (${catalog.meta.brandCount} brands) to ${OUT_FILE}`,
  );
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
