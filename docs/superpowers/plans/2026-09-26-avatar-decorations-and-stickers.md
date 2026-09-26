# Avatar Decorations & Animated Stickers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Free, Discord-style animated avatar decorations and chat/comment stickers, served from an online catalog, with art generated through Higgsfield.

**Architecture:** A Firestore catalog (`decorations`, `stickers`) + Firebase Storage files, read once per session through `lib/catalog.ts` and a `useCatalog()` hook. `<Avatar>` overlays the decoration looked up by the user's `decorationId`. Stickers are a new chat message type and an optional field on plan comments. A local Node pipeline (ffmpeg + Admin SDK) turns Higgsfield output into transparent animated WebPs and publishes them.

**Tech Stack:** Expo SDK 55 / React Native, TypeScript, Firebase JS SDK v12 (client), firebase-admin (scripts), expo-image (animated WebP), Reanimated 4, Jest + @testing-library/react-native, @firebase/rules-unit-testing, ffmpeg 8.

**Spec:** `docs/superpowers/specs/2026-09-26-avatar-decorations-and-stickers-design.md`

**Conventions used in this repo (follow them):**
- Firebase-importing libs are tested by stubbing `../lib/firebase` and `firebase/firestore` at the top of the test file (see `__tests__/places.test.ts`).
- Themed styles: `const styles = useThemedStyles(makeStyles)`; `const Colors = useTheme()`.
- App chrome stays monochrome; only the decoration/sticker ART is colourful.
- Run all tests with `npx jest --maxWorkers=2` (the GifPicker suite flakes under full parallelism). Type-check with `npx tsc --noEmit`.

---

## File map

| File | Responsibility |
| --- | --- |
| `lib/catalog.ts` (create) | Catalog types, `PACKS`, `resolveDecoration`, `loadCatalog` (session cache + retry), `packItems` |
| `hooks/useCatalog.ts` (create) | React access to the catalog (`status`, `decorations`, `stickers`, `retry`) |
| `lib/profileCustomization.ts` (modify) | `DecorationId` becomes `string`; remove the empty `DECORATIONS` registry |
| `components/Avatar.tsx` (modify) | Overlay the catalog decoration at 1.3× |
| `components/profile/DecorationPicker.tsx` (create) | Modal: pack tabs, grid, "None", live preview |
| `components/StickerPicker.tsx` (create) | Modal: pack tabs, sticker grid |
| `components/chat/StickerMessage.tsx` (create) | Renders a sticker in chat / comments |
| `components/chat/Composer.tsx` (modify) | "Sticker" tray item |
| `app/chat.tsx` (modify) | `type:'sticker'` send/render/preview; load sender `decorationId` |
| `app/plan-detail.tsx` + `components/plan-detail/shared.ts` (modify) | Sticker comments; participant decorations |
| `app/customize-profile.tsx`, `components/ProfilePreviewCard.tsx` (modify) | Decoration row + draft |
| `app/(tabs)/profile.tsx`, `app/user-profile.tsx`, `app/social.tsx` (modify) | Pass `decorationId` to `<Avatar>` |
| `firestore.rules`, `storage.rules`, `rules-test/test.js` (modify) | Catalog read-only rules + tests |
| `scripts/decorations/manifest.json`, `process.mjs`, `upload.mjs`, `README.md` (create) | Art pipeline |

---

### Task 1: Catalog library

**Files:**
- Create: `lib/catalog.ts`
- Test: `__tests__/catalog.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
// __tests__/catalog.test.ts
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
  docs: items.map((i) => ({ id: i.id, data: () => { const { id, ...rest } = i; return rest; } })),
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
      Promise.resolve(ref.name === 'decorations' ? snap([item('toy-kitty-ears', 'toy', 1)]) : snap([item('s1', 'pixel', 1)])),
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest __tests__/catalog.test.ts`
Expected: FAIL — `Cannot find module '../lib/catalog'`.

- [ ] **Step 3: Write the implementation**

```ts
// lib/catalog.ts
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest __tests__/catalog.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/catalog.ts __tests__/catalog.test.ts
git commit -m "feat(decorations): catalog library with session cache"
```

---

### Task 2: `useCatalog` hook

**Files:**
- Create: `hooks/useCatalog.ts`
- Test: `__tests__/ui/useCatalog.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// __tests__/ui/useCatalog.test.tsx
import { renderHook, waitFor, act } from '@testing-library/react-native';

const mockLoad = jest.fn();
jest.mock('../../lib/catalog', () => ({
  loadCatalog: () => mockLoad(),
  peekCatalog: () => null,
}));

import { useCatalog } from '../../hooks/useCatalog';

beforeEach(() => mockLoad.mockReset());

it('goes loading → ready with the loaded catalog', async () => {
  mockLoad.mockResolvedValue({ decorations: new Map(), stickers: [{ id: 's1' }] });
  const { result } = renderHook(() => useCatalog());
  expect(result.current.status).toBe('loading');
  await waitFor(() => expect(result.current.status).toBe('ready'));
  expect(result.current.stickers).toHaveLength(1);
});

it('reports error and recovers on retry', async () => {
  mockLoad.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ decorations: new Map(), stickers: [] });
  const { result } = renderHook(() => useCatalog());
  await waitFor(() => expect(result.current.status).toBe('error'));
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.status).toBe('ready'));
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest __tests__/ui/useCatalog.test.tsx`
Expected: FAIL — `Cannot find module '../../hooks/useCatalog'`.

- [ ] **Step 3: Write the implementation**

```ts
// hooks/useCatalog.ts
import { useCallback, useEffect, useState } from 'react';
import { loadCatalog, peekCatalog, type Catalog, type CatalogItem } from '../lib/catalog';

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
      .then((catalog) => active && setState({ status: 'ready', catalog }))
      .catch(() => active && setState({ status: 'error', catalog: null }));
    return () => {
      active = false;
    };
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
    retry,
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest __tests__/ui/useCatalog.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add hooks/useCatalog.ts __tests__/ui/useCatalog.test.tsx
git commit -m "feat(decorations): useCatalog hook"
```

---

### Task 3: `<Avatar>` renders catalog decorations

**Files:**
- Modify: `lib/profileCustomization.ts:1-9` (type + remove registry)
- Modify: `components/Avatar.tsx`
- Test: `__tests__/ui/Avatar.test.tsx` (replace the "empty registry" test)

- [ ] **Step 1: Update the test (failing)**

In `__tests__/ui/Avatar.test.tsx`, add at the very top (before imports of Avatar):

```tsx
const mockDecorations = new Map([
  ['toy-kitty-ears', {
    id: 'toy-kitty-ears', name: 'Kitty Ears', pack: 'toy', order: 1, active: true,
    url: 'https://x/ears.webp', stillUrl: 'https://x/ears-still.webp',
  }],
]);
jest.mock('../../hooks/useCatalog', () => ({
  useCatalog: () => ({ status: 'ready', decorations: mockDecorations, stickers: [], retry: jest.fn() }),
}));
```

Replace the test `'renders no decoration in this plan (empty registry)'` with:

```tsx
  it('overlays a known decoration: animated on profile screens, still elsewhere', () => {
    const { rerender } = render(<Avatar name="amina" decorationId="toy-kitty-ears" animated testID="av" />);
    const deco = screen.getByTestId('avatar-decoration');
    const src = Array.isArray(deco.props.source) ? deco.props.source[0] : deco.props.source;
    expect(src).toEqual({ uri: 'https://x/ears.webp' });
    expect(deco.props.autoplay).toBe(true);

    rerender(<Avatar name="amina" decorationId="toy-kitty-ears" testID="av" />);
    const still = screen.getByTestId('avatar-decoration');
    const stillSrc = Array.isArray(still.props.source) ? still.props.source[0] : still.props.source;
    expect(stillSrc).toEqual({ uri: 'https://x/ears-still.webp' });
  });

  it('renders no decoration for an unknown or missing id', () => {
    const { rerender } = render(<Avatar name="amina" decorationId="deleted-one" testID="av" />);
    expect(screen.queryByTestId('avatar-decoration')).toBeNull();
    rerender(<Avatar name="amina" decorationId={null} testID="av" />);
    expect(screen.queryByTestId('avatar-decoration')).toBeNull();
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest __tests__/ui/Avatar.test.tsx`
Expected: FAIL — `avatar-decoration` not found (registry is still empty).

- [ ] **Step 3: Implement**

`lib/profileCustomization.ts` — replace lines 1–9 with:

```ts
/** Id of a decoration in the online catalog (Firestore `decorations/{id}`). */
export type DecorationId = string;
```

`components/Avatar.tsx` — change the imports and the decoration block:

```tsx
import { resolveAvatarSource, initialsFor, DecorationId } from '../lib/profileCustomization';
import { useCatalog } from '../hooks/useCatalog';
import { resolveDecoration } from '../lib/catalog';
```

Inside the component, replace `const decoration = decorationId ? DECORATIONS[decorationId] : undefined;` with:

```tsx
  const { decorations } = useCatalog();
  const decoration = resolveDecoration(decorationId, decorations);
```

Replace the decoration `<Image>` with:

```tsx
      {decoration ? (
        <Image
          testID="avatar-decoration"
          source={{ uri: animated ? decoration.url : decoration.stillUrl }}
          style={styles.decoration}
          contentFit="contain"
          cachePolicy="memory-disk"
          recyclingKey={decoration.id}
          autoplay={animated}
          pointerEvents="none"
          accessibilityIgnoresInvertColors
        />
      ) : null}
```

and add at the bottom of the file:

```tsx
// Decorations frame the photo: 1.3× the avatar box, centred on it.
// The avatar's parent must NOT clip (no overflow:'hidden') or the frame is cut off.
const styles = StyleSheet.create({
  decoration: { position: 'absolute', top: '-15%', left: '-15%', width: '130%', height: '130%' },
});
```

- [ ] **Step 4: Keep every other avatar-rendering test offline**

`<Avatar>` now calls `useCatalog()`, which would import Firebase in every suite that renders an avatar. Append to `jest.setup.js` (a test file's own `jest.mock('.../hooks/useCatalog')` still overrides this):

```js
// Avatar reads the decoration catalog; default to an empty, loaded catalog so
// suites that render avatars never touch Firebase.
jest.mock('./hooks/useCatalog', () => ({
  useCatalog: () => ({ status: 'ready', decorations: new Map(), stickers: [], retry: jest.fn() }),
}));
```

- [ ] **Step 5: Run tests**

Run: `npx jest --maxWorkers=2 && npx tsc --noEmit`
Expected: all suites PASS; tsc clean. (If tsc flags other files importing `DECORATIONS`, remove those imports — only Avatar used it.)

- [ ] **Step 6: Commit**

```bash
git add lib/profileCustomization.ts components/Avatar.tsx __tests__/ui/Avatar.test.tsx jest.setup.js
git commit -m "feat(decorations): Avatar overlays catalog decorations"
```

---

### Task 4: Catalog + user-field security rules

**Files:**
- Modify: `firestore.rules` (after the `venueStats` block, before the final `}` `}`)
- Modify: `storage.rules` (inside `match /b/{bucket}/o`)
- Modify: `rules-test/test.js` (before `await testEnv.cleanup();`)

- [ ] **Step 1: Write the failing rules tests**

In `rules-test/test.js`, before `await testEnv.cleanup();`:

```js
  // ───────────────────────── Decorations & stickers catalog ─────────────────────────
  console.log('\nCatalog:');
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'decorations/toy-kitty-ears'), { name: 'Kitty Ears', pack: 'toy', active: true });
    await setDoc(doc(ctx.firestore(), 'stickers/pixel-wave'), { name: 'Wave', pack: 'pixel', active: true });
    await setDoc(doc(ctx.firestore(), 'users/alice'), { displayName: 'Alice' });
  });
  await check('signed-in user CAN read decorations',
    assertSucceeds(getDoc(doc(bob, 'decorations/toy-kitty-ears'))));
  await check('signed-in user CAN read stickers',
    assertSucceeds(getDoc(doc(bob, 'stickers/pixel-wave'))));
  await check('client CANNOT write decorations',
    assertFails(setDoc(doc(bob, 'decorations/evil'), { name: 'x' })));
  await check('client CANNOT write stickers',
    assertFails(setDoc(doc(bob, 'stickers/evil'), { name: 'x' })));
  await check('owner CAN set own decorationId',
    assertSucceeds(updateDoc(doc(alice, 'users/alice'), { decorationId: 'toy-kitty-ears' })));
  await check('user CANNOT set someone else\'s decorationId',
    assertFails(updateDoc(doc(bob, 'users/alice'), { decorationId: 'toy-kitty-ears' })));
```

- [ ] **Step 2: Run to verify the catalog reads fail**

Run: `npm run test:rules` (needs JDK 21: `$env:JAVA_HOME='C:\Program Files\Android\Android Studio\jbr'` in PowerShell first)
Expected: the two "CAN read" checks FAIL (no rule ⇒ default deny); exit code 1.

- [ ] **Step 3: Add the rules**

`firestore.rules`, after the `venueStats` match block:

```
    // Decoration & sticker catalog. Written only by the Admin SDK publishing
    // script (scripts/decorations/upload.mjs); every signed-in user may read.
    match /decorations/{id} {
      allow read: if isAuth();
      allow write: if false;
    }
    match /stickers/{id} {
      allow read: if isAuth();
      allow write: if false;
    }
```

`storage.rules`, after the `avatars` block:

```
    // Decoration & sticker art — published by the Admin SDK only.
    match /decorations/{file} {
      allow read: if isAuth();
      allow write: if false;
    }
    match /stickers/{file} {
      allow read: if isAuth();
      allow write: if false;
    }
```

- [ ] **Step 4: Run rules tests**

Run: `npm run test:rules`
Expected: all PASS (previous 55 + 6 new = 61), exit 0.

- [ ] **Step 5: Commit**

```bash
git add firestore.rules storage.rules rules-test/test.js
git commit -m "feat(decorations): read-only catalog rules + tests"
```

---

### Task 5: Decoration picker + Customize row

**Files:**
- Create: `components/profile/DecorationPicker.tsx`
- Modify: `app/customize-profile.tsx` (draft load, onApply, new control row, mount picker)
- Modify: `components/ProfilePreviewCard.tsx` (pass `decorationId` to its `<Avatar>`)
- Test: `__tests__/ui/DecorationPicker.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// __tests__/ui/DecorationPicker.test.tsx
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react-native';

const mk = (id: string, pack: string, order: number) => ({
  id, name: id, pack, order, active: true, url: `https://x/${id}.webp`, stillUrl: `https://x/${id}-s.webp`,
});
const mockDecorations = new Map([
  ['toy-ears', mk('toy-ears', 'toy', 1)],
  ['anime-halo', mk('anime-halo', 'anime', 1)],
]);
jest.mock('../../hooks/useCatalog', () => ({
  useCatalog: () => ({ status: 'ready', decorations: mockDecorations, stickers: [], retry: jest.fn() }),
}));

import DecorationPicker from '../../components/profile/DecorationPicker';

it('shows the first pack, switches packs, and picks', () => {
  const onPick = jest.fn();
  render(<DecorationPicker visible selectedId={null} avatar={{ name: 'amina' }} onPick={onPick} onClose={jest.fn()} />);
  expect(screen.getByLabelText('toy-ears')).toBeOnTheScreen();
  fireEvent.press(screen.getByText('Anime'));
  fireEvent.press(screen.getByLabelText('anime-halo'));
  fireEvent.press(screen.getByText('Use this'));
  expect(onPick).toHaveBeenCalledWith('anime-halo');
});

it('can choose no decoration', () => {
  const onPick = jest.fn();
  render(<DecorationPicker visible selectedId="toy-ears" avatar={{ name: 'amina' }} onPick={onPick} onClose={jest.fn()} />);
  fireEvent.press(screen.getByLabelText('No decoration'));
  fireEvent.press(screen.getByText('Use this'));
  expect(onPick).toHaveBeenCalledWith(null);
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest __tests__/ui/DecorationPicker.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the picker**

```tsx
// components/profile/DecorationPicker.tsx
import React, { useEffect, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import Avatar from '../Avatar';
import AnimatedButton from '../AnimatedButton';
import OrbitLoader from '../motion/OrbitLoader';
import { useCatalog } from '../../hooks/useCatalog';
import { PACKS, packItems, type PackKey } from '../../lib/catalog';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

type AvatarBits = { name?: string; uploadUrl?: string; gifUrl?: string; stillUrl?: string };

export default function DecorationPicker({
  visible, selectedId, avatar, onPick, onClose,
}: {
  visible: boolean;
  selectedId: string | null | undefined;
  avatar: AvatarBits;
  onPick: (id: string | null) => void;
  onClose: () => void;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { status, decorations, retry } = useCatalog();
  const [pack, setPack] = useState<PackKey>('toy');
  const [choice, setChoice] = useState<string | null>(selectedId ?? null);

  useEffect(() => {
    if (visible) setChoice(selectedId ?? null);
  }, [visible, selectedId]);

  const items = packItems([...decorations.values()], pack);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={Colors.text} />
          </Pressable>
          <Text style={styles.title}>Decoration</Text>
          <View style={styles.headerSpacer} />
        </View>

        {/* Live preview on your own picture, animated */}
        <View style={styles.preview}>
          <View style={styles.previewAvatar}>
            <Avatar
              name={avatar.name}
              uploadUrl={avatar.uploadUrl}
              gifUrl={avatar.gifUrl}
              stillUrl={avatar.stillUrl}
              decorationId={choice}
              animated
              imageStyle={styles.previewImg}
              fallbackStyle={styles.previewImg}
              initialStyle={styles.previewInitial}
            />
          </View>
        </View>

        <View style={styles.tabs}>
          {PACKS.map((p) => (
            <Pressable
              key={p.key}
              onPress={() => setPack(p.key)}
              style={[styles.tab, pack === p.key && styles.tabActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: pack === p.key }}
            >
              <Text style={[styles.tabText, pack === p.key && styles.tabTextActive]}>{p.label}</Text>
            </Pressable>
          ))}
        </View>

        {status === 'loading' ? (
          <View style={styles.center}><OrbitLoader size="large" /></View>
        ) : status === 'error' ? (
          <View style={styles.center}>
            <Text style={styles.muted}>Couldn&apos;t load decorations.</Text>
            <AnimatedButton label="Retry" variant="secondary" size="sm" onPress={retry} style={styles.retry} />
          </View>
        ) : (
          <FlatList
            data={[{ id: '__none__' } as { id: string }, ...items]}
            keyExtractor={(i) => i.id}
            numColumns={3}
            contentContainerStyle={styles.grid}
            renderItem={({ item }) => {
              const none = item.id === '__none__';
              const selected = none ? choice === null : choice === item.id;
              return (
                <Pressable
                  onPress={() => setChoice(none ? null : item.id)}
                  style={[styles.cell, selected && styles.cellSelected]}
                  accessibilityRole="button"
                  accessibilityLabel={none ? 'No decoration' : item.id}
                  accessibilityState={{ selected }}
                >
                  {none ? (
                    <Ionicons name="ban-outline" size={28} color={Colors.textMuted} />
                  ) : (
                    <Image
                      source={{ uri: decorations.get(item.id)!.url }}
                      style={styles.cellImg}
                      contentFit="contain"
                      cachePolicy="memory-disk"
                      autoplay
                    />
                  )}
                </Pressable>
              );
            }}
          />
        )}

        <View style={styles.footer}>
          <AnimatedButton label="Use this" onPress={() => onPick(choice)} />
        </View>
      </View>
    </Modal>
  );
}

const PREVIEW = 96;

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg, paddingTop: Spacing.xl, paddingBottom: Spacing.sm,
  },
  headerSpacer: { width: 24 },
  title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.text },
  preview: { alignItems: 'center', paddingVertical: Spacing.lg },
  previewAvatar: { width: PREVIEW, height: PREVIEW },
  previewImg: {
    width: PREVIEW, height: PREVIEW, borderRadius: PREVIEW / 2, backgroundColor: Colors.surfaceRaised,
    alignItems: 'center', justifyContent: 'center',
  },
  previewInitial: { fontSize: FontSize.xxl, fontWeight: FontWeight.black, color: Colors.text },
  tabs: { flexDirection: 'row', gap: Spacing.xs, paddingHorizontal: Spacing.lg, marginBottom: Spacing.sm },
  tab: {
    paddingHorizontal: Spacing.sm + 2, paddingVertical: 6, borderRadius: Radius.full,
    borderWidth: 1, borderColor: Colors.border,
  },
  tabActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  tabText: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, color: Colors.textSecondary },
  tabTextActive: { color: Colors.background },
  grid: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.lg },
  cell: {
    flex: 1 / 3, aspectRatio: 1, margin: 4, borderRadius: Radius.md, borderWidth: 1,
    borderColor: Colors.border, backgroundColor: Colors.backgroundAlt, alignItems: 'center', justifyContent: 'center',
  },
  cellSelected: { borderColor: Colors.primary, borderWidth: 2 },
  cellImg: { width: '86%', height: '86%' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.sm },
  muted: { color: Colors.textMuted, fontSize: FontSize.md },
  retry: { alignSelf: 'center' },
  footer: { padding: Spacing.lg },
});
```

- [ ] **Step 4: Wire into Customize Profile**

In `app/customize-profile.tsx`:

1. Import: `import DecorationPicker from '../components/profile/DecorationPicker';`
2. State: `const [showDecorations, setShowDecorations] = useState(false);`
3. In the `setDraft({...})` load block add `decorationId: d.decorationId ?? null,`.
4. In `onApply`'s `updateDoc` payload add `decorationId: draft.decorationId ?? null,`.
5. After the "Choose banner" `TouchableOpacity` add:

```tsx
        <TouchableOpacity style={styles.control} onPress={() => setShowDecorations(true)} testID="pick-decoration">
          <Ionicons name="sparkles-outline" size={18} color={Colors.text} />
          <Text style={styles.controlText}>Choose decoration</Text>
        </TouchableOpacity>
```

6. Next to `<GifPicker .../>` add:

```tsx
      <DecorationPicker
        visible={showDecorations}
        selectedId={draft.decorationId}
        avatar={{ name: draft.displayName, uploadUrl: draft.avatarUrl, gifUrl: draft.avatarGifUrl, stillUrl: draft.avatarStillUrl }}
        onPick={(id) => {
          setDraft((p) => ({ ...p, decorationId: id }));
          setShowDecorations(false);
        }}
        onClose={() => setShowDecorations(false)}
      />
```

7. If `ProfileDraft` doesn't include `decorationId`, add `decorationId?: string | null;` to it (it is built from `ProfileCustomization`, which already has the field).
8. In `components/ProfilePreviewCard.tsx`, pass `decorationId={draft.decorationId ?? null}` and `animated` to its `<Avatar>`; make sure the avatar's wrapper View has no `overflow: 'hidden'` (move any `borderRadius`+`overflow` onto the image style instead).

- [ ] **Step 5: Run tests + type-check**

Run: `npx jest __tests__/ui/DecorationPicker.test.tsx __tests__/ui/ProfilePreviewCard.test.tsx && npx tsc --noEmit`
Expected: PASS; tsc clean.

- [ ] **Step 6: Commit**

```bash
git add components/profile/DecorationPicker.tsx app/customize-profile.tsx components/ProfilePreviewCard.tsx __tests__/ui/DecorationPicker.test.tsx
git commit -m "feat(decorations): decoration picker on Customize Profile"
```

---

### Task 6: Show decorations everywhere avatars appear

**Files (modify):** `app/(tabs)/profile.tsx`, `app/user-profile.tsx`, `app/chat.tsx`, `app/plan-detail.tsx`, `app/social.tsx`

For each site the rule is the same: (a) add `decorationId?: string | null` to the local avatar/profile type, (b) read `decorationId: data?.decorationId ?? null` wherever the other avatar fields are read, (c) pass `decorationId={...}` to `<Avatar>`, (d) confirm the Avatar's parent View has no `overflow: 'hidden'` (if it does, move the radius/clip onto the `imageStyle`/`fallbackStyle`).

- [ ] **Step 1: Own profile** — `app/(tabs)/profile.tsx`: add `decorationId?: string | null;` to the profile type near line 48; the hero `<Avatar ...>` near line 577 gets `decorationId={profile?.decorationId ?? null}` (it already has `animated`).

- [ ] **Step 2: Other user's profile** — `app/user-profile.tsx`: add the field to the type near line 53; the `<Avatar>` near line 368 gets `decorationId={profile.decorationId ?? null}` and `animated`.

- [ ] **Step 3: Chat bubbles** — `app/chat.tsx`:
  - Change both inline avatar types (`ChatBubbleProps.avatar` ~line 209 and the `senderAvatars` state/`next` record ~lines 405, 667) to `{ avatarUrl?: string; avatarGifUrl?: string; avatarStillUrl?: string; decorationId?: string | null }`.
  - In the sender-avatar fetch (~line 670) add `decorationId: d?.decorationId ?? null,`.
  - In `ChatBubble`'s `<Avatar>` add `decorationId={avatar?.decorationId ?? null}`.

- [ ] **Step 4: Plan participants** — `app/plan-detail.tsx`:
  - Extend the `participantAvatars` record type (lines ~84 and ~143) with `decorationId?: string | null`.
  - In `fetchParticipantNames` (~line 150) add `decorationId: data?.decorationId ?? null,`.
  - Add `decorationId={av?.decorationId ?? null}` (who's-in stack, ~line 1132) and `decorationId={participantAvatars[pid]?.decorationId ?? null}` (participant rows, ~line 1166).

- [ ] **Step 5: Friends list** — `app/social.tsx`: add `decorationId?: string | null` to `UserResult` (~line 55) and pass `decorationId={item.decorationId ?? null}` / `decorationId={u.decorationId ?? null}` to the three `<Avatar>`s (~lines 613, 718, 758). (The docs are spread with `{id, ...d.data()}`, so the field is already present at runtime.)

- [ ] **Step 6: Verify**

Run: `npx tsc --noEmit && npx jest --maxWorkers=2`
Expected: tsc clean; all suites pass.

- [ ] **Step 7: Commit**

```bash
git add "app/(tabs)/profile.tsx" app/user-profile.tsx app/chat.tsx app/plan-detail.tsx app/social.tsx
git commit -m "feat(decorations): show decorations on profiles, chat, participants, friends"
```

---

### Task 7: Sticker picker + sticker message renderer

**Files:**
- Create: `components/StickerPicker.tsx`
- Create: `components/chat/StickerMessage.tsx`
- Test: `__tests__/ui/StickerPicker.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// __tests__/ui/StickerPicker.test.tsx
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react-native';

const mk = (id: string, pack: string) => ({
  id, name: id, pack, order: 1, active: true, url: `https://x/${id}.webp`, stillUrl: `https://x/${id}-s.webp`,
});
jest.mock('../../hooks/useCatalog', () => ({
  useCatalog: () => ({
    status: 'ready', decorations: new Map(), retry: jest.fn(),
    stickers: [mk('toy-wave', 'toy'), mk('pixel-heart', 'pixel')],
  }),
}));

import StickerPicker from '../../components/StickerPicker';

it('picks a sticker from another pack', () => {
  const onSelect = jest.fn();
  render(<StickerPicker visible onSelect={onSelect} onClose={jest.fn()} />);
  expect(screen.getByLabelText('Sticker toy-wave')).toBeOnTheScreen();
  fireEvent.press(screen.getByText('Pixel'));
  fireEvent.press(screen.getByLabelText('Sticker pixel-heart'));
  expect(onSelect).toHaveBeenCalledWith({ id: 'pixel-heart', url: 'https://x/pixel-heart.webp', stillUrl: 'https://x/pixel-heart-s.webp' });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx jest __tests__/ui/StickerPicker.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```tsx
// components/chat/StickerMessage.tsx
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { FontSize, Radius, type ThemePalette } from '../../lib/theme';
import { useThemedStyles } from '../../lib/ThemeContext';

/** A sticker as stored on a message/comment. URLs are copied onto the message
 *  so history survives later catalog edits. */
export type StickerRef = { id: string; url: string; stillUrl: string };

export default function StickerMessage({ sticker, size = 140 }: { sticker: StickerRef; size?: number }) {
  const styles = useThemedStyles(makeStyles);
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <View style={[styles.missing, { width: size * 0.7, height: size * 0.4 }]}>
        <Text style={styles.missingText}>Sticker unavailable</Text>
      </View>
    );
  }
  return (
    <Image
      source={{ uri: sticker.url }}
      style={{ width: size, height: size }}
      contentFit="contain"
      cachePolicy="memory-disk"
      recyclingKey={sticker.id}
      autoplay
      onError={() => setFailed(true)}
      accessibilityLabel="Sticker"
      accessibilityIgnoresInvertColors
    />
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  missing: {
    borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
  missingText: { fontSize: FontSize.xs, color: Colors.textMuted },
});
```

```tsx
// components/StickerPicker.tsx
import React, { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import AnimatedButton from './AnimatedButton';
import OrbitLoader from './motion/OrbitLoader';
import { useCatalog } from '../hooks/useCatalog';
import { PACKS, packItems, type PackKey } from '../lib/catalog';
import type { StickerRef } from './chat/StickerMessage';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/ThemeContext';

export default function StickerPicker({
  visible, onSelect, onClose,
}: { visible: boolean; onSelect: (s: StickerRef) => void; onClose: () => void }) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { status, stickers, retry } = useCatalog();
  const [pack, setPack] = useState<PackKey>('toy');
  const items = packItems(stickers, pack);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close stickers" />
      <View style={styles.sheet}>
        <View style={styles.header}>
          <Text style={styles.title}>Stickers</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={22} color={Colors.text} />
          </Pressable>
        </View>
        <View style={styles.tabs}>
          {PACKS.map((p) => (
            <Pressable
              key={p.key}
              onPress={() => setPack(p.key)}
              style={[styles.tab, pack === p.key && styles.tabActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: pack === p.key }}
            >
              <Text style={[styles.tabText, pack === p.key && styles.tabTextActive]}>{p.label}</Text>
            </Pressable>
          ))}
        </View>
        {status === 'loading' ? (
          <View style={styles.center}><OrbitLoader size="large" /></View>
        ) : status === 'error' ? (
          <View style={styles.center}>
            <Text style={styles.muted}>Couldn&apos;t load stickers.</Text>
            <AnimatedButton label="Retry" variant="secondary" size="sm" onPress={retry} style={styles.retry} />
          </View>
        ) : (
          <FlatList
            data={items}
            keyExtractor={(i) => i.id}
            numColumns={4}
            contentContainerStyle={styles.grid}
            renderItem={({ item }) => (
              <Pressable
                style={styles.cell}
                onPress={() => onSelect({ id: item.id, url: item.url, stillUrl: item.stillUrl })}
                accessibilityRole="button"
                accessibilityLabel={`Sticker ${item.id}`}
              >
                <Image source={{ uri: item.url }} style={styles.cellImg} contentFit="contain" cachePolicy="memory-disk" autoplay />
              </Pressable>
            )}
          />
        )}
      </View>
    </Modal>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: Colors.overlayLight },
  sheet: {
    height: '60%', backgroundColor: Colors.background, borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl, borderWidth: 1, borderColor: Colors.border,
  },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, paddingBottom: Spacing.sm,
  },
  title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.text },
  tabs: { flexDirection: 'row', gap: Spacing.xs, paddingHorizontal: Spacing.lg, marginBottom: Spacing.sm },
  tab: {
    paddingHorizontal: Spacing.sm + 2, paddingVertical: 6, borderRadius: Radius.full,
    borderWidth: 1, borderColor: Colors.border,
  },
  tabActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  tabText: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, color: Colors.textSecondary },
  tabTextActive: { color: Colors.background },
  grid: { paddingHorizontal: Spacing.sm, paddingBottom: Spacing.xl },
  cell: { flex: 1 / 4, aspectRatio: 1, padding: 6 },
  cellImg: { width: '100%', height: '100%' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.sm },
  muted: { color: Colors.textMuted, fontSize: FontSize.md },
  retry: { alignSelf: 'center' },
});
```

- [ ] **Step 4: Run test**

Run: `npx jest __tests__/ui/StickerPicker.test.tsx && npx tsc --noEmit`
Expected: PASS; tsc clean.

- [ ] **Step 5: Commit**

```bash
git add components/StickerPicker.tsx components/chat/StickerMessage.tsx __tests__/ui/StickerPicker.test.tsx
git commit -m "feat(stickers): sticker picker and sticker renderer"
```

---

### Task 8: Stickers in chat

**Files:**
- Modify: `app/chat.tsx` (Message type ~line 103, `previewOf` ~line 115, `ChatBubble` body ~line 308, picker state, send handler, Composer props, mount picker)
- Modify: `components/chat/Composer.tsx` (new `onSticker` prop + tray item)
- Test: `__tests__/chatPreview.test.ts`

- [ ] **Step 1: Extract and test `previewOf` (failing)**

Move `previewOf` out of `app/chat.tsx` into `lib/chatPreview.ts` so it is testable, and add the sticker case. Test first:

```ts
// __tests__/chatPreview.test.ts
import { previewOf } from '../lib/chatPreview';

it('describes each message type for the room list', () => {
  expect(previewOf({ type: 'gif' })).toBe('GIF');
  expect(previewOf({ type: 'image' })).toBe('Photo');
  expect(previewOf({ type: 'sticker' })).toBe('Sticker');
  expect(previewOf({ type: 'place', place: { name: 'Café' } })).toBe('Café');
  expect(previewOf({ type: 'location' })).toBe('Location');
  expect(previewOf({ type: 'text', text: 'hi' })).toBe('hi');
});
```

Run: `npx jest __tests__/chatPreview.test.ts` — Expected: FAIL (module not found).

- [ ] **Step 2: Implement `lib/chatPreview.ts`**

```ts
// lib/chatPreview.ts
/** One-line description of a chat message for room previews and replies. */
export function previewOf(m: { type?: string; text?: string; place?: { name?: string } | null }): string {
  if (m.type === 'gif') return 'GIF';
  if (m.type === 'image') return 'Photo';
  if (m.type === 'sticker') return 'Sticker';
  if (m.type === 'place') return m.place?.name || 'Place';
  if (m.type === 'location') return 'Location';
  return (m.text || '').slice(0, 80);
}
```

In `app/chat.tsx`: delete the local `previewOf` function and add `import { previewOf } from '../lib/chatPreview';`.

Run: `npx jest __tests__/chatPreview.test.ts` — Expected: PASS.

- [ ] **Step 3: Sticker message type + render**

In `app/chat.tsx`:
- `Message.type` becomes `'text' | 'image' | 'gif' | 'place' | 'location' | 'sticker'`, and add `sticker?: StickerRef;`.
- Imports: `import StickerMessage, { type StickerRef } from '../components/chat/StickerMessage';` and `import StickerPicker from '../components/StickerPicker';`.
- In `ChatBubble`, stickers render WITHOUT the bubble chrome. Immediately inside `<TouchableOpacity activeOpacity={0.85} onLongPress={handleLongPress} delayLongPress={350}>`, branch:

```tsx
          {message.type === 'sticker' && message.sticker ? (
            <View style={[styles.stickerWrap, isOwn && styles.stickerWrapOwn]}>
              <StickerMessage sticker={message.sticker} />
              {!!timeLabel && <Text style={styles.timestamp}>{timeLabel}</Text>}
            </View>
          ) : (
            <View style={[styles.bubble, isOwn ? styles.ownBubble : styles.otherBubble]}>
              {/* ...existing bubble content unchanged... */}
            </View>
          )}
```

- Styles: `stickerWrap: { alignItems: 'flex-start' }, stickerWrapOwn: { alignItems: 'flex-end' },`.

- [ ] **Step 4: Send + picker**

In `ChatScreen`:

```tsx
  const [showStickerPicker, setShowStickerPicker] = useState(false);

  const handleStickerSelected = useCallback(
    (sticker: StickerRef) => {
      setShowStickerPicker(false);
      sendShareMessage({ type: 'sticker', sticker }, 'Sticker', 'Failed to send sticker');
    },
    [sendShareMessage],
  );
```

Pass `onSticker={() => setShowStickerPicker(true)}` to `<Composer>`, and mount next to `<GifPicker>`:

```tsx
      <StickerPicker
        visible={showStickerPicker}
        onSelect={handleStickerSelected}
        onClose={() => setShowStickerPicker(false)}
      />
```

- [ ] **Step 5: Composer tray item**

In `components/chat/Composer.tsx`: add `onSticker: () => void;` to `Props`, destructure it, and add as the FIRST tray item:

```tsx
          <TrayItem icon="happy-outline" label="Sticker" onPress={() => pick(onSticker)} styles={styles} color={Colors.text} />
```

Update the "+" `accessibilityLabel` to `'Add a sticker, photo, GIF, place or location'`.

- [ ] **Step 6: Verify + commit**

Run: `npx tsc --noEmit && npx jest --maxWorkers=2`
Expected: clean; all pass.

```bash
git add lib/chatPreview.ts __tests__/chatPreview.test.ts app/chat.tsx components/chat/Composer.tsx
git commit -m "feat(stickers): send and render stickers in chat"
```

---

### Task 9: Stickers in plan comments

**Files:**
- Modify: `components/plan-detail/shared.ts:36` (`CommentEntry`)
- Modify: `app/plan-detail.tsx` (`handleAddComment` ~611, comments render ~1323, input row ~1364)

- [ ] **Step 1: Type**

`components/plan-detail/shared.ts`:

```ts
export type CommentEntry = {
  text: string;
  authorId: string;
  authorName: string;
  timestamp: number;
  /** A sticker comment; `text` is '' when present. */
  sticker?: { id: string; url: string; stillUrl: string };
};
```

- [ ] **Step 2: Send a sticker comment**

In `app/plan-detail.tsx` add imports `StickerPicker` and `StickerMessage, { type StickerRef }`, state `const [showStickerPicker, setShowStickerPicker] = useState(false);`, and:

```tsx
  const handleStickerComment = async (sticker: StickerRef) => {
    setShowStickerPicker(false);
    if (!plan) return;
    Haptics.selectionAsync();
    const commentId = `${uid}_${Date.now()}`;
    const myName = participantNames[uid] || auth.currentUser?.email?.split('@')[0] || 'You';
    try {
      await updateDoc(doc(db, 'plans', plan.id), {
        [`comments.${commentId}`]: {
          text: '',
          sticker,
          authorId: uid,
          authorName: myName.slice(0, 50),
          timestamp: Date.now(),
        },
      });
    } catch {
      showToast('Failed to add sticker', 'error');
    }
  };
```

- [ ] **Step 3: Render + input button**

In the comment item, replace `<Text style={styles.commentText}>{comment.text}</Text>` with:

```tsx
                {comment.sticker ? (
                  <StickerMessage sticker={comment.sticker} size={96} />
                ) : (
                  <Text style={styles.commentText}>{comment.text}</Text>
                )}
```

In the comment input row, before the `TextInput`, add:

```tsx
          <TouchableOpacity
            onPress={() => setShowStickerPicker(true)}
            hitSlop={HIT_SLOP}
            accessibilityRole="button"
            accessibilityLabel="Add a sticker"
            style={styles.commentStickerBtn}
          >
            <Ionicons name="happy-outline" size={20} color={Colors.textSecondary} />
          </TouchableOpacity>
```

Style: `commentStickerBtn: { justifyContent: 'center', paddingRight: 8 },`. Mount near `<ReactionBar>`:

```tsx
      <StickerPicker
        visible={showStickerPicker}
        onSelect={handleStickerComment}
        onClose={() => setShowStickerPicker(false)}
      />
```

- [ ] **Step 4: Verify + commit**

Confirm the `/plans` rule's collaborative-field branch covers `comments` (firestore.rules line ~130 lists `'comments'`), so a nested `sticker` map needs no rule change.

Run: `npx tsc --noEmit && npx jest --maxWorkers=2`
Expected: clean; all pass.

```bash
git add components/plan-detail/shared.ts app/plan-detail.tsx
git commit -m "feat(stickers): sticker comments on plans"
```

---

### Task 10: Art pipeline scripts

**Files:**
- Create: `scripts/decorations/manifest.json`, `scripts/decorations/process.mjs`, `scripts/decorations/upload.mjs`, `scripts/decorations/README.md`
- Modify: `.gitignore`

- [ ] **Step 1: Manifest (the source of truth for the 50 items)**

`scripts/decorations/manifest.json` — one entry per item. `bg` is the key colour the art was generated on (`green` default, `black` for emissive art). Launch set:

```json
{
  "decorations": [
    { "id": "toy-kitty-ears", "name": "Kitty Ears", "pack": "toy", "order": 1, "bg": "green" },
    { "id": "toy-bunny-ears", "name": "Bunny Ears", "pack": "toy", "order": 2, "bg": "green" },
    { "id": "toy-dragon", "name": "Baby Dragon", "pack": "toy", "order": 3, "bg": "green" },
    { "id": "toy-crown", "name": "Crown", "pack": "toy", "order": 4, "bg": "green" },
    { "id": "toy-headphones", "name": "Headphones", "pack": "toy", "order": 5, "bg": "green" },
    { "id": "anime-halo", "name": "Halo", "pack": "anime", "order": 1, "bg": "black" },
    { "id": "anime-fox-ears", "name": "Fox Ears", "pack": "anime", "order": 2, "bg": "green" },
    { "id": "anime-sakura", "name": "Sakura Ring", "pack": "anime", "order": 3, "bg": "green" },
    { "id": "anime-lightning", "name": "Lightning Aura", "pack": "anime", "order": 4, "bg": "black" },
    { "id": "anime-demon-horns", "name": "Demon Horns", "pack": "anime", "order": 5, "bg": "green" },
    { "id": "pixel-sword-frame", "name": "Sword Frame", "pack": "pixel", "order": 1, "bg": "green" },
    { "id": "pixel-hearts", "name": "Heart Orbit", "pack": "pixel", "order": 2, "bg": "green" },
    { "id": "pixel-slime", "name": "Slime Hat", "pack": "pixel", "order": 3, "bg": "green" },
    { "id": "pixel-ghost", "name": "Ghost Buddy", "pack": "pixel", "order": 4, "bg": "green" },
    { "id": "pixel-coins", "name": "Coin Rain", "pack": "pixel", "order": 5, "bg": "green" },
    { "id": "mixed-flame-ring", "name": "Flame Ring", "pack": "mixed", "order": 1, "bg": "black" },
    { "id": "mixed-dragon-coil", "name": "Dragon Coil", "pack": "mixed", "order": 2, "bg": "green" },
    { "id": "mixed-butterflies", "name": "Butterflies", "pack": "mixed", "order": 3, "bg": "green" },
    { "id": "mixed-galaxy", "name": "Galaxy Ring", "pack": "mixed", "order": 4, "bg": "black" },
    { "id": "mixed-leaves", "name": "Autumn Leaves", "pack": "mixed", "order": 5, "bg": "green" }
  ],
  "stickers": [
    { "id": "toy-im-in", "name": "I'm In", "pack": "toy", "order": 1, "bg": "green" },
    { "id": "toy-party", "name": "Party", "pack": "toy", "order": 2, "bg": "green" },
    { "id": "toy-thumbs", "name": "Thumbs Up", "pack": "toy", "order": 3, "bg": "green" },
    { "id": "toy-sleepy", "name": "Sleepy", "pack": "toy", "order": 4, "bg": "green" },
    { "id": "toy-hype", "name": "Hype", "pack": "toy", "order": 5, "bg": "green" },
    { "id": "toy-pizza", "name": "Pizza", "pack": "toy", "order": 6, "bg": "green" },
    { "id": "toy-wave", "name": "Wave", "pack": "toy", "order": 7, "bg": "green" },
    { "id": "toy-oops", "name": "Oops", "pack": "toy", "order": 8, "bg": "green" },
    { "id": "anime-sparkle-eyes", "name": "Sparkle Eyes", "pack": "anime", "order": 1, "bg": "green" },
    { "id": "anime-sweat", "name": "Sweat Drop", "pack": "anime", "order": 2, "bg": "green" },
    { "id": "anime-power-up", "name": "Power Up", "pack": "anime", "order": 3, "bg": "black" },
    { "id": "anime-blush", "name": "Blush", "pack": "anime", "order": 4, "bg": "green" },
    { "id": "anime-rage", "name": "Rage", "pack": "anime", "order": 5, "bg": "green" },
    { "id": "anime-peace", "name": "Peace", "pack": "anime", "order": 6, "bg": "green" },
    { "id": "anime-cry", "name": "Crying", "pack": "anime", "order": 7, "bg": "green" },
    { "id": "anime-lets-go", "name": "Let's Go", "pack": "anime", "order": 8, "bg": "green" },
    { "id": "pixel-heart", "name": "Heart", "pack": "pixel", "order": 1, "bg": "green" },
    { "id": "pixel-gg", "name": "GG", "pack": "pixel", "order": 2, "bg": "green" },
    { "id": "pixel-level-up", "name": "Level Up", "pack": "pixel", "order": 3, "bg": "green" },
    { "id": "pixel-skull", "name": "Skull", "pack": "pixel", "order": 4, "bg": "green" },
    { "id": "pixel-trophy", "name": "Trophy", "pack": "pixel", "order": 5, "bg": "green" },
    { "id": "pixel-cat", "name": "Cat", "pack": "pixel", "order": 6, "bg": "green" },
    { "id": "pixel-question", "name": "Question", "pack": "pixel", "order": 7, "bg": "green" },
    { "id": "mixed-dragon-roar", "name": "Dragon Roar", "pack": "mixed", "order": 1, "bg": "green" },
    { "id": "mixed-fire", "name": "On Fire", "pack": "mixed", "order": 2, "bg": "black" },
    { "id": "mixed-clap", "name": "Clapping", "pack": "mixed", "order": 3, "bg": "green" },
    { "id": "mixed-mind-blown", "name": "Mind Blown", "pack": "mixed", "order": 4, "bg": "green" },
    { "id": "mixed-dance", "name": "Dance", "pack": "mixed", "order": 5, "bg": "green" },
    { "id": "mixed-see-you", "name": "See You There", "pack": "mixed", "order": 6, "bg": "green" },
    { "id": "mixed-shrug", "name": "Shrug", "pack": "mixed", "order": 7, "bg": "green" }
  ]
}
```

- [ ] **Step 2: `process.mjs`**

Input: `scripts/decorations/raw/<id>.mp4` (from Higgsfield). Output: `scripts/decorations/out/<kind>/<id>.webp` + `<id>-still.webp`.

```js
// scripts/decorations/process.mjs
// Key out the background, loop, and export transparent animated WebP + still.
// Usage: node scripts/decorations/process.mjs [id ...]   (no ids = everything in raw/)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(readFileSync(join(here, 'manifest.json'), 'utf8'));
const items = [
  ...manifest.decorations.map((d) => ({ ...d, kind: 'decorations', size: 512 })),
  ...manifest.stickers.map((s) => ({ ...s, kind: 'stickers', size: 320 })),
];
const wanted = new Set(process.argv.slice(2));

// Green: chroma key + despill. Black: luma key (emissive art glows on black).
const KEY = {
  green: 'colorkey=0x00FF00:0.30:0.12,despill=type=green',
  black: 'colorkey=0x000000:0.10:0.20',
};

for (const it of items) {
  if (wanted.size && !wanted.has(it.id)) continue;
  const src = join(here, 'raw', `${it.id}.mp4`);
  if (!existsSync(src)) { console.log(`skip ${it.id} (no raw/${it.id}.mp4)`); continue; }
  const outDir = join(here, 'out', it.kind);
  mkdirSync(outDir, { recursive: true });
  const anim = join(outDir, `${it.id}.webp`);
  const still = join(outDir, `${it.id}-still.webp`);
  const vf = `${KEY[it.bg] ?? KEY.green},fps=20,scale=${it.size}:${it.size}:force_original_aspect_ratio=decrease,pad=${it.size}:${it.size}:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=yuva420p`;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-t', '4', '-vf', vf,
    '-c:v', 'libwebp_anim', '-lossless', '0', '-q:v', '70', '-loop', '0', '-an', anim]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-vf', vf, '-frames:v', '1',
    '-c:v', 'libwebp', '-q:v', '80', still]);
  const kb = Math.round(statSync(anim).size / 1024);
  console.log(`${it.kind}/${it.id}: ${kb} KB${kb > 600 ? '  (over 600 KB — lower -q:v or fps)' : ''}`);
}
```

- [ ] **Step 3: `upload.mjs`**

Uses firebase-admin from `functions/node_modules`. Needs Application Default Credentials: `gcloud auth application-default login`, or `GOOGLE_APPLICATION_CREDENTIALS=<service-account.json>` (never committed).

```js
// scripts/decorations/upload.mjs
// Upload processed art to Storage and upsert the Firestore catalog. Idempotent.
// Usage: node scripts/decorations/upload.mjs [id ...]
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, '..', '..', 'functions', 'package.json'));
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getStorage, getDownloadURL } = require('firebase-admin/storage');

initializeApp({ credential: applicationDefault(), projectId: 'quorum-323e1', storageBucket: 'quorum-323e1.firebasestorage.app' });
const db = getFirestore();
const bucket = getStorage().bucket();

const manifest = JSON.parse(readFileSync(join(here, 'manifest.json'), 'utf8'));
const wanted = new Set(process.argv.slice(2));
const all = [
  ...manifest.decorations.map((d) => ({ ...d, kind: 'decorations' })),
  ...manifest.stickers.map((s) => ({ ...s, kind: 'stickers' })),
];

async function put(localPath, remotePath) {
  await bucket.upload(localPath, {
    destination: remotePath,
    metadata: { contentType: 'image/webp', cacheControl: 'public, max-age=31536000' },
  });
  return getDownloadURL(bucket.file(remotePath));
}

for (const it of all) {
  if (wanted.size && !wanted.has(it.id)) continue;
  const anim = join(here, 'out', it.kind, `${it.id}.webp`);
  const still = join(here, 'out', it.kind, `${it.id}-still.webp`);
  if (!existsSync(anim) || !existsSync(still)) { console.log(`skip ${it.id} (not processed)`); continue; }
  const url = await put(anim, `${it.kind}/${it.id}.webp`);
  const stillUrl = await put(still, `${it.kind}/${it.id}-still.webp`);
  await db.collection(it.kind).doc(it.id).set(
    { name: it.name, pack: it.pack, order: it.order, active: true, url, stillUrl },
    { merge: true },
  );
  console.log(`published ${it.kind}/${it.id}`);
}
```

Check the bucket name before first run: `firebase storage:buckets:list` isn't available in all CLI versions — instead read `EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET` from `.env` and use that value for `storageBucket`.

- [ ] **Step 4: README + ignore**

`scripts/decorations/README.md`:

```markdown
# Decoration & sticker pipeline
1. Generate each item with Higgsfield (see prompts in the plan, Task 11) and save the clip as `raw/<id>.mp4` (id from manifest.json).
2. `node scripts/decorations/process.mjs <id>` → `out/<kind>/<id>.webp` + `-still.webp`. Check the size warning and look at the result.
3. `node scripts/decorations/upload.mjs <id>` → Storage + Firestore catalog (needs Application Default Credentials).
`raw/` and `out/` are gitignored.
```

`.gitignore` — append:

```
scripts/decorations/raw/
scripts/decorations/out/
```

- [ ] **Step 5: Smoke-test `process.mjs` with a synthetic clip**

```bash
mkdir -p scripts/decorations/raw
ffmpeg -y -loglevel error -f lavfi -i "color=c=0x00FF00:s=512x512:d=3,drawbox=x=156:y=156:w=200:h=200:color=red:t=fill" scripts/decorations/raw/toy-kitty-ears.mp4
node scripts/decorations/process.mjs toy-kitty-ears
```

Expected: `decorations/toy-kitty-ears: <N> KB` and both files exist in `scripts/decorations/out/decorations/`. Delete the synthetic raw file afterwards.

- [ ] **Step 6: Commit**

```bash
git add scripts/decorations/manifest.json scripts/decorations/process.mjs scripts/decorations/upload.mjs scripts/decorations/README.md .gitignore
git commit -m "feat(decorations): art processing and publishing pipeline"
```

---

### Task 11: Art — spike, then the full set (Claude + user, uses Higgsfield credits)

Needs: Claude Code restarted with the `higgsfield` MCP connected (OAuth approved).

- [ ] **Step 1: Spike 1 decoration + 1 sticker**

Generate `toy-kitty-ears` and `toy-im-in` only.
- Image prompt pattern (decoration): *"<subject> in <pack style>, framing an EMPTY perfect circle in the exact centre (the circle is where a profile photo goes; nothing may overlap its middle 60%), square 1:1, subject around the top/edges of the circle, flat pure #00FF00 green background, no shadows on the background, no text"*.
- Pack styles: toy = "glossy 3D vinyl toy render, soft studio light"; anime = "cel-shaded anime, bold clean outlines, flat colour"; pixel = "32-bit pixel art, crisp pixels, limited palette"; mixed = the item's natural style.
- Emissive items (`bg: black`): replace the background clause with "pure black #000000 background".
- Sticker prompt pattern: *"<subject/emotion> sticker in <pack style>, centred, thick white outline, 1:1, flat pure #00FF00 green background, no text unless specified"* (e.g. `toy-im-in` = a cheerful character giving a thumbs up holding a sign reading "I'M IN").
- Then image-to-video: *"subtle seamless loop, 3 seconds, gentle idle motion (ears twitch / character bounces), camera locked, background stays flat"*.
- Save as `scripts/decorations/raw/<id>.mp4`, run `process.mjs` for both ids, and SHOW the user the two WebPs (and a decorated avatar in the app via a temporary manual Firestore doc, or the picker preview).

- [ ] **Step 2: User review gate**

If edges (fur) look bad: switch furry decorations to the anime/pixel treatment or black-background luma key, adjust `colorkey` similarity in `process.mjs`, re-run. Do NOT generate the rest until the user approves the spike.

- [ ] **Step 3: Generate, process, review the remaining 48** (in pack batches of ~12, reviewing each batch).

- [ ] **Step 4: Publish**

Run: `node scripts/decorations/upload.mjs`
Expected: `published decorations/…` × 20 and `published stickers/…` × 30. Spot-check a doc in the Firebase console.

---

### Task 12: Deploy and verify

- [ ] **Step 1:** `firebase deploy --only firestore:rules,storage` → both released.
- [ ] **Step 2:** `npx tsc --noEmit && npx jest --maxWorkers=2 && npm run test:rules` → all green.
- [ ] **Step 3:** Build the next version (vc15) with EAS (`eas build -p android --profile production`) and device-test:
  - pick a decoration → it shows animated on your profile, still in chat/friends/participants;
  - "None" removes it; an unknown id shows nothing;
  - send a sticker in a DM, global chat and a plan chat; room preview says "Sticker";
  - add a sticker comment on a plan;
  - airplane mode: avatars still render (no decoration), pickers show Retry.
- [ ] **Step 4:** Update the storage DEPLOY-VERIFY notes (catalog paths are read-only for clients).

---

## Self-review notes

- **Spec coverage:** catalog + rules (T1, T4), useCatalog (T2), Avatar compositing & still/animated split (T3), where decorations show (T6), decoration picker + Customize row (T5), sticker picker/renderer (T7), chat stickers + preview (T8), comment stickers (T9), pipeline (T10), spike-first art (T11), error handling (T2 error/retry, T3 unknown id, T7 broken sticker placeholder), deploy/device testing (T12). YAGNI items from the spec are not planned.
- **Type consistency:** `CatalogItem`, `PackKey`, `PACKS`, `packItems`, `resolveDecoration`, `loadCatalog`, `peekCatalog` (T1) are used unchanged in T2/T3/T5/T7; `StickerRef` (T7) is used by T8/T9; Composer gains `onSticker` (T8).
