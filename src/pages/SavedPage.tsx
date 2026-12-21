import { useDeferredValue, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Search, SearchX, TriangleAlert, X } from 'lucide-react';
import { useCatalog } from '../hooks/useCatalog';
import { useStash } from '../hooks/useStash';
import { useToast } from '../hooks/toast';
import { searchCatalog } from '../lib/catalog';
import { toggleSaved } from '../lib/storage';
import { EmptyState } from '../components/EmptyState';
import { ProductCard } from '../components/ProductCard';

export function SavedPage() {
  const { saved } = useStash();
  const { catalog, loading, error, retry } = useCatalog();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const savedSet = useMemo(() => new Set(saved), [saved]);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  const result = useMemo(() => {
    if (!catalog) return null;
    return searchCatalog(catalog, {
      q: deferredQuery,
      type: '',
      sort: 'relevance',
      inStockOnly: false,
      savedIds: savedSet,
      savedOnly: true,
    });
  }, [catalog, deferredQuery, savedSet]);

  const missingCount = useMemo(() => {
    if (!catalog) return 0;
    const ids = new Set(catalog.products.map((p) => p.id));
    return saved.filter((id) => !ids.has(id)).length;
  }, [catalog, saved]);

  const handleRemove = (productId: string, title: string) => {
    const outcome = toggleSaved(productId);
    if (!outcome.ok) {
      toast(outcome.error, 'error');
      return;
    }
    if (!outcome.value) toast(`Removed “${title}” from your try list.`, 'info');
  };

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    searchInputRef.current?.blur();
    window.requestAnimationFrame(() => {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  return (
    <div className="page saved-page">
      <header className="page-header">
        <div>
          <h1>Try list</h1>
        </div>
        <Link to="/" className="btn btn-primary">
          <Search size={18} aria-hidden="true" />
          Search
        </Link>
      </header>

      {saved.length === 0 ? (
        <EmptyState
          icon={<Bookmark size={30} />}
          title="No saved products"
          actions={
            <Link to="/" className="btn btn-primary">
              Search the catalog
            </Link>
          }
        />
      ) : (
        <>
          <section className="journal-toolbar saved-toolbar" aria-label="Search your try list">
            <form className="search-row" role="search" onSubmit={handleSearchSubmit}>
              <label className="search-field">
                <Search size={18} aria-hidden="true" />
                <span className="sr-only">Search your try list</span>
                <input
                  ref={searchInputRef}
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search your try list"
                  autoComplete="off"
                  enterKeyHint="search"
                />
                {query && (
                  <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="Clear search">
                    <X size={16} aria-hidden="true" />
                  </button>
                )}
              </label>
            </form>
            {result && (
              <div className="result-line">
                <p aria-live="polite">
                  <strong>{result.total}</strong> of {saved.length} saved {saved.length === 1 ? 'product' : 'products'}
                  {deferredQuery.trim() && (
                    <>
                      {' '}
                      for “<span className="result-query">{deferredQuery.trim()}</span>”
                    </>
                  )}
                </p>
                {query && (
                  <button type="button" className="text-btn" onClick={() => setQuery('')}>
                    Clear search
                  </button>
                )}
              </div>
            )}
            {missingCount > 0 && !deferredQuery.trim() && (
              <p className="fuzzy-note">
                {missingCount} saved {missingCount === 1 ? 'product is' : 'products are'} not in the current OCS snapshot.
              </p>
            )}
            {result?.fuzzy && (
              <p className="fuzzy-note">
                No exact matches for “{deferredQuery.trim()}” — showing close matches from your saved list.
              </p>
            )}
          </section>

          <div ref={resultsRef} className="saved-results">
            {loading && !catalog ? (
              <div className="product-grid" aria-hidden="true">
                {Array.from({ length: 4 }, (_, index) => (
                  <div key={index} className="product-card skeleton-card">
                    <div className="skeleton skeleton-media" />
                    <div className="card-body">
                      <div className="skeleton skeleton-line short" />
                      <div className="skeleton skeleton-line" />
                      <div className="skeleton skeleton-line medium" />
                    </div>
                  </div>
                ))}
              </div>
            ) : error ? (
              <EmptyState
                icon={<TriangleAlert size={30} />}
                title="Couldn’t load the OCS catalog"
                description={error}
                actions={
                  <button type="button" className="btn btn-primary" onClick={retry}>
                    Try again
                  </button>
                }
              />
            ) : result && result.items.length === 0 ? (
              <EmptyState
                icon={<SearchX size={30} />}
                title="No matches"
                actions={
                  <button type="button" className="btn btn-secondary" onClick={() => setQuery('')}>
                    Clear search
                  </button>
                }
              />
            ) : result ? (
              <section className="product-grid" aria-label="Saved products">
                {result.items.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    saved={savedSet.has(product.id)}
                    onToggleSaved={() => handleRemove(product.id, product.title)}
                  />
                ))}
              </section>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
