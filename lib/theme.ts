// ─────────────────────────────────────────────────────────────────────────────
// Quorum Design System — "Monochrome"
// Strictly black / white / grey. No hue. Meaning is carried by weight,
// size, borders, and iconography — never color.
// Fonts: Plus Jakarta Sans (headings) + Inter (body)
// ─────────────────────────────────────────────────────────────────────────────

const lightColors = {
  // ── Base backgrounds ──────────────────────────────────────────────────────
  background:     '#ffffff',
  backgroundAlt:  '#ffffff',
  surface:        '#ffffff',
  surfaceRaised:  '#f2f2f2',   // cards
  surfaceOverlay: '#e8e8e8',   // elevated cards
  surfaceBright:  '#e0e0e0',   // hover / press

  // ── Glass (semi-transparent neutral overlays) ─────────────────────────────
  glass:              'rgba(255,255,255,0.8)',
  glassMid:           'rgba(0,0,0,0.04)',
  glassStrong:        'rgba(0,0,0,0.08)',
  glassBorder:        'rgba(0,0,0,0.15)',
  glassBorderStrong:  'rgba(0,0,0,0.25)',
  glassHighlight:     'rgba(255,255,255,0.6)',

  // ── Primary — Black ───────────────────────────────────────────────────────
  primary:          '#000000',
  primaryLight:     '#1a1b22',
  primaryContainer: '#1b1b1b',
  primaryDim:       'rgba(0,0,0,0.08)',
  primaryGlow:      'rgba(0,0,0,0.15)',
  primaryBorder:    'rgba(0,0,0,0.55)',

  // ── Secondary (was teal — success / quorum reached) → dark grey ───────────
  secondary:      '#2b2b2b',
  secondaryLight: '#555555',
  secondaryDim:   'rgba(0,0,0,0.06)',
  secondaryBorder:'rgba(0,0,0,0.22)',

  // ── Tertiary / Accent (was red — live / destructive) → near-black ─────────
  tertiary:      '#1a1a1a',
  tertiaryLight: '#444444',
  tertiaryDim:   'rgba(0,0,0,0.06)',
  tertiaryBorder:'rgba(0,0,0,0.22)',

  // ── Gold (was amber — pins / premium) → mid grey ──────────────────────────
  gold:       '#4a4a4a',
  goldLight:  '#6b6b6b',
  goldDim:    'rgba(0,0,0,0.06)',
  goldGlow:   'rgba(0,0,0,0.12)',
  goldBorder: 'rgba(0,0,0,0.22)',

  // ── Text ──────────────────────────────────────────────────────────────────
  text:         '#1a1b22',
  textSecondary:'#4c4546',
  textMuted:    '#5c5959',
  textDisabled: '#cfc4c5',

  // ── Status (grayscale — distinguish by context, not hue) ──────────────────
  success:    '#2b2b2b',
  successDim: 'rgba(0,0,0,0.06)',
  successGlow:'rgba(0,0,0,0.12)',
  error:      '#1a1a1a',
  errorDim:   'rgba(0,0,0,0.06)',

  // ── Misc ──────────────────────────────────────────────────────────────────
  border:       'rgba(0,0,0,0.08)',
  borderStrong: 'rgba(0,0,0,0.30)',
  overlay:      'rgba(0,0,0,0.50)',
  overlayLight: 'rgba(0,0,0,0.28)',

  // Foreground for text/icons that sit on a CONSTANT-dark surface (modal-style
  // overlays, dark image banners). Unlike `background` — which inverts to dark
  // in dark themes and is only safe on `primary` fills — this stays light in
  // every palette, so it never turns invisible on a non-flipping dark surface.
  onDark:       '#ffffff',

  // ── Notification badge (the one "alert" hue) ───────────────────────────────
  // Red is a SECOND deliberate exception to the monochrome rule, scoped ONLY to
  // notification dots/badges (unread DMs, pending friend requests). Constant in
  // every palette so a badge reads the same in light and dark. Do NOT reuse this
  // for anything other than notification badges.
  notification:     '#EF4444',
  notificationText: '#ffffff',

  // ── Legacy aliases ────────────────────────────────────────────────────────
  card:         '#f2f2f2',
  cardElevated: '#e8e8e8',

  /** @deprecated use primary */
  primaryLegacyRose: '#1a1a1a',
};

// The shape every theme palette shares.
export type ThemePalette = typeof lightColors;

// Dark palettes. Backgrounds darken, foregrounds/text lighten, black-based
// rgba overlays/borders flip to white-based, and `primary` (the strong CTA
// color) inverts to near-white. `overlay`/`overlayLight` stay dark (modal
// backdrops).
// FIRST-CUT values — refine on device (some tokens are semantically entangled).
const midnightColors: ThemePalette = {
  background: '#121212', backgroundAlt: '#161616', surface: '#161616',
  surfaceRaised: '#1f1f1f', surfaceOverlay: '#272727', surfaceBright: '#333333',
  glass: 'rgba(24,24,24,0.8)', glassMid: 'rgba(255,255,255,0.05)', glassStrong: 'rgba(255,255,255,0.09)',
  glassBorder: 'rgba(255,255,255,0.15)', glassBorderStrong: 'rgba(255,255,255,0.25)', glassHighlight: 'rgba(255,255,255,0.08)',
  primary: '#ffffff', primaryLight: '#eaeaea', primaryContainer: '#f0f0f0',
  primaryDim: 'rgba(255,255,255,0.10)', primaryGlow: 'rgba(255,255,255,0.15)', primaryBorder: 'rgba(255,255,255,0.55)',
  secondary: '#d6d6d6', secondaryLight: '#a8a8a8', secondaryDim: 'rgba(255,255,255,0.08)', secondaryBorder: 'rgba(255,255,255,0.22)',
  tertiary: '#e0e0e0', tertiaryLight: '#b0b0b0', tertiaryDim: 'rgba(255,255,255,0.08)', tertiaryBorder: 'rgba(255,255,255,0.22)',
  gold: '#b0b0b0', goldLight: '#8f8f8f', goldDim: 'rgba(255,255,255,0.08)', goldGlow: 'rgba(255,255,255,0.12)', goldBorder: 'rgba(255,255,255,0.22)',
  text: '#f2f2f2', textSecondary: '#c2bfc0', textMuted: '#9a9797', textDisabled: '#5c5657',
  success: '#d6d6d6', successDim: 'rgba(255,255,255,0.08)', successGlow: 'rgba(255,255,255,0.12)',
  error: '#e0e0e0', errorDim: 'rgba(255,255,255,0.08)',
  border: 'rgba(255,255,255,0.12)', borderStrong: 'rgba(255,255,255,0.30)',
  overlay: 'rgba(0,0,0,0.60)', overlayLight: 'rgba(0,0,0,0.40)',
  onDark: '#ffffff',
  notification: '#EF4444', notificationText: '#ffffff',
  card: '#1f1f1f', cardElevated: '#272727',
  primaryLegacyRose: '#e0e0e0',
};

const amoledColors: ThemePalette = {
  ...midnightColors,
  background: '#000000', backgroundAlt: '#000000', surface: '#000000',
  surfaceRaised: '#0d0d0d', surfaceOverlay: '#161616', surfaceBright: '#242424',
  glass: 'rgba(0,0,0,0.85)',
  card: '#0d0d0d', cardElevated: '#161616',
};

// ── Colored themes ───────────────────────────────────────────────────────────
// Built from one recipe so the hue runs through the WHOLE app, not just the
// background + CTA: borders, dividers, glass edges, secondary/"gold" accents,
// progress/success fills and disabled text are all tinted from the theme's
// primary. (The first cut spread midnight's greys under a coloured primary,
// which left cards and borders looking unfinished.) Every palette is checked
// for WCAG contrast in __tests__/themePalettes.test.ts.

/** '#rrggbb' + alpha → 'rgba(r,g,b,a)'. */
function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

type Tint = {
  background: string;
  backgroundAlt: string;
  surfaceRaised: string;
  surfaceOverlay: string;
  surfaceBright: string;
  primary: string;
  primaryLight: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  textDisabled: string;
};

function tintedDark(t: Tint): ThemePalette {
  const p = t.primary;
  return {
    ...midnightColors,
    background: t.background, backgroundAlt: t.backgroundAlt, surface: t.backgroundAlt,
    surfaceRaised: t.surfaceRaised, surfaceOverlay: t.surfaceOverlay, surfaceBright: t.surfaceBright,
    glass: rgba(t.background, 0.82), glassMid: rgba(p, 0.06), glassStrong: rgba(p, 0.12),
    glassBorder: rgba(p, 0.22), glassBorderStrong: rgba(p, 0.4), glassHighlight: rgba(p, 0.1),
    primary: p, primaryLight: t.primaryLight, primaryContainer: p,
    primaryDim: rgba(p, 0.16), primaryGlow: rgba(p, 0.3), primaryBorder: rgba(p, 0.55),
    secondary: t.primaryLight, secondaryLight: t.textSecondary, secondaryDim: rgba(p, 0.1), secondaryBorder: rgba(p, 0.3),
    tertiary: t.text, tertiaryLight: t.textSecondary, tertiaryDim: rgba(p, 0.1), tertiaryBorder: rgba(p, 0.3),
    gold: t.primaryLight, goldLight: t.textSecondary, goldDim: rgba(p, 0.1), goldGlow: rgba(p, 0.2), goldBorder: rgba(p, 0.32),
    text: t.text, textSecondary: t.textSecondary, textMuted: t.textMuted, textDisabled: t.textDisabled,
    success: t.primaryLight, successDim: rgba(p, 0.12), successGlow: rgba(p, 0.22),
    error: t.text, errorDim: rgba(p, 0.1),
    border: rgba(p, 0.16), borderStrong: rgba(p, 0.38),
    card: t.surfaceRaised, cardElevated: t.surfaceOverlay,
    primaryLegacyRose: t.primaryLight,
  };
}

const sunsetColors = tintedDark({
  background: '#1c1013', backgroundAlt: '#211419',
  surfaceRaised: '#2e1b22', surfaceOverlay: '#3a232c', surfaceBright: '#472b36',
  primary: '#FF7A45', primaryLight: '#FFA27A',
  text: '#fceee7', textSecondary: '#e7cabf', textMuted: '#c4a196', textDisabled: '#6e4f47',
});

const purpleRainColors = tintedDark({
  background: '#150e22', backgroundAlt: '#1a1229',
  surfaceRaised: '#251a38', surfaceOverlay: '#2f2246', surfaceBright: '#3a2b56',
  primary: '#B388FF', primaryLight: '#CDB0FF',
  text: '#f1eafb', textSecondary: '#cabfe0', textMuted: '#a69dc4', textDisabled: '#574d70',
});

const theBluesColors = tintedDark({
  background: '#0c1524', backgroundAlt: '#0f1a2c',
  surfaceRaised: '#16233a', surfaceOverlay: '#1e2f49', surfaceBright: '#273b59',
  primary: '#4FA8FF', primaryLight: '#8CC6FF',
  text: '#e9f1fb', textSecondary: '#bfcfe0', textMuted: '#98abc4', textDisabled: '#44546b',
});

const crimsonColors = tintedDark({
  background: '#1a0d0f', backgroundAlt: '#201113',
  surfaceRaised: '#2c1619', surfaceOverlay: '#381d21', surfaceBright: '#46262a',
  primary: '#FF6B6B', primaryLight: '#FF9A9A',
  text: '#fbe9e9', textSecondary: '#e0bfc0', textMuted: '#c49a9c', textDisabled: '#6b4447',
});

// ── New themes ───────────────────────────────────────────────────────────────
/** Deep green with a mint accent. */
const forestColors = tintedDark({
  background: '#0d1611', backgroundAlt: '#101c15',
  surfaceRaised: '#16261d', surfaceOverlay: '#1d3126', surfaceBright: '#263e30',
  primary: '#5BD99A', primaryLight: '#8FE8BA',
  text: '#e8f6ee', textSecondary: '#bfd8c9', textMuted: '#93b3a0', textDisabled: '#40584a',
});

/** Pure black with an electric-lime accent. */
const neonColors = tintedDark({
  background: '#000000', backgroundAlt: '#050505',
  surfaceRaised: '#0e0f0a', surfaceOverlay: '#171a10', surfaceBright: '#222717',
  primary: '#C6FF3D', primaryLight: '#DBFF85',
  text: '#f4ffe0', textSecondary: '#cfdcb4', textMuted: '#a3b286', textDisabled: '#4a5238',
});

/** Warm newsprint light theme — the same paper + ink as quorums.co.za. */
const paperColors: ThemePalette = {
  ...lightColors,
  background: '#f4f2ec', backgroundAlt: '#f4f2ec', surface: '#f8f6f1',
  surfaceRaised: '#eceae3', surfaceOverlay: '#e3e0d6', surfaceBright: '#dbd8cf',
  glass: 'rgba(244,242,236,0.85)', glassMid: 'rgba(11,11,11,0.04)', glassStrong: 'rgba(11,11,11,0.08)',
  glassBorder: 'rgba(11,11,11,0.16)', glassBorderStrong: 'rgba(11,11,11,0.28)', glassHighlight: 'rgba(255,255,255,0.5)',
  primary: '#0b0b0b', primaryLight: '#1c1b18', primaryContainer: '#1c1b18',
  primaryDim: 'rgba(11,11,11,0.08)', primaryGlow: 'rgba(11,11,11,0.15)', primaryBorder: 'rgba(11,11,11,0.55)',
  secondary: '#1c1b18', secondaryLight: '#514e46',
  gold: '#514e46', goldLight: '#8c887c',
  text: '#0b0b0b', textSecondary: '#3d3a33', textMuted: '#5f5b51', textDisabled: '#c3bfb3',
  success: '#1c1b18',
  border: 'rgba(11,11,11,0.12)', borderStrong: 'rgba(11,11,11,0.34)',
  card: '#eceae3', cardElevated: '#e3e0d6',
};

// ── Design themes ────────────────────────────────────────────────────────────
// These six also change fonts, corners, borders, shadows and the background
// (lib/themeDesign.ts). Light ones are built like tintedDark, from a light base.

type LightTint = Tint & { surface: string; gold?: string };

function tintedLight(t: LightTint): ThemePalette {
  const p = t.primary;
  return {
    ...lightColors,
    background: t.background, backgroundAlt: t.backgroundAlt, surface: t.surface,
    surfaceRaised: t.surfaceRaised, surfaceOverlay: t.surfaceOverlay, surfaceBright: t.surfaceBright,
    glass: rgba(t.background, 0.85), glassMid: rgba(t.text, 0.04), glassStrong: rgba(t.text, 0.08),
    glassBorder: rgba(t.text, 0.16), glassBorderStrong: rgba(t.text, 0.28), glassHighlight: 'rgba(255,255,255,0.6)',
    primary: p, primaryLight: t.primaryLight, primaryContainer: p,
    primaryDim: rgba(p, 0.1), primaryGlow: rgba(p, 0.2), primaryBorder: rgba(p, 0.55),
    secondary: t.primaryLight, secondaryLight: t.textSecondary, secondaryDim: rgba(p, 0.08), secondaryBorder: rgba(p, 0.3),
    tertiary: t.text, tertiaryLight: t.textSecondary, tertiaryDim: rgba(t.text, 0.06), tertiaryBorder: rgba(t.text, 0.22),
    gold: t.gold ?? t.primaryLight, goldLight: t.textSecondary, goldDim: rgba(p, 0.08), goldGlow: rgba(p, 0.16), goldBorder: rgba(p, 0.3),
    text: t.text, textSecondary: t.textSecondary, textMuted: t.textMuted, textDisabled: t.textDisabled,
    success: t.primaryLight, successDim: rgba(p, 0.1), successGlow: rgba(p, 0.18),
    error: t.text, errorDim: rgba(t.text, 0.06),
    border: rgba(t.text, 0.12), borderStrong: rgba(t.text, 0.34),
    card: t.surfaceRaised, cardElevated: t.surfaceOverlay,
    primaryLegacyRose: t.primaryLight,
  };
}

/** 8-Bit: midnight arcade cabinet — indigo, white pixel text, coin-yellow. */
const arcadeColors = tintedDark({
  background: '#0d0b26', backgroundAlt: '#110e30',
  surfaceRaised: '#1a1645', surfaceOverlay: '#231e58', surfaceBright: '#2d276c',
  primary: '#ffd23f', primaryLight: '#ffe27a',
  text: '#f5f3ff', textSecondary: '#d2ccf5', textMuted: '#aaa3db', textDisabled: '#4d4680',
});

/** Pink Dream: bubblegum and hot pink, soft and rounded. */
const pinkDreamColors = tintedLight({
  background: '#ffe8f3', backgroundAlt: '#fff0f7', surface: '#fff5fa',
  surfaceRaised: '#fff7fb', surfaceOverlay: '#ffd6ea', surfaceBright: '#ffc2df',
  primary: '#c4106f', primaryLight: '#e0479a',
  text: '#45052a', textSecondary: '#6f1745', textMuted: '#842a59', textDisabled: '#e9a9c8',
});

/** Comic Pop: pow-yellow page, white panels, ink black, fire-engine red,
 *  hero blue. Primary buttons are red with the page's yellow as lettering. */
const comicPopColors = tintedLight({
  background: '#ffe14d', backgroundAlt: '#ffe14d', surface: '#ffffff',
  surfaceRaised: '#ffffff', surfaceOverlay: '#fff6c2', surfaceBright: '#ffd21f',
  primary: '#b80f17', primaryLight: '#e3121b', gold: '#1d4ed8',
  text: '#0a0a0a', textSecondary: '#1f1f1f', textMuted: '#3a3a3a', textDisabled: '#b39a2e',
});

/** Y2K Chrome: pearl and silver with electric blue. */
const y2kChromeColors = tintedLight({
  background: '#e8edf7', backgroundAlt: '#eef2fa', surface: '#f7f9fd',
  surfaceRaised: '#f9fbff', surfaceOverlay: '#dfe6f3', surfaceBright: '#d2dcee',
  primary: '#1650e6', primaryLight: '#4f7dff', gold: '#8a2be2',
  text: '#0b1530', textSecondary: '#24345a', textMuted: '#3d4e76', textDisabled: '#b4c0d8',
});

/** Notebook: ruled paper, graphite pencil, ink-blue pen, highlighter yellow. */
const notebookColors = tintedLight({
  background: '#fbf8ef', backgroundAlt: '#fbf8ef', surface: '#fffdf7',
  surfaceRaised: '#fffdf5', surfaceOverlay: '#fff3b0', surfaceBright: '#ffe873',
  primary: '#1f3a93', primaryLight: '#3d5bc0', gold: '#c98a00',
  text: '#22252b', textSecondary: '#3a3f4a', textMuted: '#525865', textDisabled: '#c9c3b2',
});

/** Art Deco: black lacquer and gold leaf. */
const artDecoColors = tintedDark({
  background: '#0e0c09', backgroundAlt: '#12100c',
  surfaceRaised: '#1b1813', surfaceOverlay: '#25211a', surfaceBright: '#302a20',
  primary: '#d4af37', primaryLight: '#e8cb6a',
  text: '#f6edd6', textSecondary: '#ddd0ad', textMuted: '#b8aa84', textDisabled: '#5c5340',
});

// Borders are solid ink like the website — each theme's own text colour, so the
// dark themes get light lines (the site's dark mode does the same).
const withInkBorders = (c: ThemePalette): ThemePalette => ({ ...c, border: c.text, borderStrong: c.text });
// Some design themes draw their lines in the accent instead of ink.
const withBorders = (c: ThemePalette, border: string, borderStrong: string): ThemePalette =>
  ({ ...c, border, borderStrong });

export const palettes = {
  light: withInkBorders(lightColors),
  paper: withInkBorders(paperColors),
  midnight: withInkBorders(midnightColors),
  amoled: withInkBorders(amoledColors),
  sunset: withInkBorders(sunsetColors),
  purpleRain: withInkBorders(purpleRainColors),
  theBlues: withInkBorders(theBluesColors),
  crimson: withInkBorders(crimsonColors),
  forest: withInkBorders(forestColors),
  neon: withInkBorders(neonColors),
  // Design themes (fonts, corners, shadows, backgrounds — lib/themeDesign.ts).
  arcade: withInkBorders(arcadeColors),
  pinkDream: withBorders(pinkDreamColors, '#ef7fb7', '#c4106f'),
  comicPop: withInkBorders(comicPopColors),
  y2kChrome: withBorders(y2kChromeColors, '#9fadc9', '#5f6f92'),
  notebook: withInkBorders(notebookColors),
  artDeco: withBorders(artDecoColors, '#b8962e', '#d4af37'),
} as const;

export type ThemeName = keyof typeof palettes;

export const THEME_META: Record<ThemeName, { label: string; pro: boolean; dark: boolean; design?: boolean }> = {
  light: { label: 'Light', pro: false, dark: false },
  paper: { label: 'Paper', pro: false, dark: false },
  midnight: { label: 'Midnight', pro: false, dark: true },
  amoled: { label: 'AMOLED', pro: false, dark: true },
  sunset: { label: 'Sunset', pro: false, dark: true },
  purpleRain: { label: 'Purple Rain', pro: false, dark: true },
  theBlues: { label: 'The Blues', pro: false, dark: true },
  crimson: { label: 'Crimson', pro: false, dark: true },
  forest: { label: 'Forest', pro: false, dark: true },
  neon: { label: 'Neon', pro: false, dark: true },
  arcade: { label: '8-Bit', pro: false, dark: true, design: true },
  pinkDream: { label: 'Pink Dream', pro: false, dark: false, design: true },
  comicPop: { label: 'Comic Pop', pro: false, dark: false, design: true },
  y2kChrome: { label: 'Y2K Chrome', pro: false, dark: false, design: true },
  notebook: { label: 'Notebook', pro: false, dark: false, design: true },
  artDeco: { label: 'Art Deco', pro: false, dark: true, design: true },
};

// Default export stays the Light palette so any file that still imports the
// static `Colors` keeps compiling and renders in Light — migration is incremental.
export const Colors = palettes.light;

// ─────────────────────────────────────────────────────────────────────────────
// Spacing  (4px base rhythm)
// ─────────────────────────────────────────────────────────────────────────────
export const Spacing = {
  xs:  4,
  sm:  12,
  md:  20,
  lg:  32,
  xl:  40,
  xxl: 56,
  container: 20,
  gutter: 16,
};

// ─────────────────────────────────────────────────────────────────────────────
// Border radius  (matches Stitch rounded scale)
// ─────────────────────────────────────────────────────────────────────────────
// Square like the website: blocks, cards, buttons, inputs and pills have no
// rounding. `round` is only for things that are circles on the site too —
// avatars, status dots, radio buttons. (`full` was the pill radius; pills are
// square now, so it's 0 and kept only so existing styles compile.)
export const Radius = {
  xs:    0,
  sm:    0,
  md:    0,
  lg:    0,
  xl:    0,
  xxl:   0,
  full:  0,
  round: 9999,
};

// ─────────────────────────────────────────────────────────────────────────────
// Font sizes  (matches Stitch typography scale)
// ─────────────────────────────────────────────────────────────────────────────
export const FontSize = {
  xs:   12,  // label-sm
  sm:   14,  // label-md
  md:   16,  // body-md
  lg:   18,  // body-lg
  xl:   24,  // headline-md
  xxl:  32,  // headline-lg
  xxxl: 40,  // display
};

// ─────────────────────────────────────────────────────────────────────────────
// Font weights
// ─────────────────────────────────────────────────────────────────────────────
export const FontWeight = {
  regular:  '400' as const,
  medium:   '500' as const,
  semibold: '600' as const,
  bold:     '700' as const,
  heavy:    '800' as const,
  black:    '900' as const,
};

// ─────────────────────────────────────────────────────────────────────────────
// Font families
// Load via @expo-google-fonts/plus-jakarta-sans + @expo-google-fonts/inter
// or add to assets/fonts/ manually.
// Falls back to system sans-serif gracefully.
// ─────────────────────────────────────────────────────────────────────────────
export const Fonts = {
  /** Plus Jakarta Sans — headings, display, hero text */
  heading: 'PlusJakartaSans_700Bold',
  headingBold: 'PlusJakartaSans_800ExtraBold',
  headingSemibold: 'PlusJakartaSans_600SemiBold',
  /** Inter — body text, labels, UI strings */
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemibold: 'Inter_600SemiBold',
  bodyBold: 'Inter_700Bold',
};

// ─────────────────────────────────────────────────────────────────────────────
// Shadows  (neutral only — black shadow color throughout)
// ─────────────────────────────────────────────────────────────────────────────
// The website's blocks have no blurred shadows — only a hard offset shadow in
// the text colour (see blockShadow). The old soft-shadow tokens stay as no-ops
// so existing `...Shadow.x` spreads compile and render flat.
const FLAT = {} as const;
export const Shadow = {
  primary: FLAT,
  primaryStrong: FLAT,
  teal: FLAT,
  rose: FLAT,
  roseStrong: FLAT,
  gold: FLAT,
  indigo: FLAT,
  indigoStrong: FLAT,
  dark: FLAT,
  soft: FLAT,
};

/** Hard offset shadow like the website's `shadow-[8px_8px_0_0_ink]` blocks.
 *  Uses `boxShadow` (New Architecture); the colour follows the theme's text. */
export function blockShadow(Colors: { text: string }, offset = 4) {
  return { boxShadow: `${offset}px ${offset}px 0px 0px ${Colors.text}` } as const;
}
