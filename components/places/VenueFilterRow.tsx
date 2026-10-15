import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity } from 'react-native';
import * as Haptics from 'expo-haptics';
import { filtersOn, NO_FILTERS, type VenueFilters } from '../../lib/venueCore';
import { FontSize, FontWeight, Spacing, type ThemePalette } from '../../lib/theme';
import { useThemedStyles } from '../../lib/ThemeContext';

const BUDGETS = [1, 2, 3, 4];
const TOGGLES: { key: 'openNow' | 'kids' | 'dogs' | 'wheelchair'; label: string }[] = [
  { key: 'openNow', label: 'Open now' },
  { key: 'kids', label: 'Kids' },
  { key: 'dogs', label: 'Dogs' },
  { key: 'wheelchair', label: 'Wheelchair' },
];

/** Budget (up to R … RRRR) and open now / kids / dogs / wheelchair, under the category pills. */
export default function VenueFilterRow({ value, onChange }: { value: VenueFilters; onChange: (f: VenueFilters) => void }) {
  const styles = useThemedStyles(makeStyles);
  const set = (f: VenueFilters) => {
    Haptics.selectionAsync().catch(() => {});
    onChange(f);
  };
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {BUDGETS.map((b) => {
        const on = value.maxPrice === b;
        return (
          <TouchableOpacity
            key={b}
            style={[styles.chip, on && styles.chipOn]}
            onPress={() => set({ ...value, maxPrice: on ? null : b })}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`Budget up to ${'R'.repeat(b)}`}
          >
            <Text style={[styles.text, on && styles.textOn]}>{'R'.repeat(b)}</Text>
          </TouchableOpacity>
        );
      })}
      {TOGGLES.map((t) => {
        const on = value[t.key];
        return (
          <TouchableOpacity
            key={t.key}
            style={[styles.chip, on && styles.chipOn]}
            onPress={() => set({ ...value, [t.key]: !on })}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={t.label}
          >
            <Text style={[styles.text, on && styles.textOn]}>{t.label}</Text>
          </TouchableOpacity>
        );
      })}
      {filtersOn(value) > 0 ? (
        <TouchableOpacity style={styles.clear} onPress={() => set(NO_FILTERS)} accessibilityRole="button" accessibilityLabel="Clear filters">
          <Text style={styles.clearText}>Clear</Text>
        </TouchableOpacity>
      ) : null}
    </ScrollView>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  row: { gap: 6, paddingHorizontal: Spacing.container, paddingBottom: Spacing.sm },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.background },
  chipOn: { backgroundColor: Colors.text, borderColor: Colors.text },
  text: { color: Colors.text, fontSize: FontSize.xs, fontWeight: FontWeight.heavy, letterSpacing: 0.5 },
  textOn: { color: Colors.background },
  clear: { paddingHorizontal: 8, paddingVertical: 5, justifyContent: 'center' },
  clearText: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: FontWeight.bold, textDecorationLine: 'underline' },
});
