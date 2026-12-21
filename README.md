# Stashbook

A local-first PWA for keeping track of what you consume from the Ontario Cannabis Store. No account, no backend, no analytics — your journal lives in the browser on your device.

## What it does

- **Search the full OCS catalog** — 4,993 products with brand, format, potency, price, availability, terpenes and product details. Accessories and topicals are excluded. Typo-tolerant fuzzy matching kicks in when a search has no exact hits, and search suggestions are gone — the search box is the first thing on the page.
- **Scan a barcode** — point the camera at the package and go straight to the log form with the matching product and size selected. Reads EAN/UPC, GS1 DataMatrix (the square codes on most cannabis packaging), GS1-128 and GS1 DataBar Expanded (including stacked), extracting the GTIN from the GS1 application identifiers. A barcode shared by two sizes (the same product) opens the in-stock size; a barcode shared by different products asks you to search by name.
- **Log what you consumed** — half-star ratings (0.5–5), a comment up to 2,000 characters, the date, the exact variant, where you bought it, and an optional dosage note.
- **Browse your journal** — list and gallery views with search, type and rating filters, and sorting.
- **Keep a try list** — save catalog products for later; saved items show whether you have already logged them.
- **Look closer** — tap any product photo to open a full-screen viewer with pinch, wheel and button zoom up to 3×. Page-level zoom is locked so the app stays put; only the image zooms.
- **Works offline** — the app shell and the catalog snapshot are precached by a service worker; product images are cached as you view them.
- **Own your data** — export a JSON backup, import it on another device, or clear everything from Settings.

## Data and privacy

Everything you create is stored in `localStorage` under two keys:

- `stashbook.entries.v1` — consumption entries
- `stashbook.saved.v1` — saved catalog products

The only network requests are for the app itself, the bundled `catalog.json`, and OCS product images hosted on `cdn.shopify.com`. Nothing is sent anywhere.

## The OCS catalog

`public/catalog.json` is a snapshot built from the public OCS storefront feed (`https://ocs.ca/products.json`). The current snapshot was fetched on 2026-12-21 and contains 4,993 products (1,544 marked available at fetch time) across 697 brands. Accessories and topicals are dropped while building the snapshot because they are not consumables.

Refresh it whenever you want current listings and stock:

```bash
npm run refresh-catalog
```

The script walks every page of the feed, normalises the fields Stashbook uses, drops accessories and topicals, and overwrites `public/catalog.json`. Each variant carries the barcode from its OCS SKU (normalised to a zero-padded GTIN-14), which is what the scanner matches against. Rebuild or restart the dev server afterwards so the new snapshot is served and precached.

## Stack

React 19, TypeScript, Vite, React Router, `vite-plugin-pwa` (Workbox), Vitest, `@zxing/browser` + `@zxing/library` for camera scanning. Icons from `lucide-react`; fonts (Fraunces, DM Sans) are bundled locally.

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
```

## PWA and offline

Run `npm run build && npm run preview`, open the preview URL, and install from the browser menu (or Add to Home Screen on mobile). The build generates `dist/manifest.webmanifest` and `dist/sw.js`; the service worker precaches the app shell and the catalog, serves `/journal`, `/saved`, `/settings` and product routes through the navigation fallback, and caches OCS product images with a 30-day, 500-entry cap. Barcode matching uses the precached catalog, so scanning works offline; the camera itself requires HTTPS (or localhost).

## Project layout

```
public/catalog.json        OCS snapshot precached by the service worker
scripts/refresh-catalog.mjs  rebuilds the snapshot from ocs.ca
src/lib/                   catalog + fuzzy search, storage, entry helpers, colocated tests
src/hooks/                 catalog loading, toast, online status
src/components/            product cards, star rating, barcode scanner, nav
src/pages/                 catalog, product detail, log entry, journal, entry, saved, settings
```
