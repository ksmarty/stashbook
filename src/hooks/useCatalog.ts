import { useCallback, useEffect, useState } from 'react';
import { loadCatalog } from '../lib/catalog';
import type { Catalog } from '../types';

type CatalogState = {
  catalog: Catalog | null;
  loading: boolean;
  error: string | null;
};

export function useCatalog(): CatalogState & { retry: () => void } {
  const [state, setState] = useState<CatalogState>({ catalog: null, loading: true, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    loadCatalog()
      .then((catalog) => {
        if (alive) setState({ catalog, loading: false, error: null });
      })
      .catch((error: unknown) => {
        if (alive) {
          setState((previous) => ({
            catalog: previous.catalog,
            loading: false,
            error: error instanceof Error ? error.message : 'Could not load the OCS catalog.',
          }));
        }
      });
    return () => {
      alive = false;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setState((previous) => ({ ...previous, loading: true, error: null }));
    setAttempt((n) => n + 1);
  }, []);

  return { ...state, retry };
}
