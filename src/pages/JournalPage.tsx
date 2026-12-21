import { useDeferredValue, useMemo, useRef } from 'react';
import type { FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { LayoutGrid, List, Search, SearchX, Star, X } from 'lucide-react';
import { useStash } from '../hooks/useStash';
import { filterEntries, journalStats } from '../lib/entries';
import type { EntrySort, RatingFilter } from '../lib/entries';
import { CATALOG_TYPE_ORDER, typeLabel } from '../lib/catalog';
import { EntryGalleryCard, EntryListRow } from '../components/EntryCards';
import { EmptyState } from '../components/EmptyState';

type ViewMode = 'list' | 'gallery';

const SORTS: Array<{ value: EntrySort; label: string }> = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'rating-desc', label: 'Highest rated' },
  { value: 'rating-asc', label: 'Lowest rated' },
  { value: 'title', label: 'Name A–Z' },
];

const RATINGS: Array<{ value: RatingFilter; label: string }> = [
  { value: 'all', label: 'Any rating' },
  { value: '4.5', label: '4.5+ stars' },
  { value: '4', label: '4+ stars' },
  { value: '3', label: '3+ stars' },
  { value: 'unrated', label: 'Unrated' },
];

const VIEW_KEY = 'stashbook.view.v1';

function readStoredView(): ViewMode {
  try {
    return window.localStorage.getItem(VIEW_KEY) === 'gallery' ? 'gallery' : 'list';
  } catch {
    return 'list';
  }
}

export function JournalPage() {
  const { entries } = useStash();
  const [params, setParams] = useSearchParams();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  const view: ViewMode = params.get('view') === 'gallery' ? 'gallery' : params.get('view') === 'list' ? 'list' : readStoredView();
  const query = params.get('q') ?? '';
  const type = params.get('type') ?? '';
  const rating = (params.get('rating') as RatingFilter | null) ?? 'all';
  const sort = (params.get('sort') as EntrySort | null) ?? 'newest';
  const deferredQuery = useDeferredValue(query);

  const stats = useMemo(() => journalStats(entries), [entries]);
  const typeOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of entries) {
      if (entry.productType) counts.set(entry.productType, (counts.get(entry.productType) ?? 0) + 1);
    }
    const order = (t: string) => {
      const index = CATALOG_TYPE_ORDER.indexOf(t);
      return index === -1 ? CATALOG_TYPE_ORDER.length : index;
    };
    return [...counts.entries()].sort((a, b) => order(a[0]) - order(b[0]) || b[1] - a[1]);
  }, [entries]);

  const filtered = useMemo(
    () => filterEntries(entries, { q: deferredQuery, type, rating, sort }),
    [entries, deferredQuery, type, rating, sort],
  );

  const updateParam = (key: string, value: string, fallback?: string) => {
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

  const setView = (next: ViewMode) => {
    updateParam('view', next, readStoredView());
    try {
      window.localStorage.setItem(VIEW_KEY, next);
    } catch {
      // View preference is a nicety; filtering still works without storage.
    }
  };

  const hasFilters = Boolean(query.trim() || type || rating !== 'all' || sort !== 'newest');

  const clearFilters = () => {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        for (const key of ['q', 'type', 'rating', 'sort']) next.delete(key);
        return next;
      },
      { replace: true },
    );
  };

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    searchInputRef.current?.blur();
    window.requestAnimationFrame(() => {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  if (entries.length === 0) {
    return (
      <div className="page journal-page">
        <header className="page-header journal-header">
          <div>
            <h1>Journal</h1>
          </div>
        </header>
        <EmptyState
          icon={<SearchX size={30} />}
          title="No entries yet"
          actions={
            <Link to="/" className="btn btn-primary">
              <Search size={17} aria-hidden="true" />
              Search the catalog
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="page journal-page">
      <header className="page-header journal-header">
        <div>
          <h1>Journal</h1>
        </div>
        <Link to="/" className="btn btn-primary">
          <Search size={17} aria-hidden="true" />
          Search
        </Link>
      </header>

      <section className="stats-grid" aria-label="Journal summary">
        <div className="stat-card">
          <span className="stat-label">Entries</span>
          <strong className="stat-value">{stats.total}</strong>
          <span className="stat-sub">
            {stats.uniqueProducts} {stats.uniqueProducts === 1 ? 'product' : 'products'} tried
          </span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Average rating</span>
          <strong className="stat-value stat-value-star">
            {stats.averageRating !== null ? (
              <>
                <Star size={20} fill="currentColor" aria-hidden="true" />
                {stats.averageRating.toFixed(1)}
              </>
            ) : (
              '—'
            )}
          </strong>
          <span className="stat-sub">
            {stats.rated} of {stats.total} rated
          </span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Top category</span>
          <strong className="stat-value stat-value-text">{stats.topType ? typeLabel(stats.topType.type) : '—'}</strong>
          <span className="stat-sub">{stats.topType ? `${stats.topType.count} entries` : '—'}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Favourites</span>
          <strong className="stat-value">{stats.favourites}</strong>
          <span className="stat-sub">4.5+ stars</span>
        </div>
      </section>

      <section className="journal-toolbar" aria-label="Search and filter your journal">
        <form className="search-row" role="search" onSubmit={handleSearchSubmit}>
          <label className="search-field">
            <Search size={18} aria-hidden="true" />
            <span className="sr-only">Search your consumed entries</span>
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(event) => updateParam('q', event.target.value)}
              placeholder="Search your journal"
              autoComplete="off"
              enterKeyHint="search"
            />
            {query && (
              <button type="button" className="search-clear" onClick={() => updateParam('q', '')} aria-label="Clear search">
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </label>
          <div className="view-toggle" role="group" aria-label="Journal view">
            <button
              type="button"
              className={view === 'list' ? 'active' : ''}
              aria-pressed={view === 'list'}
              onClick={() => setView('list')}
            >
              <List size={17} aria-hidden="true" />
              <span>List</span>
            </button>
            <button
              type="button"
              className={view === 'gallery' ? 'active' : ''}
              aria-pressed={view === 'gallery'}
              onClick={() => setView('gallery')}
            >
              <LayoutGrid size={17} aria-hidden="true" />
              <span>Gallery</span>
            </button>
          </div>
        </form>

        <div className="filter-row">
          <div className="chip-row" role="group" aria-label="Filter by category">
            <button
              type="button"
              className={`chip${type === '' ? ' active' : ''}`}
              aria-pressed={type === ''}
              onClick={() => updateParam('type', '')}
            >
              All
            </button>
            {typeOptions.map(([option, count]) => (
              <button
                key={option}
                type="button"
                className={`chip${type === option ? ' active' : ''}`}
                aria-pressed={type === option}
                onClick={() => updateParam('type', option)}
              >
                {typeLabel(option)}
                <span className="chip-count">{count}</span>
              </button>
            ))}
          </div>
          <div className="select-row">
            <label className="select-field">
              <span className="sr-only">Filter by rating</span>
              <select value={rating} onChange={(event) => updateParam('rating', event.target.value, 'all')}>
                {RATINGS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="select-field">
              <span className="sr-only">Sort entries</span>
              <select value={sort} onChange={(event) => updateParam('sort', event.target.value, 'newest')}>
                {SORTS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="result-line">
          <p>
            Showing <strong>{filtered.length}</strong> of {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
            {deferredQuery.trim() && (
              <>
                {' '}
                for “<span className="result-query">{deferredQuery.trim()}</span>”
              </>
            )}
          </p>
          {hasFilters && (
            <button type="button" className="text-btn" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      </section>

      <div ref={resultsRef} className="journal-results">
        {filtered.length === 0 ? (
          <EmptyState
            icon={<SearchX size={30} />}
            title="No matches"
            description="Try a shorter search or clear the filters."
            actions={
              <button type="button" className="btn btn-secondary" onClick={clearFilters}>
                Clear filters
              </button>
            }
          />
        ) : view === 'list' ? (
          <section className="entry-list" aria-label="Consumed entries, list view">
            {filtered.map((entry) => (
              <EntryListRow key={entry.id} entry={entry} />
            ))}
          </section>
        ) : (
          <section className="entry-gallery" aria-label="Consumed entries, gallery view">
            {filtered.map((entry) => (
              <EntryGalleryCard key={entry.id} entry={entry} />
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
