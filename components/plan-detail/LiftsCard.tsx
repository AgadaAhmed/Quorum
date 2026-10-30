import React, { useState } from 'react';
import { Linking, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { useToast } from '../Toast';
import { callableCode, type PlanMember } from '../../lib/coordination';
import { MAX_SEATS, claimSeat, drivers, leaveSeat, myLift, offerRide, stopDriving, uberLink } from '../../lib/lifts';
import { planStartMs } from '../../lib/mapCore';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

const BOLT_STORE = 'https://play.google.com/store/apps/details?id=ee.mtakso.client';

/**
 * Lifts: offer seats in your car, take a seat in someone's (the server keeps
 * cars from overfilling), or get an Uber / Bolt to the venue.
 */
export default function LiftsCard({ plan, uid, members, nameOf }: {
  plan: any; uid: string; members: PlanMember[]; nameOf: (uid: string) => string;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const [offering, setOffering] = useState(false);
  const [seats, setSeats] = useState(3);
  const [from, setFrom] = useState('');
  const [busy, setBusy] = useState(false);

  const participants: string[] = plan?.participants || [];
  const start = planStartMs(plan?.startAt) ?? planStartMs(plan?.dateTimestamp);
  if (!plan?.id || !participants.includes(uid) || plan.status === 'cancelled' || (start != null && Date.now() > start + 6 * 3600_000)) return null;

  const list = drivers(members, participants);
  const mine = myLift(members, uid);
  const dest = { name: plan.place?.name || plan.location, address: plan.place?.address || plan.location, lat: plan.place?.lat ?? plan.lat, lng: plan.place?.lng ?? plan.lng };
  const uber = uberLink(dest);

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) showToast(ok);
    } catch (e) {
      const code = callableCode(e);
      showToast(code === 'resource-exhausted' ? 'That car just filled up' : code === 'failed-precondition' ? 'That lift isn’t available' : 'Couldn’t do that', 'error');
    } finally {
      setBusy(false);
    }
  };
  const bolt = async () => {
    const where = dest.address || dest.name;
    if (where) await Clipboard.setStringAsync(where).catch(() => {});
    showToast(where ? 'Venue copied. Paste it into Bolt' : 'Opening Bolt');
    Linking.openURL('bolt://').catch(() => Linking.openURL(BOLT_STORE).catch(() => {}));
  };

  return (
    <View style={styles.ruledSection}>
      <View style={styles.headerRow}>
        <Ionicons name="car-outline" size={18} color={Colors.text} />
        <Text style={[styles.title, styles.flex1]}>Lifts</Text>
      </View>

      {mine.driving ? (
        <View style={styles.block}>
          <Text style={styles.body}>
            You’re driving{mine.driving.from ? ` from ${mine.driving.from}` : ''} · {list.find((d) => d.uid === uid)?.passengers.length ?? 0} of {mine.driving.seats} seats taken
          </Text>
          {(list.find((d) => d.uid === uid)?.passengers ?? []).map((p) => (
            <Text key={p} style={styles.sub}>• {nameOf(p)}</Text>
          ))}
          <View style={styles.row}>
            <Stepper value={mine.driving.seats} onChange={(n) => run(() => offerRide(plan.id, uid, n, mine.driving!.from))} styles={styles} color={Colors.text} />
            <TouchableOpacity onPress={() => run(() => stopDriving(plan.id, uid), 'You’re not driving any more')} disabled={busy} accessibilityRole="button">
              <Text style={styles.link}>Stop driving</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : mine.ridingWith ? (
        <View style={styles.block}>
          <Text style={styles.body}>
            You’ve got a seat with {nameOf(mine.ridingWith)}{list.find((d) => d.uid === mine.ridingWith)?.from ? ` from ${list.find((d) => d.uid === mine.ridingWith)!.from}` : ''}
          </Text>
          <TouchableOpacity onPress={() => run(() => leaveSeat(plan.id), 'Seat given up')} disabled={busy} accessibilityRole="button">
            <Text style={styles.link}>Give up my seat</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {list.filter((d) => d.uid !== uid).map((d) => {
        const mineHere = mine.ridingWith === d.uid;
        return (
          <View key={d.uid} style={styles.driver}>
            <View style={styles.flex1}>
              <Text style={styles.driverName} numberOfLines={1}>{nameOf(d.uid)}{d.from ? ` · from ${d.from}` : ''}</Text>
              <Text style={styles.sub}>{d.left ? `${d.left} ${d.left === 1 ? 'seat' : 'seats'} left` : 'Full'}</Text>
            </View>
            {!mine.driving && !mineHere && d.left > 0 && (
              <TouchableOpacity style={styles.small} onPress={() => run(() => claimSeat(plan.id, d.uid), `You’ve got a seat with ${nameOf(d.uid)}`)} disabled={busy} accessibilityRole="button" accessibilityLabel={`Take a seat with ${nameOf(d.uid)}`}>
                <Text style={styles.smallText}>Take a seat</Text>
              </TouchableOpacity>
            )}
          </View>
        );
      })}

      {!mine.driving && !mine.ridingWith && (offering ? (
        <View style={styles.block}>
          <Text style={styles.label}>Seats you can offer</Text>
          <Stepper value={seats} onChange={setSeats} styles={styles} color={Colors.text} />
          <TextInput style={styles.input} value={from} onChangeText={setFrom} maxLength={60}
            placeholder="Leaving from (e.g. Rosebank)" placeholderTextColor={Colors.textMuted} />
          <View style={styles.row}>
            <TouchableOpacity onPress={() => setOffering(false)} accessibilityRole="button"><Text style={styles.muted}>Cancel</Text></TouchableOpacity>
            <TouchableOpacity style={styles.primary} disabled={busy} accessibilityRole="button"
              onPress={() => run(async () => { await offerRide(plan.id, uid, seats, from); setOffering(false); }, 'You’re driving. People can take a seat now')}>
              <Text style={styles.primaryText}>Offer {seats} {seats === 1 ? 'seat' : 'seats'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <TouchableOpacity style={styles.quiet} onPress={() => setOffering(true)} accessibilityRole="button">
          <Text style={styles.quietText}>I’m driving</Text>
        </TouchableOpacity>
      ))}

      <View style={styles.rideRow}>
        <Text style={styles.label}>Get a ride</Text>
        {uber ? (
          <TouchableOpacity style={styles.small} onPress={() => Linking.openURL(uber).catch(() => showToast('Couldn’t open Uber', 'error'))} accessibilityRole="link">
            <Text style={styles.smallText}>Uber</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity style={styles.small} onPress={bolt} accessibilityRole="link" accessibilityLabel="Bolt: copies the venue, then opens Bolt">
          <Text style={styles.smallText}>Bolt</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function Stepper({ value, onChange, styles, color }: { value: number; onChange: (n: number) => void; styles: ReturnType<typeof makeStyles>; color: string }) {
  return (
    <View style={styles.stepper}>
      <TouchableOpacity style={styles.step} onPress={() => onChange(Math.max(1, value - 1))} accessibilityLabel="Fewer seats">
        <Ionicons name="remove" size={16} color={color} />
      </TouchableOpacity>
      <Text style={styles.stepValue}>{value}</Text>
      <TouchableOpacity style={styles.step} onPress={() => onChange(Math.min(MAX_SEATS, value + 1))} accessibilityLabel="More seats">
        <Ionicons name="add" size={16} color={color} />
      </TouchableOpacity>
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  flex1: { flex: 1 },
  // `ruledSection`: the website design opens this box into a ruled section.
  ruledSection: { padding: Spacing.md, borderRadius: Radius.md, borderWidth: 2, borderColor: Colors.border, backgroundColor: Colors.backgroundAlt, gap: Spacing.sm, marginBottom: Spacing.md },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: Colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.heavy },
  block: { gap: 6 },
  body: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  sub: { color: Colors.textSecondary, fontSize: FontSize.xs },
  label: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.heavy, letterSpacing: 1, textTransform: 'uppercase' },
  link: { color: Colors.primary, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  muted: { color: Colors.textMuted, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  driver: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 4 },
  driverName: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  small: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: Radius.md, borderWidth: 2, borderColor: Colors.borderStrong },
  smallText: { color: Colors.text, fontSize: FontSize.xs, fontWeight: FontWeight.heavy },
  quiet: { paddingVertical: 10, borderRadius: Radius.md, borderWidth: 2, borderColor: Colors.borderStrong, alignItems: 'center' },
  quietText: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  primary: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: Radius.md, backgroundColor: Colors.primary },
  primaryText: { color: Colors.background, fontSize: FontSize.sm, fontWeight: FontWeight.heavy },
  input: { borderWidth: 2, borderColor: Colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.sm, paddingVertical: 9, color: Colors.text, fontSize: FontSize.md, backgroundColor: Colors.background },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  step: { width: 32, height: 32, borderRadius: Radius.md, borderWidth: 2, borderColor: Colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  stepValue: { color: Colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.heavy, minWidth: 20, textAlign: 'center' },
  rideRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: 4, flexWrap: 'wrap' },
});
