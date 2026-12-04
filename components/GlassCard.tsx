import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Animated, StyleSheet, TouchableOpacity, ViewStyle } from 'react-native';
import { Radius, Spacing, blockShadow, type ThemePalette } from '../lib/theme';
import { useThemedStyles } from '../lib/ThemeContext';

interface Props {
  children: React.ReactNode;
  index?: number;
  onPress?: () => void;
  onLongPress?: () => void;
  style?: ViewStyle | ViewStyle[];
  /** No longer used — cards are monochrome ink blocks like the website. Kept so callers compile. */
  glowColor?: string;
  noAnimate?: boolean;
  accessibilityLabel?: string;
}

function GlassCard({
  children,
  index = 0,
  onPress,
  onLongPress,
  style,
  noAnimate = false,
  accessibilityLabel,
}: Props) {
  const styles = useThemedStyles(makeStyles);
  const opacity = useRef(new Animated.Value(noAnimate ? 1 : 0)).current;
  const translateY = useRef(new Animated.Value(noAnimate ? 0 : 16)).current;
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (noAnimate) return;
    const delay = Math.min(index * 55, 220);
    const animation = Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 240, delay, useNativeDriver: true }),
      Animated.spring(translateY, { toValue: 0, tension: 100, friction: 14, delay, useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [index, noAnimate, opacity, translateY]);

  const handlePressIn = useCallback(() => {
    Animated.spring(scale, { toValue: 0.98, useNativeDriver: true, speed: 80, bounciness: 2 }).start();
  }, [scale]);

  const handlePressOut = useCallback(() => {
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 50, bounciness: 12 }).start();
  }, [scale]);


  const animatedStyle = useMemo(
    () => ({ opacity, transform: [{ translateY }, { scale }] }),
    [opacity, translateY, scale],
  );

  const inner = (
    <Animated.View style={[styles.card, style, animatedStyle]}>
      {children}
    </Animated.View>
  );

  if (onPress || onLongPress) {
    return (
      <TouchableOpacity
        activeOpacity={1}
        onPress={onPress}
        onLongPress={onLongPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
      >
        {inner}
      </TouchableOpacity>
    );
  }
  return inner;
}

export default React.memo(GlassCard);

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  // A website block: 2px ink border and a hard offset shadow.
  card: {
    backgroundColor: Colors.backgroundAlt,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.border,
    ...blockShadow(Colors),
    overflow: 'hidden',
    marginBottom: Spacing.sm,
  },
});
