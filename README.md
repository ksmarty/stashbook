# Stashbook

A local-first PWA for keeping track of what you consume from the Ontario Cannabis Store. No account, no backend, no analytics — your journal lives in the browser on your device.

## What it does

- **Search the full OCS catalog** — a 4,945-product reference snapshot with brand, format, potency, price, terpenes and product details. Accessories and topicals are excluded. Typo-tolerant fuzzy matching kicks in when a search has no exact hits. The search box and filters sit in a compact bottom dock with results above them.
- **Scan a barcode or QR code** — point the camera at the package and go straight to the log form with the matching product and size selected. Reads EAN/UPC, GS1 DataMatrix (the square codes on most cannabis packaging), GS1-128, GS1 DataBar Expanded and QR codes — including GS1 Digital Link QR URLs and OCS product links, which resolve by GTIN or product handle. The GTIN is extracted from the GS1 application identifiers, so parenthesised labels like `(01)0080047003356(13)260915(10)PDP00009` and Digital Link URLs both find their product. A code shared by two sizes (the same product) opens the first matching size, with the other sizes selectable on the product page; a code shared by different products asks you to search by name. The camera preview stays clean and unobstructed; if the camera is struggling, **Choose a photo** swaps the camera view for a loading screen and decodes the code from a picture in your library with locally bundled `zxing-wasm`, trying rotations, crops and two binarizers to handle glare, angles and low contrast. Live scanning uses the same bundled `zxing-wasm` engine, so QR codes and dense Data Matrix labels decode the same way as uploaded photos. Zoom from 1× to 4× with the slider on the preview or by pinching it: phones that expose optical or digital zoom through the camera API zoom the sensor (up to its own limit, then digitally), while browsers without camera zoom, like iOS Safari and most laptops, crop the centre of the frame for both the preview and the decoder. Tapping the zoomed preview still focuses on the point you tapped. The camera is requested inside the scan tap so the browser treats it as a user gesture and remembers the permission for Stashbook; the last-used lens is stored on-device so repeat scans don't re-prompt or flip cameras.
- **Log what you consumed** — a compact form that fits a phone screen without scrolling: swipe or drag across the stars for a half-step rating from **0 to 5** (including zero stars for a bad buy), notes that grow as you type (the 2,000-character counter only appears near the limit), the date at the bottom, the exact variant, a dosage note, and where you bought it. Clearing the rating leaves the entry unrated until you pick a value. The **Bought from** field autocompletes every OCS Authorized Cannabis Store — 1,312 shops across 324 cities — while still accepting any free text you type; recent stores are surfaced first, and the saved journal entry links its store location to Google Maps. Save and Cancel stay pinned to the bottom of the screen.
- **Browse your journal** — list and gallery views with a bottom search dock matching the catalog (search, type chips, rating including a **0 stars** filter, and sort) and an icon-only list/gallery toggle. A search with no matches offers to carry the query straight into the full catalog.
- **Explore related products** — every product page ends with a similar-products row scored from the same brand, format, flavour and terpenes, with one-tap saving to the try list.
- **Keep a try list** — save catalog products for later; saved items show whether you have already logged them.
- **Look closer** — tap any product photo to open a full-screen viewer with pinch, wheel and button zoom up to 3×. Page-level zoom is locked so the app stays put; only the image zooms.
- **Works offline** — the app shell and the catalog snapshot are precached by a service worker; product images are cached as you view them, using one canonical width per image and an in-memory blob cache so switching pages does not re-download them.
- **Own your data** — export a JSON backup, send it to iCloud Drive/Files with the iOS share sheet, import it on another device, or clear everything from Settings.

## Data and privacy

Everything you create is stored in `localStorage` on this device:

- `stashbook.entries.v2` — consumption entries (old `stashbook.entries.v1` data is migrated on first load)
- `stashbook.saved.v1` — saved catalog products
- `stashbook.view.v1` — journal list/gallery preference
- `stashbook.recent-dealers.v1` — your last eight chosen stores, used to rank **Bought from** suggestions

The only network requests are for the app itself, the bundled `catalog.json` and `dealers.json`, and OCS product images hosted on `cdn.shopify.com`. Nothing is sent anywhere. Store suggestions come from the local snapshot, so the field works offline.

## The OCS catalog

`public/catalog.json` is a snapshot built from the public OCS storefront feed (`https://ocs.ca/products.json`). The current snapshot was fetched on 2026-12-21 and contains 4,945 products across 685 brands. The snapshot is a full catalog reference, not a live stock checker — products are kept whether or not they were available at fetch time. Accessories and topicals are dropped while building the snapshot because they are not consumables, and OCS's live Shopify QA fixtures (`Test …` items priced under $1) are dropped too; real products such as Test Kitchen Live Resin stay in.

The catalog refreshes automatically every Monday at 09:17 UTC through `.github/workflows/refresh-catalog.yml`, which commits a new `public/catalog.json` only when its contents changed. Trigger it by hand from the Actions tab with **Refresh OCS catalog → Run workflow**. To refresh it locally and commit it yourself:

```bash
npm run refresh-catalog
```

The script walks every page of the feed, normalises the fields Stashbook uses, drops accessories, topicals and test fixtures, and overwrites `public/catalog.json`. Each variant carries the barcode from its OCS SKU (normalised to a zero-padded GTIN-14), which is what the scanner matches against. Rebuild or restart the dev server afterwards so the new snapshot is served and precached.

## Dealer autocomplete

`public/dealers.json` is built from the OCS Authorized Cannabis Stores locator (`https://ocs.ca/pages/store-data`). The current snapshot holds 1,312 stores under 943 shop names in 324 cities. Chain names are qualified with the city (and street address when two shops share both) so every suggestion is a distinct, readable value; the online OCS store is included. Refresh it with:

```bash
npm run refresh-dealers
```

## Tests

The Vitest suite covers catalog scoring and typo matching, GS1/QR barcode normalisation and OCS product-link matching, entry filtering and stats (including zero-star ratings), storage validation, migration and export/import failure paths, dealer indexing/search and Maps matching, and camera zoom helpers (79 tests across 7 files).

```bash
npm test
```

## Stack

React 19, TypeScript, Vite, React Router, `vite-plugin-pwa` (Workbox), Vitest, and `zxing-wasm` (wasm bundled locally) for both live camera scanning and barcode/QR photos. Icons from `lucide-react`; fonts (Fraunces, DM Sans) are bundled locally.

## Commands

```bash
npm install
npm run dev             # local dev server
npm run build           # typecheck + production build + service worker
npm run preview         # serve the production build (test install/offline here)
npm run typecheck
npm run lint
npm test                # unit tests
npm run refresh-catalog # rebuild public/catalog.json from OCS
npm run refresh-dealers # rebuild public/dealers.json from the OCS store locator
```

## PWA and offline

Run `npm run build && npm run preview`, open the preview URL, and install from the browser menu (or Add to Home Screen on mobile). When the app is opened outside standalone mode, a one-time install prompt appears after a second: Chrome/Edge get a native **Install app** button when the browser offers its install event, and other browsers get the matching menu or iOS Share → Add to Home Screen steps. Dismissing it hides it for the rest of the browser session; it never shows inside the installed app. The build generates `dist/manifest.webmanifest` and `dist/sw.js`; the service worker precaches the app shell and the catalog, serves `/journal`, `/saved`, `/settings` and product routes through the navigation fallback, and caches OCS product images with a 90-day, 1,500-entry cap. Product cards and thumbnails request one canonical width (`width=500`); the zoom viewer fetches `width=1200` only when opened. Loaded images are kept as blob URLs in a bounded memory cache (200 entries) for the life of the tab, so navigating between Catalog and Journal reuses them instead of hitting the network. Barcode matching uses the precached catalog, so scanning works offline; the camera itself requires HTTPS (or localhost).

The dev server also enables the service worker (`devOptions` in `vite.config.ts`), so product images are cached while testing against the dev preview as well; its generated `dev-dist/` folder is ignored by git and ESLint. On iOS, the home-screen status bar is configured as `default` (not `black-translucent`) so standalone pages never sit under the status bar or Dynamic Island; iOS caches the status-bar style at install time, so remove and re-add the home-screen icon after changing it. An existing install that still has the old style shows a dismissible in-app notice explaining the reinstall.

## Project layout

```
public/catalog.json        OCS snapshot precached by the service worker
public/dealers.json        OCS Authorized Cannabis Stores snapshot
scripts/refresh-catalog.mjs  rebuilds the catalog snapshot from ocs.ca
.github/workflows/refresh-catalog.yml  refreshes the catalog weekly
scripts/refresh-dealers.mjs  rebuilds the dealer snapshot from the OCS store locator
src/lib/                   catalog + fuzzy search, storage, entry helpers, related products, dealers, colocated tests
src/hooks/                 catalog loading, install prompt, toast, online status
src/components/            product cards, star rating, barcode scanner, dealer autocomplete, image zoom, install dialog, nav
src/pages/                 catalog, product detail, log entry, journal, entry, saved, settings
```
