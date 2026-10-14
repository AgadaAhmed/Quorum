import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import TravelMap, { type Traveller } from './TravelMap';
import type { Person } from './TimeOptionsCard';
import OrbitLoader from '../motion/OrbitLoader';
import { useToast } from '../Toast';
import {
  TRAVEL_MODES,
  tripLabel,
  venueOf,
  type CoordinationPlan,
  type PlanMember,
  type TravelMode,
} from '../../lib/coordinationCore';
import { planStartMs } from '../../lib/mapCore';
import { agoLabel } from '../../lib/sosCore';
import { activeTrip, startTrip, stopTrip } from '../../lib/onMyWay';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

/**
 * Around a confirmed plan: "On my way" shares your position and a free ETA
 * with the people in it; everyone travelling shows here with their ETA and on
 * a small map, until they arrive or stop.
 */
export default function OnMyWayCard({
  plan,
  uid,
  members,
  personOf,
  highlight,
}: {
  plan: CoordinationPlan & { id: string };
  uid: string;
  members: PlanMember[];
  personOf: (uid: string) => Person;
  /** Opened from the "2 hours to go" reminder. */
  highlight?: boolean;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const [mode, setMode] = useState<TravelMode>('drive');
  const [sharing, setSharing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const venue = venueOf(plan);

  useEffect(() => {
    activeTrip().then((t) => setSharing(!!t && t.planId === plan.id && t.uid === uid));
  }, [plan.id, uid]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  const inPlan = useMemo(() => new Set(plan.participants || []), [plan.participants]);
  const travellers = members.filter((m) => inPlan.has(m.uid) && m.onMyWay);
  const mine = travellers.find((m) => m.uid === uid);
  // My record can outlive the trip on this phone (e.g. reinstall): treat it as sharing.
  const amSharing = sharing || (!!mine && !mine.onMyWay?.arrived);

  const start = async () => {
    if (!venue) return;
    setBusy(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    try {
      const how = await startTrip({
        planId: plan.id, uid, mode, venue,
        planTitle: plan.title || 'your plan',
        planStartMs: planStartMs(plan.dateTimestamp),
      });
      if (how === 'none') {
        showToast('Location is off for Quorum. Allow it in your phone settings.', 'error');
      } else {
        setSharing(true);
        showToast('Sharing your ETA with the plan');
      }
    } catch {
      showToast('Couldn\'t start sharing', 'error');
    } finally {
      setBusy(false);
    }
  };
  const stop = async () => {
    setBusy(true);
    try {
      await stopTrip();
      setSharing(false);
    } finally {
      setBusy(false);
    }
  };

  const mapPeople: Traveller[] = travellers.map((m) => ({
    uid: m.uid,
    name: m.uid === uid ? 'You' : personOf(m.uid).name,
    lat: m.onMyWay!.lat,
    lng: m.onMyWay!.lng,
    arrived: m.onMyWay!.arrived,
  }));

  return (
    <View style={highlight ? styles.highlight : undefined}>
      <View style={styles.header}>
        <Ionicons name="navigate-outline" size={18} color={Colors.text} />
        <Text style={styles.title}>On the way</Text>
      </View>

      {travellers.length === 0 ? (
        <Text style={styles.sub}>Nobody&apos;s on the way yet. Let people know when you set off.</Text>
      ) : (
        travellers.map((m) => {
          const t = m.onMyWay!;
          const name = m.uid === uid ? 'You' : personOf(m.uid).name;
          return (
            <View key={m.uid} style={styles.traveller}>
              <Ionicons
                name={t.arrived ? 'checkmark-circle' : (TRAVEL_MODES.find((x) => x.key === t.mode)?.icon ?? 'navigate-outline')}
                size={18}
                color={t.arrived ? Colors.success : Colors.textSecondary}
              />
              <Text style={styles.travellerName} numberOfLines={1}>{name}</Text>
              <Text style={[styles.eta, t.arrived && styles.arrived]}>{tripLabel(t)}</Text>
              {!t.arrived && t.updatedAtMs != null && (
                <Text style={styles.ago}>{agoLabel(t.updatedAtMs, now)}</Text>
              )}
            </View>
          );
        })
      )}

      {venue && travellers.length > 0 && (
        <TravelMap venue={venue} venueName={plan.place?.name || plan.location} travellers={mapPeople} />
      )}

      {amSharing ? (
        <TouchableOpacity style={[styles.btn, styles.btnQuiet]} onPress={stop} disabled={busy} accessibilityRole="button">
          {busy ? <OrbitLoader size="small" color={Colors.text} /> : <Text style={styles.btnTextQuiet}>Stop sharing</Text>}
        </TouchableOpacity>
      ) : (
        <>
          <View style={styles.modes}>
            {TRAVEL_MODES.map((m) => {
              const on = m.key === mode;
              return (
                <TouchableOpacity
                  key={m.key}
                  style={[styles.mode, on && styles.modeOn]}
                  onPress={() => setMode(m.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  <Ionicons name={m.icon} size={16} color={on ? Colors.primary : Colors.textSecondary} />
                  <Text style={[styles.modeText, on && styles.modeTextOn]}>{m.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <TouchableOpacity style={[styles.btn, styles.btnMain]} onPress={start} disabled={busy || !venue} accessibilityRole="button">
            {busy ? <OrbitLoader size="small" color={Colors.background} /> : <Text style={styles.btnTextMain}>I&apos;m on my way</Text>}
          </TouchableOpacity>
        </>
      )}
      <Text style={styles.note}>
        Your live location is visible to people in this plan until you arrive or stop sharing.
      </Text>
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  highlight: { borderLeftWidth: 4, borderLeftColor: Colors.primary, paddingLeft: Spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: Spacing.xs },
  title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.text },
  sub: { fontSize: FontSize.sm, color: Colors.textSecondary, lineHeight: 19 },
  traveller: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  travellerName: { flex: 1, color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.semibold },
  eta: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  arrived: { color: Colors.success },
  ago: { color: Colors.textMuted, fontSize: FontSize.xs, marginLeft: 4 },
  modes: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md },
  mode: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.surfaceRaised,
  },
  modeOn: { borderColor: Colors.primary, backgroundColor: Colors.primaryDim },
  modeText: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  modeTextOn: { color: Colors.primary, fontWeight: FontWeight.bold },
  btn: { minHeight: 48, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', borderWidth: 2, marginTop: Spacing.sm },
  btnMain: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  btnQuiet: { backgroundColor: Colors.surfaceRaised, borderColor: Colors.borderStrong, marginTop: Spacing.md },
  btnTextMain: { color: Colors.background, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  btnTextQuiet: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  note: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: Spacing.sm, lineHeight: 16 },
});
