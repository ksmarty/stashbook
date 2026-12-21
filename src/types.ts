export type ProductVariant = {
  title: string;
  price: number;
  available: boolean;
  grams: number;
  /** GTIN/UPC printed on the package, digits only. Absent in older snapshots. */
  barcode?: string;
};

export type Product = {
  id: string;
  handle: string;
  title: string;
  brand: string;
  type: string;
  subcategory: string;
  subsubcategory: string;
  description: string;
  images: string[];
  variants: ProductVariant[];
  price: number;
  priceMax: number;
  available: boolean;
  thcMin: number;
  thcMax: number;
  cbdMin: number;
  cbdMax: number;
  thcMg: number;
  cbdMg: number;
  plantType: string;
  potency: string;
  terpenes: string[];
  cannabinoidRatio: string;
  licensedProducer: string;
  ontarioGrown: boolean;
  publishedAt: string;
};

export type CatalogMeta = {
  schemaVersion: number;
  source: string;
  sourceName: string;
  fetchedAt: string;
  productCount: number;
  availableCount: number;
  brandCount: number;
  typeCounts: Record<string, number>;
};

export type Catalog = {
  meta: CatalogMeta;
  products: Product[];
};

export type ConsumptionEntry = {
  id: string;
  productId: string;
  productHandle: string;
  productTitle: string;
  productBrand: string;
  productType: string;
  productImage: string;
  variantTitle: string;
  /** Null means unrated; 0 is a real zero-star rating; otherwise 0.5–5 in half-star steps. */
  rating: number | null;
  comment: string;
  /** Where the product was bought. Empty string when not recorded. */
  purchasedFrom: string;
  /** Optional free-text dose, e.g. "10 mg" or "0.3 g". Empty when not recorded. */
  dosage: string;
  /** Local calendar date, YYYY-MM-DD. */
  consumedOn: string;
  createdAt: string;
  updatedAt: string;
};

export type EntryDraft = {
  productId: string;
  productHandle: string;
  productTitle: string;
  productBrand: string;
  productType: string;
  productImage: string;
  variantTitle: string;
  rating: number | null;
  comment: string;
  purchasedFrom: string;
  dosage: string;
  consumedOn: string;
};

export type StashState = {
  entries: ConsumptionEntry[];
  saved: string[];
};

export type Result<T = void> = { ok: true; value: T } | { ok: false; error: string };

export type ExportPayload = {
  app: 'stashbook';
  version: 2;
  exportedAt: string;
  entries: ConsumptionEntry[];
  saved: string[];
};
