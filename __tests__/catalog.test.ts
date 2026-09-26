jest.mock('../lib/firebase', () => ({ db: {} }));

const mockGetDocs = jest.fn();
jest.mock('firebase/firestore', () => ({
  collection: jest.fn((_db, name) => ({ name })),
  getDocs: (ref: { name: string }) => mockGetDocs(ref),
}));

import { loadCatalog, resolveDecoration, packItems, __resetCatalogForTests, type CatalogItem } from '../lib/catalog';

const item = (id: string, pack: CatalogItem['pack'], order: number, active = true): CatalogItem => ({
  id, name: id, pack, order, active, url: `https://x/${id}.webp`, stillUrl: `https://x/${id}-still.webp`,
});
const snap = (items: CatalogItem[]) => ({
  docs: items.map((i) => ({
    id: i.id,
    data: () => {
      const { id: _id, ...rest } = i;
      return rest;
    },
  })),
});

beforeEach(() => {
  __resetCatalogForTests();
  mockGetDocs.mockReset();
});

describe('resolveDecoration', () => {
  const map = new Map([['toy-kitty-ears', item('toy-kitty-ears', 'toy', 1)]]);
  it('returns the item for a known id', () => {
    expect(resolveDecoration('toy-kitty-ears', map)?.name).toBe('toy-kitty-ears');
  });
  it('returns undefined for unknown, null or empty ids', () => {
    expect(resolveDecoration('gone', map)).toBeUndefined();
    expect(resolveDecoration(null, map)).toBeUndefined();
    expect(resolveDecoration(undefined, map)).toBeUndefined();
    expect(resolveDecoration('', map)).toBeUndefined();
  });
});

describe('packItems', () => {
  it('filters to one pack, hides inactive, sorts by order', () => {
    const list = [item('b', 'toy', 2), item('a', 'toy', 1), item('c', 'anime', 1), item('d', 'toy', 0, false)];
    expect(packItems(list, 'toy').map((i) => i.id)).toEqual(['a', 'b']);
  });
});

describe('loadCatalog', () => {
  it('loads both collections once and caches the result', async () => {
    mockGetDocs.mockImplementation((ref: { name: string }) =>
      Promise.resolve(
        ref.name === 'decorations' ? snap([item('toy-kitty-ears', 'toy', 1)]) : snap([item('s1', 'pixel', 1)]),
      ),
    );
    const a = await loadCatalog();
    const b = await loadCatalog();
    expect(a).toBe(b);
    expect(mockGetDocs).toHaveBeenCalledTimes(2);
    expect(a.decorations.get('toy-kitty-ears')?.pack).toBe('toy');
    expect(a.stickers.map((s) => s.id)).toEqual(['s1']);
  });

  it('drops a failed load from the cache so the next call retries', async () => {
    mockGetDocs.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(snap([]));
    await expect(loadCatalog()).rejects.toThrow('offline');
    await expect(loadCatalog()).resolves.toBeDefined();
  });
});
