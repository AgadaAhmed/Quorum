import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { palettes, THEME_META, type ThemeName, type ThemePalette } from '../lib/theme';
import { useTheme, useThemeControls, useThemedStyles } from '../lib/ThemeContext';
import { FontSize, FontWeight, Radius, Spacing } from '../lib/theme';
import PressableScale from './motion/PressableScale';

/**
 * Horizontal row of theme previews. Each one is a tiny version of the app in
 * that theme — a plan card with its title, quorum bar and button — drawn with
 * the theme's OWN palette, so you see what you'll get before you tap.
 */
export default function ThemePicker() {
  const Colors = useTheme();
  const { name, setTheme } = useThemeControls();
  const styles = useThemedStyles(makeStyles);
  const names = Object.keys(palettes) as ThemeName[];

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {names.map((n) => {
        const p = palettes[n];
        const meta = THEME_META[n];
        const selected = n === name;
        return (
          <PressableScale
            key={n}
            onPress={() => {
              if (!selected) Haptics.selectionAsync().catch(() => {});
              setTheme(n);
            }}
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
      })}
    </ScrollView>
  );
}

const makeStyles = (Colors: ThemePalette) =>
  StyleSheet.create({
    row: { gap: Spacing.sm, paddingVertical: Spacing.sm + 4, paddingHorizontal: Spacing.xs },
    item: { alignItems: 'center', gap: 6, width: 92 },
    swatch: {
      width: 92,
      height: 84,
      borderRadius: Radius.md,
      padding: 7,
      gap: 6,
      overflow: 'hidden',
    },
    card: { borderRadius: 0, borderWidth: StyleSheet.hairlineWidth, padding: 6, gap: 4 },
    title: { height: 5, width: '80%', borderRadius: 2 },
    sub: { height: 4, width: '50%', borderRadius: 2 },
    track: { height: 4, borderRadius: 2, overflow: 'hidden', marginTop: 2 },
    fill: { height: 4, width: '62%', borderRadius: 2 },
    button: { height: 14, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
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
