import React, { useCallback } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { FontWeight, Radius, Spacing, type ThemePalette } from '../lib/theme';
import { useThemedStyles } from '../lib/ThemeContext';

interface Pill {
  label: string;
  value: string;
}

interface Props {
  pills: Pill[];
  selected: string;
  onSelect: (value: string) => void;
}

interface PillItemProps {
  pill: Pill;
  active: boolean;
  onSelect: (value: string) => void;
}

const PillItem = React.memo(function PillItem({ pill, active, onSelect }: PillItemProps) {
  const styles = useThemedStyles(makeStyles);
  const handlePress = useCallback(() => onSelect(pill.value), [onSelect, pill.value]);

  return (
    <TouchableOpacity
      onPress={handlePress}
      style={[styles.pill, active && styles.pillActive]}
      activeOpacity={0.75}
      hitSlop={PILL_SLOP}
      accessibilityRole="button"
      accessibilityLabel={pill.label}
      accessibilityState={{ selected: active }}
    >
      <Text style={[styles.label, active && styles.labelActive]}>{pill.label}</Text>
    </TouchableOpacity>
  );
});

// The pill is drawn slim (32px) like the site's filter tabs; the slop keeps a
// 44px touch target.
const PILL_SLOP = { top: 6, bottom: 6, left: 0, right: 0 };

function CategoryPillRow({ pills, selected, onSelect }: Props) {
  const styles = useThemedStyles(makeStyles);
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
    >
      {pills.map((p) => (
        <PillItem key={p.value} pill={p} active={p.value === selected} onSelect={onSelect} />
      ))}
    </ScrollView>
  );
}

export default React.memo(CategoryPillRow);

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  row: {
    paddingHorizontal: Spacing.container,
    gap: 8,
    paddingVertical: Spacing.xs + 2,
  },
  pill: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radius.md,
    backgroundColor: Colors.surfaceRaised,
    // Website chips: 2px, light grey until picked (then solid ink).
    borderWidth: 2,
    borderColor: Colors.border + '33',
    minHeight: 32,
    justifyContent: 'center',
  },
  pillActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  // Mono caps, like the website's filter tabs.
  label: {
    fontSize: 11,
    fontWeight: FontWeight.bold,
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1.2,
  },
  labelActive: {
    color: Colors.background,
  },
});
