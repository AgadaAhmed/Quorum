import React, { useEffect, useState } from 'react';
import { Alert, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as WebBrowser from 'expo-web-browser';
import { useToast } from '../Toast';
import { addTicket, removeTicket, subscribeTickets, ticketUrl } from '../../lib/tickets';
import { TICKET_MAX_BYTES, isPdf, splitTickets, ticketType, type Ticket } from '../../lib/ticketsCore';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

/**
 * Tickets on the plan: add a PDF or photo of a ticket for anyone in it; each
 * person sees only their own (and what they added). An hour before, ticket
 * holders get a nudge with it.
 */
export default function TicketsCard({ planId, uid, participants, nameOf }: {
  planId: string;
  uid: string;
  participants: string[];
  nameOf: (uid: string) => string;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [picked, setPicked] = useState<{ uri: string; name: string; type: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => subscribeTickets(planId, uid, setTickets), [planId, uid]);
  const { mine, sent } = splitTickets(tickets, uid);

  const pick = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true, multiple: false });
    if (res.canceled || !res.assets?.[0]) return;
    const a = res.assets[0];
    const type = ticketType(a.mimeType, a.name);
    if (!type) return showToast('Tickets need to be a PDF or a photo', 'info');
    if ((a.size ?? 0) > TICKET_MAX_BYTES) return showToast('That file is over 10 MB', 'info');
    setPicked({ uri: a.uri, name: a.name, type });
  };
  const sendTo = async (forUid: string) => {
    if (!picked) return;
    const file = picked;
    setPicked(null);
    setBusy(true);
    try {
      await addTicket(planId, uid, forUid, { uri: file.uri, name: file.name }, file.type);
      showToast(forUid === uid ? 'Ticket saved' : `Ticket added for ${nameOf(forUid)}`);
    } catch {
      showToast('Couldn’t add the ticket. Try again.', 'error');
    } finally {
      setBusy(false);
    }
  };
  const open = async (t: Ticket) => {
    try {
      const url = await ticketUrl(t);
      if (isPdf(t.contentType)) await Linking.openURL(url);
      else await WebBrowser.openBrowserAsync(url);
    } catch {
      showToast('Couldn’t open the ticket', 'error');
    }
  };
  const remove = (t: Ticket) =>
    Alert.alert('Remove this ticket?', t.name, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => removeTicket(planId, t).catch(() => showToast('Couldn’t remove it', 'error')) },
    ]);

  return (
    <View>
      <View style={styles.header}>
        <Ionicons name="ticket-outline" size={18} color={Colors.text} />
        <Text style={styles.title}>Tickets</Text>
      </View>
      {mine.map((t) => (
        <View key={t.id} style={styles.row}>
          <Ionicons name={isPdf(t.contentType) ? 'document-outline' : 'image-outline'} size={20} color={Colors.text} />
          <View style={styles.flex}>
            <Text style={styles.name} numberOfLines={1}>{t.name}</Text>
            <Text style={styles.sub}>{t.uploadedBy === uid ? 'Yours' : `Yours, from ${nameOf(t.uploadedBy)}`}</Text>
          </View>
          <TouchableOpacity style={styles.open} onPress={() => open(t)} accessibilityRole="button" accessibilityLabel={`Open ${t.name}`}>
            <Text style={styles.openText}>Open</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => remove(t)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Remove ${t.name}`}>
            <Ionicons name="trash-outline" size={18} color={Colors.textMuted} />
          </TouchableOpacity>
        </View>
      ))}
      {sent.map((t) => (
        <View key={t.id} style={styles.row}>
          <Ionicons name="paper-plane-outline" size={20} color={Colors.textMuted} />
          <View style={styles.flex}>
            <Text style={styles.name} numberOfLines={1}>{t.name}</Text>
            <Text style={styles.sub}>For {nameOf(t.forUid)}</Text>
          </View>
          <TouchableOpacity onPress={() => remove(t)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Remove ${t.name} for ${nameOf(t.forUid)}`}>
            <Ionicons name="trash-outline" size={18} color={Colors.textMuted} />
          </TouchableOpacity>
        </View>
      ))}
      {!mine.length && !sent.length ? (
        <Text style={styles.empty}>Bought tickets for this? Add them here: everyone sees only their own.</Text>
      ) : null}
      <TouchableOpacity style={[styles.add, busy && styles.dim]} onPress={pick} disabled={busy} accessibilityRole="button" accessibilityLabel="Add a ticket">
        <Ionicons name="add" size={18} color={Colors.text} />
        <Text style={styles.addText}>{busy ? 'Adding…' : 'Add a ticket'}</Text>
      </TouchableOpacity>

      <Modal visible={!!picked} transparent animationType="slide" onRequestClose={() => setPicked(null)}>
        <Pressable style={styles.backdrop} onPress={() => setPicked(null)} accessibilityLabel="Cancel" />
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Who’s this ticket for?</Text>
          <Text style={styles.sheetSub} numberOfLines={1}>{picked?.name}</Text>
          <ScrollView style={styles.sheetList}>
            {[uid, ...participants.filter((p) => p !== uid)].map((p) => (
              <TouchableOpacity key={p} style={styles.person} onPress={() => sendTo(p)} accessibilityRole="button" accessibilityLabel={p === uid ? 'For me' : `For ${nameOf(p)}`}>
                <Text style={styles.personText}>{p === uid ? 'Me' : nameOf(p)}</Text>
                <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: Spacing.sm },
  title: { color: Colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.heavy },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  name: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.semibold },
  sub: { color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: 2 },
  open: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.md, backgroundColor: Colors.primary },
  openText: { color: Colors.background, fontSize: FontSize.xs, fontWeight: FontWeight.heavy },
  empty: { color: Colors.textSecondary, fontSize: FontSize.sm, marginBottom: Spacing.sm },
  add: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: Spacing.sm, paddingVertical: 10,
    borderWidth: 2, borderColor: Colors.borderStrong, borderRadius: Radius.md,
  },
  addText: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.heavy },
  dim: { opacity: 0.5 },
  backdrop: { flex: 1, backgroundColor: Colors.overlay },
  sheet: { maxHeight: '60%', backgroundColor: Colors.background, padding: Spacing.lg, borderTopWidth: 2, borderColor: Colors.border },
  sheetTitle: { color: Colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.heavy },
  sheetSub: { color: Colors.textSecondary, fontSize: FontSize.sm, marginTop: 2, marginBottom: Spacing.sm },
  sheetList: { flexGrow: 0 },
  person: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, borderTopWidth: 1, borderTopColor: Colors.border },
  personText: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.semibold },
});
