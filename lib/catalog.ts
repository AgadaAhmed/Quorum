import { collection, getDocs } from 'firebase/firestore';
import { db } from './firebase';

/** Style packs. Display order = array order. */
export const PACKS = [
  { key: 'toy', label: '3D Toy' },
  { key: 'anime', label: 'Anime' },
  { key: 'pixel', label: 'Pixel' },
  { key: 'mixed', label: 'Mixed' },
] as const;
export type PackKey = (typeof PACKS)[number]['key'];

/** A decoration or sticker in the online catalog (Firestore doc + Storage files). */
export type CatalogItem = {
  id: string;
  name: string;
  pack: PackKey;
  url: string;       // animated WebP with alpha
  stillUrl: string;  // first-frame WebP with alpha
  order: number;
  active: boolean;   // false = hidden from pickers, still renders if already in use
};

export type Catalog = {
  decorations: Map<string, CatalogItem>;
  stickers: CatalogItem[];
};

/** Decoration for an id, or undefined (null/unknown/deleted ⇒ no decoration). */
export function resolveDecoration(
  id: string | null | undefined,
  map: Map<string, CatalogItem>,
): CatalogItem | undefined {
  if (!id) return undefined;
  return map.get(id);
}

/** Active items of one pack, in display order. */
export function packItems(items: CatalogItem[], pack: PackKey): CatalogItem[] {
  return items.filter((i) => i.pack === pack && i.active).sort((a, b) => a.order - b.order);
}

async function fetchCollection(name: 'decorations' | 'stickers'): Promise<CatalogItem[]> {
  const snap = await getDocs(collection(db, name));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CatalogItem, 'id'>) }));
}

// Session cache: one network round-trip per app session. A failed load is
// dropped so the next caller retries instead of caching the failure.
let cached: Promise<Catalog> | null = null;
let resolved: Catalog | null = null;

export function loadCatalog(): Promise<Catalog> {
  if (!cached) {
    cached = Promise.all([fetchCollection('decorations'), fetchCollection('stickers')])
      .then(([decorations, stickers]) => {
        resolved = { decorations: new Map(decorations.map((d) => [d.id, d])), stickers };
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
