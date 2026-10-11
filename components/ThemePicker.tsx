import React, { useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { palettes, THEME_META, type ThemeName, type ThemePalette } from '../lib/theme';
import { designFor, PATTERNS } from '../lib/themeDesign';
import { loadThemeFonts, useTheme, useThemeControls, useThemedStyles } from '../lib/ThemeContext';
import { FontSize, FontWeight, Radius, Spacing } from '../lib/theme';
import PressableScale from './motion/PressableScale';

const ALL = Object.keys(palettes) as ThemeName[];
const CLASSIC = ALL.filter((n) => !THEME_META[n].design);
const DESIGN = ALL.filter((n) => THEME_META[n].design);

/**
 * Theme previews in two rows. Classic themes recolour the app; design themes
 * also change its type, corners, borders, shadows and background — so their
 * tiles are drawn with all of that (font, card shape, shadow, pattern), not
 * just the palette, and you see what you'll get before you tap.
 */
export default function ThemePicker() {
  const styles = useThemedStyles(makeStyles);
  // Design tiles show their own fonts, so load them all while the picker is up.
  const [fontsLoaded, setFontsLoaded] = useState(false);
  useEffect(() => {
    let mounted = true;
    Promise.all(DESIGN.map(loadThemeFonts))
      .then(() => mounted && setFontsLoaded(true))
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {CLASSIC.map((n) => <ClassicTile key={n} n={n} />)}
      </ScrollView>
      <Text style={styles.groupLabel}>Design themes</Text>
      <Text style={styles.groupHint}>New fonts, shapes and backgrounds — not just colours.</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {DESIGN.map((n) => <DesignTile key={n} n={n} fontsLoaded={fontsLoaded} />)}
      </ScrollView>
    </View>
  );
}

function useSelect(n: ThemeName) {
  const { name, setTheme } = useThemeControls();
  const selected = n === name;
  const onPress = () => {
    if (!selected) Haptics.selectionAsync().catch(() => {});
    setTheme(n);
  };
  return { selected, onPress };
}

function ClassicTile({ n }: { n: ThemeName }) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { selected, onPress } = useSelect(n);
  const p = palettes[n];
  const meta = THEME_META[n];
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${meta.label} theme${selected ? ', selected' : ''}`}
      accessibilityState={{ selected }}
      style={styles.item}
    >
      <View
        style={[
          styles.swatch,
          {
            backgroundColor: p.background,
            borderColor: selected ? Colors.primary : Colors.border,
            borderWidth: selected ? 2 : StyleSheet.hairlineWidth,
            transform: [{ translateY: selected ? -3 : 0 }],
          },
        ]}
      >
        {/* mini plan card */}
        <View style={[styles.card, { backgroundColor: p.surfaceRaised, borderColor: p.border }]}>
          <View style={[styles.title, { backgroundColor: p.text }]} />
          <View style={[styles.sub, { backgroundColor: p.textMuted }]} />
          <View style={[styles.track, { backgroundColor: p.surfaceBright }]}>
            <View style={[styles.fill, { backgroundColor: p.primary }]} />
          </View>
        </View>
        {/* mini button */}
        <View style={[styles.button, { backgroundColor: p.primary }]}>
          <View style={[styles.buttonLabel, { backgroundColor: p.background }]} />
        </View>
        {selected && (
          <View style={[styles.badge, { backgroundColor: p.primary }]}>
            <Ionicons name="checkmark" size={11} color={p.background} />
          </View>
        )}
      </View>
      <Text style={[styles.label, selected && styles.labelSelected]}>{meta.label}</Text>
    </PressableScale>
  );
}

function DesignTile({ n, fontsLoaded }: { n: ThemeName; fontsLoaded: boolean }) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { selected, onPress } = useSelect(n);
  const p = palettes[n];
  const d = designFor(n);
  const meta = THEME_META[n];
  const r = Math.round(d.radius * 0.5); // the tile is a scaled-down screen
  const bw = Math.max(1, Math.round(2 * d.borderScale * 0.75));
  const shadow = d.shadow
    ? d.shadow.kind === 'hard'
      ? `${Math.ceil(d.shadow.x / 2)}px ${Math.ceil(d.shadow.y / 2)}px 0px 0px ${d.shadow.color}`
      : `0px ${Math.ceil(d.shadow.y / 2)}px ${Math.ceil(d.shadow.blur / 2)}px 0px ${d.shadow.color}`
    : undefined;
  const font = fontsLoaded && d.fonts ? d.fonts.display.family : undefined;
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${meta.label} design theme${selected ? ', selected' : ''}`}
      accessibilityState={{ selected }}
      style={styles.designItem}
    >
      <View
        style={[
          styles.designSwatch,
          {
            backgroundColor: p.background,
            borderColor: selected ? Colors.primary : Colors.border,
            borderWidth: selected ? 2 : StyleSheet.hairlineWidth,
            transform: [{ translateY: selected ? -3 : 0 }],
          },
        ]}
      >
        {d.pattern ? (
          <Image
            source={PATTERNS[d.pattern.key]}
            resizeMode="repeat"
            style={[styles.patternFill, { opacity: d.pattern.opacity }]}
          />
        ) : null}
        <Text
          style={[
            styles.sample,
            { color: p.text, fontFamily: font, fontWeight: font ? undefined : FontWeight.black },
            d.fonts?.uppercaseDisplay ? styles.upper : null,
          ]}
          numberOfLines={1}
        >
          {meta.label}
        </Text>
        <View
          style={[
            styles.designCard,
            { backgroundColor: p.surfaceRaised, borderColor: p.border, borderWidth: bw, borderRadius: r },
            shadow ? { boxShadow: shadow } : null,
          ]}
        >
          <View style={[styles.sub, { backgroundColor: p.textMuted }]} />
          <View style={[styles.track, { backgroundColor: p.surfaceBright }]}>
            <View style={[styles.fill, { backgroundColor: p.primary }]} />
          </View>
        </View>
        <View style={[styles.designButton, { backgroundColor: p.primary, borderRadius: Math.min(r, 9) }]}>
          <View style={[styles.buttonLabel, { backgroundColor: p.background }]} />
        </View>
        {selected && (
          <View style={[styles.badge, { backgroundColor: p.primary }]}>
            <Ionicons name="checkmark" size={11} color={p.background} />
          </View>
        )}
      </View>
      <Text style={[styles.label, selected && styles.labelSelected]}>{meta.label}</Text>
    </PressableScale>
  );
}

const makeStyles = (Colors: ThemePalette) =>
  StyleSheet.create({
    row: { gap: Spacing.sm, paddingVertical: Spacing.sm + 4, paddingHorizontal: Spacing.xs },
    groupLabel: {
      marginTop: Spacing.sm, paddingHorizontal: Spacing.xs,
      fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.text,
    },
    groupHint: { paddingHorizontal: Spacing.xs, fontSize: FontSize.xs, color: Colors.textMuted },
    item: { alignItems: 'center', gap: 6, width: 92 },
    swatch: {
      width: 92,
      height: 84,
      borderRadius: Radius.md,
      padding: 7,
      gap: 6,
      overflow: 'hidden',
    },
    designItem: { alignItems: 'center', gap: 6, width: 124 },
    designSwatch: {
      width: 124,
      height: 112,
      borderRadius: Radius.md,
      padding: 8,
      gap: 7,
      overflow: 'hidden',
    },
    sample: { fontSize: 13 },
    // Explicit size, or the bundled tile keeps its own pixel size (one tile).
    patternFill: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
    upper: { textTransform: 'uppercase' },
    card: { borderRadius: 0, borderWidth: StyleSheet.hairlineWidth, padding: 6, gap: 4 },
    designCard: { padding: 6, gap: 4 },
    title: { height: 5, width: '80%', borderRadius: 2 },
    sub: { height: 4, width: '50%', borderRadius: 2 },
    track: { height: 4, borderRadius: 2, overflow: 'hidden', marginTop: 2 },
    fill: { height: 4, width: '62%', borderRadius: 2 },
    button: { height: 14, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
    designButton: { height: 16, alignItems: 'center', justifyContent: 'center' },
    buttonLabel: { height: 3, width: '40%', borderRadius: 2 },
    badge: {
      position: 'absolute',
      top: 5,
      right: 5,
      width: 16,
      height: 16,
      borderRadius: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    label: { fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: FontWeight.semibold },
    labelSelected: { color: Colors.text, fontWeight: FontWeight.bold },
  });
