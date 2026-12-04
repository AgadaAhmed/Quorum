import React, { useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getVenueInfo } from '../../lib/venue';
import { bookingAction, openingCheck, type VenueDetails } from '../../lib/venueCore';
import { planStartMs } from '../../lib/mapCore';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

/**
 * Under the plan's place: a heads-up when it's closed at the plan time (or
 * closes soon after, or has closed down), and "Book a table" / website / call.
 */
export default function VenueChecks({ plan }: { plan: any }) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const place = plan?.place;
  const placeId: string | null = place?.placeId && place?.source !== 'pin' ? place.placeId : null;
  const [info, setInfo] = useState<VenueDetails | null>(null);
  useEffect(() => {
    let live = true;
    setInfo(null);
    getVenueInfo(placeId).then((v) => { if (live) setInfo(v); });
    return () => { live = false; };
  }, [placeId]);

  const start = planStartMs(plan?.startAt) ?? planStartMs(plan?.dateTimestamp);
  if (!info || (start != null && start < Date.now() - 6 * 3600_000)) return null;
  const warning = openingCheck(info, start);
  const action = bookingAction(info);
  if (!warning && !action) return null;
  return (
    <View style={[styles.box, warning ? styles.boxWarn : null]}>
      {warning ? (
        <View style={styles.row} accessible accessibilityLabel={`Heads up: ${warning}`}>
          <Ionicons name="alert-circle-outline" size={16} color={Colors.text} />
          <Text style={styles.warn}>{warning}</Text>
        </View>
      ) : null}
      {action ? (
        <TouchableOpacity
          style={styles.action}
          onPress={() => Linking.openURL(action.url).catch(() => {})}
          accessibilityRole="link"
          accessibilityLabel={action.label}
        >
          <Ionicons name={action.url.startsWith('tel:') ? 'call-outline' : 'open-outline'} size={14} color={Colors.text} />
          <Text style={styles.actionText}>{action.label}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  box: {
    width: '100%', marginTop: Spacing.sm, paddingHorizontal: Spacing.sm, paddingVertical: 8, gap: 6,
    borderRadius: Radius.md, borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.backgroundAlt,
  },
  boxWarn: { borderWidth: 2, borderColor: Colors.borderStrong },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  warn: { flex: 1, color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.heavy },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  actionText: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.bold, textDecorationLine: 'underline' },
});
