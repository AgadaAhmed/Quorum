import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Animated, StyleSheet, TouchableOpacity, View, ViewStyle } from 'react-native';
import { Radius, Spacing, blockShadow, type ThemePalette } from '../lib/theme';
import { useTheme, useThemeDesign, useThemedStyles } from '../lib/ThemeContext';

interface Props {
  children: React.ReactNode;
  index?: number;
  onPress?: () => void;
  onLongPress?: () => void;
  style?: ViewStyle | ViewStyle[];
  /** Accent color for the top bar / border tint. Accepts a 6-digit hex (#rrggbb). */
  accentColor?: string;
  accessibilityLabel?: string;
}

function AnimatedCard({
  children,
  index = 0,
  onPress,
  onLongPress,
  style,
  accentColor,
  accessibilityLabel,
}: Props) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(16)).current;
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const delay = Math.min(index * 60, 240);
    const animation = Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 300, delay, useNativeDriver: true }),
      Animated.spring(translateY, { toValue: 0, tension: 90, friction: 13, delay, useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [index, opacity, translateY]);

  const handlePressIn = useCallback(() => {
    Animated.spring(scale, { toValue: 0.98, useNativeDriver: true, speed: 80, bounciness: 2 }).start();
  }, [scale]);

  const handlePressOut = useCallback(() => {
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 45, bounciness: 10 }).start();
  }, [scale]);

  // The website look: a section, not a box — a rule across the top and room
  // below, so a screen of cards reads as one page. Design themes keep the box.
  const open = Boolean(useThemeDesign().outlineFills);
  const accent = accentColor || Colors.primary;
  const isArchived = accentColor === Colors.textMuted;

  const accentStyle = useMemo(() => [styles.topAccent, { backgroundColor: accent }], [accent]);
  const animatedStyle = useMemo(
    () => ({ opacity, transform: [{ translateY }, { scale }] }),
    [opacity, translateY, scale],
  );

  const content = (
    <Animated.View
      style={[
        open ? [styles.cardOpen, { borderTopColor: accent }] : styles.card,
        isArchived && styles.cardArchived,
        style,
        animatedStyle,
      ]}
    >
      {!open && <View style={accentStyle} />}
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
        {content}
      </TouchableOpacity>
    );
  }
  return content;
}

export default React.memo(AnimatedCard);

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  card: {
    backgroundColor: Colors.backgroundAlt,
    borderRadius: Radius.md,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    marginBottom: Spacing.sm,
    overflow: 'hidden',
    // A website block: 2px ink border and a hard offset shadow.
    borderWidth: 2,
    borderColor: Colors.border,
    ...blockShadow(Colors),
  },
  cardOpen: {
    paddingTop: Spacing.md,
    paddingBottom: Spacing.lg,
    borderTopWidth: 4, // 2px after the website design halves it
  },
  cardArchived: { opacity: 0.55 },
  topAccent: { position: 'absolute', top: 0, left: 0, right: 0, height: 2 },
});
