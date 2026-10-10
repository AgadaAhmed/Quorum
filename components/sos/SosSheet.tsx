import React, { useCallback, useState } from 'react';
import { Linking, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { auth } from '../../lib/firebase';
import { acceptedContacts, EMERGENCY_NUMBERS, HOLD_TO_SOS_MS, raiseSos } from '../../lib/sos';
import { useSosLinks } from '../../hooks/useSosLinks';
import { useUsers } from '../../hooks/useUsers';
import { useToast } from '../Toast';
import HoldButton, { SOS_RED } from './HoldButton';

/**
 * The emergency sheet: hold the big button for 10 s to alert your SOS contacts
 * (their phones buzz and they see your live location), or call 112 / 10111.
 * Opened from the Map tab, a plan's SOS button and Settings.
 */
export default function SosSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const router = useRouter();
  const { showToast } = useToast();
  const uid = auth.currentUser?.uid ?? '';
  const { mine } = useSosLinks(uid);
  const contacts = acceptedContacts(mine, uid);
  const users = useUsers(uid ? [uid, ...contacts] : []);
  const [sending, setSending] = useState(false);

  const names = contacts.map((c) => users[c]?.displayName?.split(' ')[0] || 'Friend');
  const pending = mine.filter((l) => l.status === 'pending').length;

  const send = useCallback(async () => {
    if (sending || contacts.length === 0) return;
    setSending(true);
    try {
      const me = users[uid];
      const { id, tracking } = await raiseSos({ uid, name: me?.displayName || me?.username || 'Your friend' }, contacts);
      onClose();
      router.push({ pathname: '/sos', params: { alert: id } } as any);
      if (tracking === 'none') showToast('Location is off — your contacts got the alert but can’t see where you are.', 'error');
    } catch {
      showToast('Couldn’t send the SOS. Call 112.', 'error');
    } finally {
      setSending(false);
    }
  }, [sending, contacts, users, uid, onClose, router, showToast]);

  const manage = () => {
    onClose();
    router.push('/sos-contacts' as any);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <View style={styles.grabber} />
        <View style={styles.titleRow}>
          <Ionicons name="shield" size={22} color={SOS_RED} />
          <Text style={styles.title}>Emergency</Text>
        </View>

        {contacts.length > 0 ? (
          <>
            <Text style={styles.body}>
              Hold for 10 seconds. {names.join(', ')} {contacts.length === 1 ? 'gets' : 'get'} an alert that
              buzzes their phone and shows your live location until you say you’re safe.
            </Text>
            <View style={styles.center}>
              <HoldButton
                holdMs={HOLD_TO_SOS_MS}
                label={sending ? 'Sending' : 'SOS'}
                sublabel="Hold 10 seconds"
                onComplete={send}
                disabled={sending}
                testID="sos-hold"
              />
            </View>
          </>
        ) : (
          <View style={styles.empty}>
            <Text style={styles.body}>
              Pick up to 3 friends as your SOS contacts. Then holding this button for 10 seconds buzzes their phones
              and shows them where you are{pending ? ` — ${pending} request${pending === 1 ? '' : 's'} waiting for an answer.` : '.'}
            </Text>
            <TouchableOpacity style={styles.primary} onPress={manage} accessibilityRole="button">
              <Text style={styles.primaryText}>Choose SOS contacts</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.numbers}>
          {EMERGENCY_NUMBERS.map((n) => (
            <TouchableOpacity
              key={n.number}
              style={styles.call}
              onPress={() => Linking.openURL(`tel:${n.number}`).catch(() => showToast('Unable to start the call', 'error'))}
              accessibilityRole="button"
              accessibilityLabel={`Call ${n.label}, ${n.number}`}
            >
              <Ionicons name="call" size={16} color={SOS_RED} />
              <Text style={styles.callText}>{n.number}</Text>
              <Text style={styles.callHint}>{n.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {contacts.length > 0 ? (
          <TouchableOpacity onPress={manage} style={styles.link} accessibilityRole="button">
            <Text style={styles.linkText}>Manage SOS contacts</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </Modal>
  );
}

// Fixed, high-contrast styling in every theme — this is an emergency control.
const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: { backgroundColor: '#ffffff', paddingHorizontal: 22, paddingBottom: 34, paddingTop: 8 },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#ccc', marginBottom: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  title: { fontSize: 22, fontWeight: '900', color: '#111' },
  body: { fontSize: 15, lineHeight: 21, color: '#333' },
  center: { alignItems: 'center', paddingVertical: 22 },
  empty: { gap: 14, paddingVertical: 10 },
  primary: { backgroundColor: SOS_RED, paddingVertical: 14, alignItems: 'center', borderRadius: 12 },
  primaryText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  numbers: { flexDirection: 'row', gap: 10, marginTop: 6 },
  call: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 12, paddingHorizontal: 12,
    borderWidth: 2, borderColor: SOS_RED, borderRadius: 12,
  },
  callText: { fontSize: 17, fontWeight: '900', color: '#111' },
  callHint: { fontSize: 12, color: '#555', flexShrink: 1 },
  link: { alignItems: 'center', paddingTop: 16 },
  linkText: { color: '#333', fontWeight: '700', textDecorationLine: 'underline' },
});
