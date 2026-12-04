// Nothing here yet — and one clear next step. The icon floats gently; the
// words and button arrive one after another.
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/ThemeContext';

type Action = { label: string; onPress: () => void };
type Props = {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body?: string;
  primary?: Action;
  secondary?: Action;
};

const enter = (i: number) => FadeInDown.delay(80 + i * 70).springify().damping(18).stiffness(160);

export default function EmptyState({ icon, title, body, primary, secondary }: Props) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const reduced = useReducedMotion();
  const float = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    float.value = withRepeat(withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [reduced, float]);
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -6 * float.value }] }));
  const e = (i: number) => (reduced ? undefined : enter(i));

  return (
    <View style={styles.wrap}>
      <Animated.View style={[styles.iconWrap, iconStyle]}>
        <Ionicons name={icon} size={30} color={Colors.textMuted} />
      </Animated.View>
      <Animated.Text entering={e(0)} style={styles.title}>{title}</Animated.Text>
      {!!body && <Animated.Text entering={e(1)} style={styles.body}>{body}</Animated.Text>}
      {primary && (
        <Animated.View entering={e(2)}>
          <Pressable
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
            onPress={primary.onPress}
            accessibilityRole="button"
          >
            <Text style={styles.primaryText}>{primary.label}</Text>
          </Pressable>
        </Animated.View>
      )}
      {secondary && (
        <Animated.View entering={e(3)}>
          <Pressable style={({ pressed }) => [styles.secondary, pressed && styles.pressed]} onPress={secondary.onPress} accessibilityRole="button">
            <Text style={styles.secondaryText}>{secondary.label}</Text>
          </Pressable>
        </Animated.View>
      )}
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  wrap: { alignItems: 'center', paddingVertical: Spacing.xl, paddingHorizontal: Spacing.lg, gap: Spacing.sm },
  iconWrap: {
    width: 64, height: 64, borderRadius: 32, borderWidth: 1, borderColor: Colors.border,
    alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.xs,
  },
  title: { fontSize: FontSize.lg, fontWeight: FontWeight.black, color: Colors.text, textAlign: 'center' },
  body: { fontSize: FontSize.sm, color: Colors.textSecondary, textAlign: 'center', maxWidth: 300, lineHeight: 20 },
  primary: {
    marginTop: Spacing.sm, backgroundColor: Colors.text, paddingVertical: 12, paddingHorizontal: 20,
    borderRadius: Radius.md, minHeight: 48, justifyContent: 'center',
  },
  pressed: { opacity: 0.85 },
  primaryText: { color: Colors.background, fontSize: FontSize.md, fontWeight: FontWeight.bold, textAlign: 'center' },
  secondary: { paddingVertical: 10, paddingHorizontal: 16, minHeight: 44, justifyContent: 'center' },
  secondaryText: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.semibold, textDecorationLine: 'underline' },
});
