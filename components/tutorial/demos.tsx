import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Swipeable from 'react-native-gesture-handler/Swipeable';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  Keyframe,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import AnimatedButton from '../AnimatedButton';
import QuorumProgressBar from '../QuorumProgressBar';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';
import { REACTION_ICON, REACTIONS } from '../plan-detail/shared';

/**
 * Hands-on demos for the tutorial. Each is a fake plan card the user actually
 * operates — nothing here touches real data.
 */

const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);

// ── A fake plan card ─────────────────────────────────────────────────────────
function DemoCard({ title, meta }: { title: string; meta: string }) {
  const styles = useThemedStyles(makeStyles);
  const Colors = useTheme();
  return (
    <View style={styles.card}>
      <View style={styles.cardIcon}>
        <Ionicons name="musical-notes" size={20} color={Colors.background} />
      </View>
      <View style={styles.flex1}>
        <Text style={styles.cardTitle}>{title}</Text>
        <Text style={styles.cardMeta}>{meta}</Text>
      </View>
    </View>
  );
}

// ── Vote to reach quorum ─────────────────────────────────────────────────────
export function VoteDemo({ onDone }: { onDone: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const [votes, setVotes] = useState(2);
  const reached = votes >= 3;
  return (
    <View style={styles.demo}>
      <DemoCard title="Friday karaoke" meta="Needs 3 people to say I'm In" />
      <View style={styles.gapMd} />
      <QuorumProgressBar votes={votes} required={3} />
      <View style={styles.gapMd} />
      {reached ? (
        <Text style={styles.success}>Quorum reached. It&apos;s on.</Text>
      ) : (
        <AnimatedButton
          label="I'm In"
          onPress={() => {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            setVotes(3);
            onDone();
          }}
        />
      )}
    </View>
  );
}

// ── Swipe left / right (the hidden one) ──────────────────────────────────────
export function SwipeDemo({ onDone }: { onDone: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const Colors = useTheme();
  const reduced = useReducedMotion();
  const ref = useRef<Swipeable>(null);
  const [left, setLeft] = useState(false);   // swiped left → Archive / Delete
  const [right, setRight] = useState(false); // swiped right → Pin
  const done = left && right;
  const nextHint: 'left' | 'right' = !left ? 'left' : 'right';

  useEffect(() => {
    if (done) onDone();
  }, [done, onDone]);

  // Ghost finger drifts in the direction the user should swipe next.
  const finger = useSharedValue(0);
  useEffect(() => {
    if (done || reduced) {
      cancelAnimation(finger);
      finger.set(0);
      return;
    }
    const to = nextHint === 'left' ? -70 : 70;
    finger.set(0);
    finger.set(
      withRepeat(
        withSequence(
          withTiming(to, { duration: 900, easing: EASE_IN_OUT }),
          withTiming(to, { duration: 250 }),
          withTiming(0, { duration: 0 }),
          withTiming(0, { duration: 350 }),
        ),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(finger);
  }, [nextHint, done, reduced, finger]);
  const fingerStyle = useAnimatedStyle(() => ({ transform: [{ translateX: finger.get() }] }));

  const action = (label: string, icon: React.ComponentProps<typeof Ionicons>['name'], strong?: boolean) => (
    <View style={[styles.action, strong && styles.actionStrong]}>
      <Ionicons name={icon} size={18} color={strong ? Colors.background : Colors.text} />
      <Text style={[styles.actionText, strong && styles.actionTextStrong]}>{label}</Text>
    </View>
  );

  return (
    <View style={styles.demo}>
      <Swipeable
        ref={ref}
        friction={2}
        leftThreshold={40}
        rightThreshold={40}
        renderLeftActions={() => <View style={styles.actionsRow}>{action('Pin', 'pin')}</View>}
        renderRightActions={() => (
          <View style={styles.actionsRow}>
            {action('Archive', 'archive-outline')}
            {action('Delete', 'trash-outline', true)}
          </View>
        )}
        onSwipeableOpen={(direction) => {
          Haptics.selectionAsync().catch(() => {});
          // 'right' = the right-hand actions opened (user swiped left).
          if (direction === 'right') setLeft(true);
          else setRight(true);
          setTimeout(() => ref.current?.close(), 900);
        }}
      >
        <DemoCard title="Beach day" meta="Your plan · 4 of 6 in" />
      </Swipeable>

      <View style={styles.fingerTrack} pointerEvents="none">
        {!done && (
          <Animated.View style={fingerStyle}>
            <Ionicons name="hand-left-outline" size={30} color={Colors.textSecondary} />
          </Animated.View>
        )}
      </View>

      <View style={styles.checks}>
        <Check done={left} label="Swipe left: archive or delete (or leave, if it's not your plan)" />
        <Check done={right} label="Swipe right: pin it to the top" />
      </View>
    </View>
  );
}

// ── Press and hold ───────────────────────────────────────────────────────────
const POP = [0, 1, 2, 3, 4].map((i) =>
  new Keyframe({
    0: { opacity: 0, transform: [{ scale: 0.4 }] },
    65: { opacity: 1, transform: [{ scale: 1.18 }] },
    100: { opacity: 1, transform: [{ scale: 1 }] },
  })
    .duration(240)
    .delay(i * 40),
);

export function HoldDemo({ onDone }: { onDone: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const Colors = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.demo}>
      <Pressable
        onLongPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          setOpen(true);
          onDone();
        }}
        delayLongPress={350}
        accessibilityRole="button"
        accessibilityLabel="Press and hold to react"
      >
        <DemoCard title="Sunday hike" meta="Press and hold me" />
      </Pressable>
      <View style={styles.reactRow}>
        {open &&
          REACTIONS.map((r, i) => (
            <Animated.View key={r} entering={POP[i]} style={styles.reactDot}>
              <Ionicons name={REACTION_ICON[r] ?? 'ellipse'} size={20} color={Colors.text} />
            </Animated.View>
          ))}
      </View>
      <View style={styles.checks}>
        <Check done={open} label="Hold a plan to react. Hold a message in chat to react, reply or delete." />
      </View>
    </View>
  );
}

function Check({ done, label }: { done: boolean; label: string }) {
  const styles = useThemedStyles(makeStyles);
  const Colors = useTheme();
  return (
    <View style={styles.checkRow}>
      <Ionicons
        name={done ? 'checkmark-circle' : 'ellipse-outline'}
        size={18}
        color={done ? Colors.primary : Colors.textMuted}
      />
      <Text style={[styles.checkText, done && styles.checkTextDone]}>{label}</Text>
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  flex1: { flex: 1 },
  gapMd: { height: Spacing.md },
  demo: { width: '100%' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.backgroundAlt,
  },
  cardIcon: {
    width: 40,
    height: 40,
    borderRadius: Radius.sm,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.text },
  cardMeta: { fontSize: FontSize.sm, color: Colors.textMuted, marginTop: 2 },
  success: { textAlign: 'center', fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.text },
  actionsRow: { flexDirection: 'row', alignItems: 'stretch' },
  action: {
    width: 76,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: Colors.surfaceRaised,
    borderRadius: Radius.md,
    marginHorizontal: 3,
  },
  actionStrong: { backgroundColor: Colors.primary },
  actionText: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.text },
  actionTextStrong: { color: Colors.background },
  fingerTrack: { height: 40, alignItems: 'center', justifyContent: 'center', marginTop: Spacing.sm },
  checks: { gap: Spacing.sm, marginTop: Spacing.md },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  checkText: { flex: 1, fontSize: FontSize.sm, color: Colors.textSecondary, lineHeight: 20 },
  checkTextDone: { color: Colors.text, fontWeight: FontWeight.semibold },
  reactRow: { flexDirection: 'row', justifyContent: 'center', gap: Spacing.sm, height: 52, marginTop: Spacing.md },
  reactDot: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
  },
});
