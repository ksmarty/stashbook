import { useDeferredValue, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, SearchX, SlidersHorizontal, TriangleAlert, X } from 'lucide-react';
import { useCatalog } from '../hooks/useCatalog';
import { useStash } from '../hooks/useStash';
import { useToast } from '../hooks/toast';
import { CATALOG_TYPE_ORDER, searchCatalog, typeLabel } from '../lib/catalog';
import type { CatalogSort } from '../lib/catalog';
import { toggleSaved } from '../lib/storage';
import { ProductCard } from '../components/ProductCard';
import { EmptyState } from '../components/EmptyState';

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
  const [params, setParams] = useSearchParams();
  const [visible, setVisible] = useState(PAGE_SIZE);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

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

  const typeCounts = catalog?.meta.typeCounts ?? {};
  const typeOptions = CATALOG_TYPE_ORDER.filter((t) => (typeCounts[t] ?? 0) > 0);
  for (const t of Object.keys(typeCounts)) {
    if (!typeOptions.includes(t) && (typeCounts[t] ?? 0) > 0) typeOptions.push(t);
  }
  const hasFilters = Boolean(query.trim() || type || sort !== 'relevance' || inStockOnly);
  const isUpdating = query !== deferredQuery;

  return (
    <div className="page catalog-page">
      <h1 className="sr-only">Search the OCS catalog</h1>

      <section className="catalog-controls" aria-label="Search the OCS catalog">
        <form className="catalog-search" role="search" onSubmit={handleSearchSubmit}>
          <label className="search-field search-field-lg">
            <Search size={20} aria-hidden="true" />
            <span className="sr-only">Search the OCS catalog</span>
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(event) => updateParam('q', event.target.value)}
              placeholder="Search products, brands, strains, terpenes…"
              autoComplete="off"
              enterKeyHint="search"
              autoFocus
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
                <X size={17} aria-hidden="true" />
              </button>
            )}
          </label>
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
              In stock only
            </button>
            <label className="select-field">
              <SlidersHorizontal size={15} aria-hidden="true" />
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

        {result && (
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
        )}

        {result?.fuzzy && (
          <p className="fuzzy-note">
            No exact matches for “{deferredQuery.trim()}” — showing the closest products instead.
          </p>
        )}
      </section>

      <div ref={resultsRef} className="catalog-results">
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
                <div className="load-more">
                  <p>
                    Showing {numberFormat.format(Math.min(visible, result.items.length))} of{' '}
                    {numberFormat.format(result.items.length)}
                  </p>
                  <button type="button" className="btn btn-secondary btn-lg" onClick={() => setVisible((n) => n + PAGE_SIZE)}>
                    Load more products
                  </button>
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
    </div>
  );
}
