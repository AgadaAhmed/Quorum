// ─────────────────────────────────────────────────────────────────────────────
// Design themes — themes that change the LOOK of the app, not just its colours.
//
// A palette (lib/theme.ts) recolours the app. A design (here) also changes the
// type, corners, border weight, shadows and the background behind every screen.
// It's applied in one place — useThemedStyles() runs every component's
// makeStyles(Colors) result through applyDesign() — so the ~70 themed
// components pick it up without per-file changes. Themes without a design
// (Light, Midnight, Neon…) keep the default, and applyDesign returns their
// styles untouched.
// ─────────────────────────────────────────────────────────────────────────────

/** A font family for one role, with optional size/tracking tweaks. */
export type FontRole = {
  family: string;
  /** Multiplies fontSize and lineHeight (pixel/display fonts run wide or small). */
  scale?: number;
  /** Extra letterSpacing in px. */
  tracking?: number;
};

export type ThemeFonts = {
  body: FontRole;       // weight 400 (and anything unset)
  medium?: FontRole;    // 500 — falls back to body
  semibold?: FontRole;  // 600 — falls back to bold
  bold: FontRole;       // 700
  display: FontRole;    // 800/900 — headings, big numbers
  /** 800/900 below heading size (small heavy labels, counts). Falls back to display. */
  heavy?: FontRole;
  /** Small UPPERCASE text (eyebrows, tags, meta lines) — the site's mono labels.
   *  `label` for weights under 600, `labelBold` from 600. */
  label?: FontRole;
  labelBold?: FontRole;
  uppercaseDisplay?: boolean;
  /** Hard offset shadow behind headings (comic print look). */
  displayShadow?: { x: number; y: number; color: string };
  /** Soft glow around headings (neon / chrome / sparkle). Wins over displayShadow. */
  displayGlow?: { color: string; radius: number };
  /** Tilt headings by this many degrees (comic captions). */
  displayTilt?: number;
  /** Recolour headings that were in the normal text colour (never text on a
   *  button or badge, which uses another colour). */
  displayColor?: string;
  /** Highlighter-pen block behind headings in the normal text colour. */
  displayHighlight?: string;
};

export type ThemeShadow =
  | { kind: 'hard'; x: number; y: number; color: string }
  | { kind: 'soft'; y: number; blur: number; color: string };

export type PatternKey = 'pixels' | 'hearts' | 'halftone' | 'benday' | 'sparkles' | 'ruled' | 'deco';

export type ThemeDesign = {
  /** Corner radius for blocks drawn with the square Radius tokens (cards,
   *  buttons, inputs, pills). 0 keeps the app's square look. */
  radius: number;
  /** Hand-drawn corners: each corner a slightly different radius. */
  wobble?: boolean;
  /** Multiplier for borders 1px and thicker (hairlines are left alone). */
  borderScale: number;
  /** Multiplier for padding, margins and gaps. Bigger type and thicker
   *  borders need more room, or everything ends up jammed together. */
  space?: number;
  fonts?: ThemeFonts;
  /** Shadow under blocks (filled, bordered boxes) and in place of the app's
   *  existing hard ink shadows. */
  shadow?: ThemeShadow;
  /** Drop the app's hard ink shadows altogether (flat, like the website). */
  flat?: boolean;
  /** Bordered blocks in the resting grey fill (the palette's surfaceRaised /
   *  card, passed as `quietFills`) lose the fill and read as an outline. */
  outlineFills?: boolean;
  /** Tiled pattern under every screen (components/ScreenWrapper). */
  pattern?: { key: PatternKey; opacity: number };
  /** Gradient wash under the pattern. */
  backdrop?: readonly [string, string, ...string[]];
  /** A vertical margin rule down the left of every screen (exercise book). */
  marginLine?: string;
};

export const DEFAULT_DESIGN: ThemeDesign = { radius: 0, borderScale: 1 };

// The website's look (quorums.co.za), for every theme without a design of its
// own: Anton uppercase headings, Archivo body, JetBrains Mono for small caps
// labels, flat blocks and 1px lines. The site's 2px borders read as 1px at
// phone scale — at 2px every card, chip and input on a screen turned to a
// thick black frame and the app looked cluttered next to the site.
export const SITE_DESIGN: ThemeDesign = {
  radius: 0,
  borderScale: 0.5,
  flat: true,
  outlineFills: true,
  fonts: {
    body: { family: 'Archivo_400Regular' },
    medium: { family: 'Archivo_500Medium' },
    semibold: { family: 'Archivo_600SemiBold' },
    bold: { family: 'Archivo_700Bold' },
    heavy: { family: 'Archivo_800ExtraBold' },
    display: { family: 'Anton_400Regular', tracking: 0.4 },
    label: { family: 'JetBrainsMono_500Medium', scale: 0.95 },
    labelBold: { family: 'JetBrainsMono_700Bold', scale: 0.95 },
    uppercaseDisplay: true,
  },
};

// ── The six design themes ────────────────────────────────────────────────────
// Font families are the names registered in THEME_FONT_ASSETS below.

// 8-Bit: an arcade cabinet at midnight. Coin-yellow PRESS START headings with
// a magenta pixel drop, terminal-style body text, chunky square borders with
// hard magenta shadows, CRT scanlines and twinkling pixel stars.
const arcade: ThemeDesign = {
  radius: 0,
  borderScale: 2,
  space: 1.3,
  fonts: {
    body: { family: 'VT323_400Regular', scale: 1.35 },
    bold: { family: 'VT323_400Regular', scale: 1.35, tracking: 0.5 },
    display: { family: 'PressStart2P_400Regular', scale: 0.62, tracking: 0.5 },
    uppercaseDisplay: true,
    displayColor: '#ffd23f',
    displayShadow: { x: 3, y: 3, color: '#ff4f9a' },
  },
  shadow: { kind: 'hard', x: 4, y: 4, color: '#ff4f9a' },
  pattern: { key: 'pixels', opacity: 0.9 },
  backdrop: ['#0d0b26', '#160f3a', '#241046'],
};

// Pink Dream: bubblegum everything. Hot-pink rounded headings with a soft white
// sparkle glow, bubbly corners, big soft pink shadows, a pink-to-lilac wash
// with hearts and sparkles.
const pinkDream: ThemeDesign = {
  radius: 22,
  borderScale: 1.5,
  space: 1.15,
  fonts: {
    body: { family: 'Fredoka_400Regular' },
    medium: { family: 'Fredoka_500Medium' },
    semibold: { family: 'Fredoka_600SemiBold' },
    bold: { family: 'Fredoka_700Bold' },
    display: { family: 'Fredoka_700Bold', scale: 1.1, tracking: 0.3 },
    displayColor: '#c4106f',
    displayGlow: { color: 'rgba(255,255,255,0.95)', radius: 8 },
  },
  shadow: { kind: 'soft', y: 8, blur: 20, color: 'rgba(209,18,122,0.28)' },
  pattern: { key: 'hearts', opacity: 0.9 },
  backdrop: ['#ffe8f3', '#ffd3ea', '#f6dcff'],
};

// Comic book: pow-yellow page with red Ben-Day dots, white panels in thick ink
// with big hard shadows, BANGERS headings with a red print-offset, tilted like
// a caption. Buttons are red with yellow lettering (the palette does that).
const comicPop: ThemeDesign = {
  radius: 4,
  borderScale: 2,
  space: 1.25,
  fonts: {
    body: { family: 'ComicNeue_400Regular', scale: 1.05 },
    bold: { family: 'ComicNeue_700Bold', scale: 1.05 },
    display: { family: 'Bangers_400Regular', scale: 1.3, tracking: 1.2 },
    uppercaseDisplay: true,
    displayShadow: { x: 2, y: 2, color: '#e3121b' },
    displayTilt: -2,
  },
  shadow: { kind: 'hard', x: 5, y: 5, color: '#0a0a0a' },
  pattern: { key: 'benday', opacity: 1 },
};

// Y2K Chrome: a 2001 music-player skin. Electric-blue ORBITRON headings with a
// neon glow, iridescent pearl wash with sparkles, bubble corners, chrome
// borders and glossy blue glows under every panel.
const y2kChrome: ThemeDesign = {
  radius: 24,
  borderScale: 1.5,
  space: 1.15,
  fonts: {
    body: { family: 'Exo2_400Regular' },
    medium: { family: 'Exo2_500Medium' },
    semibold: { family: 'Exo2_600SemiBold' },
    bold: { family: 'Exo2_700Bold' },
    display: { family: 'Orbitron_900Black', scale: 0.9, tracking: 1 },
    uppercaseDisplay: true,
    displayColor: '#1650e6',
    displayGlow: { color: 'rgba(79,125,255,0.6)', radius: 10 },
  },
  shadow: { kind: 'soft', y: 6, blur: 18, color: 'rgba(22,80,230,0.32)' },
  pattern: { key: 'sparkles', opacity: 0.95 },
  backdrop: ['#d4e0fb', '#efe0ff', '#d6f4ff', '#fbeaff'],
};

// Notebook: an exercise book. Headings in marker, run through with a yellow
// highlighter and slightly crooked; handwritten body; blue ruling with a red
// margin; wobbly hand-drawn boxes with pencil shadows.
const notebook: ThemeDesign = {
  radius: 10,
  wobble: true,
  borderScale: 1.5,
  space: 1.15,
  fonts: {
    body: { family: 'Kalam_400Regular', scale: 1.05 },
    bold: { family: 'Kalam_700Bold', scale: 1.05 },
    display: { family: 'PermanentMarker_400Regular' },
    displayHighlight: '#ffe873',
    displayTilt: -1.5,
  },
  shadow: { kind: 'hard', x: 2, y: 3, color: 'rgba(34,37,43,0.85)' },
  pattern: { key: 'ruled', opacity: 1 },
  marginLine: 'rgba(225,70,70,0.55)',
};

// Art Deco: black lacquer and gold leaf. Gold CINZEL capitals with a gold
// glow and wide tracking, hairline gold rules with an offset gold echo (a
// double line), bronze-to-black wash and fan pattern.
const artDeco: ThemeDesign = {
  radius: 0,
  borderScale: 0.5,
  space: 1.1,
  fonts: {
    body: { family: 'JosefinSans_400Regular', scale: 1.05 },
    semibold: { family: 'JosefinSans_600SemiBold', scale: 1.05, tracking: 0.3 },
    bold: { family: 'JosefinSans_700Bold', scale: 1.05, tracking: 0.6 },
    display: { family: 'Cinzel_700Bold', tracking: 3 },
    uppercaseDisplay: true,
    displayColor: '#e8cb6a',
    displayGlow: { color: 'rgba(212,175,55,0.45)', radius: 10 },
  },
  shadow: { kind: 'hard', x: 4, y: 4, color: 'rgba(212,175,55,0.45)' },
  pattern: { key: 'deco', opacity: 0.75 },
  backdrop: ['#0e0c09', '#171108', '#0e0c09'],
};

export const DESIGNS = { arcade, pinkDream, comicPop, y2kChrome, notebook, artDeco } as const;
export type DesignThemeName = keyof typeof DESIGNS;

/** Font files per design theme, loaded only when that theme is picked. Deep
 *  requires keep unused weights out of the bundle. */
export const THEME_FONT_ASSETS: Record<DesignThemeName, Record<string, number>> = {
  arcade: {
    VT323_400Regular: require('@expo-google-fonts/vt323/400Regular/VT323_400Regular.ttf'),
    PressStart2P_400Regular: require('@expo-google-fonts/press-start-2p/400Regular/PressStart2P_400Regular.ttf'),
  },
  pinkDream: {
    Fredoka_400Regular: require('@expo-google-fonts/fredoka/400Regular/Fredoka_400Regular.ttf'),
    Fredoka_500Medium: require('@expo-google-fonts/fredoka/500Medium/Fredoka_500Medium.ttf'),
    Fredoka_600SemiBold: require('@expo-google-fonts/fredoka/600SemiBold/Fredoka_600SemiBold.ttf'),
    Fredoka_700Bold: require('@expo-google-fonts/fredoka/700Bold/Fredoka_700Bold.ttf'),
  },
  comicPop: {
    ComicNeue_400Regular: require('@expo-google-fonts/comic-neue/400Regular/ComicNeue_400Regular.ttf'),
    ComicNeue_700Bold: require('@expo-google-fonts/comic-neue/700Bold/ComicNeue_700Bold.ttf'),
    Bangers_400Regular: require('@expo-google-fonts/bangers/400Regular/Bangers_400Regular.ttf'),
  },
  y2kChrome: {
    Exo2_400Regular: require('@expo-google-fonts/exo-2/400Regular/Exo2_400Regular.ttf'),
    Exo2_500Medium: require('@expo-google-fonts/exo-2/500Medium/Exo2_500Medium.ttf'),
    Exo2_600SemiBold: require('@expo-google-fonts/exo-2/600SemiBold/Exo2_600SemiBold.ttf'),
    Exo2_700Bold: require('@expo-google-fonts/exo-2/700Bold/Exo2_700Bold.ttf'),
    Orbitron_900Black: require('@expo-google-fonts/orbitron/900Black/Orbitron_900Black.ttf'),
  },
  notebook: {
    Kalam_400Regular: require('@expo-google-fonts/kalam/400Regular/Kalam_400Regular.ttf'),
    Kalam_700Bold: require('@expo-google-fonts/kalam/700Bold/Kalam_700Bold.ttf'),
    PermanentMarker_400Regular: require('@expo-google-fonts/permanent-marker/400Regular/PermanentMarker_400Regular.ttf'),
  },
  artDeco: {
    JosefinSans_400Regular: require('@expo-google-fonts/josefin-sans/400Regular/JosefinSans_400Regular.ttf'),
    JosefinSans_600SemiBold: require('@expo-google-fonts/josefin-sans/600SemiBold/JosefinSans_600SemiBold.ttf'),
    JosefinSans_700Bold: require('@expo-google-fonts/josefin-sans/700Bold/JosefinSans_700Bold.ttf'),
    Cinzel_700Bold: require('@expo-google-fonts/cinzel/700Bold/Cinzel_700Bold.ttf'),
  },
};

/** SITE_DESIGN's fonts — every theme without its own design uses these. */
export const SITE_FONT_ASSETS: Record<string, number> = {
  Archivo_400Regular: require('@expo-google-fonts/archivo/400Regular/Archivo_400Regular.ttf'),
  Archivo_500Medium: require('@expo-google-fonts/archivo/500Medium/Archivo_500Medium.ttf'),
  Archivo_600SemiBold: require('@expo-google-fonts/archivo/600SemiBold/Archivo_600SemiBold.ttf'),
  Archivo_700Bold: require('@expo-google-fonts/archivo/700Bold/Archivo_700Bold.ttf'),
  Archivo_800ExtraBold: require('@expo-google-fonts/archivo/800ExtraBold/Archivo_800ExtraBold.ttf'),
  Anton_400Regular: require('@expo-google-fonts/anton/400Regular/Anton_400Regular.ttf'),
  JetBrainsMono_500Medium: require('@expo-google-fonts/jetbrains-mono/500Medium/JetBrainsMono_500Medium.ttf'),
  JetBrainsMono_700Bold: require('@expo-google-fonts/jetbrains-mono/700Bold/JetBrainsMono_700Bold.ttf'),
};

/** Background tiles (generated by scripts/themes/make_patterns.py). */
export const PATTERNS: Record<PatternKey, number> = {
  pixels: require('../assets/patterns/pixels.png'),
  hearts: require('../assets/patterns/hearts.png'),
  halftone: require('../assets/patterns/halftone.png'),
  benday: require('../assets/patterns/benday.png'),
  sparkles: require('../assets/patterns/sparkles.png'),
  ruled: require('../assets/patterns/ruled.png'),
  deco: require('../assets/patterns/deco.png'),
};

export function designFor(name: string): ThemeDesign {
  return (DESIGNS as Record<string, ThemeDesign>)[name] ?? SITE_DESIGN;
}

// ── The style transform ──────────────────────────────────────────────────────

type Style = Record<string, unknown>;

// Padding, margins and gaps a design gives more room (see ThemeDesign.space).
const SPACE_KEYS = [
  'padding', 'paddingTop', 'paddingBottom', 'paddingLeft', 'paddingRight', 'paddingHorizontal', 'paddingVertical',
  'paddingStart', 'paddingEnd',
  'margin', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight', 'marginHorizontal', 'marginVertical',
  'marginStart', 'marginEnd',
  'gap', 'rowGap', 'columnGap',
] as const;

const BORDER_WIDTH_KEYS = [
  'borderWidth', 'borderTopWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderRightWidth',
  'borderStartWidth', 'borderEndWidth',
] as const;
const CORNER_KEYS = [
  'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius',
] as const;
// Hand-drawn corners: a fixed, slightly uneven set (as fractions of `radius`).
const WOBBLE = [1.3, 0.45, 1.1, 0.6] as const;
/** Below this (original) fontSize a heavy weight is a label, not a heading. */
const HEADING_MIN_SIZE = 17;

function weightOf(w: unknown): number {
  if (w === 'bold') return 700;
  if (w === 'normal' || w === undefined || w === null) return 400;
  const n = Number(w);
  return Number.isFinite(n) ? n : 400;
}

/** Small uppercase text — the site sets these in mono. */
const isLabel = (s: Style) =>
  s.textTransform === 'uppercase' && typeof s.fontSize === 'number' && s.fontSize <= 13;

function roleFor(fonts: ThemeFonts, weight: number, s: Style): { role: FontRole; display: boolean } {
  if (fonts.label && isLabel(s)) {
    return { role: weight >= 600 ? fonts.labelBold ?? fonts.label : fonts.label, display: false };
  }
  if (weight >= 800) {
    const small = typeof s.fontSize === 'number' && s.fontSize < HEADING_MIN_SIZE;
    if (small && fonts.heavy) return { role: fonts.heavy, display: false };
    return { role: fonts.display, display: true };
  }
  if (weight >= 700) return { role: fonts.bold, display: false };
  if (weight >= 600) return { role: fonts.semibold ?? fonts.bold, display: false };
  if (weight >= 500) return { role: fonts.medium ?? fonts.body, display: false };
  return { role: fonts.body, display: false };
}

function shadowCss(s: ThemeShadow): string {
  return s.kind === 'hard'
    ? `${s.x}px ${s.y}px 0px 0px ${s.color}`
    : `0px ${s.y}px ${s.blur}px 0px ${s.color}`;
}

/** A filled, bordered box using the block radius tokens — cards, buttons, inputs, chips. */
function isBlock(s: Style): boolean {
  const bg = s.backgroundColor;
  return typeof bg === 'string' && bg !== 'transparent'
    && typeof s.borderWidth === 'number' && s.borderWidth >= 1
    && s.borderRadius === 0;
}

const isTextStyle = (s: Style) => 'fontSize' in s || 'fontWeight' in s || 'fontFamily' in s;

/** One style object through a design. Pure: returns a new object, never mutates
 *  (StyleSheet.create freezes its entries in dev). `textColor` is the palette's
 *  normal text colour — only headings in it get recoloured / highlighted.
 *  `quietFills` are the palette's resting card fills (see outlineFills). */
export function designStyle(
  s: Style, d: ThemeDesign, fontsReady: boolean, textColor?: string, quietFills?: readonly string[],
): Style {
  const out: Style = { ...s };

  // A grey fill inside an ink border is two signals for one box; keep the line.
  if (d.outlineFills && quietFills && typeof s.borderWidth === 'number' && s.borderWidth >= 1
      && typeof s.backgroundColor === 'string' && quietFills.includes(s.backgroundColor)) {
    out.backgroundColor = 'transparent';
  }

  // Shadows first — they key off the ORIGINAL square-ness and border.
  if (d.shadow && (typeof s.boxShadow === 'string' || isBlock(s))) {
    out.boxShadow = shadowCss(d.shadow);
  } else if (d.flat && 'boxShadow' in s) {
    delete out.boxShadow;
  }

  // Corners: only blocks drawn with the square tokens (borderRadius 0). Avatars
  // (round), bars (2px) and explicit per-corner shapes (chat-bubble tails) keep
  // their own radii.
  if (d.radius > 0 && s.borderRadius === 0) {
    if (d.wobble) {
      CORNER_KEYS.forEach((k, i) => {
        if (s[k] === undefined) out[k] = Math.round(d.radius * WOBBLE[i]);
      });
    } else {
      out.borderRadius = d.radius;
    }
  }

  // More room around bigger type and heavier borders. Negative margins (a
  // header pulling back a list's padding) scale the same way, so they still cancel.
  if (d.space && d.space !== 1) {
    for (const k of SPACE_KEYS) {
      const v = s[k];
      if (typeof v === 'number' && v !== 0) out[k] = Math.round(v * d.space);
    }
  }

  if (d.borderScale !== 1) {
    for (const k of BORDER_WIDTH_KEYS) {
      const v = s[k];
      if (typeof v === 'number' && v >= 1) out[k] = Math.max(1, Math.round(v * d.borderScale));
    }
  }

  if (d.fonts && fontsReady && isTextStyle(s)) {
    const { role, display } = roleFor(d.fonts, weightOf(s.fontWeight), s);
    out.fontFamily = role.family;
    // Each weight is its own family; a fontWeight on top makes Android
    // synthesize bold or fall back to the system font.
    delete out.fontWeight;
    if (role.scale) {
      if (typeof s.fontSize === 'number') out.fontSize = Math.round(s.fontSize * role.scale);
      if (typeof s.lineHeight === 'number') out.lineHeight = Math.round(s.lineHeight * role.scale);
    }
    if (role.tracking) {
      out.letterSpacing = (typeof s.letterSpacing === 'number' ? s.letterSpacing : 0) + role.tracking;
    }
    if (display && d.fonts.uppercaseDisplay) out.textTransform = 'uppercase';
    // Shadows, glows, tilts, colour and highlighter are for real headings. On
    // small heavy labels ("FOOD · ACTIVE", "50%") they turn to mush.
    const heading = display && typeof s.fontSize === 'number' && s.fontSize >= HEADING_MIN_SIZE;
    if (heading && d.fonts.displayGlow) {
      out.textShadowOffset = { width: 0, height: 0 };
      out.textShadowColor = d.fonts.displayGlow.color;
      out.textShadowRadius = d.fonts.displayGlow.radius;
    } else if (heading && d.fonts.displayShadow) {
      const { x, y, color } = d.fonts.displayShadow;
      out.textShadowOffset = { width: x, height: y };
      out.textShadowColor = color;
      out.textShadowRadius = 0.01; // 0 disables the shadow on Android
    }
    if (heading && d.fonts.displayTilt && s.transform === undefined) {
      out.transform = [{ rotate: `${d.fonts.displayTilt}deg` }];
    }
    // Plain headings only: text in another colour sits on a fill (button,
    // badge, banner) where a recolour or highlight would fight it.
    const plainHeading = heading && textColor !== undefined && s.color === textColor;
    if (plainHeading && d.fonts.displayColor) out.color = d.fonts.displayColor;
    if (plainHeading && d.fonts.displayHighlight && s.backgroundColor === undefined) {
      out.backgroundColor = d.fonts.displayHighlight;
      out.paddingHorizontal = (typeof s.paddingHorizontal === 'number' ? s.paddingHorizontal : 0) + 4;
      out.alignSelf = s.alignSelf ?? 'flex-start';
    }
  }
  return out;
}

function openSection(s: Style): Style {
  const { borderWidth: _w, padding, paddingHorizontal: _ph, backgroundColor: _bg, ...rest } = s;
  return {
    ...rest,
    paddingTop: padding ?? s.paddingTop,
    paddingBottom: padding ?? s.paddingBottom,
    borderTopWidth: 4, // 2px once the design halves it (the box's own border colour)
  };
}

const isDefault = (d: ThemeDesign) =>
  d.radius === 0 && d.borderScale === 1 && !d.fonts && !d.shadow && !d.flat && !d.outlineFills && (!d.space || d.space === 1);

/** Run a makeStyles() result through a design. Returns the input as-is for
 *  themes without one, so classic themes pay nothing. */
export function applyDesign<T>(
  styles: T, d: ThemeDesign, fontsReady: boolean, textColor?: string, quietFills?: readonly string[],
): T {
  if (isDefault(d) || !styles || typeof styles !== 'object') return styles;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(styles as Record<string, unknown>)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      out[key] = value;
      continue;
    }
    // A style named `ruledSection` (an opt-in marker, deliberately unusual) is
    // a screen section drawn as a box. The website look opens it up: a rule
    // across the top, no side lines, fill or side padding.
    const v = key === 'ruledSection' && d.outlineFills ? openSection(value as Style) : (value as Style);
    out[key] = designStyle(v, d, fontsReady, textColor, quietFills);
  }
  return out as T;
}
