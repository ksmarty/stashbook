#!/usr/bin/env node
/**
 * Builds public/dealers.json from the OCS store locator.
 *
 * Usage: npm run refresh-dealers
 *
 * OCS publishes every Authorized Cannabis Store at /pages/store-data, paginated
 * by a theme-specific page_param token (for example page_56634892). The page is
 * fetched once to learn the token and page count, then every page is walked,
 * deduplicated by store id, and trimmed to the fields the autocomplete needs.
 */
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE = 'https://ocs.ca/pages/store-data';
const MAX_PAGES = 100;
const USER_AGENT = 'StashbookDealerBuilder/1.0 (+local-first cannabis journal)';
const OUT_FILE = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'dealers.json');

function cleanText(input) {
  return typeof input === 'string' ? input.replace(/\s+/g, ' ').trim() : '';
}

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

async function fetchPage(page, pageParam) {
  const url = page === 1 ? SOURCE : `${SOURCE}?${pageParam}=${page}`;
  let lastError;
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { Accept: '*/*', 'User-Agent': USER_AGENT },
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
      if (!payload || !Array.isArray(payload.stores)) {
        throw new Error('response did not contain a stores array');
      }
      return payload;
    } catch (error) {
      lastError = error;
      console.warn(`  page ${page}: attempt ${attempt} failed (${error.message})`);
      if (attempt < 4) await sleep(attempt * 1200);
    }
  }
  throw new Error(`Failed to fetch ${url}: ${lastError?.message ?? 'unknown error'}`);
}

function normaliseStore(raw) {
  const name = cleanText(raw?.title);
  const city = cleanText(raw?.city);
  const address = [cleanText(raw?.address1), cleanText(raw?.address2)].filter(Boolean).join(', ');
  if (!name || !city) return null;
  return { name, city, address };
}

async function main() {
  console.log(`Fetching OCS dealer list from ${SOURCE} ...`);
  const first = await fetchPage(1, 'page');
  const pageParam = typeof first.page_param === 'string' && first.page_param ? first.page_param : 'page';
  const totalPages = Math.min(MAX_PAGES, Math.max(1, Number(first.pages) || 1));

  const rawStores = [];
  const seenIds = new Set();
  const collect = (stores) => {
    let fresh = 0;
    for (const store of Array.isArray(stores) ? stores : []) {
      const id = String(store?.id ?? '');
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);
      rawStores.push(store);
      fresh += 1;
    }
    return fresh;
  };

  collect(first.stores);
  console.log(`  page 1/${totalPages}: ${rawStores.length} stores`);
  for (let page = 2; page <= totalPages; page += 1) {
    const payload = await fetchPage(page, pageParam);
    const fresh = collect(payload.stores);
    console.log(`  page ${page}/${totalPages}: ${fresh} new (${rawStores.length} total)`);
    if (fresh === 0) break;
  }

  if (rawStores.length < 500) {
    throw new Error(`Only ${rawStores.length} stores fetched — refusing to overwrite the dealer list.`);
  }

  const stores = rawStores
    .map(normaliseStore)
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name, 'en-CA') || a.city.localeCompare(b.city, 'en-CA'));

  if (stores.length < rawStores.length * 0.95) {
    throw new Error(`Too many stores failed normalisation (${stores.length}/${rawStores.length}).`);
  }

  const payload = {
    meta: {
      schemaVersion: 1,
      source: SOURCE,
      sourceName: 'OCS Authorized Cannabis Stores',
      fetchedAt: new Date().toISOString(),
      storeCount: stores.length,
      chainCount: new Set(stores.map((store) => store.name)).size,
      cityCount: new Set(stores.map((store) => store.city)).size,
    },
    stores,
  };

  await mkdir(dirname(OUT_FILE), { recursive: true });
  await writeFile(OUT_FILE, JSON.stringify(payload), 'utf8');
  console.log(
    `Wrote ${stores.length} stores (${payload.meta.chainCount} names, ${payload.meta.cityCount} cities) to ${OUT_FILE}`,
  );
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
