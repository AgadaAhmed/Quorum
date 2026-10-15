import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getVenueInfo } from '../../lib/venue';
import { openingCheck, type VenueDetails } from '../../lib/venueCore';
import { FontSize, FontWeight, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

/** While picking a time: "Closed at that time · opens 12:00" for the chosen place. */
export default function VenueTimeCheck({ placeId, startMs }: { placeId: string | null | undefined; startMs: number | null }) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [info, setInfo] = useState<VenueDetails | null>(null);
  useEffect(() => {
    let live = true;
    getVenueInfo(placeId).then((v) => { if (live) setInfo(v); });
    return () => { live = false; };
  }, [placeId]);
  const warning = openingCheck(info, startMs);
  if (!warning) return null;
  return (
    <View style={styles.row} accessible accessibilityLiveRegion="polite" accessibilityLabel={`Heads up: ${warning}`}>
      <Ionicons name="alert-circle-outline" size={16} color={Colors.text} />
      <Text style={styles.text}>{warning}</Text>
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: Spacing.sm,
    paddingHorizontal: Spacing.sm, paddingVertical: 8, borderWidth: 2, borderColor: Colors.borderStrong,
  },
  text: { flex: 1, color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.heavy },
});
