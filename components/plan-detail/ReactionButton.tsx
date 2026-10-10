import React, { useEffect, useRef } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import PressableScale from '../motion/PressableScale';
import { FontSize, Radius, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';
import { REACTION_ICON } from './shared';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

const ReactionButton = React.memo(function ReactionButton({
  emoji, count, reacted, onPress, onLongPress,
}: {
  emoji: string; count: number; reacted: boolean; onPress: (emoji: string) => void;
  /** Press and hold → who reacted. */
  onLongPress?: (emoji: string) => void;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const reduced = useReducedMotion();
  const pop = useSharedValue(1);
  const wasReacted = useRef(reacted);

  // Pop only when *you* just reacted (not on mount, not when un-reacting).
  useEffect(() => {
    if (reacted && !wasReacted.current && !reduced) {
      pop.set(
        withSequence(
          withTiming(1.35, { duration: 110, easing: EASE_OUT }),
          withSpring(1, { duration: 300, dampingRatio: 0.5 }),
        ),
      );
    }
    wasReacted.current = reacted;
  }, [reacted, reduced, pop]);

  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));

  return (
    <PressableScale
      style={[styles.reactionBtn, reacted && styles.reactionBtnActive]}
      pressedScale={0.94}
      onPress={() => onPress(emoji)}
      onLongPress={onLongPress ? () => onLongPress(emoji) : undefined}
      accessibilityRole="button"
      accessibilityLabel={`React ${emoji}${count > 0 ? `, ${count}` : ''}`}
      accessibilityHint={onLongPress ? 'Press and hold to see who reacted' : undefined}
      accessibilityState={{ selected: reacted }}
    >
      <Animated.View style={popStyle}>
        <Ionicons name={REACTION_ICON[emoji] ?? 'ellipse'} size={15} color={reacted ? Colors.primary : Colors.text} />
      </Animated.View>
      {count > 0 && <Text style={[styles.reactionCount, reacted && styles.reactionCountActive]}>{count}</Text>}
    </PressableScale>
  );
});

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  reactionBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6,
    borderRadius: Radius.md, backgroundColor: Colors.background, borderWidth: 2, borderColor: Colors.border,
  },
  reactionBtnActive: { backgroundColor: Colors.primary + '22', borderColor: Colors.primary },
  reactionCount: { fontSize: FontSize.sm, color: Colors.textSecondary, fontWeight: '600' },
  reactionCountActive: { color: Colors.primary },
});

export default ReactionButton;
