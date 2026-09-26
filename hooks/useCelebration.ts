import { useCallback, useRef } from 'react';
import { Animated } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../lib/ThemeContext';
import type { ConfettiRef } from '../components/ConfettiParticles';

/**
 * Reusable success celebration: a success haptic, a high-contrast monochrome
 * confetti burst (if a confetti ref is passed), and a glow-pulse in the theme's
 * primary tone you can bind to the triggering button via `glowStyle`.
 * Strictly monochrome — no accent hue.
 */
export function useCelebration() {
  const Colors = useTheme();
  const glow = useRef(new Animated.Value(0)).current;

  const glowStyle = {
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0, 0.9] }),
    shadowRadius: glow.interpolate({ inputRange: [0, 1], outputRange: [0, 18] }),
    elevation: glow.interpolate({ inputRange: [0, 1], outputRange: [0, 12] }),
    transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] }) }],
  };

  const celebrate = useCallback(
    (confettiRef?: React.RefObject<ConfettiRef | null>) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      confettiRef?.current?.fire({ accent: true });
      glow.stopAnimation();
      glow.setValue(0);
      Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 180, useNativeDriver: false }),
        Animated.timing(glow, { toValue: 0, duration: 560, useNativeDriver: false }),
      ]).start();
    },
    [glow]
  );

  return { celebrate, glowStyle };
}
