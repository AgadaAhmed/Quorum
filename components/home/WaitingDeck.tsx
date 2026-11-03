// Plans waiting on your answer, as a stack: swipe right "I'm in", left
// "Can't make it". The card tilts with your finger and stamps IN / OUT once
// you're past the line; the next card rises to take its place.
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  Extrapolation, FadeIn, FadeOut, LinearTransition, interpolate, runOnJS, useAnimatedReaction,
  useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import * as Haptics from 'expo-haptics';
import PlanCover from '../PlanCover';
import AvatarStack from '../AvatarStack';
import { planDateLabel } from '../../lib/mapCore';
import { rsvpCounts, type RsvpChoice } from '../../lib/rsvpCore';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useThemedStyles } from '../../lib/ThemeContext';
import type { Plan } from './shared';

type Props = {
  plans: Plan[];
  onAnswer: (plan: Plan, choice: RsvpChoice) => Promise<void>;
  onOpen: (id: string) => void;
};

const SPRING_BACK = { damping: 16, stiffness: 200 };
const RISE = { damping: 18, stiffness: 180 };
const MAX_TILT = 12;
const CARD_H = 172;

const tick = () => { Haptics.selectionAsync().catch(() => {}); };

function CardFace({ plan }: { plan: Plan }) {
  const styles = useThemedStyles(makeStyles);
  const counts = rsvpCounts(plan);
  const when = planDateLabel(plan.date, plan.dateTimestamp);
  return (
    <>
      <PlanCover
        category={plan.category}
        seed={plan.id}
        photoRef={(plan as any).place?.photoRef}
        coverGifUrl={(plan as any).coverGifUrl}
        coverStillUrl={(plan as any).coverStillUrl}
        coverImageUrl={(plan as any).coverImageUrl}
        variant="card"
        style={styles.cover}
      />
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={1}>{plan.title}</Text>
        <Text style={styles.meta} numberOfLines={1}>
          {[when, counts.needed > 0 ? `${counts.needed} more to confirm` : 'Quorum reached'].filter(Boolean).join(' · ')}
        </Text>
        <View style={styles.faces}><AvatarStack uids={plan.votes ?? []} size={22} /></View>
      </View>
    </>
  );
}

function TopCard({ plan, onAnswer, onOpen }: { plan: Plan; onAnswer: Props['onAnswer']; onOpen: Props['onOpen'] }) {
  const styles = useThemedStyles(makeStyles);
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();
  const threshold = width * 0.28;
  const x = useSharedValue(0);
  const y = useSharedValue(0);

  const commit = useCallback(async (choice: RsvpChoice) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    try {
      await onAnswer(plan, choice);
    } catch {
      x.value = withSpring(0, SPRING_BACK);
      y.value = withSpring(0, SPRING_BACK);
    }
  }, [onAnswer, plan, x, y]);

  // A screen-reader or button answer flies the card off the same way.
  const fly = useCallback((choice: RsvpChoice) => {
    const dir = choice === 'in' ? 1 : -1;
    x.value = reduced ? dir * width * 1.3 : withTiming(dir * width * 1.3, { duration: 240 });
    commit(choice);
  }, [commit, reduced, width, x]);

  // One tick each time you cross the line (either way).
  useAnimatedReaction(
    () => Math.abs(x.value) > threshold,
    (past, was) => { if (was !== null && past !== was) runOnJS(tick)(); },
  );

  const pan = Gesture.Pan()
    .activeOffsetX([-12, 12])
    .failOffsetY([-14, 14])
    .onUpdate((e) => { x.value = e.translationX; y.value = e.translationY * 0.2; })
    .onEnd((e) => {
      const fling = Math.abs(e.velocityX) > 900 && Math.sign(e.velocityX) === Math.sign(x.value);
      if (Math.abs(x.value) > threshold || fling) {
        const dir = Math.sign(x.value) || 1;
        x.value = withTiming(dir * width * 1.3, { duration: 220 });
        runOnJS(commit)(dir > 0 ? 'in' : 'out');
      } else {
        x.value = withSpring(0, SPRING_BACK);
        y.value = withSpring(0, SPRING_BACK);
      }
    });
  const tap = Gesture.Tap().onEnd(() => { runOnJS(onOpen)(plan.id); });

  const cardStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value },
      { translateY: y.value },
      { rotate: `${interpolate(x.value, [-width, 0, width], [-MAX_TILT, 0, MAX_TILT], Extrapolation.CLAMP)}deg` },
    ],
  }));
  const inStamp = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [threshold * 0.4, threshold], [0, 1], Extrapolation.CLAMP) }));
  const outStamp = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [-threshold, -threshold * 0.4], [1, 0], Extrapolation.CLAMP) }));

  return (
    <GestureDetector gesture={Gesture.Exclusive(pan, tap)}>
      <Animated.View
        entering={reduced ? undefined : FadeIn.duration(160)}
        style={[styles.card, cardStyle]}
        accessible
        accessibilityRole="button"
        accessibilityLabel={`${plan.title}. Swipe right if you're in, left if you can't make it.`}
        accessibilityActions={[{ name: 'activate', label: 'Open plan' }, { name: 'in', label: "I'm in" }, { name: 'out', label: "Can't make it" }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'in') fly('in');
          else if (e.nativeEvent.actionName === 'out') fly('out');
          else onOpen(plan.id);
        }}
      >
        <CardFace plan={plan} />
        <Animated.View style={[styles.stamp, styles.stampIn, inStamp]}><Text style={[styles.stampText, styles.stampInText]}>IN</Text></Animated.View>
        <Animated.View style={[styles.stamp, styles.stampOut, outStamp]}><Text style={[styles.stampText, styles.stampOutText]}>OUT</Text></Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

function BackCard({ plan, depth }: { plan: Plan; depth: number }) {
  const styles = useThemedStyles(makeStyles);
  const reduced = useReducedMotion();
  const s = useSharedValue(1 - depth * 0.05);
  useEffect(() => {
    const target = 1 - depth * 0.05;
    s.value = reduced ? target : withSpring(target, RISE);
  }, [depth, reduced, s]);
  const st = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - s.value) * 200 }, { scale: s.value }] }));
  return (
    <Animated.View style={[styles.card, st]} pointerEvents="none" importantForAccessibility="no-hide-descendants">
      <CardFace plan={plan} />
    </Animated.View>
  );
}

export default function WaitingDeck({ plans, onAnswer, onOpen }: Props) {
  const styles = useThemedStyles(makeStyles);
  const reduced = useReducedMotion();
  // Cards you've just answered leave at once (the snapshot catches up after).
  const [answered, setAnswered] = useState<string[]>([]);
  const visible = plans.filter((p) => !answered.includes(p.id));

  const answer = useCallback(async (plan: Plan, choice: RsvpChoice) => {
    setAnswered((a) => [...a, plan.id]);
    try {
      await onAnswer(plan, choice);
    } catch (e) {
      setAnswered((a) => a.filter((id) => id !== plan.id));
      throw e;
    }
  }, [onAnswer]);

  if (visible.length === 0) return null;
  const [top, ...rest] = visible;
  const back = rest.slice(0, 2);
  return (
    <Animated.View
      style={styles.wrap}
      entering={reduced ? undefined : FadeIn.duration(200)}
      exiting={reduced ? undefined : FadeOut.duration(180)}
      layout={reduced ? undefined : LinearTransition.springify().damping(20)}
    >
      <Text style={styles.label}>Waiting on you · {visible.length}</Text>
      <View style={[styles.stack, { height: CARD_H + back.length * 10 }]}>
        {back.slice().reverse().map((p, i) => <BackCard key={p.id} plan={p} depth={back.length - i} />)}
        <TopCard key={top.id} plan={top} onAnswer={answer} onOpen={onOpen} />
      </View>
      <Text style={styles.hint}>Swipe right if you&apos;re in · left if you can&apos;t make it</Text>
    </Animated.View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  wrap: { paddingHorizontal: Spacing.container, paddingTop: Spacing.md, paddingBottom: Spacing.sm },
  label: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.textSecondary, letterSpacing: 1, textTransform: 'uppercase', marginBottom: Spacing.sm },
  stack: { position: 'relative' },
  card: {
    position: 'absolute', left: 0, right: 0, top: 0, height: CARD_H,
    backgroundColor: Colors.background, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.lg, overflow: 'hidden',
  },
  cover: { height: 84, width: '100%' },
  body: { paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, gap: 2 },
  title: { fontSize: FontSize.md, fontWeight: FontWeight.black, color: Colors.text },
  meta: { fontSize: FontSize.xs, color: Colors.textSecondary },
  faces: { marginTop: 4 },
  stamp: { position: 'absolute', top: 14, paddingHorizontal: 10, paddingVertical: 2, borderWidth: 2, borderRadius: Radius.sm, backgroundColor: Colors.background },
  stampIn: { left: 14, borderColor: Colors.success, transform: [{ rotate: '-10deg' }] },
  stampOut: { right: 14, borderColor: Colors.error, transform: [{ rotate: '10deg' }] },
  stampText: { fontSize: FontSize.lg, fontWeight: FontWeight.black },
  stampInText: { color: Colors.success },
  stampOutText: { color: Colors.error },
  hint: { fontSize: FontSize.xs, color: Colors.textMuted, textAlign: 'center', marginTop: Spacing.sm },
});
