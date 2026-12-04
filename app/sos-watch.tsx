import React, { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { auth } from '../lib/firebase';
import { ackSos, agoLabel, EMERGENCY_NUMBERS, isFresh, subscribeAlert, type SosAlert } from '../lib/sos';
import { openDirections } from '../lib/openInMaps';
import { dmRoomId } from '../lib/dm';
import { useToast } from '../components/Toast';
import { SOS_RED } from '../components/sos/HoldButton';
import SosMap from '../components/sos/SosMap';

/**
 * What an SOS contact sees: the person's live location on a full-screen map,
 * how fresh it is, "I'm on my way" (tells them), directions, emergency calls
 * and a message. Opening it marks the alert as seen.
 */
export default function SosWatchScreen() {
  const { alert: alertId } = useLocalSearchParams<{ alert?: string }>();
  const router = useRouter();
  const { showToast } = useToast();
  const { height } = useWindowDimensions();
  const uid = auth.currentUser?.uid ?? '';
  const [alert, setAlert] = useState<SosAlert | null | undefined>(undefined);
  const [now, setNow] = useState(Date.now());
  const sawIt = useRef(false);

  useEffect(() => {
    if (!alertId) return;
    return subscribeAlert(alertId, setAlert);
  }, [alertId]);

  useEffect(() => {
    if (!alertId || !alert || sawIt.current || alert.status !== 'active') return;
    sawIt.current = true;
    if (!alert.acks[uid]) ackSos(alertId, uid, 'seen').catch(() => {});
  }, [alertId, alert, uid]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  if (alert === undefined) {
    return <SafeAreaView style={styles.root}><Text style={styles.sub}>Opening…</Text></SafeAreaView>;
  }
  if (!alert) {
    return (
      <SafeAreaView style={[styles.root, styles.centerAll]}>
        <Text style={styles.big}>Alert not available</Text>
        <TouchableOpacity style={styles.outline} onPress={() => router.back()}><Text style={styles.outlineText}>Back</Text></TouchableOpacity>
      </SafeAreaView>
    );
  }

  const name = alert.ownerName || 'Your friend';
  const first = name.split(' ')[0];
  if (alert.status !== 'active') {
    return (
      <SafeAreaView style={[styles.root, styles.safeBg, styles.centerAll]}>
        <Ionicons name="checkmark-circle" size={56} color="#fff" />
        <Text style={styles.big}>{first} is safe</Text>
        <Text style={styles.sub}>They ended their SOS.</Text>
        <TouchableOpacity style={styles.outline} onPress={() => router.replace('/(tabs)')}><Text style={styles.outlineText}>Back to Quorum</Text></TouchableOpacity>
      </SafeAreaView>
    );
  }

  const point = alert.lat !== null && alert.lng !== null ? { lat: alert.lat, lng: alert.lng } : null;
  const fresh = isFresh(alert.updatedAtMs, now);
  const coming = alert.acks[uid] === 'coming';

  return (
    <SafeAreaView style={styles.root} edges={['top', 'left', 'right']}>
      <View style={styles.top}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color="#fff" />
        </TouchableOpacity>
        <View style={styles.titleWrap}>
          <Text style={styles.big} numberOfLines={1}>SOS from {first}</Text>
          <Text style={styles.sub}>
            {point ? `Live location · updated ${agoLabel(alert.updatedAtMs, now)}` : 'Waiting for their location…'}
            {point && alert.accuracy ? ` · ±${alert.accuracy} m` : ''}
          </Text>
        </View>
      </View>
      {point && !fresh ? (
        <View style={styles.stale}>
          <Ionicons name="warning" size={16} color="#111" />
          <Text style={styles.staleText}>No update for a while — their phone may have lost signal. This is the last known spot.</Text>
        </View>
      ) : null}

      <SosMap point={point} accuracy={alert.accuracy} name={name} height={Math.round(height * 0.5)} />

      <View style={styles.actions}>
        <TouchableOpacity
          style={[styles.primary, coming && styles.primaryDone]}
          disabled={coming}
          onPress={() => {
            if (!alertId) return;
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            ackSos(alertId, uid, 'coming').then(
              () => showToast(`${first} will see you’re on the way`),
              () => showToast('Couldn’t send — try again', 'error'),
            );
          }}
          accessibilityRole="button"
        >
          <Ionicons name={coming ? 'checkmark' : 'walk'} size={20} color={coming ? SOS_RED : '#fff'} />
          <Text style={[styles.primaryText, coming && styles.primaryTextDone]}>{coming ? 'They know you’re coming' : 'I’m on my way'}</Text>
        </TouchableOpacity>
        <View style={styles.row}>
          <Action icon="navigate" label="Directions" disabled={!point}
            onPress={() => point && openDirections({ name: `${first}'s location`, lat: point.lat, lng: point.lng })} />
          <Action icon="chatbubble" label="Message"
            onPress={() => router.push({ pathname: '/chat', params: { roomId: dmRoomId(uid, alert.ownerId), kind: 'dm', title: first } } as any)} />
        </View>
        <View style={styles.row}>
          {EMERGENCY_NUMBERS.map((n) => (
            <Action key={n.number} icon="call" label={`Call ${n.number}`}
              onPress={() => Linking.openURL(`tel:${n.number}`).catch(() => showToast('Unable to start the call', 'error'))} />
          ))}
        </View>
      </View>
    </SafeAreaView>
  );
}

function Action({ icon, label, onPress, disabled }: {
  icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void; disabled?: boolean;
}) {
  return (
    <TouchableOpacity style={[styles.action, disabled && styles.dim]} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={18} color="#111" />
      <Text style={styles.actionText}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: SOS_RED },
  safeBg: { backgroundColor: '#15803d' },
  centerAll: { alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10 },
  titleWrap: { flex: 1 },
  big: { color: '#fff', fontSize: 24, fontWeight: '900' },
  sub: { color: 'rgba(255,255,255,0.92)', fontSize: 14, fontWeight: '600' },
  stale: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FDE68A',
    paddingHorizontal: 14, paddingVertical: 10,
  },
  staleText: { flex: 1, color: '#111', fontSize: 13, fontWeight: '600' },
  actions: { flex: 1, padding: 16, gap: 10, backgroundColor: SOS_RED },
  primary: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    backgroundColor: '#111', paddingVertical: 16, borderRadius: 14,
  },
  primaryDone: { backgroundColor: '#fff' },
  primaryText: { color: '#fff', fontSize: 17, fontWeight: '900' },
  primaryTextDone: { color: SOS_RED },
  row: { flexDirection: 'row', gap: 10 },
  action: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: '#fff', paddingVertical: 13, borderRadius: 12,
  },
  actionText: { color: '#111', fontSize: 15, fontWeight: '800' },
  dim: { opacity: 0.5 },
  outline: { borderWidth: 2, borderColor: '#fff', paddingHorizontal: 22, paddingVertical: 12, borderRadius: 12, marginTop: 8 },
  outlineText: { color: '#fff', fontWeight: '800', fontSize: 16 },
});
