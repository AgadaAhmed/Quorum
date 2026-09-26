import React from 'react';
import { StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Keyframe } from 'react-native-reanimated';
import { type ThemePalette } from '../lib/theme';
import { useThemedStyles } from '../lib/ThemeContext';

/**
 * A small red notification badge, absolutely positioned over its parent's
 * top-right by default. It pops in (overshoots, then settles) the moment
 * something new arrives, so the eye catches it without a looping animation. Red is the one "alert" hue in the app (Colors.notification) —
 * a deliberate, badge-only exception to the monochrome design system.
 *
 * Pass `count` to show a number (capped at "9+"); omit it for a plain dot.
 * The parent must establish a positioning context (it usually already does, as
 * an icon wrapper) — otherwise pass `style` to place it.
 */
// Module scope: layout-animation builders shouldn't be rebuilt per render.
const POP_IN = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.5 }] },
  60: { opacity: 1, transform: [{ scale: 1.2 }] },
  100: { opacity: 1, transform: [{ scale: 1 }] },
}).duration(260);

export default function NotificationDot({
  count,
  style,
}: {
  count?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useThemedStyles(makeStyles);
  const showCount = typeof count === 'number' && count > 0;

  return (
    <Animated.View
      entering={POP_IN}
      style={[showCount ? styles.badge : styles.dot, style]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {showCount && (
        <Text style={styles.text}>{count > 9 ? '9+' : count}</Text>
      )}
    </Animated.View>
  );
}

const makeStyles = (Colors: ThemePalette) =>
  StyleSheet.create({
    // Plain dot — used when we only need to signal "there's something new".
    dot: {
      position: 'absolute',
      top: -1,
      right: -1,
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: Colors.notification,
      borderWidth: 1.5,
      borderColor: Colors.background,
    },
    // Count badge — used where a number is meaningful (e.g. friend requests).
    badge: {
      position: 'absolute',
      top: -4,
      right: -6,
      minWidth: 16,
      height: 16,
      borderRadius: 8,
      paddingHorizontal: 3,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: Colors.notification,
      borderWidth: 1.5,
      borderColor: Colors.background,
    },
    text: {
      color: Colors.notificationText,
      fontSize: 9,
      fontWeight: '800',
      lineHeight: 11,
    },
  });
