import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { type ThemePalette } from '../lib/theme';
import { useThemedStyles } from '../lib/ThemeContext';

/**
 * A small red notification badge, absolutely positioned over its parent's
 * top-right by default. Red is the one "alert" hue in the app (Colors.notification) —
 * a deliberate, badge-only exception to the monochrome design system.
 *
 * Pass `count` to show a number (capped at "9+"); omit it for a plain dot.
 * The parent must establish a positioning context (it usually already does, as
 * an icon wrapper) — otherwise pass `style` to place it.
 */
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
    <View
      style={[showCount ? styles.badge : styles.dot, style]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {showCount && (
        <Text style={styles.text}>{count > 9 ? '9+' : count}</Text>
      )}
    </View>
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
