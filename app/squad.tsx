import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import ScreenWrapper from '../components/ScreenWrapper';
import ScreenHeader from '../components/hangouts/ScreenHeader';
import Avatar from '../components/Avatar';
import { useToast } from '../components/Toast';
import { useMyCircle } from '../hooks/useMyCircle';
import { useUsers } from '../hooks/useUsers';
import { db } from '../lib/firebase';
import { planDateLabel, planStartMs } from '../lib/mapCore';
import {
  WEEKDAY_SHORT, addRecurring, addSquadMembers, deleteRecurring, deleteSquad, planPrefill, recurringLabel,
  removeSquadMember, setRecurringActive, subscribeRecurring, subscribeSquad, type RecurringPlan, type Squad,
} from '../lib/hangouts';
import { squadStatsLabel } from '../lib/afterplanCore';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/ThemeContext';

type SquadPlan = { id: string; title: string; date: string; startMs: number | null; status: string };
const hm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/**
 * One squad: who's in it, plan with everyone, upcoming squad plans, and the
 * plans that repeat every week (Quorum proposes each one to the squad a few
 * days ahead; people vote like any plan).
 */
export default function SquadScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const circle = useMyCircle();
  const [squad, setSquad] = useState<Squad | null | undefined>(undefined);
  const [weekly, setWeekly] = useState<RecurringPlan[]>([]);
  const [plans, setPlans] = useState<SquadPlan[]>([]);
  const [adding, setAdding] = useState(false);
  const [addingPeople, setAddingPeople] = useState(false);
  // New weekly plan
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [weekday, setWeekday] = useState(new Date().getDay());
  const [time, setTime] = useState(() => { const d = new Date(); d.setHours(19, 0, 0, 0); return d; });
  const [showTime, setShowTime] = useState(false);
  const [quorum, setQuorum] = useState(4);
  const [saving, setSaving] = useState(false);

  useEffect(() => (id ? subscribeSquad(id, setSquad) : undefined), [id]);
  useEffect(() => (id ? subscribeRecurring(id, setWeekly) : undefined), [id]);
  useEffect(() => {
    if (!id || !circle.uid) return;
    return onSnapshot(query(collection(db, 'plans'), where('participants', 'array-contains', circle.uid)), (snap) => {
      const now = Date.now();
      setPlans(snap.docs
        .filter((d) => d.data().squadId === id)
        .map((d) => ({ id: d.id, title: d.data().title || 'Plan', date: planDateLabel(d.data().date, d.data().dateTimestamp), startMs: planStartMs(d.data().dateTimestamp), status: d.data().status || 'pending' }))
        .filter((p) => p.startMs == null || p.startMs > now - 3 * 3600_000)
        .sort((a, b) => (a.startMs ?? Infinity) - (b.startMs ?? Infinity)));
    }, () => setPlans([]));
  }, [id, circle.uid]);

  const members = useUsers(squad?.members ?? []);
  const friends = useUsers(circle.friends);
  const isCreator = !!squad && squad.createdBy === circle.uid;
  const notIn = useMemo(() => circle.friends.filter((f) => !squad?.members.includes(f)), [circle.friends, squad?.members]);
  const nameOf = (uid: string) => (uid === circle.uid ? 'You' : members[uid]?.displayName || friends[uid]?.displayName || 'Member');

  if (squad === undefined) return <ScreenWrapper><ScreenHeader title="Squad" /></ScreenWrapper>;
  if (squad === null) {
    return (
      <ScreenWrapper>
        <ScreenHeader title="Squad" />
        <Text style={[styles.hint, styles.pad]}>This squad is gone, or you’re no longer in it.</Text>
      </ScreenWrapper>
    );
  }

  const planWithSquad = () => router.push({
    pathname: '/create-plan',
    params: planPrefill({ invite: squad.members.filter((u) => u !== circle.uid), inviteLabel: `${squad.name} squad`, squadId: squad.id }),
  } as any);

  const leaveOrDelete = () => {
    if (isCreator) {
      Alert.alert(`Delete ${squad.name}?`, 'The squad and its weekly plans go. Plans already made stay.', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await Promise.all(weekly.map((w) => deleteRecurring(w.id)));
              await deleteSquad(squad.id);
              router.back();
            } catch {
              showToast('Couldn’t delete the squad', 'error');
            }
          },
        },
      ]);
    } else {
      Alert.alert(`Leave ${squad.name}?`, undefined, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Leave',
          style: 'destructive',
          onPress: () => removeSquadMember(squad.id, circle.uid).then(() => router.back(), () => showToast('Couldn’t leave', 'error')),
        },
      ]);
    }
  };

  const saveWeekly = async () => {
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
      await addRecurring(circle.uid, { squadId: squad.id, title, location, requiredVotes: quorum, weekday, time: hm(time) });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showToast('Added. Quorum proposes it to the squad 3 days ahead.');
      setAdding(false);
      setTitle('');
      setLocation('');
    } catch {
      showToast('Couldn’t add that', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenWrapper>
      <ScreenHeader title={`${squad.emoji ? `${squad.emoji} ` : ''}${squad.name}`} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {squadStatsLabel(squad.stats) ? (
          <View style={styles.streak}>
            <Text style={styles.streakText}>{squadStatsLabel(squad.stats)}</Text>
            {(squad.stats?.bestStreak ?? 0) > (squad.stats?.streak ?? 0) ? (
              <Text style={styles.rowSub}>Best run: {squad.stats?.bestStreak} in a row</Text>
            ) : null}
          </View>
        ) : null}
        <TouchableOpacity style={styles.primary} onPress={planWithSquad} accessibilityRole="button">
          <Ionicons name="add" size={18} color={Colors.background} />
          <Text style={styles.primaryText}>Plan with the squad</Text>
        </TouchableOpacity>

        {plans.length > 0 && (
          <>
            <Text style={styles.label}>Coming up</Text>
            <View style={styles.card}>
              {plans.map((p) => (
                <TouchableOpacity
                  key={p.id}
                  style={styles.row}
                  onPress={() => router.push({ pathname: '/plan-detail', params: { id: p.id } })}
                  accessibilityRole="button"
                >
                  <Ionicons name={p.status === 'confirmed' ? 'checkmark-circle' : 'time-outline'} size={18} color={p.status === 'confirmed' ? Colors.success : Colors.textSecondary} />
                  <View style={styles.flex1}>
                    <Text style={styles.rowTitle} numberOfLines={1}>{p.title}</Text>
                    {p.date ? <Text style={styles.rowSub}>{p.date}</Text> : null}
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}

        {/* Every week */}
        <View style={styles.labelRow}>
          <Text style={styles.label}>Every week</Text>
          {!adding && (
            <TouchableOpacity onPress={() => setAdding(true)} accessibilityRole="button">
              <Text style={styles.link}>+ Add</Text>
            </TouchableOpacity>
          )}
        </View>
        <View style={styles.card}>
          {weekly.length === 0 && !adding && (
            <Text style={styles.hint}>Same plan every week? Add it and Quorum proposes it to the squad three days ahead — everyone votes like any plan.</Text>
          )}
          {weekly.map((w) => {
            const canManage = w.createdBy === circle.uid || isCreator;
            return (
              <View key={w.id} style={styles.row}>
                <View style={styles.flex1}>
                  <Text style={styles.rowTitle} numberOfLines={1}>{w.title}</Text>
                  <Text style={styles.rowSub}>{recurringLabel(w)}{w.location ? ` · ${w.location}` : ''}</Text>
                </View>
                {canManage && (
                  <>
                    <Switch
                      value={w.active}
                      onValueChange={(v) => setRecurringActive(w.id, v).catch(() => showToast('Couldn’t update that', 'error'))}
                      accessibilityLabel={w.active ? 'Pause' : 'Resume'}
                    />
                    <TouchableOpacity
                      onPress={() => Alert.alert(`Stop “${w.title}”?`, 'Plans already made stay.', [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Remove', style: 'destructive', onPress: () => deleteRecurring(w.id).catch(() => showToast('Couldn’t remove it', 'error')) },
                      ])}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="Remove weekly plan"
                    >
                      <Ionicons name="trash-outline" size={18} color={Colors.textMuted} />
                    </TouchableOpacity>
                  </>
                )}
              </View>
            );
          })}
          {adding && (
            <View style={styles.form}>
              <TextInput style={styles.input} value={title} onChangeText={setTitle} placeholder="What — “5-a-side”" placeholderTextColor={Colors.textMuted} maxLength={80} />
              <TextInput style={styles.input} value={location} onChangeText={setLocation} placeholder="Where (optional)" placeholderTextColor={Colors.textMuted} maxLength={150} />
              <View style={styles.days}>
                {WEEKDAY_SHORT.map((d, i) => (
                  <TouchableOpacity
                    key={d}
                    style={[styles.day, weekday === i && styles.dayOn]}
                    onPress={() => setWeekday(i)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: weekday === i }}
                  >
                    <Text style={[styles.dayText, weekday === i && styles.dayTextOn]}>{d}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={styles.row}>
                <TouchableOpacity style={styles.timeBtn} onPress={() => setShowTime(true)} accessibilityRole="button" accessibilityLabel={`Time ${hm(time)}`}>
                  <Ionicons name="time-outline" size={16} color={Colors.text} />
                  <Text style={styles.rowTitle}>{hm(time)}</Text>
                </TouchableOpacity>
                <Text style={styles.rowSub}>Quorum</Text>
                <TouchableOpacity style={styles.step} onPress={() => setQuorum((q) => Math.max(2, q - 1))} accessibilityLabel="Fewer votes needed">
                  <Ionicons name="remove" size={16} color={Colors.text} />
                </TouchableOpacity>
                <Text style={styles.rowTitle}>{quorum}</Text>
                <TouchableOpacity style={styles.step} onPress={() => setQuorum((q) => Math.min(50, q + 1))} accessibilityLabel="More votes needed">
                  <Ionicons name="add" size={16} color={Colors.text} />
                </TouchableOpacity>
              </View>
              {showTime && (
                <DateTimePicker
                  value={time}
                  mode="time"
                  is24Hour
                  display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                  onChange={(_, d) => { setShowTime(Platform.OS === 'ios'); if (d) setTime(d); }}
                />
              )}
              <View style={styles.formActions}>
                <TouchableOpacity onPress={() => setAdding(false)} accessibilityRole="button">
                  <Text style={styles.cancel}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.primarySmall, (!title.trim() || saving) && styles.dim]} onPress={saveWeekly} disabled={!title.trim() || saving} accessibilityRole="button">
                  <Text style={styles.primaryText}>Add weekly plan</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>

        {/* Members */}
        <View style={styles.labelRow}>
          <Text style={styles.label}>{squad.members.length} {squad.members.length === 1 ? 'person' : 'people'}</Text>
          {isCreator && notIn.length > 0 && (
            <TouchableOpacity onPress={() => setAddingPeople((v) => !v)} accessibilityRole="button">
              <Text style={styles.link}>{addingPeople ? 'Done' : '+ Add people'}</Text>
            </TouchableOpacity>
          )}
        </View>
        <View style={styles.card}>
          {squad.members.map((uid) => {
            const u = members[uid];
            return (
              <View key={uid} style={styles.row}>
                <Avatar
                  name={nameOf(uid)}
                  uploadUrl={u?.avatarUrl}
                  gifUrl={u?.avatarGifUrl}
                  stillUrl={u?.avatarStillUrl}
                  decorationId={u?.decorationId ?? null}
                  imageStyle={styles.avatar}
                  fallbackStyle={styles.avatar}
                  initialStyle={styles.avatarInitial}
                />
                <Text style={[styles.rowTitle, styles.flex1]} numberOfLines={1}>
                  {nameOf(uid)}{uid === squad.createdBy ? ' · started it' : ''}
                </Text>
                {isCreator && uid !== circle.uid && (
                  <TouchableOpacity
                    onPress={() => removeSquadMember(squad.id, uid).catch(() => showToast('Couldn’t remove them', 'error'))}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${nameOf(uid)}`}
                  >
                    <Ionicons name="close-circle-outline" size={20} color={Colors.textMuted} />
                  </TouchableOpacity>
                )}
              </View>
            );
          })}
          {addingPeople && notIn.map((uid) => (
            <TouchableOpacity
              key={uid}
              style={styles.row}
              onPress={() => addSquadMembers(squad.id, [uid]).catch(() => showToast('Couldn’t add them', 'error'))}
              accessibilityRole="button"
            >
              <Ionicons name="person-add-outline" size={18} color={Colors.primary} />
              <Text style={[styles.rowTitle, styles.flex1]}>{friends[uid]?.displayName || 'Friend'}</Text>
              <Text style={styles.link}>Add</Text>
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity onPress={leaveOrDelete} style={styles.danger} accessibilityRole="button">
          <Text style={styles.dangerText}>{isCreator ? 'Delete squad' : 'Leave squad'}</Text>
        </TouchableOpacity>
      </ScrollView>
    </ScreenWrapper>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  flex1: { flex: 1 },
  pad: { padding: Spacing.container },
  content: { padding: Spacing.container, paddingBottom: Spacing.xxl },
  streak: { marginBottom: Spacing.md, gap: 2 },
  streakText: { color: Colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.heavy },
  primary: {
    minHeight: 50,
    borderRadius: Radius.md,
    backgroundColor: Colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primarySmall: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: Radius.md, backgroundColor: Colors.primary },
  primaryText: { color: Colors.background, fontSize: FontSize.sm, fontWeight: FontWeight.heavy },
  dim: { opacity: 0.4 },
  label: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.heavy, textTransform: 'uppercase', letterSpacing: 1.5, marginTop: Spacing.lg, marginBottom: Spacing.sm },
  labelRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  link: { color: Colors.primary, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  hint: { color: Colors.textSecondary, fontSize: FontSize.sm, lineHeight: 19 },
  card: { padding: Spacing.md, borderRadius: Radius.md, borderWidth: 2, borderColor: Colors.border, backgroundColor: Colors.backgroundAlt, gap: Spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  rowTitle: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  rowSub: { color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: 1 },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: Colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { color: Colors.text, fontWeight: FontWeight.bold },
  form: { gap: Spacing.sm, marginTop: 4 },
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
  days: { flexDirection: 'row', gap: 4 },
  day: { flex: 1, paddingVertical: 8, borderRadius: Radius.md, borderWidth: 2, borderColor: Colors.border, alignItems: 'center' },
  dayOn: { borderColor: Colors.primary, backgroundColor: Colors.primaryDim },
  dayText: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: FontWeight.bold },
  dayTextOn: { color: Colors.primary },
  timeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    marginRight: 'auto',
  },
  step: { width: 30, height: 30, borderRadius: Radius.md, borderWidth: 2, borderColor: Colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  formActions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: Spacing.md },
  cancel: { color: Colors.textMuted, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  danger: { marginTop: Spacing.xl, alignSelf: 'center', padding: Spacing.sm },
  dangerText: { color: Colors.error, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
});
