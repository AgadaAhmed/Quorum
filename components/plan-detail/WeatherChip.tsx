import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fetchPlanWeather, weatherWorthAsking, type Forecast } from '../../lib/weather';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useThemedStyles } from '../../lib/ThemeContext';

/** "☀️ 24° at the start" / "🌧️ 18° · rain likely around the start" (MET Norway). */
export default function WeatherChip({ plan }: { plan: any }) {
  const styles = useThemedStyles(makeStyles);
  const [w, setW] = useState<Forecast | null>(null);
  const ask = weatherWorthAsking(plan);
  const key = `${plan?.id}|${plan?.dateTimestamp ?? ''}|${plan?.place?.lat ?? plan?.lat}`;
  useEffect(() => {
    if (!ask || !plan?.id) { setW(null); return; }
    let live = true;
    fetchPlanWeather(plan.id).then((f) => { if (live) setW(f); }).catch(() => {});
    return () => { live = false; };
  }, [key, ask]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!w) return null;
  return (
    <View style={[styles.chip, w.wet && styles.chipWet]} accessible accessibilityLabel={`Weather: ${w.line.replace(/^\S+\s/, '')}. Forecast by MET Norway`}>
      <Text style={styles.line}>{w.line}</Text>
      <Text style={styles.credit}>Weather: MET Norway</Text>
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  chip: {
    width: '100%',
    marginTop: Spacing.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 8,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: Colors.backgroundAlt,
    gap: 2,
  },
  chipWet: { borderColor: Colors.borderStrong },
  line: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  credit: { color: Colors.textMuted, fontSize: 10 },
});
