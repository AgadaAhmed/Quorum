import React from 'react';
import { StyleSheet, Text, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { Keyframe } from 'react-native-reanimated';

/**
 * A short label ("+1") that rises and fades — your vote visibly joining the
 * tally. Mount it with a new `key` each time to replay. Absolutely positioned;
 * the parent places it. Decorative, so it's hidden from screen readers
 * (the rolling count already announces the change).
 */

const RISE = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: 6 }, { scale: 0.8 }] },
  20: { opacity: 1, transform: [{ translateY: -4 }, { scale: 1.1 }] },
  70: { opacity: 1, transform: [{ translateY: -18 }, { scale: 1 }] },
  100: { opacity: 0, transform: [{ translateY: -28 }, { scale: 1 }] },
}).duration(750);

export default function FloatUp({
  label = '+1',
  style,
  textStyle,
}: {
  label?: string;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}) {
  return (
    <Animated.View
      entering={RISE}
      style={[styles.wrap, style]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Text style={textStyle}>{label}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Ends fully transparent; the keyframe's final opacity holds after it finishes.
  wrap: { position: 'absolute', opacity: 0 },
});
