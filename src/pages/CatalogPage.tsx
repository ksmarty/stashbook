import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ScanBarcode, Search, SearchX, SlidersHorizontal, TriangleAlert, X } from 'lucide-react';
import { useCatalog } from '../hooks/useCatalog';
import { useStash } from '../hooks/useStash';
import { useToast } from '../hooks/toast';
import { CATALOG_TYPE_ORDER, findBarcodeMatches, searchCatalog, typeLabel } from '../lib/catalog';
import type { CatalogSort } from '../lib/catalog';
import { toggleSaved } from '../lib/storage';
import { ProductCard } from '../components/ProductCard';
import { EmptyState } from '../components/EmptyState';
import { BarcodeScanner } from '../components/BarcodeScanner';
import { requestCameraStream } from '../lib/camera';

const PAGE_SIZE = 48;

const SORTS: Array<{ value: CatalogSort; label: string }> = [
  { value: 'relevance', label: 'Best match' },
  { value: 'newest', label: 'Newest first' },
  { value: 'price-asc', label: 'Price: low to high' },
  { value: 'price-desc', label: 'Price: high to low' },
  { value: 'name', label: 'Name A–Z' },
];

const numberFormat = new Intl.NumberFormat('en-CA');

function CatalogSkeleton() {
  return (
    <div className="product-grid" aria-hidden="true">
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className="product-card skeleton-card">
          <div className="skeleton skeleton-media" />
          <div className="card-body">
            <div className="skeleton skeleton-line short" />
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line medium" />
            <div className="skeleton skeleton-line short" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function CatalogPage() {
  const { catalog, loading, error, retry } = useCatalog();
  const { saved } = useStash();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerStream, setScannerStream] = useState<Promise<MediaStream> | null>(null);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const scanButtonRef = useRef<HTMLButtonElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const query = params.get('q') ?? '';
  const type = params.get('type') ?? '';
  const sort = (params.get('sort') as CatalogSort | null) ?? 'relevance';
  const inStockOnly = params.get('stock') === '1';
  const deferredQuery = useDeferredValue(query);
  const savedSet = useMemo(() => new Set(saved), [saved]);

  const updateParam = (key: string, value: string, fallback?: string) => {
    setVisible(PAGE_SIZE);
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (!value || value === fallback) next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true },
    );
  };

  const clearFilters = () => {
    setVisible(PAGE_SIZE);
    setParams(new URLSearchParams(), { replace: true });
  };

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Blurring is what tells iOS and Android to dismiss the keyboard; scrolling
    // happens on the next frame so the viewport has already resized.
    searchInputRef.current?.blur();
    window.requestAnimationFrame(() => {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const openScanner = () => {
    setScanMessage(null);
    // Request inside the click handler so iOS treats the permission prompt as
    // part of a user gesture and remembers the grant for the site.
    const stream = requestCameraStream();
    void stream.catch(() => {});
    setScannerStream(stream);
    setScannerOpen(true);
  };

  const closeScanner = () => {
    setScannerOpen(false);
    setScannerStream(null);
    setScanMessage(null);
    window.requestAnimationFrame(() => scanButtonRef.current?.focus());
  };

  const handleBarcode = (raw: string) => {
    if (!catalog) {
      setScanMessage('The catalog is still loading. Try that barcode again in a moment.');
      return;
    }

    const matches = findBarcodeMatches(catalog, raw);
    if (matches.length === 0) {
      setScanMessage(`No OCS product matches barcode ${raw}. Try another barcode, or close and search by name.`);
      return;
    }

    const productIds = new Set(matches.map((match) => match.product.id));
    if (productIds.size > 1) {
      const first = matches[0]?.product;
      const sameProduct = matches.every(
        (match) =>
          match.product.title === first?.title && match.product.brand === first?.brand,
      );
      if (!sameProduct) {
        setScanMessage('That barcode matches more than one product. Close the scanner and search by name.');
        return;
      }
    }

    const match = matches.find((candidate) => candidate.variant.available) ?? matches[0];
    if (!match) return;

    setScannerOpen(false);
    setScanMessage(null);
    navigate(`/log/${match.product.id}?variant=${encodeURIComponent(match.variant.title)}`);
  };

  const result = useMemo(() => {
    if (!catalog) return null;
    return searchCatalog(catalog, {
      q: deferredQuery,
      type,
      sort,
      inStockOnly,
      savedIds: savedSet,
    });
  }, [catalog, deferredQuery, type, sort, inStockOnly, savedSet]);

  const handleToggleSaved = (productId: string) => {
    const outcome = toggleSaved(productId);
    if (!outcome.ok) {
      toast(outcome.error, 'error');
      return;
    }
    if (outcome.value) toast('Saved to your try list.', 'success');
  };

  const resultCount = result?.items.length ?? 0;

  // The app scrolls inside .app-main rather than the document, so the
  // observer's default viewport still clips against that scroll container.
  // Re-observing whenever `visible` changes lets a tall screen keep filling
  // until the sentinel drops out of the preload margin.
  useEffect(() => {
    if (resultCount <= visible) return;
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setVisible((current) => Math.min(resultCount, current + PAGE_SIZE));
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [visible, resultCount]);

  const typeCounts = catalog?.meta.typeCounts ?? {};
  const typeOptions = CATALOG_TYPE_ORDER.filter((t) => (typeCounts[t] ?? 0) > 0);
  const hasFilters = Boolean(query.trim() || type || sort !== 'relevance' || inStockOnly);
  const isUpdating = query !== deferredQuery;

  return (
    <div className="page catalog-page">
      <h1 className="sr-only">Search the OCS catalog</h1>

      <div ref={resultsRef} className="catalog-results">
        {result && (
          <>
            <div className="result-line">
              <p aria-live="polite">
                {result.total > 0 ? (
                  <>
                    <strong>{numberFormat.format(result.total)}</strong>{' '}
                    {result.total === 1 ? 'product' : 'products'}
                    {deferredQuery.trim() && (
                      <>
                        {' '}
                        for “<span className="result-query">{deferredQuery.trim()}</span>”
                      </>
                    )}
                    {type && <> in {typeLabel(type)}</>}
                    {inStockOnly && <> · in stock only</>}
                  </>
                ) : (
                  <>No matches</>
                )}
              </p>
              {hasFilters && (
                <button type="button" className="text-btn" onClick={clearFilters}>
                  Clear search &amp; filters
                </button>
              )}
            </div>

            {result.fuzzy && (
              <p className="fuzzy-note">
                No exact matches for “{deferredQuery.trim()}” — showing the closest products instead.
              </p>
            )}
          </>
        )}

        {loading && !catalog ? (
          <CatalogSkeleton />
        ) : error ? (
          <EmptyState
            icon={<TriangleAlert size={30} />}
            title="Couldn’t load the OCS catalog"
            description={`${error} Check your connection and try again.`}
            actions={
              <button type="button" className="btn btn-primary" onClick={retry}>
                Try again
              </button>
            }
          />
        ) : result ? (
          result.items.length === 0 ? (
            <EmptyState
              icon={<SearchX size={30} />}
              title="No products match"
              description="Try a shorter search or clear a filter."
              actions={
                <button type="button" className="btn btn-secondary" onClick={clearFilters}>
                  Clear search &amp; filters
                </button>
              }
            />
          ) : (
            <>
              <section className={`product-grid${isUpdating ? ' is-updating' : ''}`} aria-label="Catalog results">
                {result.items.slice(0, visible).map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    saved={savedSet.has(product.id)}
                    onToggleSaved={() => handleToggleSaved(product.id)}
                  />
                ))}
              </section>
              {visible < result.items.length && (
                <div className="load-more auto-load" ref={sentinelRef}>
                  <p>
                    Showing {numberFormat.format(Math.min(visible, result.items.length))} of{' '}
                    {numberFormat.format(result.items.length)}
                  </p>
                  <span className="scroll-loader" aria-hidden="true" />
                </div>
              )}
              {catalog && (
                <p className="catalog-footnote">
                  <a href={catalog.meta.source.replace('/products.json', '')} target="_blank" rel="noreferrer">
                    OCS.ca
                  </a>{' '}
                  snapshot · {new Date(catalog.meta.fetchedAt).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' })}
                </p>
              )}
            </>
          )
        ) : null}
      </div>

      <section className="catalog-dock" aria-label="Search the OCS catalog">
        <form className="search-row catalog-search" role="search" onSubmit={handleSearchSubmit}>
          <label className="search-field">
            <Search size={18} aria-hidden="true" />
            <span className="sr-only">Search the OCS catalog</span>
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(event) => updateParam('q', event.target.value)}
              placeholder="Search products, brands, strains…"
              autoComplete="off"
              enterKeyHint="search"
            />
            {query && (
              <button
                type="button"
                className="search-clear"
                onClick={() => {
                  updateParam('q', '');
                  searchInputRef.current?.focus();
                }}
                aria-label="Clear search"
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </label>
          <button
            ref={scanButtonRef}
            type="button"
            className="icon-btn scan-btn"
            onClick={openScanner}
            aria-label="Scan a barcode"
            title="Scan a barcode"
          >
            <ScanBarcode size={19} aria-hidden="true" />
          </button>
        </form>

        <div className="filter-row">
          <div className="chip-row" role="group" aria-label="Filter by product type">
            <button
              type="button"
              className={`chip${type === '' ? ' active' : ''}`}
              aria-pressed={type === ''}
              onClick={() => updateParam('type', '')}
            >
              All
              {catalog && <span className="chip-count">{numberFormat.format(catalog.meta.productCount)}</span>}
            </button>
            {typeOptions.map((option) => (
              <button
                key={option}
                type="button"
                className={`chip${type === option ? ' active' : ''}`}
                aria-pressed={type === option}
                onClick={() => updateParam('type', option)}
              >
                {typeLabel(option)}
                <span className="chip-count">{numberFormat.format(typeCounts[option] ?? 0)}</span>
              </button>
            ))}
          </div>
          <div className="select-row">
            <button
              type="button"
              className={`chip stock-toggle${inStockOnly ? ' active' : ''}`}
              aria-pressed={inStockOnly}
              onClick={() => updateParam('stock', inStockOnly ? '' : '1')}
            >
              <span className="stock-dot" aria-hidden="true" />
              In stock
            </button>
            <label className="select-field">
              <SlidersHorizontal size={16} aria-hidden="true" />
              <span className="sr-only">Sort catalog results</span>
              <select value={sort} onChange={(event) => updateParam('sort', event.target.value, 'relevance')}>
                {SORTS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </section>

      {scannerOpen && (
        <BarcodeScanner
          onClose={closeScanner}
          onDetected={handleBarcode}
          message={scanMessage}
          initialStream={scannerStream}
        />
      )}
    </div>
  );
}
