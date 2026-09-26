import React, { memo, useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  Extrapolation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Fonts, FontWeight } from '../../lib/theme';
import { useTheme } from '../../lib/ThemeContext';

/**
 * The Quorum brand mark, alive.
 *
 * A ring of "voters" orbits the Q. They light up one at a time — each vote
 * arriving — and once the last one lands the quorum is reached: the Q pulses
 * and a ripple leaves the mark. Then the votes fade and the loop starts over.
 * An outer ring of fainter dots drifts the other way for depth.
 *
 * Everything runs on the UI thread (Reanimated shared values), so it keeps
 * moving while JS is busy signing the user in. Reduced motion: no rotation,
 * no ripple, all votes shown lit.
 */

const VOTERS = 8;          // inner orbit — the votes that make quorum
const DRIFTERS = 12;       // outer orbit — ambient
const STEP_MS = 320;       // time between votes landing
const HOLD = 2.2;          // extra cycle units after quorum (pulse + fade)
const CYCLE = VOTERS + HOLD;
const LINEAR = Easing.linear;

interface Props {
  /** Overall diameter of the mark (orbits included). */
  size?: number;
}

function QuorumMark({ size = 148 }: Props) {
  const Colors = useTheme();
  const reduced = useReducedMotion();

  const progress = useSharedValue(reduced ? VOTERS : 0);
  const spinInner = useSharedValue(0);
  const spinOuter = useSharedValue(0);

  useEffect(() => {
    if (reduced) {
      progress.set(VOTERS);
      return;
    }
    progress.set(0);
    progress.set(withRepeat(withTiming(CYCLE, { duration: CYCLE * STEP_MS, easing: LINEAR }), -1, false));
    spinInner.set(withRepeat(withTiming(360, { duration: 16000, easing: LINEAR }), -1, false));
    spinOuter.set(withRepeat(withTiming(-360, { duration: 28000, easing: LINEAR }), -1, false));
    return () => {
      cancelAnimation(progress);
      cancelAnimation(spinInner);
      cancelAnimation(spinOuter);
    };
  }, [reduced, progress, spinInner, spinOuter]);

  const geo = useMemo(() => {
    const disc = size * 0.54;
    const ring = size * 0.68;
    const innerR = size * 0.4;
    const outerR = size * 0.48;
    const voterDot = Math.max(4, size * 0.052);
    const drifterDot = Math.max(2, size * 0.022);
    return { disc, ring, innerR, outerR, voterDot, drifterDot };
  }, [size]);

  const innerSpinStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spinInner.get()}deg` }],
  }));
  const outerSpinStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spinOuter.get()}deg` }],
  }));

  // Q pulses the moment the last vote lands.
  const discStyle = useAnimatedStyle(() => ({
    transform: [
      {
        scale: interpolate(
          progress.get(),
          [VOTERS - 0.05, VOTERS + 0.3, VOTERS + 1],
          [1, 1.08, 1],
          Extrapolation.CLAMP,
        ),
      },
    ],
  }));

  // One ripple leaves the mark at quorum.
  const rippleStyle = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      opacity: interpolate(p, [VOTERS, VOTERS + 0.15, VOTERS + 1.4], [0, 0.55, 0], Extrapolation.CLAMP),
      transform: [{ scale: interpolate(p, [VOTERS, VOTERS + 1.4], [1, 1.45], Extrapolation.CLAMP) }],
    };
  });

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {/* Outer drifting orbit */}
      <Animated.View style={[StyleSheet.absoluteFill, outerSpinStyle]} pointerEvents="none">
        {Array.from({ length: DRIFTERS }, (_, i) => (
          <OrbitDot
            key={i}
            angle={(i / DRIFTERS) * 360}
            radius={geo.outerR}
            size={geo.drifterDot}
            center={size / 2}
            color={Colors.textMuted}
            opacity={i % 3 === 0 ? 0.55 : 0.28}
          />
        ))}
      </Animated.View>

      {/* Quorum ripple */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.abs,
          {
            width: geo.ring,
            height: geo.ring,
            borderRadius: geo.ring / 2,
            borderWidth: 1.5,
            borderColor: Colors.primary,
          },
          rippleStyle,
        ]}
      />

      {/* Static ring */}
      <View
        pointerEvents="none"
        style={[
          styles.abs,
          {
            width: geo.ring,
            height: geo.ring,
            borderRadius: geo.ring / 2,
            borderWidth: 1,
            borderColor: Colors.primaryBorder,
          },
        ]}
      />

      {/* Voter orbit */}
      <Animated.View style={[StyleSheet.absoluteFill, innerSpinStyle]} pointerEvents="none">
        {Array.from({ length: VOTERS }, (_, i) => (
          <VoterDot
            key={i}
            index={i}
            progress={progress}
            angle={(i / VOTERS) * 360}
            radius={geo.innerR}
            size={geo.voterDot}
            center={size / 2}
            color={Colors.primary}
          />
        ))}
      </Animated.View>

      {/* The Q */}
      <Animated.View
        style={[
          styles.disc,
          { width: geo.disc, height: geo.disc, borderRadius: geo.disc / 2, backgroundColor: Colors.primary },
          discStyle,
        ]}
      >
        <Text
          allowFontScaling={false}
          style={{
            fontFamily: Fonts.headingBold,
            fontWeight: FontWeight.heavy,
            fontSize: geo.disc * 0.5,
            lineHeight: geo.disc * 0.58,
            color: Colors.background,
          }}
        >
          Q
        </Text>
      </Animated.View>
    </View>
  );
}

function position(angle: number, radius: number, center: number, dot: number) {
  const rad = (angle * Math.PI) / 180;
  return {
    left: center + radius * Math.cos(rad) - dot / 2,
    top: center + radius * Math.sin(rad) - dot / 2,
    width: dot,
    height: dot,
    borderRadius: dot / 2,
  };
}

const OrbitDot = memo(function OrbitDot({
  angle, radius, size, center, color, opacity,
}: { angle: number; radius: number; size: number; center: number; color: string; opacity: number }) {
  return <View style={[styles.abs, position(angle, radius, center, size), { backgroundColor: color, opacity }]} />;
});

const VoterDot = memo(function VoterDot({
  index, progress, angle, radius, size, center, color,
}: {
  index: number;
  progress: SharedValue<number>;
  angle: number;
  radius: number;
  size: number;
  center: number;
  color: string;
}) {
  const style = useAnimatedStyle(() => {
    const p = progress.get();
    // 0 → 1 as this vote lands, then back to 0 as the cycle fades out.
    const on = interpolate(p, [index, index + 0.45], [0, 1], Extrapolation.CLAMP);
    const off = interpolate(p, [VOTERS + 1.2, CYCLE], [1, 0], Extrapolation.CLAMP);
    const lit = on * off;
    const pop = interpolate(p, [index, index + 0.2, index + 0.45], [0.7, 1.35, 1], Extrapolation.CLAMP);
    return {
      opacity: 0.22 + 0.78 * lit,
      transform: [{ scale: lit > 0 && p < VOTERS + 1.2 ? pop : 0.7 + 0.3 * lit }],
    };
  });
  return (
    <Animated.View
      style={[styles.abs, position(angle, radius, center, size), { backgroundColor: color }, style]}
    />
  );
});

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  disc: { alignItems: 'center', justifyContent: 'center' },
});

export default memo(QuorumMark);
