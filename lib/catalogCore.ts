// Pure catalog types + helpers (no Firebase import), so UI components and
// tests can use them without pulling in the SDK. Loading lives in ./catalog.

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
