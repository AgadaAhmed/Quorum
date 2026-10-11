import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Font from 'expo-font';
import { Colors, palettes, THEME_META, type ThemeName, type ThemePalette } from './theme';
import {
  applyDesign,
  DEFAULT_DESIGN,
  designFor,
  THEME_FONT_ASSETS,
  type DesignThemeName,
  type ThemeDesign,
} from './themeDesign';

const STORAGE_KEY = '@quorum/theme';

type ThemeContextValue = {
  name: ThemeName;
  colors: ThemePalette;
  /** Fonts, corners, borders, shadows, background (lib/themeDesign.ts). */
  design: ThemeDesign;
  /** The design's fonts are loaded. Until then text keeps the system font. */
  fontsReady: boolean;
  ready: boolean;
  setTheme: (name: ThemeName) => Promise<void>;
};

const ThemeContext = createContext<ThemeContextValue>({
  name: 'light',
  colors: Colors,
  design: DEFAULT_DESIGN,
  fontsReady: true,
  ready: true,
  setTheme: async () => {},
});

const hasFonts = (n: ThemeName): n is DesignThemeName => n in THEME_FONT_ASSETS;

/** Load one design theme's fonts (expo-font caches; repeat calls are cheap). */
export function loadThemeFonts(n: ThemeName): Promise<void> {
  return hasFonts(n) ? Font.loadAsync(THEME_FONT_ASSETS[n]) : Promise.resolve();
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [name, setName] = useState<ThemeName>('light');
  const [ready, setReady] = useState(false);
  const [loadedFonts, setLoadedFonts] = useState<ReadonlySet<ThemeName>>(new Set());

  // Restore the saved theme on launch. Until it loads we render Light.
  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        if (mounted && saved && saved in palettes) setName(saved as ThemeName);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setReady(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // A design theme's fonts load only when it's in use. The theme applies at
  // once (colours, corners, background); text switches font when they land.
  useEffect(() => {
    if (!hasFonts(name) || loadedFonts.has(name)) return;
    let mounted = true;
    loadThemeFonts(name)
      .then(() => {
        if (mounted) setLoadedFonts((s) => new Set(s).add(name));
      })
      .catch(() => {}); // Missing fonts just mean system type — never block the app.
    return () => {
      mounted = false;
    };
  }, [name, loadedFonts]);

  const setTheme = useCallback(async (next: ThemeName) => {
    if (!(next in palettes)) return;
    setName(next);
    try {
      await AsyncStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Non-fatal: the theme still applies for this session.
    }
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      name,
      colors: palettes[name],
      design: designFor(name),
      fontsReady: !hasFonts(name) || loadedFonts.has(name),
      ready,
      setTheme,
    }),
    [name, ready, setTheme, loadedFonts]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** Active palette. Safe outside a provider (returns Light). */
export function useTheme(): ThemePalette {
  return useContext(ThemeContext).colors;
}

/** Full theme controls — name, design, setter, ready flag. */
export function useThemeControls(): ThemeContextValue {
  return useContext(ThemeContext);
}

/** The active design (fonts, corners, borders, shadows, background). */
export function useThemeDesign(): ThemeDesign {
  return useContext(ThemeContext).design;
}

/**
 * Build a StyleSheet from the active palette, memoized per theme. Design
 * themes then reshape it (type, corners, borders, shadows) in applyDesign —
 * one place, so every themed component follows without per-file changes.
 */
export function useThemedStyles<T>(make: (colors: ThemePalette) => T): T {
  const { colors, design, fontsReady } = useContext(ThemeContext);
  return useMemo(
    () => applyDesign(make(colors), design, fontsReady, colors.text),
    [colors, design, fontsReady, make]
  );
}

/** Themes the user may select given their tier (Pro unlocks the locked ones). */
export function availableThemes(isPro: boolean): ThemeName[] {
  return (Object.keys(palettes) as ThemeName[]).filter(
    (n) => isPro || !THEME_META[n].pro
  );
}
