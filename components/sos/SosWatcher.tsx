import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, Vibration } from 'react-native';
import { useRouter, useSegments } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { SOS_VIBRATION, subscribeAlertsForMe, subscribeMyActiveAlert, type SosAlert } from '../../lib/sos';
import { SOS_RED } from './HoldButton';

/**
 * App-wide SOS plumbing while signed in:
 *  - an alert where I'm a contact → long buzz + open their live map (once per
 *    alert; the push does the same when the app is closed)
 *  - my own alert still on (e.g. after a restart) → a red banner back to it
 */
export default function SosWatcher({ uid }: { uid: string }) {
  const router = useRouter();
  const segments = useSegments();
  const insets = useSafeAreaInsets();
  const opened = useRef(new Set<string>());
  const [mine, setMine] = useState<SosAlert | null>(null);

  useEffect(() => {
    if (!uid) return;
    return subscribeAlertsForMe(uid, (alerts) => {
      for (const a of alerts) {
        if (opened.current.has(a.id)) continue;
        opened.current.add(a.id);
        Vibration.vibrate(SOS_VIBRATION);
        router.push({ pathname: '/sos-watch', params: { alert: a.id } } as any);
      }
    });
  }, [uid, router]);

  useEffect(() => {
    if (!uid) return;
    return subscribeMyActiveAlert(uid, setMine);
  }, [uid]);

  const onSosScreen = (segments[0] as string) === 'sos';
  if (!mine || onSosScreen) return null;
  return (
    <TouchableOpacity
      style={[styles.banner, { top: insets.top + 6 }]}
      onPress={() => router.push({ pathname: '/sos', params: { alert: mine.id } } as any)}
      accessibilityRole="button"
      accessibilityLabel="Your SOS is on. Open it"
    >
      <Ionicons name="shield" size={16} color="#fff" />
      <Text style={styles.text}>SOS is on — your contacts can see you. Tap to open.</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute', left: 12, right: 12, zIndex: 999, elevation: 12,
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: SOS_RED, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12,
  },
  text: { color: '#fff', fontWeight: '800', fontSize: 13, flex: 1 },
});
