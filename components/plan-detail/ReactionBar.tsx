import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { Keyframe } from 'react-native-reanimated';
import PressableScale from '../motion/PressableScale';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';
import { REACTION_ICON } from './shared';

/**
 * The press-and-hold reaction picker for a plan. The bar pops up from the
 * middle of the screen and its options spring in one after another.
 * Tapping one toggles your reaction and closes the bar; tapping outside closes it.
 */

const BAR_IN = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.9 }, { translateY: 12 }] },
  100: { opacity: 1, transform: [{ scale: 1 }, { translateY: 0 }] },
}).duration(200);

// One builder per slot so the stagger lives at module scope.
const OPTION_IN = [0, 1, 2, 3, 4, 5].map((i) =>
  new Keyframe({
    0: { opacity: 0, transform: [{ scale: 0.4 }, { translateY: 10 }] },
    65: { opacity: 1, transform: [{ scale: 1.18 }, { translateY: -2 }] },
    100: { opacity: 1, transform: [{ scale: 1 }, { translateY: 0 }] },
  })
    .duration(260)
    .delay(60 + i * 40),
);

export default function ReactionBar({
  visible,
  reactions,
  mine,
  onPick,
  onClose,
}: {
  visible: boolean;
  reactions: readonly string[];
  /** Reactions the current user has already given (shown filled). */
  mine: (key: string) => boolean;
  onPick: (key: string) => void;
  onClose: () => void;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose} accessibilityLabel="Close reactions">
        {visible && (
          <Animated.View entering={BAR_IN} style={styles.bar}>
            <Text style={styles.hint}>React to this plan</Text>
            <View style={styles.row}>
              {reactions.map((key, i) => {
                const active = mine(key);
                return (
                  <Animated.View key={key} entering={OPTION_IN[i] ?? OPTION_IN[0]}>
                    <PressableScale
                      pressedScale={0.9}
                      style={[styles.option, active && styles.optionActive]}
                      onPress={() => onPick(key)}
                      accessibilityRole="button"
                      accessibilityLabel={`React ${key}`}
                      accessibilityState={{ selected: active }}
                    >
                      <Ionicons
                        name={REACTION_ICON[key] ?? 'ellipse'}
                        size={24}
                        color={active ? Colors.background : Colors.text}
                      />
                    </PressableScale>
                  </Animated.View>
                );
              })}
            </View>
          </Animated.View>
        )}
      </Pressable>
    </Modal>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: Colors.overlayLight,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  bar: {
    backgroundColor: Colors.backgroundAlt,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    paddingVertical: Spacing.sm + 2,
    paddingHorizontal: Spacing.md,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  hint: {
    fontSize: FontSize.xs,
    fontWeight: FontWeight.bold,
    color: Colors.textMuted,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  row: { flexDirection: 'row', gap: Spacing.xs + 2 },
  option: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  optionActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
});
