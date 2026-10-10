import { useCallback, useEffect, useState } from 'react';
import { loadCatalog, peekCatalog } from '../lib/catalog';
import type { Catalog, CatalogItem } from '../lib/catalogCore';

type State = { status: 'loading' | 'ready' | 'error'; catalog: Catalog | null };

const EMPTY_MAP = new Map<string, CatalogItem>();

/** Session-cached catalog. Avatars, pickers and chat all share one load. */
export function useCatalog() {
  const [state, setState] = useState<State>(() => {
    const c = peekCatalog();
    return c ? { status: 'ready', catalog: c } : { status: 'loading', catalog: null };
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (state.status === 'ready') return;
    let active = true;
    loadCatalog()
      .then((catalog) => {
        if (active) setState({ status: 'ready', catalog });
      })
      .catch(() => {
        if (active) setState({ status: 'error', catalog: null });
      });
    return () => {
      active = false;
    };
    // Only (re)load on mount and on retry — not on every status change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const retry = useCallback(() => {
    setState({ status: 'loading', catalog: null });
    setAttempt((a) => a + 1);
  }, []);

  return {
    status: state.status,
    decorations: state.catalog?.decorations ?? EMPTY_MAP,
    stickers: state.catalog?.stickers ?? [],
    banners: state.catalog?.banners ?? [],
    retry,
  };
}
