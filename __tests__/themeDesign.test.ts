jest.mock('expo-font', () => ({ loadAsync: jest.fn(() => Promise.resolve()) }));

import { applyDesign, DEFAULT_DESIGN, DESIGNS, designFor, designStyle, SITE_DESIGN, type ThemeDesign } from '../lib/themeDesign';
import { palettes, THEME_META } from '../lib/theme';

const rounded: ThemeDesign = { radius: 18, borderScale: 1 };

describe('applyDesign', () => {
  it('returns styles untouched (same object) for the default design', () => {
    const s = { card: { borderRadius: 0, borderWidth: 2 } };
    expect(applyDesign(s, DEFAULT_DESIGN, true)).toBe(s);
  });
  it('classic themes get the website design', () => {
    expect(designFor('light')).toBe(SITE_DESIGN);
    expect(designFor('midnight')).toBe(SITE_DESIGN);
    expect(designFor('comicPop')).toBe(DESIGNS.comicPop);
  });

  it('never mutates the input (StyleSheet.create freezes entries in dev)', () => {
    const card = Object.freeze({ borderRadius: 0, borderWidth: 2, backgroundColor: '#fff' });
    const out = applyDesign({ card }, DESIGNS.comicPop, true);
    expect(card.borderRadius).toBe(0);
    expect(out.card).not.toBe(card);
  });

  it('passes non-style values through', () => {
    const out = applyDesign({ n: 4, list: [1, 2] } as any, rounded, true);
    expect(out).toEqual({ n: 4, list: [1, 2] });
  });
});

describe('corners', () => {
  it('rounds square blocks only', () => {
    expect(designStyle({ borderRadius: 0 }, rounded, true).borderRadius).toBe(18);
    expect(designStyle({ borderRadius: 9999 }, rounded, true).borderRadius).toBe(9999); // avatars
    expect(designStyle({ borderRadius: 2 }, rounded, true).borderRadius).toBe(2); // bars
    expect(designStyle({ padding: 4 }, rounded, true).borderRadius).toBeUndefined();
  });

  it('keeps an explicit square corner (chat-bubble tail)', () => {
    const out = designStyle({ borderRadius: 0, borderBottomRightRadius: 0 }, rounded, true);
    expect(out).toMatchObject({ borderRadius: 18, borderBottomRightRadius: 0 });
  });

  it('draws hand-drawn corners for wobble, leaving explicit ones alone', () => {
    const out = designStyle({ borderRadius: 0, borderBottomLeftRadius: 0 }, DESIGNS.notebook, true);
    const corners = [out.borderTopLeftRadius, out.borderTopRightRadius, out.borderBottomRightRadius];
    expect(new Set(corners).size).toBe(3); // all different
    expect(out.borderBottomLeftRadius).toBe(0);
  });
});

describe('borders', () => {
  it('scales real borders and leaves hairlines', () => {
    const d: ThemeDesign = { radius: 0, borderScale: 1.5 };
    expect(designStyle({ borderWidth: 2, borderBottomWidth: 1 }, d, true)).toMatchObject({ borderWidth: 3, borderBottomWidth: 2 });
    expect(designStyle({ borderWidth: 0.5 }, d, true).borderWidth).toBe(0.5);
  });

  it('thins borders without dropping below 1', () => {
    expect(designStyle({ borderWidth: 2 }, DESIGNS.artDeco, true).borderWidth).toBe(1);
    expect(designStyle({ borderWidth: 1 }, DESIGNS.artDeco, true).borderWidth).toBe(1);
  });
});

describe('fonts', () => {
  const d = DESIGNS.comicPop;

  it('maps weight to the theme family and drops fontWeight', () => {
    expect(designStyle({ fontSize: 16 }, d, true)).toMatchObject({ fontFamily: 'ComicNeue_400Regular' });
    const bold = designStyle({ fontSize: 16, fontWeight: '700' }, d, true);
    expect(bold.fontFamily).toBe('ComicNeue_700Bold');
    expect(bold.fontWeight).toBeUndefined();
    expect(designStyle({ fontWeight: 'bold' }, d, true).fontFamily).toBe('ComicNeue_700Bold');
  });

  it('gives headings the display face, scaled, tracked and upper-cased', () => {
    const h = designStyle({ fontSize: 24, lineHeight: 30, fontWeight: '900', letterSpacing: -0.5 }, d, true);
    expect(h).toMatchObject({ fontFamily: 'Bangers_400Regular', fontSize: 31, lineHeight: 39, textTransform: 'uppercase' });
    expect(h.letterSpacing).toBeCloseTo(0.7);
  });

  it('prints comic headings with an offset shadow and a tilt — body text stays straight', () => {
    const h = designStyle({ fontSize: 24, fontWeight: '900' }, d, true);
    expect(h).toMatchObject({ textShadowOffset: { width: 2, height: 2 }, textShadowColor: '#e3121b' });
    expect(h.transform).toEqual([{ rotate: '-2deg' }]);
    const body = designStyle({ fontSize: 16 }, d, true);
    expect(body.textShadowColor).toBeUndefined();
    expect(body.transform).toBeUndefined();
    // A heading that already animates its own transform keeps it.
    const animated = designStyle({ fontSize: 24, fontWeight: '900', transform: [{ scale: 1 }] }, d, true);
    expect(animated.transform).toEqual([{ scale: 1 }]);
  });

  it('falls back: 600 → bold role, 500 → body role', () => {
    expect(designStyle({ fontWeight: '600' }, d, true).fontFamily).toBe('ComicNeue_700Bold');
    expect(designStyle({ fontWeight: '500' }, d, true).fontFamily).toBe('ComicNeue_400Regular');
  });

  it('keeps the system font until the theme fonts have loaded', () => {
    const s = designStyle({ fontSize: 16, fontWeight: '700' }, d, false);
    expect(s.fontFamily).toBeUndefined();
    expect(s.fontWeight).toBe('700');
  });

  it('does not touch views', () => {
    expect(designStyle({ padding: 8 }, d, true).fontFamily).toBeUndefined();
  });
});

describe('heading treatments', () => {
  const INK = '#0b1530';

  it('recolours plain headings only — never text on a fill', () => {
    const heading = designStyle({ fontSize: 24, fontWeight: '900', color: INK }, DESIGNS.y2kChrome, true, INK);
    expect(heading.color).toBe('#1650e6');
    const onButton = designStyle({ fontSize: 16, fontWeight: '900', color: '#ffffff' }, DESIGNS.y2kChrome, true, INK);
    expect(onButton.color).toBe('#ffffff');
    const body = designStyle({ fontSize: 16, color: INK }, DESIGNS.y2kChrome, true, INK);
    expect(body.color).toBe(INK);
  });

  it('glows instead of a hard print shadow when both are set', () => {
    const h = designStyle({ fontSize: 24, fontWeight: '900', color: INK }, DESIGNS.y2kChrome, true, INK);
    expect(h).toMatchObject({ textShadowColor: 'rgba(79,125,255,0.6)', textShadowRadius: 10, textShadowOffset: { width: 0, height: 0 } });
  });

  it('keeps small heavy labels plain — font only, no effects', () => {
    const label = designStyle({ fontSize: 10, fontWeight: '800', color: '#22252b' }, DESIGNS.notebook, true, '#22252b');
    expect(label.fontFamily).toBe('PermanentMarker_400Regular');
    expect(label.backgroundColor).toBeUndefined();
    expect(label.transform).toBeUndefined();
    const comic = designStyle({ fontSize: 12, fontWeight: '900' }, DESIGNS.comicPop, true);
    expect(comic.textShadowColor).toBeUndefined();
  });

  it('runs a highlighter behind notebook headings', () => {
    const h = designStyle({ fontSize: 24, fontWeight: '900', color: '#22252b' }, DESIGNS.notebook, true, '#22252b');
    expect(h).toMatchObject({ backgroundColor: '#ffe873', paddingHorizontal: 4, alignSelf: 'flex-start' });
    // A heading that already sits on its own fill keeps it.
    const filled = designStyle({ fontSize: 24, fontWeight: '900', color: '#22252b', backgroundColor: '#000' }, DESIGNS.notebook, true, '#22252b');
    expect(filled.backgroundColor).toBe('#000');
  });
});

describe('shadows', () => {
  it('puts the theme shadow under filled, bordered, square blocks', () => {
    const out = designStyle({ borderRadius: 0, borderWidth: 2, backgroundColor: '#fff' }, DESIGNS.comicPop, true);
    expect(out.boxShadow).toBe('5px 5px 0px 0px #0a0a0a');
  });

  it('replaces an existing hard ink shadow', () => {
    const out = designStyle({ boxShadow: '4px 4px 0px 0px #000' }, DESIGNS.pinkDream, true);
    expect(out.boxShadow).toBe('0px 8px 20px 0px rgba(209,18,122,0.28)');
  });

  it('leaves unfilled or borderless boxes flat', () => {
    expect(designStyle({ borderRadius: 0, borderWidth: 2 }, DESIGNS.comicPop, true).boxShadow).toBeUndefined();
    expect(designStyle({ borderRadius: 0, backgroundColor: '#fff' }, DESIGNS.comicPop, true).boxShadow).toBeUndefined();
    expect(designStyle({ borderRadius: 0, borderWidth: 2, backgroundColor: 'transparent' }, DESIGNS.comicPop, true).boxShadow).toBeUndefined();
  });
});

describe('the six design themes', () => {
  it('each has a palette, a label, and a design with fonts', () => {
    for (const name of Object.keys(DESIGNS)) {
      expect(palettes).toHaveProperty(name);
      expect(THEME_META[name as keyof typeof THEME_META].design).toBe(true);
      expect(DESIGNS[name as keyof typeof DESIGNS].fonts).toBeDefined();
    }
  });
});

describe('spacing', () => {
  const roomy: ThemeDesign = { ...DEFAULT_DESIGN, space: 1.25 };
  it('gives padding, margins and gaps more room', () => {
    const out = designStyle({ padding: 8, marginHorizontal: 16, gap: 4, rowGap: 6, paddingVertical: 10 }, roomy, true);
    expect(out).toMatchObject({ padding: 10, marginHorizontal: 20, gap: 5, rowGap: 8, paddingVertical: 13 });
  });
  it('leaves zero and percentages alone, and keeps negative margins cancelling', () => {
    const out = designStyle({ margin: 0, paddingLeft: '10%', marginHorizontal: -16 }, roomy, true);
    expect(out.margin).toBe(0);
    expect(out.paddingLeft).toBe('10%');
    expect(out.marginHorizontal).toBe(-20);
  });
  it('every design theme breathes; classic themes are untouched', () => {
    for (const d of Object.values(DESIGNS)) expect(d.space).toBeGreaterThan(1);
    expect(applyDesign({ a: { padding: 8 } }, DEFAULT_DESIGN, true)).toEqual({ a: { padding: 8 } });
  });
});

describe('SITE_DESIGN (the website look)', () => {
  const INK = '#1a1b22';
  const FILL = '#f2f2f2';
  it('thins 2px lines to 1px and drops hard shadows', () => {
    const out = designStyle({ borderWidth: 2, borderBottomWidth: 3, boxShadow: '4px 4px 0px 0px #000' }, SITE_DESIGN, true);
    expect(out).toMatchObject({ borderWidth: 1, borderBottomWidth: 2 });
    expect(out.boxShadow).toBeUndefined();
  });
  it('turns a grey-filled bordered block into an outline, but keeps other fills', () => {
    const quiet = [FILL];
    expect(designStyle({ borderWidth: 2, backgroundColor: FILL }, SITE_DESIGN, true, INK, quiet).backgroundColor).toBe('transparent');
    expect(designStyle({ backgroundColor: FILL }, SITE_DESIGN, true, INK, quiet).backgroundColor).toBe(FILL); // no border
    expect(designStyle({ borderWidth: 2, backgroundColor: '#000' }, SITE_DESIGN, true, INK, quiet).backgroundColor).toBe('#000'); // primary
  });
  it('sets headings in Anton caps, small heavy text in Archivo, small caps labels in mono', () => {
    expect(designStyle({ fontSize: 24, fontWeight: '900' }, SITE_DESIGN, true)).toMatchObject({ fontFamily: 'Anton_400Regular', textTransform: 'uppercase' });
    const count = designStyle({ fontSize: 12, fontWeight: '800' }, SITE_DESIGN, true);
    expect(count.fontFamily).toBe('Archivo_800ExtraBold');
    expect(count.textTransform).toBeUndefined();
    expect(designStyle({ fontSize: 11, fontWeight: '700', textTransform: 'uppercase' }, SITE_DESIGN, true).fontFamily).toBe('JetBrainsMono_700Bold');
    expect(designStyle({ fontSize: 11, textTransform: 'uppercase' }, SITE_DESIGN, true).fontFamily).toBe('JetBrainsMono_500Medium');
    expect(designStyle({ fontSize: 16 }, SITE_DESIGN, true).fontFamily).toBe('Archivo_400Regular');
  });
  it('opens a style named `ruledSection` into a top-ruled block; design themes keep the box', () => {
    const box = { padding: 20, borderWidth: 2, borderColor: INK, backgroundColor: FILL, gap: 8 };
    const open = applyDesign({ ruledSection: box }, SITE_DESIGN, true, INK, [FILL]).ruledSection as Record<string, unknown>;
    expect(open).toMatchObject({ paddingTop: 20, paddingBottom: 20, borderTopWidth: 2, borderColor: INK, gap: 8 });
    expect(open.borderWidth).toBeUndefined();
    expect(open.padding).toBeUndefined();
    expect(open.backgroundColor).toBeUndefined();
    const boxed = applyDesign({ ruledSection: box }, DESIGNS.comicPop, true).ruledSection as Record<string, unknown>;
    expect(boxed.borderWidth).toBe(4);
    // An ordinary `section` style is left alone.
    expect(applyDesign({ section: box }, SITE_DESIGN, true).section).toMatchObject({ borderWidth: 1, padding: 20 });
  });
});
