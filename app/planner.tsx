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
import {
  MAX_NOTE, clearFreeNow, freeLabel, ideaProgress, liveFree, planPrefill, setFreeNow, setKeen, sortIdeas,
  subscribeFriendsFree, subscribeIdeas, subscribeMyFree, subscribeSquads, suggestedStart,
  type FreeStatus, type FreeWindow, type Idea, type Squad,
} from '../lib/hangouts';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/ThemeContext';

/**
 * "What's the plan?" — between plans: say you're free, see who else is, pick
 * an idea friends are keen on, or plan with a squad. Every Plan button opens
 * create-plan already filled in.
 */
export default function PlannerScreen() {
  const router = useRouter();
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const circle = useMyCircle();
  const [mine, setMine] = useState<FreeStatus | null>(null);
  const [free, setFree] = useState<FreeStatus[]>([]);
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [squads, setSquads] = useState<Squad[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => (circle.uid ? subscribeMyFree(circle.uid, setMine) : undefined), [circle.uid]);
  useEffect(() => (circle.uid ? subscribeFriendsFree(circle.uid, setFree) : undefined), [circle.uid]);
  useEffect(() => (circle.uid ? subscribeIdeas(circle.uid, setIdeas) : undefined), [circle.uid]);
  useEffect(() => (circle.uid ? subscribeSquads(circle.uid, setSquads) : undefined), [circle.uid]);
  useEffect(() => { setNote(mine?.note ?? ''); }, [mine?.note]);

  const live = useMemo(() => liveFree(free), [free]);
  const topIdeas = useMemo(() => sortIdeas(ideas).filter((i) => i.status === 'open').slice(0, 3), [ideas]);
  const people = useUsers([...live.map((f) => f.uid), ...topIdeas.flatMap((i) => i.keen)]);
  const myLive = mine && mine.untilMs > Date.now() ? mine : null;
  const nameOf = (id: string) => people[id]?.displayName || 'A friend';

  const plan = (p: Parameters<typeof planPrefill>[0]) =>
    router.push({ pathname: '/create-plan', params: planPrefill(p) } as any);

  const setStatus = async (kind: FreeWindow | null) => {
    if (!circle.uid) return;
    setBusy(true);
    Haptics.selectionAsync().catch(() => {});
    try {
      if (kind) await setFreeNow(circle.uid, kind, note, circle.audience);
      else await clearFreeNow(circle.uid);
    } catch {
      showToast('Couldn’t update that', 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveNote = async () => {
    if (!myLive || note.trim() === myLive.note) return;
    try {
      await setFreeNow(circle.uid, myLive.window, note, circle.audience);
      showToast('Note saved');
    } catch {
      showToast('Couldn’t save the note', 'error');
    }
  };

  const toggleKeen = async (idea: Idea) => {
    const on = !idea.keen.includes(circle.uid);
    Haptics.selectionAsync().catch(() => {});
    try {
      await setKeen(idea.id, circle.uid, on);
    } catch {
      showToast('Couldn’t save that', 'error');
    }
  };

  return (
    <ScreenWrapper>
      <ScreenHeader title="What’s the plan?" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* You */}
        <Text style={styles.sectionLabel}>You</Text>
        <View style={styles.card}>
          <View style={styles.chips}>
            {([['tonight', 'Free tonight'], ['weekend', 'This weekend'], [null, 'Not free']] as const).map(([kind, label]) => {
              const on = kind ? myLive?.window === kind : !myLive;
              return (
                <TouchableOpacity
                  key={label}
                  style={[styles.chip, on && styles.chipOn]}
                  onPress={() => setStatus(kind)}
                  disabled={busy || on}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {myLive ? (
            <>
              <TextInput
                style={styles.input}
                value={note}
                onChangeText={setNote}
                onSubmitEditing={saveNote}
                onBlur={saveNote}
                placeholder="Add a note — “down for food”"
                placeholderTextColor={Colors.textMuted}
                maxLength={MAX_NOTE}
                returnKeyType="done"
              />
              <Text style={styles.hint}>Your friends can see this until {myLive.window === 'tonight' ? 'midnight' : 'Sunday night'}.</Text>
            </>
          ) : (
            <Text style={styles.hint}>Say you’re free and friends who are too hear about it.</Text>
          )}
        </View>

        {/* Friends who are free */}
        <View style={styles.sectionRow}>
          <Text style={styles.sectionLabel}>Free now</Text>
          {live.length > 1 && (
            <TouchableOpacity
              onPress={() => plan({
                invite: live.map((f) => f.uid),
                inviteLabel: 'Friends who are free',
                when: suggestedStart(live.some((f) => f.window === 'tonight') ? 'tonight' : 'weekend'),
              })}
              accessibilityRole="button"
            >
              <Text style={styles.link}>Plan with all {live.length}</Text>
            </TouchableOpacity>
          )}
        </View>
        <View style={styles.card}>
          {live.length === 0 ? (
            <Text style={styles.empty}>Nobody’s said they’re free yet. Say you are and we’ll tell you when a friend is too.</Text>
          ) : live.map((f) => {
            const u = people[f.uid];
            return (
              <View key={f.uid} style={styles.row}>
                <Avatar
                  name={u?.displayName || '?'}
                  uploadUrl={u?.avatarUrl}
                  gifUrl={u?.avatarGifUrl}
                  stillUrl={u?.avatarStillUrl}
                  decorationId={u?.decorationId ?? null}
                  imageStyle={styles.avatar}
                  fallbackStyle={styles.avatar}
                  initialStyle={styles.avatarInitial}
                />
                <View style={styles.flex1}>
                  <Text style={styles.rowTitle} numberOfLines={1}>{nameOf(f.uid)}</Text>
                  <Text style={styles.rowSub} numberOfLines={1}>{freeLabel(f)}</Text>
                </View>
                <TouchableOpacity
                  style={styles.planBtn}
                  onPress={() => plan({ invite: [f.uid], when: suggestedStart(f.window) })}
                  accessibilityRole="button"
                  accessibilityLabel={`Plan with ${nameOf(f.uid)}`}
                >
                  <Text style={styles.planText}>Plan</Text>
                </TouchableOpacity>
              </View>
            );
          })}
        </View>

        {/* Ideas */}
        <View style={styles.sectionRow}>
          <Text style={styles.sectionLabel}>We should…</Text>
          <TouchableOpacity onPress={() => router.push('/ideas' as any)} accessibilityRole="button">
            <Text style={styles.link}>All ideas</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.card}>
          {topIdeas.length === 0 ? (
            <TouchableOpacity onPress={() => router.push('/ideas' as any)} accessibilityRole="button">
              <Text style={styles.empty}>No ideas yet. Post a “we should…” for your friends to back.</Text>
            </TouchableOpacity>
          ) : topIdeas.map((idea) => {
            const p = ideaProgress(idea);
            const keen = idea.keen.includes(circle.uid);
            return (
              <View key={idea.id} style={styles.row}>
                <View style={styles.flex1}>
                  <Text style={styles.rowTitle} numberOfLines={2}>{idea.text}</Text>
                  <Text style={styles.rowSub}>{p.keen} would go{p.ready ? '' : ` · ${p.need - p.keen} more to make it a plan`}</Text>
                </View>
                <TouchableOpacity
                  style={[styles.keenBtn, keen && styles.keenOn]}
                  onPress={() => toggleKeen(idea)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: keen }}
                  accessibilityLabel={keen ? 'You’d go. Tap to take it back' : 'I’d go'}
                >
                  <Ionicons name={keen ? 'hand-right' : 'hand-right-outline'} size={16} color={keen ? Colors.background : Colors.text} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.planBtn}
                  onPress={() => plan({
                    title: idea.text,
                    invite: idea.keen.filter((u) => u !== circle.uid),
                    inviteLabel: 'People keen on the idea',
                    fromIdeaId: idea.id,
                  })}
                  accessibilityRole="button"
                  accessibilityLabel={`Make “${idea.text}” a plan`}
                >
                  <Text style={styles.planText}>Plan</Text>
                </TouchableOpacity>
              </View>
            );
          })}
        </View>

        {/* Squads */}
        <View style={styles.sectionRow}>
          <Text style={styles.sectionLabel}>Squads</Text>
          <TouchableOpacity onPress={() => router.push('/squads' as any)} accessibilityRole="button">
            <Text style={styles.link}>{squads.length ? 'All squads' : 'New squad'}</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.card}>
          {squads.length === 0 ? (
            <TouchableOpacity onPress={() => router.push('/squads' as any)} accessibilityRole="button">
              <Text style={styles.empty}>Group the friends you always plan with — 5-a-side, the book club — and invite them in one tap.</Text>
            </TouchableOpacity>
          ) : squads.map((s) => (
            <View key={s.id} style={styles.row}>
              <TouchableOpacity
                style={[styles.flex1, styles.rowInner]}
                onPress={() => router.push({ pathname: '/squad', params: { id: s.id } } as any)}
                accessibilityRole="button"
              >
                <Text style={styles.emoji}>{s.emoji || '👥'}</Text>
                <View style={styles.flex1}>
                  <Text style={styles.rowTitle} numberOfLines={1}>{s.name}</Text>
                  <Text style={styles.rowSub}>{s.members.length} {s.members.length === 1 ? 'person' : 'people'}</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.planBtn}
                onPress={() => plan({ invite: s.members.filter((u) => u !== circle.uid), inviteLabel: `${s.name} squad`, squadId: s.id })}
                accessibilityRole="button"
                accessibilityLabel={`Plan with ${s.name}`}
              >
                <Text style={styles.planText}>Plan</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>

        <TouchableOpacity
          style={styles.start}
          onPress={() => plan(live.length
            ? { invite: live.map((f) => f.uid), inviteLabel: 'Friends who are free', when: suggestedStart(myLive?.window ?? 'tonight') }
            : { when: myLive ? suggestedStart(myLive.window) : null })}
          accessibilityRole="button"
        >
          <Ionicons name="add" size={20} color={Colors.background} />
          <Text style={styles.startText}>Start something</Text>
        </TouchableOpacity>
      </ScrollView>
    </ScreenWrapper>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  content: { padding: Spacing.container, paddingBottom: Spacing.xxl },
  flex1: { flex: 1 },
  sectionLabel: {
    color: Colors.textMuted,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.heavy,
    textTransform: 'uppercase',
    letterSpacing: 1.5,
    marginTop: Spacing.lg,
    marginBottom: Spacing.sm,
  },
  sectionRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  link: { color: Colors.primary, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  card: {
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.border,
    backgroundColor: Colors.backgroundAlt,
    gap: Spacing.sm,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.full,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.surfaceRaised,
  },
  chipOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  chipTextOn: { color: Colors.background },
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
  hint: { color: Colors.textMuted, fontSize: FontSize.xs },
  empty: { color: Colors.textSecondary, fontSize: FontSize.sm, lineHeight: 19 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  rowInner: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  rowTitle: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  rowSub: { color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: 1 },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { color: Colors.text, fontWeight: FontWeight.bold },
  emoji: { fontSize: 24, width: 36, textAlign: 'center' },
  planBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.md,
    backgroundColor: Colors.primary,
  },
  planText: { color: Colors.background, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  keenBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keenOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  start: {
    marginTop: Spacing.xl,
    minHeight: 52,
    borderRadius: Radius.md,
    backgroundColor: Colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  startText: { color: Colors.background, fontSize: FontSize.md, fontWeight: FontWeight.heavy },
});
