import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useToast } from '../Toast';
import {
  askHappenedVisible, attendees, doItAgain, setHappened, subscribeSquadStats,
  type AgainPlan, type SquadStats,
} from '../../lib/afterplan';
import { planPrefill } from '../../lib/hangoutsCore';
import type { PlanMember } from '../../lib/coordinationCore';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

/**
 * After the plan: "Did it happen?" for people who haven't answered, then the
 * recap once it did — who was there, the squad's streak, add photos.
 */
export default function DidItHappenCard({
  plan,
  uid,
  members,
  onAddPhotos,
}: {
  plan: AgainPlan & { id: string; squadId?: string };
  uid: string;
  members: PlanMember[];
  onAddPhotos: () => void;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const [squadStats, setSquadStats] = useState<SquadStats | null>(null);
  const [squadName, setSquadName] = useState('');
  useEffect(() => (plan.squadId
    ? subscribeSquadStats(plan.squadId, (s, name) => { setSquadStats(s); setSquadName(name); })
    : undefined), [plan.squadId]);

  const mine = members.find((m) => m.uid === uid)?.happened ?? null;
  const ask = askHappenedVisible(plan, uid, members);
  const inPlan = (plan.participants || []).includes(uid);
  if (!inPlan || (!ask && plan.happened !== 'yes' && plan.happened !== 'no')) return null;

  // Same people, place, squad and category, at the same time next week.
  const again = () => {
    const a = doItAgain(plan, uid);
    router.push({
      pathname: '/create-plan',
      params: {
        ...planPrefill({ title: a.title, when: a.when, invite: a.invite, inviteLabel: 'everyone from last time', squadId: a.squadId }),
        ...(a.place
          ? { placeJson: JSON.stringify({ placeId: a.place.placeId ?? '', name: a.place.name, address: a.place.address ?? a.place.name, lat: a.place.lat, lng: a.place.lng, photoRef: '', category: a.category, source: a.place.placeId ? 'google' : 'pin', featured: false }) }
          : {}),
      },
    } as any);
  };

  const answer = async (happened: boolean) => {
    setBusy(true);
    Haptics.notificationAsync(happened ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning).catch(() => {});
    try {
      await setHappened(plan.id, uid, happened);
      if (happened) showToast('Nice. Add your photos to the album');
    } catch {
      showToast('Couldn’t save that', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (plan.happened === 'yes') {
    const came = attendees(plan, members);
    const streak = squadStats?.streak ?? 0;
    return (
      <View style={[styles.ruledSection, styles.cardHappened]}>
        <View style={styles.header}>
          <Ionicons name="sparkles" size={18} color={Colors.success} />
          <Text style={styles.title}>It happened</Text>
        </View>
        <Text style={styles.body}>
          {came.length} {came.length === 1 ? 'person was' : 'people were'} there
          {plan.squadId && streak >= 2 ? `. That’s ${streak} in a row for ${squadName || 'the squad'} 🔥` : ''}
        </Text>
        <View style={styles.row}>
          <TouchableOpacity style={styles.primary} onPress={onAddPhotos} accessibilityRole="button">
            <Ionicons name="images-outline" size={16} color={Colors.background} />
            <Text style={styles.primaryText}>Add photos</Text>
          </TouchableOpacity>
          {mine == null && (
            <TouchableOpacity style={styles.quiet} onPress={() => answer(true)} disabled={busy} accessibilityRole="button">
              <Text style={styles.quietText}>I was there</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.quiet} onPress={again} accessibilityRole="button" accessibilityLabel="Do it again: same people, next week">
            <Text style={styles.quietText}>Do it again</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (plan.happened === 'no' && !ask) {
    return (
      <View style={styles.ruledSection}>
        <Text style={styles.body}>Looks like this one didn’t happen.</Text>
        {mine !== true && (
          <TouchableOpacity onPress={() => answer(true)} disabled={busy} accessibilityRole="button">
            <Text style={styles.link}>Actually, it did</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  }

  return (
    <View style={styles.ruledSection}>
      <View style={styles.header}>
        <Ionicons name="help-circle-outline" size={18} color={Colors.text} />
        <Text style={styles.title}>Did it happen?</Text>
      </View>
      <Text style={styles.body}>Tell the group. It keeps your streaks honest.</Text>
      <View style={styles.row}>
        <TouchableOpacity style={styles.primary} onPress={() => answer(true)} disabled={busy} accessibilityRole="button">
          <Text style={styles.primaryText}>It happened 🎉</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.quiet} onPress={() => answer(false)} disabled={busy} accessibilityRole="button">
          <Text style={styles.quietText}>It didn’t</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  // `ruledSection`: the website design opens this box into a ruled section.
  ruledSection: {
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.primary,
    backgroundColor: Colors.backgroundAlt,
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  cardHappened: { borderColor: Colors.success, backgroundColor: Colors.successDim },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: Colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.heavy },
  body: { color: Colors.textSecondary, fontSize: FontSize.sm, lineHeight: 19 },
  row: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap' },
  primary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Radius.md,
    backgroundColor: Colors.primary,
  },
  primaryText: { color: Colors.background, fontSize: FontSize.sm, fontWeight: FontWeight.heavy },
  quiet: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
  },
  quietText: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  link: { color: Colors.primary, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
});
