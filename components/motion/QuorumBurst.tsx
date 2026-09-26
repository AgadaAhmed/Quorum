import React, { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { FontSize, FontWeight } from '../../lib/theme';
import { useTheme } from '../../lib/ThemeContext';

/**
 * The quorum-reached moment. Monochrome, on-brand, no confetti:
 * the voters fly in from off-screen, snap into the ring around a check,
 * the ring locks with a ripple (and a success haptic, same frame), holds,
 * then everything dissolves. It's the brand mark's story told once, for real.
 */

export type QuorumBurstRef = { play: () => void };

const N = 12;
const RING_R = 64;
const DOT = 9;
const DISC = 84;
const TOTAL_MS = 2600;
const LOCK_AT = 0.36;       // timeline point where the last voter lands
const LINEAR = Easing.linear;

// Timeline helpers (run on the UI thread).
function seg(t: number, start: number, dur: number) {
  'worklet';
  return Math.min(1, Math.max(0, (t - start) / dur));
}
function easeOut(x: number) {
  'worklet';
  return 1 - Math.pow(1 - x, 3);
}

const QuorumBurst = forwardRef<QuorumBurstRef>(function QuorumBurst(_, ref) {
  const Colors = useTheme();
  const reduced = useReducedMotion();
  const t = useSharedValue(0);
  const [run, setRun] = useState(0); // 0 = idle; bumps each play so starts re-randomize
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clear = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  useEffect(() => clear, []);

  const play = useCallback(() => {
    clear();
    setRun((r) => r + 1);
    t.set(0);
    t.set(withTiming(1, { duration: TOTAL_MS, easing: LINEAR }));
    timers.current.push(
      // Haptic fires on the same beat the ring locks.
      setTimeout(() => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }, TOTAL_MS * LOCK_AT),
      setTimeout(() => setRun(0), TOTAL_MS + 50),
    );
  }, [t]);

  useImperativeHandle(ref, () => ({ play }), [play]);

  // Scatter origins, re-rolled each play.
  const starts = useMemo(
    () =>
      Array.from({ length: N }, (_, i) => {
        const a = ((i / N) * 360 + (Math.random() * 50 - 25)) * (Math.PI / 180);
        const d = 240 + Math.random() * 140;
        return { x: Math.cos(a) * d, y: Math.sin(a) * d };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run],
  );

  const scrimStyle = useAnimatedStyle(() => {
    const v = t.get();
    return { opacity: 0.9 * seg(v, 0, 0.12) * (1 - seg(v, 0.86, 0.14)) };
  });
  const ringStyle = useAnimatedStyle(() => {
    const v = t.get();
    return {
      opacity: 1 - seg(v, 0.86, 0.14),
      transform: [{ rotate: `${easeOut(seg(v, LOCK_AT, 0.6)) * 45}deg` }],
    };
  });
  const discStyle = useAnimatedStyle(() => {
    const v = t.get();
    const pop = seg(v, LOCK_AT - 0.02, 0.1);
    // 0.8 → 1.1 → 1 overshoot, then out with the rest.
    const s = pop < 0.5 ? 0.8 + 0.6 * pop : 1.1 - 0.2 * (pop - 0.5);
    return {
      opacity: seg(v, LOCK_AT - 0.04, 0.05) * (1 - seg(v, 0.86, 0.14)),
      transform: [{ scale: pop === 0 ? 0.8 : s }],
    };
  });
  const rippleStyle = useAnimatedStyle(() => {
    const r = seg(t.get(), LOCK_AT, 0.3);
    return {
      opacity: reduced ? 0 : r === 0 ? 0 : 0.6 * (1 - r),
      transform: [{ scale: 1 + easeOut(r) * 0.9 }],
    };
  });
  const labelStyle = useAnimatedStyle(() => {
    const v = t.get();
    const inn = easeOut(seg(v, LOCK_AT + 0.04, 0.1));
    return {
      opacity: inn * (1 - seg(v, 0.86, 0.14)),
      transform: [{ translateY: (1 - inn) * 8 }],
    };
  });

  if (!run) return null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityLiveRegion="polite">
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: Colors.background }, scrimStyle]} />
      <View style={styles.center}>
        <View style={styles.stage}>
          <Animated.View
            style={[
              styles.ripple,
              { borderColor: Colors.primary },
              rippleStyle,
            ]}
          />
          <Animated.View style={[styles.stage, styles.abs, ringStyle]}>
            {starts.map((s, i) => (
              <Voter key={`${run}-${i}`} index={i} t={t} from={s} color={Colors.primary} reduced={reduced} />
            ))}
          </Animated.View>
          <Animated.View style={[styles.disc, { backgroundColor: Colors.primary }, discStyle]}>
            <Ionicons name="checkmark" size={40} color={Colors.background} />
          </Animated.View>
        </View>
        <Animated.View style={[styles.labelWrap, labelStyle]}>
          <Text style={[styles.title, { color: Colors.text }]} accessibilityRole="header">Quorum reached</Text>
          <Text style={[styles.sub, { color: Colors.textSecondary }]}>This plan is confirmed</Text>
        </Animated.View>
      </View>
    </View>
  );
});

const Voter = memo(function Voter({
  index, t, from, color, reduced,
}: {
  index: number;
  t: SharedValue<number>;
  from: { x: number; y: number };
  color: string;
  reduced: boolean;
}) {
  const a = (index / N) * Math.PI * 2 - Math.PI / 2;
  const to = { x: Math.cos(a) * RING_R, y: Math.sin(a) * RING_R };
  const style = useAnimatedStyle(() => {
    const v = t.get();
    // Staggered arrival; the last voter lands exactly at LOCK_AT.
    const start = 0.04 + (index / N) * 0.14;
    const k = easeOut(seg(v, start, LOCK_AT - start));
    const fly = reduced ? 1 : k;
    const x = from.x + (to.x - from.x) * fly;
    const y = from.y + (to.y - from.y) * fly;
    return {
      opacity: (reduced ? seg(v, 0.05, 0.2) : Math.min(1, k * 3)) * (1 - seg(v, 0.86, 0.14)),
      transform: [{ translateX: x }, { translateY: y }, { scale: 0.6 + 0.4 * k }],
    };
  });
  return <Animated.View style={[styles.dot, { backgroundColor: color }, style]} />;
});

const STAGE = RING_R * 2 + DOT * 2;

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  stage: { width: STAGE, height: STAGE, alignItems: 'center', justifyContent: 'center' },
  dot: {
    position: 'absolute',
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
  },
  disc: {
    width: DISC,
    height: DISC,
    borderRadius: DISC / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ripple: {
    position: 'absolute',
    width: RING_R * 2 + DOT,
    height: RING_R * 2 + DOT,
    borderRadius: RING_R + DOT / 2,
    borderWidth: 1.5,
  },
  labelWrap: { alignItems: 'center', marginTop: 28, gap: 4 },
  title: { fontSize: FontSize.xl, fontWeight: FontWeight.black, letterSpacing: -0.3 },
  sub: { fontSize: FontSize.sm, fontWeight: FontWeight.medium },
});

export default QuorumBurst;
