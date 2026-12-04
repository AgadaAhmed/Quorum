import React, { useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { auth } from '../lib/firebase';
import {
  agoLabel, EMERGENCY_NUMBERS, endSos, HOLD_TO_END_MS, resumeSos, subscribeAlert, type SosAlert,
} from '../lib/sos';
import { useUsers } from '../hooks/useUsers';
import { useToast } from '../components/Toast';
import HoldButton, { SOS_RED } from '../components/sos/HoldButton';
import SosMap from '../components/sos/SosMap';

/**
 * Your SOS, while it's on: your live position, who has seen it and who's on
 * the way, one-tap 112 / 10111, and "I'm safe" (hold 2 s) to end it.
 * Fixed red/white styling in every theme — this is an emergency screen.
 */
export default function SosActiveScreen() {
  const { alert: alertId } = useLocalSearchParams<{ alert?: string }>();
  const router = useRouter();
  const { showToast } = useToast();
  const { height } = useWindowDimensions();
  const uid = auth.currentUser?.uid ?? '';
  const [alert, setAlert] = useState<SosAlert | null | undefined>(undefined);
  const [now, setNow] = useState(Date.now());
  const users = useUsers(alert?.contacts ?? []);

  useEffect(() => {
    if (!alertId) return;
    return subscribeAlert(alertId, setAlert);
  }, [alertId]);

  // Make sure location is still flowing (e.g. the app was restarted mid-alert).
  useEffect(() => {
    if (alertId && alert?.status === 'active' && alert.ownerId === uid) resumeSos(alertId).catch(() => {});
  }, [alertId, alert?.status, alert?.ownerId, uid]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const finish = async () => {
    if (!alertId) return;
    try {
      await endSos(alertId);
      showToast('SOS ended. Glad you’re safe.');
      router.replace('/(tabs)');
    } catch {
      showToast('Couldn’t end the SOS — try again.', 'error');
    }
  };

  if (alert === undefined) {
    return <SafeAreaView style={styles.root}><Text style={styles.status}>Opening…</Text></SafeAreaView>;
  }
  if (!alert || alert.status !== 'active') {
    return (
      <SafeAreaView style={[styles.root, styles.centerAll]}>
        <Ionicons name="checkmark-circle" size={56} color="#fff" />
        <Text style={styles.big}>SOS ended</Text>
        <TouchableOpacity style={styles.outline} onPress={() => router.replace('/(tabs)')}>
          <Text style={styles.outlineText}>Back to Quorum</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const point = alert.lat !== null && alert.lng !== null ? { lat: alert.lat, lng: alert.lng } : null;
  return (
    <SafeAreaView style={styles.root} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View style={styles.liveDot} />
          <Text style={styles.big}>SOS is on</Text>
        </View>
        <Text style={styles.status}>
          Your contacts can see where you are{point ? ` · updated ${agoLabel(alert.updatedAtMs, now)}` : ' · finding your location…'}
        </Text>

        <View style={styles.mapWrap}>
          <SosMap point={point} accuracy={alert.accuracy} name="You" height={Math.round(height * 0.32)} showsUserLocation={false} />
        </View>

        <Text style={styles.section}>Alerted</Text>
        {alert.contacts.map((c) => {
          const ack = alert.acks[c];
          const name = users[c]?.displayName || 'Friend';
          return (
            <View key={c} style={styles.contact}>
              <Text style={styles.contactName} numberOfLines={1}>{name}</Text>
              <Text style={[styles.ack, ack === 'coming' && styles.ackComing]}>
                {ack === 'coming' ? 'On the way' : ack === 'seen' ? 'Seen' : 'Alerted'}
              </Text>
            </View>
          );
        })}

        <View style={styles.numbers}>
          {EMERGENCY_NUMBERS.map((n) => (
            <TouchableOpacity
              key={n.number}
              style={styles.call}
              onPress={() => Linking.openURL(`tel:${n.number}`).catch(() => showToast('Unable to start the call', 'error'))}
              accessibilityRole="button"
              accessibilityLabel={`Call ${n.label}, ${n.number}`}
            >
              <Ionicons name="call" size={18} color={SOS_RED} />
              <Text style={styles.callText}>Call {n.number}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.safe}>
          <HoldButton
            holdMs={HOLD_TO_END_MS}
            size={128}
            label="I'm safe"
            sublabel="Hold 2 seconds"
            color="#ffffff"
            textColor={SOS_RED}
            onComplete={finish}
            testID="sos-end"
          />
          <Text style={styles.note}>Location sharing stops when you end the SOS.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: SOS_RED },
  centerAll: { alignItems: 'center', justifyContent: 'center', gap: 14 },
  content: { padding: 20, paddingBottom: 40, gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  liveDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#fff' },
  big: { color: '#fff', fontSize: 30, fontWeight: '900', letterSpacing: -0.5 },
  status: { color: 'rgba(255,255,255,0.92)', fontSize: 15, fontWeight: '600' },
  mapWrap: { borderRadius: 14, overflow: 'hidden', borderWidth: 3, borderColor: '#fff', marginTop: 6 },
  section: { color: '#fff', fontSize: 12, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase', marginTop: 8 },
  contact: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12,
  },
  contactName: { color: '#fff', fontSize: 16, fontWeight: '700', flex: 1, marginRight: 10 },
  ack: { color: 'rgba(255,255,255,0.85)', fontSize: 13, fontWeight: '700' },
  ackComing: { color: '#fff', backgroundColor: 'rgba(0,0,0,0.25)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  numbers: { flexDirection: 'row', gap: 10, marginTop: 8 },
  call: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: '#fff', paddingVertical: 14, borderRadius: 12,
  },
  callText: { color: '#111', fontSize: 16, fontWeight: '900' },
  safe: { alignItems: 'center', marginTop: 18, gap: 10 },
  note: { color: 'rgba(255,255,255,0.85)', fontSize: 13 },
  outline: { borderWidth: 2, borderColor: '#fff', paddingHorizontal: 22, paddingVertical: 12, borderRadius: 12 },
  outlineText: { color: '#fff', fontWeight: '800', fontSize: 16 },
});
