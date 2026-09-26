import React, { useCallback } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

/**
 * Press feedback for anything tappable: shrinks to 0.97 on press-in, back on
 * release, 120ms strong ease-out. Subtle on purpose — these get tapped tens of
 * times a day. Feedback lands on press-IN; the action still commits on press.
 * Reduced motion: no scale (the platform press state is enough).
 */

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const TIMING = { duration: 120, easing: EASE_OUT };

type Props = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
  /** Pressed scale. Keep within 0.95–0.98. */
  pressedScale?: number;
  children?: React.ReactNode;
};

export default function PressableScale({
  style,
  pressedScale = 0.97,
  onPressIn,
  onPressOut,
  children,
  ...rest
}: Props) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);

  const handleIn = useCallback<NonNullable<PressableProps['onPressIn']>>(
    (e) => {
      if (!reduced) scale.set(withTiming(pressedScale, TIMING));
      onPressIn?.(e);
    },
    [reduced, pressedScale, scale, onPressIn],
  );
  const handleOut = useCallback<NonNullable<PressableProps['onPressOut']>>(
    (e) => {
      scale.set(withTiming(1, TIMING));
      onPressOut?.(e);
    },
    [scale, onPressOut],
  );

  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  return (
    <Pressable onPressIn={handleIn} onPressOut={handleOut} pressRetentionOffset={16} {...rest}>
      <Animated.View style={[style, animated]}>{children}</Animated.View>
    </Pressable>
  );
}
