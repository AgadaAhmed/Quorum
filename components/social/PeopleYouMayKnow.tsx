import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Avatar from '../Avatar';
import { useToast } from '../Toast';
import { sendFriendRequest } from '../../lib/friendActions';
import { dismissSuggestion, fetchSuggestions, type Suggestion } from '../../lib/suggestions';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';
import type { DecorationId } from '../../lib/profileCustomization';

/** People you've been at plans with, or share friends with. Hidden when there's nobody. */
export default function PeopleYouMayKnow({ uid }: { uid: string }) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const { showToast } = useToast();
  const [rows, setRows] = useState<Suggestion[]>([]);
  const [asked, setAsked] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!uid) return;
    let live = true;
    fetchSuggestions().then((s) => { if (live) setRows(s); }).catch(() => {});
    return () => { live = false; };
  }, [uid]);

  const add = useCallback(async (s: Suggestion) => {
    setAsked((a) => new Set(a).add(s.uid));
    try {
      await sendFriendRequest(uid, s.uid);
      showToast(`Request sent to ${s.displayName.split(' ')[0] || 'them'}`);
    } catch {
      setAsked((a) => { const n = new Set(a); n.delete(s.uid); return n; });
      showToast('Couldn’t send the request', 'error');
    }
  }, [uid, showToast]);

  const dismiss = useCallback((s: Suggestion) => {
    setRows((r) => r.filter((x) => x.uid !== s.uid));
    dismissSuggestion(uid, s.uid).catch(() => {});
  }, [uid]);

  if (!rows.length) return null;
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>PEOPLE YOU MAY KNOW</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {rows.map((s) => {
          const sent = asked.has(s.uid);
          return (
            <View key={s.uid} style={styles.card}>
              <TouchableOpacity
                style={styles.close}
                onPress={() => dismiss(s)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={`Don't suggest ${s.displayName || 'them'}`}
              >
                <Ionicons name="close" size={16} color={Colors.textMuted} />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.who}
                onPress={() => router.push({ pathname: '/user-profile', params: { userId: s.uid } } as any)}
                accessibilityRole="button"
                accessibilityLabel={`${s.displayName}, ${s.reason}`}
              >
                <Avatar
                  name={s.displayName}
                  uploadUrl={s.avatarUrl ?? undefined}
                  gifUrl={s.avatarGifUrl ?? undefined}
                  stillUrl={s.avatarStillUrl ?? undefined}
                  decorationId={(s.decorationId as DecorationId | null) ?? null}
                  imageStyle={styles.avatar}
                  fallbackStyle={styles.avatar}
                  initialStyle={styles.initial}
                />
                <Text style={styles.name} numberOfLines={1}>{s.displayName || 'Someone'}</Text>
                <Text style={styles.reason} numberOfLines={2}>{s.reason}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.add, sent && styles.addSent]}
                onPress={() => add(s)}
                disabled={sent}
                accessibilityRole="button"
                accessibilityState={{ disabled: sent }}
              >
                <Text style={[styles.addText, sent && styles.addTextSent]}>{sent ? 'Requested' : 'Add'}</Text>
              </TouchableOpacity>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  wrap: { marginTop: Spacing.md, marginBottom: Spacing.sm },
  label: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.heavy, letterSpacing: 1.5, marginBottom: Spacing.sm },
  row: { gap: Spacing.sm, paddingRight: Spacing.sm },
  card: {
    width: 148,
    padding: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.border,
    backgroundColor: Colors.backgroundAlt,
    alignItems: 'center',
    gap: 8,
  },
  close: { position: 'absolute', top: 6, right: 6, zIndex: 1 },
  who: { alignItems: 'center', gap: 4, alignSelf: 'stretch' },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: Colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  initial: { color: Colors.text, fontWeight: FontWeight.bold, fontSize: FontSize.lg },
  name: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.bold, maxWidth: '100%' },
  reason: { color: Colors.textSecondary, fontSize: FontSize.xs, textAlign: 'center', minHeight: 30 },
  add: { alignSelf: 'stretch', paddingVertical: 8, borderRadius: Radius.md, backgroundColor: Colors.primary, alignItems: 'center' },
  addSent: { backgroundColor: 'transparent', borderWidth: 2, borderColor: Colors.borderStrong },
  addText: { color: Colors.background, fontSize: FontSize.sm, fontWeight: FontWeight.heavy },
  addTextSent: { color: Colors.textMuted },
});
