import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { doc, onSnapshot } from 'firebase/firestore';
import { Ionicons } from '@expo/vector-icons';
import { db } from '../../lib/firebase';
import { FontSize, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

/**
 * Live "N quorums here · M people" line for a venue, backed by
 * `venueStats/{placeId}` (maintained by the onPlanCreate / onPlanUpdate Cloud
 * Functions). Renders nothing until at least one quorum has been held there.
 */
export default function VenueStatsLine({ placeId }: { placeId: string }) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [plans, setPlans] = useState(0);
  const [people, setPeople] = useState(0);

  useEffect(() => {
    setPlans(0);
    setPeople(0);
    if (!placeId) return;
    return onSnapshot(
      doc(db, 'venueStats', placeId),
      (snap) => {
        const d = snap.data();
        setPlans(d?.plansCount || 0);
        setPeople(d?.peopleCount || 0);
      },
      () => {}
    );
  }, [placeId]);

  if (plans <= 0 && people <= 0) return null;

  const parts: string[] = [];
  if (plans > 0) parts.push(`${plans} ${plans === 1 ? 'quorum' : 'quorums'} here`);
  if (people > 0) parts.push(`${people} ${people === 1 ? 'person' : 'people'}`);

  return (
    <View style={styles.row}>
      <Ionicons name="people-outline" size={13} color={Colors.textMuted} />
      <Text style={styles.text}>{parts.join('  ·  ')}</Text>
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      marginTop: Spacing.xs,
      marginBottom: Spacing.xs,
    },
    text: { fontSize: FontSize.xs, color: Colors.textMuted, fontWeight: '600' },
  });
