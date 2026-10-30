import React, { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { filtersOn, NO_FILTERS, type VenueFilters } from '../../lib/venueCore';
import { FontSize, FontWeight, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

// Google's price levels 1–4, as words instead of R … RRRR. A limit also drops
// places with no price listed (venueCore.passesFilters), so "Up to splurge" is
// still a filter, not "any".
const PRICES: { level: number | null; label: string; chip: string }[] = [
  { level: null, label: 'Any price', chip: 'Price' },
  { level: 1, label: 'Cheap', chip: 'Cheap' },
  { level: 2, label: 'Up to moderate', chip: 'Up to moderate' },
  { level: 3, label: 'Up to pricey', chip: 'Up to pricey' },
  { level: 4, label: 'Up to splurge', chip: 'Up to splurge' },
];
const TOGGLES: { key: 'openNow' | 'kids' | 'dogs' | 'wheelchair'; label: string }[] = [
  { key: 'openNow', label: 'Open now' },
  { key: 'kids', label: 'Kids' },
  { key: 'dogs', label: 'Dogs' },
  { key: 'wheelchair', label: 'Wheelchair' },
];

/** A price dropdown and open now / kids / dogs / wheelchair, under the category pills. */
export default function VenueFilterRow({ value, onChange }: { value: VenueFilters; onChange: (f: VenueFilters) => void }) {
  const styles = useThemedStyles(makeStyles);
  const Colors = useTheme();
  const [priceOpen, setPriceOpen] = useState(false);
  const price = PRICES.find((p) => p.level === value.maxPrice) ?? PRICES[0];
  const priceOn = value.maxPrice != null;
  const set = (f: VenueFilters) => {
    Haptics.selectionAsync().catch(() => {});
    onChange(f);
  };
  return (
    <>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      <TouchableOpacity
        style={[styles.chip, styles.chipRow, priceOn && styles.chipOn]}
        hitSlop={CHIP_SLOP}
        onPress={() => setPriceOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`Price: ${price.label}`}
      >
        <Text style={[styles.text, priceOn && styles.textOn]}>{price.chip}</Text>
        <Ionicons name="chevron-down" size={12} color={priceOn ? Colors.background : Colors.textMuted} />
      </TouchableOpacity>
      {TOGGLES.map((t) => {
        const on = value[t.key];
        return (
          <TouchableOpacity
            key={t.key}
            style={[styles.chip, on && styles.chipOn]}
            hitSlop={CHIP_SLOP}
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

    <Modal visible={priceOpen} transparent animationType="fade" onRequestClose={() => setPriceOpen(false)}>
      <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={() => setPriceOpen(false)}>
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Price</Text>
          {PRICES.map((p) => {
            const on = value.maxPrice === p.level;
            return (
              <TouchableOpacity
                key={p.label}
                style={styles.option}
                onPress={() => { set({ ...value, maxPrice: p.level }); setPriceOpen(false); }}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
              >
                <Text style={[styles.optionText, on && styles.optionTextOn]}>{p.label}</Text>
                {on ? <Ionicons name="checkmark" size={18} color={Colors.text} /> : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </TouchableOpacity>
    </Modal>
    </>
  );
}

// Chips are drawn 32px; the slop keeps a 44px touch target.
const CHIP_SLOP = { top: 6, bottom: 6, left: 0, right: 0 };

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  // Same look as the category pills above them (components/CategoryPill).
  row: { gap: 8, paddingHorizontal: Spacing.container, paddingBottom: Spacing.sm },
  chip: {
    paddingHorizontal: Spacing.sm, minHeight: 32, justifyContent: 'center',
    borderWidth: 2, borderColor: Colors.border + '33', backgroundColor: Colors.background,
  },
  chipRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  chipOn: { backgroundColor: Colors.text, borderColor: Colors.text },
  text: { color: Colors.textMuted, fontSize: 11, fontWeight: FontWeight.bold, letterSpacing: 1.2, textTransform: 'uppercase' },
  textOn: { color: Colors.background },
  clear: { paddingHorizontal: 8, paddingVertical: 5, justifyContent: 'center' },
  backdrop: { flex: 1, backgroundColor: Colors.overlay, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: Colors.background, paddingHorizontal: Spacing.container,
    paddingTop: Spacing.md, paddingBottom: Spacing.xl, borderTopWidth: 2, borderTopColor: Colors.border,
  },
  sheetTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.heavy, color: Colors.text, marginBottom: Spacing.xs },
  option: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48,
    borderBottomWidth: 1, borderBottomColor: Colors.border + '33',
  },
  optionText: { fontSize: FontSize.md, color: Colors.textSecondary },
  optionTextOn: { color: Colors.text, fontWeight: FontWeight.bold },
  clearText: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: FontWeight.bold, textDecorationLine: 'underline' },
});
