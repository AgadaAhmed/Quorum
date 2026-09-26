import React, { memo, useEffect } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

/**
 * A number whose digits roll like an odometer when it changes — used for vote
 * counts and quorum percentages so a new vote *arrives* instead of blinking in.
 * Each place value is its own column, so 9 → 10 rolls the ones and adds a tens.
 */

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

interface Props {
  value: number;
  style?: StyleProp<TextStyle>;
}

function RollingNumber({ value, style }: Props) {
  const flat = StyleSheet.flatten(style) ?? {};
  const fontSize = flat.fontSize ?? 14;
  const lineHeight = flat.lineHeight ?? Math.round(fontSize * 1.3);
  const text = String(Math.max(0, Math.round(value)));
  const places = text.split('');

  return (
    <View style={styles.row} accessible accessibilityLabel={text}>
      {places.map((d, i) => (
        <DigitColumn
          // Keyed by place from the right, so the ones column stays the ones column.
          key={places.length - i}
          digit={Number(d)}
          lineHeight={lineHeight}
          style={[flat, { lineHeight }]}
        />
      ))}
    </View>
  );
}

const DigitColumn = memo(function DigitColumn({
  digit, lineHeight, style,
}: { digit: number; lineHeight: number; style: StyleProp<TextStyle> }) {
  const reduced = useReducedMotion();
  const y = useSharedValue(-digit * lineHeight);

  useEffect(() => {
    const to = -digit * lineHeight;
    y.set(reduced ? to : withTiming(to, { duration: 450, easing: EASE_OUT }));
  }, [digit, lineHeight, reduced, y]);

  const rollStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));

  return (
    <View style={[styles.column, { height: lineHeight }]} importantForAccessibility="no-hide-descendants">
      {/* Invisible sizer: gives the column the current digit's width. */}
      <Text style={[style, styles.sizer]} allowFontScaling={false}>{digit}</Text>
      <Animated.View style={[styles.strip, rollStyle]}>
        {DIGITS.map((n) => (
          <Text key={n} style={[style, { height: lineHeight, textAlign: 'center' }]} allowFontScaling={false}>
            {n}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  column: { overflow: 'hidden' },
  sizer: { opacity: 0 },
  strip: { position: 'absolute', top: 0, left: 0, right: 0 },
});

export default memo(RollingNumber);
