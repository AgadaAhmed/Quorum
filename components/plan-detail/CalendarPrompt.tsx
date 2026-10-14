import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

/** One tap into the phone calendar once a plan is on — or to fix the entry when its time moves. */
export default function CalendarPrompt({
  mode,
  onAdd,
  onDismiss,
}: {
  mode: 'add' | 'update';
  onAdd: () => void;
  onDismiss: () => void;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.card}>
      <Ionicons name={mode === 'add' ? 'calendar-outline' : 'refresh-outline'} size={20} color={Colors.success} />
      <View style={styles.flex1}>
        <Text style={styles.title}>{mode === 'add' ? "It's on! Add it to your calendar?" : 'The time changed'}</Text>
        <Text style={styles.sub}>
          {mode === 'add' ? 'With the venue and a link back to the plan.' : 'Update the entry in your calendar?'}
        </Text>
      </View>
      <View style={styles.actions}>
        <TouchableOpacity style={styles.primary} onPress={onAdd} accessibilityRole="button">
          <Text style={styles.primaryText}>{mode === 'add' ? 'Add' : 'Update'}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={onDismiss} hitSlop={8} accessibilityRole="button" accessibilityLabel="Not now">
          <Text style={styles.dismiss}>Not now</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.sm,
    marginTop: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.success,
    backgroundColor: Colors.successDim,
  },
  flex1: { flex: 1 },
  title: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  sub: { color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: 2 },
  actions: { alignItems: 'center', gap: 6 },
  primary: { backgroundColor: Colors.success, paddingHorizontal: 14, paddingVertical: 7, borderRadius: Radius.md },
  primaryText: { color: Colors.background, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  dismiss: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
});
