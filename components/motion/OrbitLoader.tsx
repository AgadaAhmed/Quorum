import React, { memo, useEffect } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useTheme } from '../../lib/ThemeContext';

/**
 * Quorum's loading indicator — a tiny version of the brand mark's orbit.
 * Dots circle and light up in turn, like votes arriving. Drop-in for
 * ActivityIndicator: same `size` ('small' | 'large' | number) and `color`.
 */

const DOTS = 5;
const LINEAR = Easing.linear;

interface Props {
  size?: 'small' | 'large' | number;
  color?: string;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

function OrbitLoader({ size = 'small', color, style, accessibilityLabel = 'Loading' }: Props) {
  const Colors = useTheme();
  const reduced = useReducedMotion();
  const px = typeof size === 'number' ? size : size === 'large' ? 36 : 20;
  const dot = Math.max(3, Math.round(px * 0.2));
  const radius = px / 2 - dot / 2;
  const tint = color ?? Colors.primary;

  const spin = useSharedValue(0);
  const wave = useSharedValue(0);

  useEffect(() => {
    // Opacity-only wave survives reduced motion; the rotation doesn't.
    wave.set(withRepeat(withTiming(DOTS, { duration: 1100, easing: LINEAR }), -1, false));
    if (!reduced) {
      spin.set(withRepeat(withTiming(360, { duration: 1400, easing: LINEAR }), -1, false));
    }
    return () => {
      cancelAnimation(spin);
      cancelAnimation(wave);
    };
  }, [reduced, spin, wave]);

  const spinStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.get()}deg` }] }));

  return (
    <View
      style={[{ width: px, height: px }, style]}
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
    >
      <Animated.View style={[{ width: px, height: px }, spinStyle]}>
        {Array.from({ length: DOTS }, (_, i) => {
          const a = (i / DOTS) * Math.PI * 2 - Math.PI / 2;
          return (
            <WaveDot
              key={i}
              index={i}
              wave={wave}
              color={tint}
              size={dot}
              left={px / 2 + radius * Math.cos(a) - dot / 2}
              top={px / 2 + radius * Math.sin(a) - dot / 2}
            />
          );
        })}
      </Animated.View>
    </View>
  );
}

const WaveDot = memo(function WaveDot({
  index, wave, color, size, left, top,
}: {
  index: number;
  wave: SharedValue<number>;
  color: string;
  size: number;
  left: number;
  top: number;
}) {
  const style = useAnimatedStyle(() => {
    // Distance (around the ring) from the wave head to this dot.
    const d = (wave.get() - index + DOTS) % DOTS;
    const lit = interpolate(d, [0, 0.35, 2.6], [0.35, 1, 0.25], Extrapolation.CLAMP);
    return {
      opacity: lit,
      transform: [{ scale: interpolate(lit, [0.25, 1], [0.7, 1.15], Extrapolation.CLAMP) }],
    };
  });
  return (
    <Animated.View
      style={[
        { position: 'absolute', left, top, width: size, height: size, borderRadius: size / 2, backgroundColor: color },
        style,
      ]}
    />
  );
});

export default memo(OrbitLoader);
