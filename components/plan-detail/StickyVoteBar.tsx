// The vote, always in reach: who's in / out / waiting on the left, your
// answer on the right. Once confirmed it settles into "Confirmed · N going".
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeIn, FadeOut, LinearTransition, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import RollingNumber from '../motion/RollingNumber';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';
import type { Rsvp, RsvpChoice } from '../../lib/rsvpCore';

type Counts = { in: number; out: number; waiting: number; required: number; needed: number };

type Props = {
  counts: Counts;
  mine: Rsvp;
  confirmed: boolean;
  busy: boolean;
  onChoose: (c: RsvpChoice) => void;
  onAddToCalendar?: () => void;
};

const SPRING = { damping: 18, stiffness: 180 };
const PRESS = { damping: 20, stiffness: 400 };
const MORPH = LinearTransition.springify().damping(20).stiffness(180);

/** Space the bar takes, for the scroll view's bottom padding. */
export const VOTE_BAR_SPACE = 96;

function Choice({ label, active, onPress, disabled }: { label: string; active: boolean; onPress: () => void; disabled: boolean }) {
  const styles = useThemedStyles(makeStyles);
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      onPressIn={() => { if (!reduced) scale.value = withSpring(0.96, PRESS); }}
      onPressOut={() => { scale.value = withSpring(1, PRESS); }}
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled }}
    >
      <Animated.View style={[styles.choice, active && styles.choiceActive, disabled && styles.choiceBusy, anim]}>
        <Text style={[styles.choiceText, active && styles.choiceTextActive]}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

export default function StickyVoteBar({ counts, mine, confirmed, busy, onChoose, onAddToCalendar }: Props) {
  const styles = useThemedStyles(makeStyles);
  const Colors = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const fill = useSharedValue(0);
  useEffect(() => {
    const t = Math.min(1, counts.in / Math.max(1, counts.required));
    fill.value = reduced ? t : withSpring(t, SPRING);
  }, [counts.in, counts.required, reduced, fill]);
  const fillStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.value }] }));

  const choose = (c: RsvpChoice) => {
    const heavy = c === 'in' && mine !== 'in';
    Haptics.impactAsync(heavy ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onChoose(c);
  };

  return (
    <Animated.View layout={reduced ? undefined : MORPH} style={[styles.bar, { paddingBottom: Math.max(insets.bottom, Spacing.sm) }]}>
      {confirmed ? (
        <Animated.View key="done" entering={reduced ? undefined : FadeIn.duration(220)} exiting={reduced ? undefined : FadeOut.duration(120)} style={styles.row}>
          <View style={styles.left}>
            <Text style={styles.confirmed}>Confirmed</Text>
            <View style={styles.countsRow}>
              <RollingNumber value={counts.in} style={styles.count} />
              <Text style={styles.countLabel}> going</Text>
            </View>
          </View>
          {onAddToCalendar && (
            <Pressable onPress={onAddToCalendar} style={styles.calBtn} accessibilityRole="button" accessibilityLabel="Add to calendar">
              <Ionicons name="calendar-outline" size={16} color={Colors.background} />
              <Text style={styles.calText}>Add to calendar</Text>
            </Pressable>
          )}
        </Animated.View>
      ) : (
        <Animated.View key="vote" entering={reduced ? undefined : FadeIn.duration(220)} exiting={reduced ? undefined : FadeOut.duration(120)} style={styles.row}>
          <View style={styles.left} accessible accessibilityLabel={`${counts.in} in, ${counts.out} out, ${counts.waiting} waiting`}>
            <View style={styles.countsRow}>
              <RollingNumber value={counts.in} style={styles.count} />
              <Text style={styles.countLabel}> in · </Text>
              <RollingNumber value={counts.out} style={styles.count} />
              <Text style={styles.countLabel}> out · </Text>
              <RollingNumber value={counts.waiting} style={styles.count} />
              <Text style={styles.countLabel}> waiting</Text>
            </View>
            <View style={styles.track}><Animated.View style={[styles.fill, fillStyle]} /></View>
          </View>
          <View style={styles.choices}>
            <Choice label="Can't make it" active={mine === 'out'} onPress={() => choose('out')} disabled={busy} />
            <Choice label="I'm in" active={mine === 'in'} onPress={() => choose('in')} disabled={busy} />
          </View>
        </Animated.View>
      )}
    </Animated.View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  bar: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    backgroundColor: Colors.background, borderTopWidth: 1, borderTopColor: Colors.border,
    paddingTop: Spacing.sm, paddingHorizontal: Spacing.container,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  left: { flex: 1, minWidth: 0 },
  countsRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  count: { fontSize: FontSize.sm, fontWeight: FontWeight.black, color: Colors.text },
  countLabel: { fontSize: FontSize.xs, color: Colors.textSecondary },
  track: { height: 3, backgroundColor: Colors.surfaceOverlay, marginTop: 6, overflow: 'hidden' },
  fill: { height: 3, width: '100%', backgroundColor: Colors.text, transformOrigin: 'left' },
  choices: { flexDirection: 'row', gap: 6 },
  choice: { paddingVertical: 10, paddingHorizontal: 12, borderWidth: 1, borderColor: Colors.text, borderRadius: Radius.md, minHeight: 44, justifyContent: 'center' },
  choiceActive: { backgroundColor: Colors.text },
  choiceBusy: { opacity: 0.6 },
  choiceText: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.text },
  choiceTextActive: { color: Colors.background },
  confirmed: { fontSize: FontSize.md, fontWeight: FontWeight.black, color: Colors.text },
  calBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.text, paddingVertical: 10, paddingHorizontal: 14, borderRadius: Radius.md, minHeight: 44 },
  calText: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.background },
});
