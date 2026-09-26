import React, { useEffect, useRef } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Animated, {
  Keyframe,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { FontSize, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';
import { ChecklistItem, HIT_SLOP } from './shared';

// The check springs in from small (never from 0) with a slight overshoot.
const CHECK_IN = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.4 }, { rotate: '-20deg' }] },
  70: { opacity: 1, transform: [{ scale: 1.15 }, { rotate: '4deg' }] },
  100: { opacity: 1, transform: [{ scale: 1 }, { rotate: '0deg' }] },
}).duration(260);

const ChecklistRow = React.memo(function ChecklistRow({
  item, isLast, completerName, canDelete, onToggle, onDelete,
}: {
  item: ChecklistItem & { id: string };
  isLast: boolean;
  completerName: string | null;
  canDelete: boolean;
  onToggle: (id: string, completedBy: string | null) => void;
  onDelete: (id: string) => void;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const isDone = !!item.completedBy;
  const reduced = useReducedMotion();
  const bump = useSharedValue(1);
  const wasDone = useRef(isDone);

  // Ticking an item off gives the circle a quick squash-and-settle.
  useEffect(() => {
    if (isDone && !wasDone.current && !reduced) {
      bump.set(withSequence(withTiming(0.82, { duration: 90 }), withSpring(1, { duration: 320, dampingRatio: 0.45 })));
    }
    wasDone.current = isDone;
  }, [isDone, reduced, bump]);
  const bumpStyle = useAnimatedStyle(() => ({ transform: [{ scale: bump.get() }] }));
  return (
    <TouchableOpacity
      style={[styles.checklistItem, isLast && styles.noBorderBottom]}
      onPress={() => {
        if (!isDone) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onToggle(item.id, item.completedBy);
      }}
      activeOpacity={0.7}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: isDone }}
      accessibilityLabel={item.text}
    >
      <Animated.View style={[styles.checklistCircle, isDone && styles.checklistCircleDone, bumpStyle]}>
        {isDone && (
          <Animated.View entering={wasDone.current ? undefined : CHECK_IN}>
            <Ionicons name="checkmark" size={12} color={Colors.background} />
          </Animated.View>
        )}
      </Animated.View>
      <View style={styles.flex1}>
        <Text style={[styles.checklistItemText, isDone && styles.checklistItemTextDone]}>{item.text}</Text>
        {isDone && completerName && <Text style={styles.checklistCompletedBy}>Done by {completerName}</Text>}
      </View>
      {canDelete && (
        <TouchableOpacity
          onPress={() => onDelete(item.id)}
          hitSlop={HIT_SLOP}
          accessibilityRole="button"
          accessibilityLabel="Delete checklist item"
        >
          <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
        </TouchableOpacity>
      )}
    </TouchableOpacity>
  );
});

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  flex1: { flex: 1 },
  noBorderBottom: { borderBottomWidth: 0 },
  checklistItem: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: Colors.border + '55',
  },
  checklistCircle: {
    width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: Colors.border,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  checklistCircleDone: { backgroundColor: Colors.success, borderColor: Colors.success },
  checklistItemText: { fontSize: FontSize.md, color: Colors.text, fontWeight: '500' },
  checklistItemTextDone: { textDecorationLine: 'line-through', color: Colors.textMuted },
  checklistCompletedBy: { fontSize: FontSize.xs, color: Colors.success, marginTop: 2, fontWeight: '600' },
});

export default ChecklistRow;
