import { useBusy } from '../../lib/calendarBusy';
import { tonightHint } from '../../lib/calendarCore';
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import Avatar from '../Avatar';
import { useToast } from '../Toast';
import { useUsers } from '../../hooks/useUsers';
import { useMyCircle } from '../../hooks/useMyCircle';
import {
  clearFreeNow, liveFree, setFreeNow, subscribeFriendsFree, subscribeMyFree,
  type FreeStatus, type FreeWindow,
} from '../../lib/hangouts';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

const MAX_FACES = 3;

/**
 * Home's "Free?" bar: say you're free tonight / this weekend (tap again to
 * clear), see which friends are, and jump to the planner.
 */
export default function FreeNowBar() {
  const router = useRouter();
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const circle = useMyCircle();
  const [mine, setMine] = useState<FreeStatus | null>(null);
  const [friends, setFriends] = useState<FreeStatus[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => (circle.uid ? subscribeMyFree(circle.uid, setMine) : undefined), [circle.uid]);
  useEffect(() => (circle.uid ? subscribeFriendsFree(circle.uid, setFriends) : undefined), [circle.uid]);

  const live = useMemo(() => liveFree(friends), [friends]);
  const people = useUsers(live.slice(0, MAX_FACES).map((f) => f.uid));
  const myLive = mine && mine.untilMs > Date.now() ? mine : null;
  // Calendar clashes on: "Your calendar's clear tonight" before you say so.
  const hint = tonightHint(useBusy());

  const toggle = async (kind: FreeWindow) => {
    if (!circle.uid || busy) return;
    setBusy(true);
    Haptics.selectionAsync().catch(() => {});
    try {
      if (myLive?.window === kind) {
        await clearFreeNow(circle.uid);
      } else {
        await setFreeNow(circle.uid, kind, myLive?.note ?? '', circle.audience);
        showToast(kind === 'tonight' ? 'Friends can see you’re free tonight' : 'Friends can see you’re free this weekend');
      }
    } catch {
      showToast('Couldn’t update that', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!circle.uid) return null;
  return (
    <View>
    <View style={styles.bar}>
      <Text style={styles.label}>FREE?</Text>
      {(['tonight', 'weekend'] as const).map((kind) => {
        const on = myLive?.window === kind;
        return (
          <TouchableOpacity
            key={kind}
            style={[styles.chip, on && styles.chipOn]}
            onPress={() => toggle(kind)}
            disabled={busy}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={kind === 'tonight' ? 'I’m free tonight' : 'I’m free this weekend'}
          >
            {on && <Ionicons name="checkmark" size={13} color={Colors.background} />}
            <Text style={[styles.chipText, on && styles.chipTextOn]}>{kind === 'tonight' ? 'Tonight' : 'Weekend'}</Text>
          </TouchableOpacity>
        );
      })}
      <TouchableOpacity
        style={styles.who}
        onPress={() => router.push('/planner' as any)}
        accessibilityRole="button"
        accessibilityLabel={live.length ? `${live.length} friends free. Open the planner` : 'Open the planner'}
      >
        {live.slice(0, MAX_FACES).map((f, i) => {
          const u = people[f.uid];
          return (
            <Avatar
              key={f.uid}
              name={u?.displayName || '?'}
              uploadUrl={u?.avatarUrl}
              gifUrl={u?.avatarGifUrl}
              stillUrl={u?.avatarStillUrl}
              animated={false}
              imageStyle={[styles.face, i > 0 && styles.faceOverlap]}
              fallbackStyle={[styles.face, i > 0 && styles.faceOverlap]}
              initialStyle={styles.faceInitial}
            />
          );
        })}
        <Text style={styles.whoText} numberOfLines={1}>{live.length ? `${live.length} free` : 'Plan'}</Text>
        <Ionicons name="chevron-forward" size={14} color={Colors.textMuted} />
      </TouchableOpacity>
    </View>
    {hint && !myLive ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  hint: { color: Colors.textSecondary, fontSize: FontSize.xs, marginHorizontal: Spacing.container, marginTop: -4, marginBottom: Spacing.sm },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginHorizontal: Spacing.container,
    marginBottom: Spacing.sm,
    paddingVertical: 8,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.border,
    backgroundColor: Colors.backgroundAlt,
  },
  label: { color: Colors.textMuted, fontSize: 10, fontWeight: FontWeight.heavy, letterSpacing: 1.5, marginRight: 2 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.surfaceRaised,
  },
  chipOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: FontWeight.bold },
  chipTextOn: { color: Colors.background },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  face: { width: 24, height: 24, borderRadius: 12, backgroundColor: Colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  faceOverlap: { marginLeft: -8 },
  faceInitial: { color: Colors.text, fontSize: 10, fontWeight: FontWeight.bold },
  whoText: { color: Colors.text, fontSize: FontSize.xs, fontWeight: FontWeight.bold, marginLeft: 4 },
});
