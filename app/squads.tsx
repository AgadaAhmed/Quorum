import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import ScreenWrapper from '../components/ScreenWrapper';
import ScreenHeader from '../components/hangouts/ScreenHeader';
import Avatar from '../components/Avatar';
import { useToast } from '../components/Toast';
import { useMyCircle } from '../hooks/useMyCircle';
import { useUsers } from '../hooks/useUsers';
import { SQUAD_EMOJIS, createSquad, planPrefill, subscribeSquads, type Squad } from '../lib/hangouts';
import { squadStatsLabel } from '../lib/afterplanCore';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/ThemeContext';

/** Your squads — the friends you always plan with — and a new one. */
export default function SquadsScreen() {
  const router = useRouter();
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const circle = useMyCircle();
  const [squads, setSquads] = useState<Squad[]>([]);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState(SQUAD_EMOJIS[0]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => (circle.uid ? subscribeSquads(circle.uid, setSquads) : undefined), [circle.uid]);
  const friends = useUsers(circle.friends);
  const friendList = useMemo(
    () => circle.friends.map((id) => ({ id, name: friends[id]?.displayName || friends[id]?.username || 'Friend', user: friends[id] }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    [circle.friends, friends],
  );

  const toggle = (id: string) => setPicked((s) => {
    const next = new Set(s);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const create = async () => {
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      const id = await createSquad(circle.uid, name, emoji, [...picked]);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setCreating(false);
      setName('');
      setPicked(new Set());
      router.push({ pathname: '/squad', params: { id } } as any);
    } catch {
      showToast('Couldn’t make the squad', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenWrapper>
      <ScreenHeader
        title="Squads"
        right={!creating ? (
          <TouchableOpacity onPress={() => setCreating(true)} hitSlop={8} accessibilityRole="button" accessibilityLabel="New squad">
            <Ionicons name="add-circle-outline" size={26} color={Colors.text} />
          </TouchableOpacity>
        ) : null}
      />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {creating && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>New squad</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="Name — “Sunday 5-a-side”"
              placeholderTextColor={Colors.textMuted}
              maxLength={40}
              autoFocus
            />
            <View style={styles.emojis}>
              {SQUAD_EMOJIS.map((e) => (
                <TouchableOpacity
                  key={e}
                  style={[styles.emojiBtn, emoji === e && styles.emojiOn]}
                  onPress={() => setEmoji(e)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: emoji === e }}
                >
                  <Text style={styles.emoji}>{e}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.label}>Who’s in</Text>
            {friendList.length === 0 ? (
              <Text style={styles.hint}>Add friends first — squads are made from your friends.</Text>
            ) : friendList.map((f) => {
              const on = picked.has(f.id);
              return (
                <TouchableOpacity
                  key={f.id}
                  style={styles.pickRow}
                  onPress={() => toggle(f.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                >
                  <Avatar
                    name={f.name}
                    uploadUrl={f.user?.avatarUrl}
                    gifUrl={f.user?.avatarGifUrl}
                    stillUrl={f.user?.avatarStillUrl}
                    animated={false}
                    imageStyle={styles.avatar}
                    fallbackStyle={styles.avatar}
                    initialStyle={styles.avatarInitial}
                  />
                  <Text style={styles.pickName}>{f.name}</Text>
                  <View style={[styles.tick, on && styles.tickOn]}>
                    {on && <Ionicons name="checkmark" size={14} color={Colors.background} />}
                  </View>
                </TouchableOpacity>
              );
            })}
            <View style={styles.actions}>
              <TouchableOpacity onPress={() => setCreating(false)} accessibilityRole="button">
                <Text style={styles.cancel}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primary, (!name.trim() || saving) && styles.dim]}
                onPress={create}
                disabled={!name.trim() || saving}
                accessibilityRole="button"
              >
                <Text style={styles.primaryText}>Make squad{picked.size ? ` (${picked.size + 1})` : ''}</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {squads.length === 0 && !creating ? (
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyTitle}>No squads yet</Text>
            <Text style={styles.hint}>Group the friends you always plan with — 5-a-side, the book club, the braai crew. Invite them in one tap, and set plans that repeat every week.</Text>
            <TouchableOpacity style={styles.primary} onPress={() => setCreating(true)} accessibilityRole="button">
              <Text style={styles.primaryText}>Make a squad</Text>
            </TouchableOpacity>
          </View>
        ) : squads.map((s) => (
          <TouchableOpacity
            key={s.id}
            style={styles.squadRow}
            onPress={() => router.push({ pathname: '/squad', params: { id: s.id } } as any)}
            accessibilityRole="button"
          >
            <Text style={styles.bigEmoji}>{s.emoji || '👥'}</Text>
            <View style={styles.flex1}>
              <Text style={styles.squadName} numberOfLines={1}>{s.name}</Text>
              <Text style={styles.hint}>
                {s.members.length} {s.members.length === 1 ? 'person' : 'people'}
                {squadStatsLabel(s.stats) ? ` · ${squadStatsLabel(s.stats)}` : ''}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.planBtn}
              onPress={() => router.push({
                pathname: '/create-plan',
                params: planPrefill({ invite: s.members.filter((u) => u !== circle.uid), inviteLabel: `${s.name} squad`, squadId: s.id }),
              } as any)}
              accessibilityRole="button"
              accessibilityLabel={`Plan with ${s.name}`}
            >
              <Text style={styles.planText}>Plan</Text>
            </TouchableOpacity>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </ScreenWrapper>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  flex1: { flex: 1 },
  content: { padding: Spacing.container, paddingBottom: Spacing.xxl, gap: Spacing.sm },
  card: {
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.primary,
    backgroundColor: Colors.backgroundAlt,
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  cardTitle: { color: Colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.heavy },
  input: {
    borderWidth: 2,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 10,
    color: Colors.text,
    fontSize: FontSize.md,
    backgroundColor: Colors.background,
  },
  emojis: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  emojiBtn: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center' },
  emojiOn: { borderColor: Colors.primary, backgroundColor: Colors.primaryDim },
  emoji: { fontSize: 20 },
  label: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.heavy, textTransform: 'uppercase', letterSpacing: 1.5, marginTop: 4 },
  hint: { color: Colors.textSecondary, fontSize: FontSize.sm, lineHeight: 19 },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 4 },
  pickName: { flex: 1, color: Colors.text, fontSize: FontSize.md },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: Colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { color: Colors.text, fontWeight: FontWeight.bold },
  tick: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: Colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  tickOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: Spacing.md, marginTop: 4 },
  cancel: { color: Colors.textMuted, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  primary: { paddingHorizontal: 16, paddingVertical: 11, borderRadius: Radius.md, backgroundColor: Colors.primary, alignItems: 'center' },
  primaryText: { color: Colors.background, fontSize: FontSize.sm, fontWeight: FontWeight.heavy },
  dim: { opacity: 0.4 },
  emptyWrap: { gap: Spacing.md, marginTop: Spacing.lg },
  emptyTitle: { color: Colors.text, fontSize: FontSize.xl, fontWeight: FontWeight.black },
  squadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.border,
    backgroundColor: Colors.backgroundAlt,
  },
  bigEmoji: { fontSize: 28 },
  squadName: { color: Colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.bold },
  planBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: Radius.md, backgroundColor: Colors.primary },
  planText: { color: Colors.background, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
});
