import React, { useEffect, useState } from 'react';
import { Alert, Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useToast } from '../Toast';
import PlacePickerModal from '../chat/PlacePickerModal';
import { moveToStop, saveStops } from '../../lib/stops';
import { MAX_STOPS, currentStopOf, routeUrl, stopFrom, stopTime, stopsOf, walkable, withStop, withoutStop } from '../../lib/stopsCore';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

/**
 * A night out with stops: dinner → drinks → club. The host adds stops and
 * moves everyone on ("Moving on: Kitchen Bar" goes to the people going);
 * anyone can open the whole route in Google Maps.
 */
export default function StopsCard({ plan, isHost, autoPick = false }: { plan: any; isHost: boolean; autoPick?: boolean }) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const [picking, setPicking] = useState(false);
  useEffect(() => { if (autoPick && isHost) setPicking(true); }, [autoPick, isHost]);
  const stops = stopsOf(plan);
  const current = currentStopOf(plan, stops);

  const run = (p: Promise<unknown>, fail = 'Couldn’t change the stops') => p.catch(() => showToast(fail, 'error'));
  const add = (place: { name: string; lat: number; lng: number; placeId?: string | null }) => {
    setPicking(false);
    const next = withStop(stops, stopFrom(place), plan.place);
    if (next.length < 2) {
      showToast('Pick the first stop, then add the next', 'info');
      return;
    }
    run(saveStops(plan.id, next, stops.length === 0));
  };
  const remove = (i: number) =>
    Alert.alert('Remove this stop?', stops[i].name, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove', style: 'destructive',
        onPress: () => run(saveStops(plan.id, withoutStop(stops, i), true)),
      },
    ]);
  const next = () => {
    if (current + 1 >= stops.length) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    run(moveToStop(plan.id, current + 1), 'Couldn’t move on');
  };

  if (!stops.length) {
    if (!isHost) return null;
    return (
      <>
        <TouchableOpacity style={styles.empty} onPress={() => setPicking(true)} accessibilityRole="button" accessibilityLabel="Make it a night out: add stops">
          <Ionicons name="git-commit-outline" size={18} color={Colors.text} />
          <View style={styles.flex}>
            <Text style={styles.emptyTitle}>Night out? Add stops</Text>
            <Text style={styles.emptySub}>Dinner, then drinks, then dancing. Everyone hears when you move on.</Text>
          </View>
        </TouchableOpacity>
        <PlacePickerModal visible={picking} onClose={() => setPicking(false)} onPick={add} />
      </>
    );
  }

  const route = routeUrl(stops, walkable(stops));
  return (
    <View>
      <View style={styles.header}>
        <Ionicons name="git-commit-outline" size={18} color={Colors.text} />
        <Text style={styles.title}>The night</Text>
        <Text style={styles.count}>{stops.length} STOPS</Text>
      </View>
      {stops.map((s, i) => {
        const now = i === current;
        const time = stopTime(s.at);
        return (
          <View key={`${s.name}-${i}`} style={[styles.row, now && styles.rowNow]}>
            <View style={[styles.num, now && styles.numNow]}>
              <Text style={[styles.numText, now && styles.numTextNow]}>{i + 1}</Text>
            </View>
            <View style={styles.flex}>
              <Text style={styles.name} numberOfLines={1}>{s.name}</Text>
              <Text style={styles.sub}>{[now ? 'EVERYONE’S HERE NOW' : i < current ? 'DONE' : null, time].filter(Boolean).join(' · ') || ' '}</Text>
            </View>
            {isHost ? (
              <TouchableOpacity onPress={() => remove(i)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Remove ${s.name}`}>
                <Ionicons name="close" size={18} color={Colors.textMuted} />
              </TouchableOpacity>
            ) : null}
          </View>
        );
      })}
      <View style={styles.actions}>
        {isHost && current + 1 < stops.length ? (
          <TouchableOpacity style={styles.primary} onPress={next} accessibilityRole="button" accessibilityLabel={`Move everyone on to ${stops[current + 1].name}`}>
            <Text style={styles.primaryText}>Move on to {stops[current + 1].name}</Text>
          </TouchableOpacity>
        ) : null}
        {route ? (
          <TouchableOpacity style={styles.secondary} onPress={() => Linking.openURL(route).catch(() => {})} accessibilityRole="link" accessibilityLabel="Open the route in Google Maps">
            <Ionicons name="navigate-outline" size={16} color={Colors.text} />
            <Text style={styles.secondaryText}>Route</Text>
          </TouchableOpacity>
        ) : null}
        {isHost && stops.length < MAX_STOPS ? (
          <TouchableOpacity style={styles.secondary} onPress={() => setPicking(true)} accessibilityRole="button" accessibilityLabel="Add a stop">
            <Ionicons name="add" size={16} color={Colors.text} />
            <Text style={styles.secondaryText}>Stop</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <PlacePickerModal visible={picking} onClose={() => setPicking(false)} onPick={add} />
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: Spacing.sm },
  title: { flex: 1, color: Colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.heavy },
  count: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.heavy, letterSpacing: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 9, paddingHorizontal: 6 },
  rowNow: { backgroundColor: Colors.backgroundAlt, borderLeftWidth: 3, borderLeftColor: Colors.text },
  num: { width: 26, height: 26, borderWidth: 2, borderColor: Colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  numNow: { backgroundColor: Colors.text, borderColor: Colors.text },
  numText: { color: Colors.text, fontSize: FontSize.xs, fontWeight: FontWeight.heavy },
  numTextNow: { color: Colors.background },
  name: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.heavy },
  sub: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: FontWeight.bold, letterSpacing: 0.5 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.sm },
  primary: { flexGrow: 1, paddingHorizontal: 14, paddingVertical: 11, backgroundColor: Colors.primary, borderRadius: Radius.md, alignItems: 'center' },
  primaryText: { color: Colors.background, fontSize: FontSize.sm, fontWeight: FontWeight.heavy },
  secondary: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 10,
    borderWidth: 2, borderColor: Colors.borderStrong, borderRadius: Radius.md,
  },
  secondaryText: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.heavy },
  empty: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  emptyTitle: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.heavy },
  emptySub: { color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: 2 },
});
