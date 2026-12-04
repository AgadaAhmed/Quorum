import { collection, getDocs } from 'firebase/firestore';
import { db } from './firebase';
import type { Catalog, CatalogItem } from './catalogCore';

export {
  PACKS,
  BANNER_GROUPS,
  resolveDecoration,
  packItems,
  type PackKey,
  type BannerGroupKey,
  type CatalogItem,
  type Catalog,
} from './catalogCore';

async function fetchCollection(name: 'decorations' | 'stickers' | 'banners'): Promise<CatalogItem[]> {
  const snap = await getDocs(collection(db, name));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CatalogItem, 'id'>) }));
}

// Session cache: one network round-trip per app session. A failed load is
// dropped so the next caller retries instead of caching the failure.
let cached: Promise<Catalog> | null = null;
let resolved: Catalog | null = null;

export function loadCatalog(): Promise<Catalog> {
  if (!cached) {
    cached = Promise.all([
      fetchCollection('decorations'),
      fetchCollection('stickers'),
      // Banners are newer: a denied/missing collection (rules not yet deployed,
      // older backend) must not take decorations down with it.
      fetchCollection('banners').catch(() => [] as CatalogItem[]),
    ])
      .then(([decorations, stickers, banners]) => {
        resolved = { decorations: new Map(decorations.map((d) => [d.id, d])), stickers, banners };
        return resolved;
      })
      .catch((e) => {
        cached = null;
        throw e;
      });
  }
  return cached;
}

/** The catalog if it has already loaded this session (sync read for render). */
export function peekCatalog(): Catalog | null {
  return resolved;
}

/** Test-only: forget the session cache. */
export function __resetCatalogForTests() {
  cached = null;
  resolved = null;
}
