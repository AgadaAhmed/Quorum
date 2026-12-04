import React, { useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import {
  acceptedContacts, answerSosRequest, askSosContact, canAddContact, MAX_SOS_CONTACTS, removeSosLink,
} from '../lib/sos';
import { useSosLinks } from '../hooks/useSosLinks';
import { useUsers } from '../hooks/useUsers';
import ScreenWrapper from '../components/ScreenWrapper';
import Avatar from '../components/Avatar';
import SosSheet from '../components/sos/SosSheet';
import { SOS_RED } from '../components/sos/HoldButton';
import { useToast } from '../components/Toast';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/ThemeContext';

/**
 * SOS contacts: up to three friends who get an alert (a long buzz and your live
 * location on a map) when you hold the SOS button for 10 seconds. They have to
 * accept. Also where you answer other people's requests.
 */
export default function SosContactsScreen() {
  const router = useRouter();
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const uid = auth.currentUser?.uid ?? '';
  const { mine, forMe } = useSosLinks(uid);
  const [friends, setFriends] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [sheet, setSheet] = useState(false);

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(doc(db, 'users', uid), (s) => setFriends((s.data()?.friends as string[]) ?? []), () => {});
  }, [uid]);

  const live = mine.filter((l) => l.status !== 'declined');
  const linked = new Set(live.map((l) => l.contactId));
  const candidates = friends.filter((f) => !linked.has(f));
  const people = useUsers(useMemo(() => [uid, ...friends, ...mine.map((l) => l.contactId), ...forMe.map((l) => l.ownerId)], [uid, friends, mine, forMe]));
  const myName = people[uid]?.displayName || people[uid]?.username || 'A friend';
  const accepted = acceptedContacts(mine, uid);
  const canAdd = canAddContact(mine, uid);

  const ask = async (contactId: string) => {
    const name = people[contactId]?.displayName || 'your friend';
    try {
      await askSosContact({ uid, name: myName }, { uid: contactId, name });
      setPicking(false);
      showToast(`Asked ${name.split(' ')[0]}`);
    } catch {
      showToast('Couldn’t send the request', 'error');
    }
  };

  const confirmRemove = (linkId: string, who: string, mineSide: boolean) => {
    Alert.alert(
      mineSide ? `Remove ${who}?` : `Stop being ${who}'s SOS contact?`,
      mineSide ? 'They won’t be alerted if you send an SOS.' : 'You won’t be alerted if they send an SOS.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => removeSosLink(linkId).catch(() => showToast('Couldn’t remove', 'error')) },
      ],
    );
  };

  const incoming = forMe.filter((l) => l.status === 'pending');
  const iAmContactFor = forMe.filter((l) => l.status === 'accepted');

  return (
    <ScreenWrapper>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>SOS contacts</Text>
        <View style={styles.spacer} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.lead}>
          Pick up to {MAX_SOS_CONTACTS} friends. If you hold the SOS button for 10 seconds, their phones buzz and they
          see your live location on a map until you say you’re safe. They have to accept first.
        </Text>

        <TouchableOpacity
          style={[styles.sosBtn, accepted.length === 0 && styles.dim]}
          onPress={() => setSheet(true)}
          accessibilityRole="button"
          accessibilityLabel="Open the SOS button"
        >
          <Ionicons name="shield" size={20} color="#fff" />
          <Text style={styles.sosBtnText}>{accepted.length ? 'SOS button' : 'SOS button — add a contact first'}</Text>
        </TouchableOpacity>

        <Text style={styles.section}>Your SOS contacts · {live.length}/{MAX_SOS_CONTACTS}</Text>
        {live.length === 0 ? <Text style={styles.muted}>No one yet.</Text> : null}
        {live.map((l) => {
          const u = people[l.contactId];
          const who = u?.displayName || l.contactName || 'Friend';
          return (
            <View key={l.id} style={styles.row}>
              <Person u={u} styles={styles} />
              <View style={styles.rowText}>
                <Text style={styles.name} numberOfLines={1}>{who}</Text>
                <Text style={[styles.status, l.status === 'accepted' && styles.statusOn]}>
                  {l.status === 'accepted' ? 'Will be alerted' : 'Waiting for them to accept'}
                </Text>
              </View>
              <TouchableOpacity onPress={() => confirmRemove(l.id, who, true)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${who}`}>
                <Ionicons name="close-circle-outline" size={22} color={Colors.textMuted} />
              </TouchableOpacity>
            </View>
          );
        })}

        {canAdd ? (
          picking ? (
            <View style={styles.picker}>
              <Text style={styles.pickerTitle}>Choose a friend</Text>
              {candidates.length === 0 ? (
                <Text style={styles.muted}>{friends.length ? 'All your friends are already asked.' : 'Add friends first — SOS contacts come from your friends.'}</Text>
              ) : candidates.map((f) => {
                const u = people[f];
                return (
                  <TouchableOpacity key={f} style={styles.row} onPress={() => ask(f)} accessibilityRole="button">
                    <Person u={u} styles={styles} />
                    <Text style={[styles.name, styles.rowText]} numberOfLines={1}>{u?.displayName || 'Friend'}</Text>
                    <Text style={styles.askText}>Ask</Text>
                  </TouchableOpacity>
                );
              })}
              <TouchableOpacity onPress={() => setPicking(false)} style={styles.cancel}><Text style={styles.muted}>Cancel</Text></TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity style={styles.add} onPress={() => setPicking(true)} accessibilityRole="button">
              <Ionicons name="person-add-outline" size={18} color={Colors.text} />
              <Text style={styles.addText}>Add an SOS contact</Text>
            </TouchableOpacity>
          )
        ) : null}

        {incoming.length ? <Text style={styles.section}>Asking you</Text> : null}
        {incoming.map((l) => {
          const u = people[l.ownerId];
          const who = u?.displayName || l.ownerName || 'A friend';
          return (
            <View key={l.id} style={styles.requestCard}>
              <View style={styles.rowInline}>
                <Person u={u} styles={styles} />
                <Text style={[styles.name, styles.rowText]} numberOfLines={2}>{who} wants you as an SOS contact</Text>
              </View>
              <Text style={styles.muted}>If they’re ever in trouble, your phone will buzz and you’ll see where they are.</Text>
              <View style={styles.rowInline}>
                <TouchableOpacity style={styles.accept} onPress={() => answerSosRequest(l.id, true).catch(() => showToast('Couldn’t answer', 'error'))}>
                  <Text style={styles.acceptText}>Accept</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.decline} onPress={() => answerSosRequest(l.id, false).catch(() => showToast('Couldn’t answer', 'error'))}>
                  <Text style={styles.declineText}>Decline</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })}

        {iAmContactFor.length ? <Text style={styles.section}>You’re an SOS contact for</Text> : null}
        {iAmContactFor.map((l) => {
          const u = people[l.ownerId];
          const who = u?.displayName || l.ownerName || 'A friend';
          return (
            <View key={l.id} style={styles.row}>
              <Person u={u} styles={styles} />
              <Text style={[styles.name, styles.rowText]} numberOfLines={1}>{who}</Text>
              <TouchableOpacity onPress={() => confirmRemove(l.id, who, false)} accessibilityRole="button">
                <Text style={styles.muted}>Stop</Text>
              </TouchableOpacity>
            </View>
          );
        })}
      </ScrollView>
      <SosSheet visible={sheet} onClose={() => setSheet(false)} />
    </ScreenWrapper>
  );
}

function Person({ u, styles }: { u?: { displayName?: string; avatarUrl?: string; avatarGifUrl?: string; avatarStillUrl?: string; decorationId?: string | null }; styles: ReturnType<typeof makeStyles> }) {
  return (
    <View style={styles.avatar}>
      <Avatar name={u?.displayName} uploadUrl={u?.avatarUrl} gifUrl={u?.avatarGifUrl} stillUrl={u?.avatarStillUrl}
        decorationId={u?.decorationId ?? null} imageStyle={styles.avatarImg} fallbackStyle={styles.avatarFallback} initialStyle={styles.avatarInitial} />
    </View>
  );
}

const AV = 40;
const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm },
  title: { fontSize: FontSize.lg, fontWeight: FontWeight.heavy, color: Colors.text },
  spacer: { width: 26 },
  content: { padding: Spacing.md, gap: Spacing.sm, paddingBottom: Spacing.xxl },
  lead: { fontSize: FontSize.md, color: Colors.textSecondary, lineHeight: 22 },
  sosBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: SOS_RED, paddingVertical: 14, borderRadius: Radius.md, marginVertical: Spacing.xs,
  },
  sosBtnText: { color: '#fff', fontSize: FontSize.md, fontWeight: FontWeight.heavy },
  dim: { opacity: 0.55 },
  section: {
    marginTop: Spacing.md, fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.textSecondary,
    textTransform: 'uppercase', letterSpacing: 0.8,
  },
  muted: { color: Colors.textMuted, fontSize: FontSize.sm },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, padding: Spacing.sm,
    backgroundColor: Colors.surfaceRaised, borderRadius: Radius.md, borderWidth: 2, borderColor: Colors.border,
  },
  rowInline: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  rowText: { flex: 1 },
  name: { fontSize: FontSize.md, fontWeight: FontWeight.semibold, color: Colors.text },
  status: { fontSize: FontSize.xs, color: Colors.textMuted },
  statusOn: { color: Colors.text, fontWeight: FontWeight.bold },
  avatar: { width: AV, height: AV },
  avatarImg: { width: AV, height: AV, borderRadius: AV / 2 },
  avatarFallback: { width: AV, height: AV, borderRadius: AV / 2, backgroundColor: Colors.surfaceOverlay, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.text },
  add: {
    flexDirection: 'row', alignItems: 'center', gap: 8, padding: Spacing.sm + 2,
    borderRadius: Radius.md, borderWidth: 2, borderColor: Colors.border, borderStyle: 'dashed',
  },
  addText: { fontSize: FontSize.md, fontWeight: FontWeight.semibold, color: Colors.text },
  picker: { gap: Spacing.xs, padding: Spacing.sm, borderRadius: Radius.md, borderWidth: 2, borderColor: Colors.border },
  pickerTitle: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.text, marginBottom: 2 },
  askText: { fontSize: FontSize.sm, fontWeight: FontWeight.heavy, color: Colors.primary },
  cancel: { alignItems: 'center', paddingVertical: 6 },
  requestCard: { gap: Spacing.xs, padding: Spacing.sm, borderRadius: Radius.md, borderWidth: 2, borderColor: SOS_RED },
  accept: { flex: 1, backgroundColor: Colors.primary, paddingVertical: 10, borderRadius: Radius.md, alignItems: 'center' },
  acceptText: { color: Colors.background, fontWeight: FontWeight.heavy, fontSize: FontSize.md },
  decline: { flex: 1, borderWidth: 2, borderColor: Colors.border, paddingVertical: 10, borderRadius: Radius.md, alignItems: 'center' },
  declineText: { color: Colors.text, fontWeight: FontWeight.bold, fontSize: FontSize.md },
});
