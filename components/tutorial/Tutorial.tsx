import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Animated, { Easing, FadeIn, FadeInDown, SlideInRight, SlideInLeft } from 'react-native-reanimated';
import AnimatedButton from '../AnimatedButton';
import QuorumMark from '../motion/QuorumMark';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';
import { HoldDemo, SwipeDemo, VoteDemo } from './demos';

/**
 * The first-run tutorial, replayable from Settings. A short walkthrough with
 * hands-on demos — the user actually taps "I'm In", swipes a card both ways
 * (the hidden archive/delete/pin gesture) and presses-and-holds to react.
 * Nothing here touches real data.
 */

type StepKey = 'welcome' | 'vote' | 'swipe' | 'hold' | 'tour' | 'done';
const STEPS: StepKey[] = ['welcome', 'vote', 'swipe', 'hold', 'tour', 'done'];

const COPY: Record<StepKey, { title: string; body: string }> = {
  welcome: {
    title: 'Plans that actually happen',
    body: 'Quorum turns "we should do something" into a confirmed plan. Here is the 60-second tour.',
  },
  vote: {
    title: 'Say "I\'m In"',
    body: 'Every plan needs a set number of people. When enough say they are in, the plan is confirmed. Try it.',
  },
  swipe: {
    title: 'The hidden swipe',
    body: 'Your plans on Home can be swiped. Swipe this card left, then right.',
  },
  hold: {
    title: 'Press and hold',
    body: 'Hold things for more options. Try holding this card.',
  },
  tour: {
    title: 'Where everything lives',
    body: 'Five places to know.',
  },
  done: {
    title: 'You are ready',
    body: 'Make your first plan and invite a few friends. You can replay this any time from Settings.',
  },
};

const TOUR: { icon: React.ComponentProps<typeof Ionicons>['name']; name: string; text: string }[] = [
  { icon: 'home', name: 'Home', text: 'Your plans. Swipe to pin, archive or delete.' },
  { icon: 'compass', name: 'Discover', text: 'Public plans near you that you can join.' },
  { icon: 'location', name: 'Places', text: 'Venues nearby. Tap one to start a quorum there.' },
  { icon: 'people', name: 'Social', text: 'Friends, requests, global chat and DMs.' },
  { icon: 'person-circle', name: 'Profile', text: 'Tap your picture at the top. Customize it, and find Settings.' },
];

// Steps that must be completed before Next unlocks.
const GATED: Partial<Record<StepKey, true>> = { swipe: true };

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1).factory();

export default function Tutorial({ visible, onDone }: { visible: boolean; onDone: () => void }) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [i, setI] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [completed, setCompleted] = useState<Partial<Record<StepKey, true>>>({});

  // Fresh run every time it opens (Settings replay included).
  useEffect(() => {
    if (visible) {
      setI(0);
      setDir(1);
      setCompleted({});
    }
  }, [visible]);

  const step = STEPS[i];
  const last = i === STEPS.length - 1;
  const locked = GATED[step] && !completed[step];

  const markDone = useCallback((k: StepKey) => setCompleted((c) => (c[k] ? c : { ...c, [k]: true })), []);
  const onVoteDone = useCallback(() => markDone('vote'), [markDone]);
  const onSwipeDone = useCallback(() => markDone('swipe'), [markDone]);
  const onHoldDone = useCallback(() => markDone('hold'), [markDone]);

  const next = () => {
    if (last) return onDone();
    setDir(1);
    setI((n) => Math.min(n + 1, STEPS.length - 1));
  };
  const back = () => {
    setDir(-1);
    setI((n) => Math.max(n - 1, 0));
  };

  // New step content slides in from the side it's coming from.
  const entering = useMemo(
    () => (dir === 1 ? SlideInRight : SlideInLeft).duration(260).easing(EASE_OUT),
    [dir],
  );

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onDone} statusBarTranslucent>
      <GestureHandlerRootView style={styles.flex}>
        <SafeAreaView style={styles.root}>
          <View style={styles.top}>
            <View style={styles.dots}>
              {STEPS.map((k, n) => (
                <View key={k} style={[styles.dot, n === i && styles.dotActive, n < i && styles.dotPast]} />
              ))}
            </View>
            {!last && (
              <Pressable onPress={onDone} hitSlop={12} accessibilityRole="button" accessibilityLabel="Skip tutorial">
                <Text style={styles.skip}>Skip</Text>
              </Pressable>
            )}
          </View>

          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <Animated.View key={step} entering={entering} style={styles.stepWrap}>
              {(step === 'welcome' || step === 'done') && (
                <Animated.View entering={FadeIn.duration(300)} style={styles.markWrap}>
                  <QuorumMark size={step === 'welcome' ? 160 : 120} />
                </Animated.View>
              )}
              <Text style={styles.title} accessibilityRole="header">{COPY[step].title}</Text>
              <Text style={styles.text}>{COPY[step].body}</Text>

              <View style={styles.demoArea}>
                {step === 'vote' && <VoteDemo onDone={onVoteDone} />}
                {step === 'swipe' && <SwipeDemo onDone={onSwipeDone} />}
                {step === 'hold' && <HoldDemo onDone={onHoldDone} />}
                {step === 'tour' && (
                  <View style={styles.tour}>
                    {TOUR.map((t, n) => (
                      <Animated.View
                        key={t.name}
                        entering={FadeInDown.duration(260).delay(80 + n * 60).easing(EASE_OUT)}
                        style={styles.tourRow}
                      >
                        <View style={styles.tourIcon}>
                          <Ionicons name={t.icon} size={20} color={Colors.background} />
                        </View>
                        <View style={styles.flex}>
                          <Text style={styles.tourName}>{t.name}</Text>
                          <Text style={styles.tourText}>{t.text}</Text>
                        </View>
                      </Animated.View>
                    ))}
                  </View>
                )}
              </View>
            </Animated.View>
          </ScrollView>

          <View style={styles.bottom}>
            {locked && <Text style={styles.lockHint}>Try both swipes to continue</Text>}
            <View style={styles.buttons}>
              {i > 0 && !last ? (
                <View style={styles.backWrap}>
                  <AnimatedButton label="Back" variant="secondary" onPress={back} />
                </View>
              ) : null}
              <View style={styles.flex}>
                <AnimatedButton
                  label={last ? "Let's go" : i === 0 ? 'Show me' : 'Next'}
                  onPress={next}
                  disabled={!!locked}
                />
              </View>
            </View>
          </View>
        </SafeAreaView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  flex: { flex: 1 },
  root: { flex: 1, backgroundColor: Colors.background },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingTop: Platform.OS === 'android' ? Spacing.lg : Spacing.sm,
    paddingBottom: Spacing.sm,
  },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.border },
  dotPast: { backgroundColor: Colors.textMuted },
  dotActive: { width: 20, backgroundColor: Colors.primary },
  skip: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, color: Colors.textSecondary },
  body: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md },
  stepWrap: { alignItems: 'center' },
  markWrap: { marginBottom: Spacing.lg },
  title: {
    fontSize: FontSize.xxl,
    fontWeight: FontWeight.black,
    color: Colors.text,
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  text: {
    fontSize: FontSize.md,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    marginTop: Spacing.sm,
    maxWidth: 340,
  },
  demoArea: { width: '100%', marginTop: Spacing.xl },
  tour: { gap: Spacing.sm + 2 },
  tourRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm + 2,
    padding: Spacing.sm + 2,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.backgroundAlt,
  },
  tourIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tourName: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.text },
  tourText: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: 1, lineHeight: 19 },
  bottom: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.lg, gap: Spacing.sm },
  lockHint: { textAlign: 'center', fontSize: FontSize.xs, color: Colors.textMuted },
  buttons: { flexDirection: 'row', gap: Spacing.sm },
  backWrap: { width: 110 },
});
