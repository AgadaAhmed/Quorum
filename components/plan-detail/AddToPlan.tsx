import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

export type ExtraKey = 'bring' | 'playlist' | 'tickets' | 'stops' | 'lifts';
type IconName = React.ComponentProps<typeof Ionicons>['name'];

export const EXTRAS: { key: ExtraKey; label: string; icon: IconName }[] = [
  { key: 'bring', label: 'Bring list', icon: 'basket-outline' },
  { key: 'lifts', label: 'Lifts', icon: 'car-outline' },
  { key: 'playlist', label: 'Playlist', icon: 'musical-notes-outline' },
  { key: 'tickets', label: 'Tickets', icon: 'ticket-outline' },
  { key: 'stops', label: 'Stops', icon: 'git-commit-outline' },
];

/**
 * One small row instead of a stack of empty cards: the extras nobody's used
 * on this plan yet. Tapping one opens its card, ready to go.
 */
export default function AddToPlan({ keys, onPick }: { keys: ExtraKey[]; onPick: (key: ExtraKey) => void }) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  if (!keys.length) return null;
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>ADD TO THIS PLAN</Text>
      <View style={styles.chips}>
        {EXTRAS.filter((e) => keys.includes(e.key)).map((e) => (
          <TouchableOpacity key={e.key} style={styles.chip} onPress={() => onPick(e.key)} accessibilityRole="button" accessibilityLabel={`Add ${e.label.toLowerCase()}`}>
            <Ionicons name={e.icon} size={15} color={Colors.text} />
            <Text style={styles.chipText}>{e.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  wrap: { marginBottom: Spacing.md },
  label: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.heavy, letterSpacing: 1.5, marginBottom: Spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 8,
    borderWidth: 2, borderColor: Colors.border, borderRadius: Radius.md, backgroundColor: Colors.backgroundAlt,
  },
  chipText: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
});
