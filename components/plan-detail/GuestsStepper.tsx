import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MAX_PLUS_ONES } from '../../lib/coordinationCore';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

/** "Bringing anyone?" − n + : a headcount note for the host (doesn't take spots or count as votes). */
export default function GuestsStepper({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (n: number) => void;
  disabled?: boolean;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const step = (d: number) => onChange(Math.max(0, Math.min(MAX_PLUS_ONES, value + d)));
  return (
    <View style={styles.row}>
      <View style={styles.flex1}>
        <Text style={styles.title}>Bringing anyone?</Text>
        <Text style={styles.sub}>Lets the host know how many to expect.</Text>
      </View>
      <TouchableOpacity
        style={[styles.btn, (disabled || value === 0) && styles.dim]}
        onPress={() => step(-1)}
        disabled={disabled || value === 0}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel="One fewer guest"
      >
        <Ionicons name="remove" size={18} color={Colors.text} />
      </TouchableOpacity>
      <Text style={styles.value} accessibilityLabel={`${value} guests`}>+{value}</Text>
      <TouchableOpacity
        style={[styles.btn, (disabled || value === MAX_PLUS_ONES) && styles.dim]}
        onPress={() => step(1)}
        disabled={disabled || value === MAX_PLUS_ONES}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel="One more guest"
      >
        <Ionicons name="add" size={18} color={Colors.text} />
      </TouchableOpacity>
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  flex1: { flex: 1 },
  title: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  sub: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 2 },
  btn: {
    width: 36,
    height: 36,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  value: {
    minWidth: 32,
    textAlign: 'center',
    color: Colors.text,
    fontSize: FontSize.lg,
    fontWeight: FontWeight.heavy,
    fontVariant: ['tabular-nums'],
  },
  dim: { opacity: 0.4 },
});
