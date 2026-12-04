import React, { useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { PickerModal } from './FormBits';
import { HIT_SLOP } from './shared';
import { MAX_TIME_OPTIONS, MIN_TIME_OPTIONS, optionLabel } from '../../lib/coordinationCore';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

const DAY_MS = 24 * 3600_000;

/** A starting suggestion: a day after the previous option, else the next whole hour. */
export function suggestTime(previous?: Date | null): Date {
  if (previous) return new Date(previous.getTime() + DAY_MS);
  const d = new Date(Date.now() + 3600_000);
  d.setMinutes(0, 0, 0);
  return d;
}

/** The first two options when the host switches to "Find a time". */
export function startingTimes(from?: Date | null): Date[] {
  const first = from && from.getTime() > Date.now() ? from : suggestTime(null);
  return [first, suggestTime(first)];
}

type Picking = { index: number; step: 'date' | 'time'; draft: Date };

/**
 * The host's candidate times for "Find a time": 2–5 rows, each a date and a
 * time. Friends then tick every one they can make.
 */
export default function TimeOptionsEditor({
  value,
  onChange,
}: {
  value: (Date | null)[];
  onChange: (next: (Date | null)[]) => void;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [picking, setPicking] = useState<Picking | null>(null);

  const setAt = (i: number, d: Date) => onChange(value.map((x, j) => (j === i ? d : x)));
  const open = (i: number) =>
    setPicking({ index: i, step: 'date', draft: value[i] ?? suggestTime(value[i - 1] ?? null) });
  const remove = (i: number) => onChange(value.filter((_, j) => j !== i));
  const add = () => onChange([...value, suggestTime(value[value.length - 1] ?? null)]);

  return (
    <View>
      {value.map((d, i) => (
        <View key={i} style={styles.row}>
          <TouchableOpacity
            style={styles.field}
            onPress={() => open(i)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={d ? `Option ${i + 1}: ${optionLabel(d.toISOString())}. Change` : `Option ${i + 1}: pick a date and time`}
          >
            <Text style={styles.index}>{i + 1}</Text>
            <Ionicons name="calendar-outline" size={16} color={Colors.textMuted} style={styles.mr8} />
            <Text style={d ? styles.value : styles.placeholder}>
              {d ? optionLabel(d.toISOString()) : 'Pick a date & time'}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} style={styles.mlAuto} />
          </TouchableOpacity>
          {value.length > MIN_TIME_OPTIONS && (
            <TouchableOpacity
              onPress={() => remove(i)}
              hitSlop={HIT_SLOP}
              style={styles.remove}
              accessibilityRole="button"
              accessibilityLabel={`Remove option ${i + 1}`}
            >
              <Ionicons name="close" size={18} color={Colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>
      ))}

      {value.length < MAX_TIME_OPTIONS && (
        <TouchableOpacity onPress={add} style={styles.add} hitSlop={HIT_SLOP} accessibilityRole="button">
          <Ionicons name="add" size={16} color={Colors.primary} style={styles.mr4} />
          <Text style={styles.addText}>Add another time</Text>
        </TouchableOpacity>
      )}

      {/* Android: a date dialog, then a time dialog. */}
      {Platform.OS === 'android' && picking && (
        <DateTimePicker
          key={`${picking.index}-${picking.step}`}
          value={picking.draft}
          mode={picking.step}
          minimumDate={picking.step === 'date' ? new Date() : undefined}
          is24Hour
          onChange={(_, selected) => {
            if (!selected) { setPicking(null); return; }
            if (picking.step === 'date') {
              const next = new Date(picking.draft);
              next.setFullYear(selected.getFullYear(), selected.getMonth(), selected.getDate());
              setPicking({ ...picking, step: 'time', draft: next });
            } else {
              const next = new Date(picking.draft);
              next.setHours(selected.getHours(), selected.getMinutes(), 0, 0);
              setAt(picking.index, next);
              setPicking(null);
            }
          }}
        />
      )}
      {/* iOS: one date-and-time spinner. */}
      {Platform.OS === 'ios' && picking && (
        <PickerModal
          visible
          onCancel={() => setPicking(null)}
          onDone={() => { setAt(picking.index, picking.draft); setPicking(null); }}
        >
          <DateTimePicker
            value={picking.draft}
            mode="datetime"
            minimumDate={new Date()}
            display="spinner"
            onChange={(_, selected) => { if (selected) setPicking({ ...picking, draft: selected }); }}
            style={styles.spinner}
          />
        </PickerModal>
      )}
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.sm },
  field: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.backgroundAlt,
    borderWidth: 2,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.gutter,
    paddingVertical: 14,
    minHeight: 50,
  },
  index: {
    width: 22,
    color: Colors.textMuted,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.heavy,
    fontVariant: ['tabular-nums'],
  },
  value: { color: Colors.text, fontSize: FontSize.md },
  placeholder: { color: Colors.textMuted, fontSize: FontSize.md },
  remove: { padding: 6 },
  add: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', paddingVertical: 6 },
  addText: { color: Colors.primary, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  spinner: { backgroundColor: Colors.surfaceRaised },
  mr4: { marginRight: 4 },
  mr8: { marginRight: 8 },
  mlAuto: { marginLeft: 'auto' },
});
