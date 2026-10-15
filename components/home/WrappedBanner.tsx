import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { wrappedSeason } from '../../lib/wrapped';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

/** From 1 December to 15 January: "Your 2026 in plans is ready". */
export default function WrappedBanner() {
  const router = useRouter();
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const year = wrappedSeason();
  if (!year) return null;
  return (
    <TouchableOpacity style={styles.banner} onPress={() => router.push({ pathname: '/wrapped', params: { year: String(year) } } as any)} accessibilityRole="button">
      <Text style={styles.text}>🎉 Your {year} in plans is ready</Text>
      <Ionicons name="chevron-forward" size={16} color={Colors.background} />
    </TouchableOpacity>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  banner: {
    marginHorizontal: Spacing.container, marginBottom: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: 12,
    borderRadius: Radius.md, backgroundColor: Colors.success, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  text: { color: Colors.background, fontSize: FontSize.md, fontWeight: FontWeight.heavy },
});
