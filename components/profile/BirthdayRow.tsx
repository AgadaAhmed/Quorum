import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useToast } from '../Toast';
import { MONTHS, birthdayLabel, daysInMonth, removeMyBirthday, saveMyBirthday, subscribeMyBirthday, type Birthday } from '../../lib/birthdays';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

/** Your birthday (day + month, private). Friends hear two weeks before, if you let them. */
export default function BirthdayRow({ uid }: { uid: string }) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const [saved, setSaved] = useState<Birthday | null>(null);
  const [editing, setEditing] = useState(false);
  const [month, setMonth] = useState(1);
  const [day, setDay] = useState(1);
  const [tell, setTell] = useState(true);
  useEffect(() => (uid ? subscribeMyBirthday(uid, setSaved) : undefined), [uid]);

  const open = () => {
    setMonth(saved?.month ?? new Date().getMonth() + 1);
    setDay(saved?.day ?? 1);
    setTell(saved?.tellFriends ?? true);
    setEditing(true);
  };
  const save = async () => {
    try {
      await saveMyBirthday(uid, { month, day: Math.min(day, daysInMonth(month)), tellFriends: tell });
      setEditing(false);
      showToast('Birthday saved');
    } catch {
      showToast('Couldn’t save that', 'error');
    }
  };

  if (!editing) {
    return (
      <TouchableOpacity style={styles.row} onPress={open} accessibilityRole="button">
        <Text style={styles.emoji}>🎂</Text>
        <View style={styles.flex1}>
          <Text style={styles.title}>{saved ? birthdayLabel(saved) : 'Add your birthday'}</Text>
          <Text style={styles.sub}>
            {saved ? (saved.tellFriends ? 'Friends hear two weeks before, so they can plan something' : 'Only you can see this') : 'Just the day and month. Only you see it'}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
      </TouchableOpacity>
    );
  }
  return (
    <View style={styles.card}>
      <Text style={styles.title}>Your birthday</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.months}>
        {MONTHS.map((m, i) => (
          <TouchableOpacity key={m} style={[styles.pill, month === i + 1 && styles.pillOn]} onPress={() => setMonth(i + 1)}
            accessibilityRole="button" accessibilityState={{ selected: month === i + 1 }}>
            <Text style={[styles.pillText, month === i + 1 && styles.pillTextOn]}>{m.slice(0, 3)}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      <View style={styles.dayRow}>
        <TouchableOpacity style={styles.step} onPress={() => setDay((d) => (d <= 1 ? daysInMonth(month) : d - 1))} accessibilityLabel="Earlier day">
          <Ionicons name="remove" size={18} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.day}>{Math.min(day, daysInMonth(month))} {MONTHS[month - 1]}</Text>
        <TouchableOpacity style={styles.step} onPress={() => setDay((d) => (d >= daysInMonth(month) ? 1 : d + 1))} accessibilityLabel="Later day">
          <Ionicons name="add" size={18} color={Colors.text} />
        </TouchableOpacity>
      </View>
      <View style={styles.switchRow}>
        <Text style={[styles.sub, styles.flex1]}>Let friends know two weeks before (they can plan a surprise)</Text>
        <Switch value={tell} onValueChange={setTell} accessibilityLabel="Let friends know it's coming up" />
      </View>
      <View style={styles.actions}>
        {saved && (
          <TouchableOpacity onPress={() => removeMyBirthday(uid).then(() => setEditing(false), () => showToast('Couldn’t remove it', 'error'))} accessibilityRole="button">
            <Text style={styles.danger}>Remove</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity onPress={() => setEditing(false)} accessibilityRole="button"><Text style={styles.muted}>Cancel</Text></TouchableOpacity>
        <TouchableOpacity style={styles.primary} onPress={save} accessibilityRole="button"><Text style={styles.primaryText}>Save</Text></TouchableOpacity>
      </View>
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  flex1: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.sm, paddingHorizontal: Spacing.container, borderBottomWidth: 1, borderColor: Colors.border, backgroundColor: Colors.backgroundAlt },
  emoji: { fontSize: 22 },
  card: { padding: Spacing.container, gap: Spacing.sm, borderBottomWidth: 1, borderColor: Colors.border, backgroundColor: Colors.backgroundAlt },
  title: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  sub: { color: Colors.textSecondary, fontSize: FontSize.xs },
  months: { gap: 6 },
  pill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: Radius.md, borderWidth: 2, borderColor: Colors.border },
  pillOn: { borderColor: Colors.primary, backgroundColor: Colors.primaryDim },
  pillText: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  pillTextOn: { color: Colors.primary, fontWeight: FontWeight.bold },
  dayRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.md },
  step: { width: 36, height: 36, borderRadius: Radius.md, borderWidth: 2, borderColor: Colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  day: { color: Colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.heavy, minWidth: 150, textAlign: 'center' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: Spacing.md },
  danger: { color: Colors.error, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  muted: { color: Colors.textMuted, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  primary: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: Radius.md, backgroundColor: Colors.primary },
  primaryText: { color: Colors.background, fontSize: FontSize.sm, fontWeight: FontWeight.heavy },
});
