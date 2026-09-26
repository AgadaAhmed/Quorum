import React, { memo, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { FontSize, FontWeight, Radius, type ThemePalette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/ThemeContext';
import RollingNumber from './motion/RollingNumber';

interface Props {
  votes: number;
  required: number;
  label?: string;
}

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);
const SHEEN_W = 48;

function QuorumProgressBar({ votes, required, label }: Props) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const reduced = useReducedMotion();

  // Guard against NaN / negative / missing data.
  const safeVotes = Number.isFinite(votes) ? Math.max(0, votes) : 0;
  const safeRequired = Number.isFinite(required) ? Math.max(1, required) : 1;

  const ratio = Math.min(safeVotes / safeRequired, 1);
  const pct = Math.round(ratio * 100);
  const reached = safeVotes >= safeRequired;
  const nearComplete = ratio >= 0.6 && !reached;

  const progress = useSharedValue(0);
  const breathe = useSharedValue(0);
  const sheen = useSharedValue(0);
  const [trackW, setTrackW] = useState(0);
  const wasReached = useRef(reached);

  useEffect(() => {
    progress.set(reduced ? ratio : withTiming(ratio, { duration: 600, easing: EASE_OUT }));
  }, [ratio, reduced, progress]);

  // Almost there: the track breathes softly until the last votes land.
  useEffect(() => {
    if (!nearComplete || reduced) {
      cancelAnimation(breathe);
      breathe.set(0);
      return;
    }
    breathe.set(
      withRepeat(
        withSequence(
          withTiming(1, { duration: 1100, easing: EASE_IN_OUT }),
          withTiming(0, { duration: 1100, easing: EASE_IN_OUT }),
        ),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(breathe);
  }, [nearComplete, reduced, breathe]);

  // Quorum just reached (not on mount): one bright sweep crosses the bar.
  useEffect(() => {
    if (reached && !wasReached.current && !reduced) {
      sheen.set(0);
      sheen.set(withTiming(1, { duration: 800, easing: EASE_IN_OUT }));
    }
    wasReached.current = reached;
  }, [reached, reduced, sheen]);

  const fillStyle = useAnimatedStyle(() => ({ width: `${2 + progress.get() * 98}%` }));
  const glowStyle = useAnimatedStyle(() => ({ opacity: breathe.get() * 0.35 }));
  const sheenStyle = useAnimatedStyle(() => {
    const s = sheen.get();
    return {
      opacity: interpolate(s, [0, 0.12, 0.85, 1], [0, 0.7, 0.7, 0], Extrapolation.CLAMP),
      transform: [{ translateX: interpolate(s, [0, 1], [-SHEEN_W, trackW], Extrapolation.CLAMP) }],
    };
  });

  // Reached = lighter grey, pending = near-black (distinguished by value, not hue).
  const fillColors: [string, string] = reached
    ? [Colors.secondaryLight, Colors.secondary]
    : [Colors.primaryLight, Colors.primary];

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        {label ? (
          <Text style={styles.label} numberOfLines={1}>{label}</Text>
        ) : (
          <View style={styles.labelRow} accessible accessibilityLabel={`${safeVotes} of ${safeRequired} votes`}>
            <RollingNumber value={safeVotes} style={styles.label} />
            <Text style={styles.label}>{` / ${safeRequired} votes`}</Text>
          </View>
        )}
        <View style={styles.labelRow} accessible accessibilityLabel={`${pct} percent of quorum`}>
          <RollingNumber value={pct} style={[styles.pct, reached && styles.pctReached]} />
          <Text style={[styles.pct, reached && styles.pctReached]}>%</Text>
        </View>
      </View>
      <View
        style={styles.track}
        onLayout={(e) => setTrackW(e.nativeEvent.layout.width)}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: pct }}
      >
        {nearComplete && (
          <Animated.View style={[styles.glowLayer, { backgroundColor: Colors.primary }, glowStyle]} />
        )}
        <Animated.View style={[styles.fill, fillStyle]}>
          <LinearGradient
            colors={fillColors}
            start={GRADIENT_START}
            end={GRADIENT_END}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
        <Animated.View
          pointerEvents="none"
          style={[styles.sheen, { backgroundColor: Colors.background }, sheenStyle]}
        />
      </View>
    </View>
  );
}

const GRADIENT_START = { x: 0, y: 0 };
const GRADIENT_END = { x: 1, y: 0 };

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  container: { gap: 6 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  labelRow: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  label: { flexShrink: 1, fontSize: FontSize.xs, color: Colors.textMuted, fontWeight: FontWeight.medium },
  pct: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.text },
  pctReached: { color: Colors.secondaryLight },
  track: {
    height: 6,
    borderRadius: Radius.xs,
    backgroundColor: Colors.surfaceBright,
    overflow: 'hidden',
    position: 'relative',
  },
  fill: {
    height: 6,
    borderRadius: Radius.xs,
    overflow: 'hidden',
  },
  glowLayer: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: Radius.xs,
  },
  sheen: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: SHEEN_W,
    borderRadius: Radius.xs,
  },
});

export default memo(QuorumProgressBar);
