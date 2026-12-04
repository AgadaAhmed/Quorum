// Long-press a plan: quick actions in a sheet that springs up and drags away.
// Home shows your plan's actions; Discover shows Join / View / Share.
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { Ionicons } from '@expo/vector-icons';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';
import { rsvpOf, type RsvpChoice } from '../../lib/rsvpCore';
import { Plan } from './shared';

type Common = {
  plan: Plan | null;
  uid: string;
  /** Called to close; the sheet then animates itself away. */
  onClose: () => void;
  onView: (id: string) => void;
  onShare?: (plan: Plan) => void;
};
type HomeProps = Common & {
  mode?: 'home';
  isPinned: boolean;
  isArchived: boolean;
  onRsvp?: (plan: Plan, choice: RsvpChoice) => void;
  onChat: (id: string, title: string) => void;
  onPin: (id: string) => void;
  onUnpin: (id: string) => void;
  onArchive: (id: string) => void;
  onUnarchive: (id: string) => void;
  onDelete: (plan: Plan) => void;
  onLeave: (plan: Plan) => void;
};
type DiscoverProps = Common & { mode: 'discover'; joined: boolean; onJoin: (plan: Plan) => void };
type Props = HomeProps | DiscoverProps;

const OPEN = { damping: 20, stiffness: 220 };

type RowProps = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  danger?: boolean;
  active?: boolean;
};

function Row({ icon, label, onPress, danger, active }: RowProps) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      style={({ pressed }) => [styles.contextRow, pressed && styles.rowPressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={active ? { selected: true } : undefined}
    >
      <Ionicons name={icon} size={20} color={danger ? Colors.error : Colors.text} />
      <Text style={[styles.contextLabel, danger && styles.contextLabelStrong, active && styles.active]}>{label}</Text>
      {active && <Ionicons name="checkmark" size={18} color={Colors.text} style={styles.check} />}
    </Pressable>
  );
}

export default function ContextSheet(props: Props) {
  const { plan, onClose } = props;
  const styles = useThemedStyles(makeStyles);
  const reduced = useReducedMotion();
  const { height } = useWindowDimensions();
  const y = useSharedValue(height);
  const dim = useSharedValue(0);
  // Keep the last plan on screen while the sheet animates out.
  const [shown, setShown] = useState<Plan | null>(plan);

  useEffect(() => {
    if (plan) {
      setShown(plan);
      y.value = height;
      y.value = reduced ? withTiming(0, { duration: 150 }) : withSpring(0, OPEN);
      dim.value = withTiming(1, { duration: 200 });
    } else {
      dim.value = withTiming(0, { duration: 180 });
      y.value = withTiming(height * 0.6, { duration: 200 }, (done) => { if (done) runOnJS(setShown)(null); });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan]);

  // Close first, then act (so the sheet is already leaving).
  const act = (fn: () => void) => () => { onClose(); fn(); };

  const pan = Gesture.Pan()
    .onUpdate((e) => { y.value = Math.max(0, e.translationY); })
    .onEnd((e) => {
      if (e.translationY > 90 || e.velocityY > 800) runOnJS(onClose)();
      else y.value = withSpring(0, OPEN);
    });

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const dimStyle = useAnimatedStyle(() => ({ opacity: dim.value }));

  const p = plan ?? shown;
  return (
    <Modal visible={!!p} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={styles.fill}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.contextOverlay, dimStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        </Animated.View>
        <View style={styles.bottom} pointerEvents="box-none">
          <GestureDetector gesture={pan}>
            <Animated.View style={[styles.contextSheet, sheetStyle]}>
              <View style={styles.contextHandle} />
              {p && (
                <>
                  <Text style={styles.contextTitle} numberOfLines={1}>{p.title}</Text>
                  <View style={styles.contextDivider} />
                  {props.mode === 'discover' ? (
                    <>
                      {!props.joined && <Row icon="add-circle-outline" label="Join" onPress={act(() => props.onJoin(p))} />}
                      <Row icon="eye-outline" label="View Plan" onPress={act(() => props.onView(p.id))} />
                      {props.onShare && <Row icon="share-outline" label="Share" onPress={act(() => props.onShare!(p))} />}
                    </>
                  ) : (
                    <HomeRows p={p} {...props} act={act} />
                  )}
                </>
              )}
            </Animated.View>
          </GestureDetector>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

function HomeRows({ p, act, ...props }: HomeProps & { p: Plan; act: (fn: () => void) => () => void }) {
  const styles = useThemedStyles(makeStyles);
  const mine = rsvpOf(p, props.uid);
  return (
    <>
      {props.onRsvp && (
        <>
          <Row icon="checkmark-circle-outline" label="I'm in" active={mine === 'in'} onPress={act(() => props.onRsvp!(p, 'in'))} />
          <Row icon="close-circle-outline" label="Can't make it" active={mine === 'out'} onPress={act(() => props.onRsvp!(p, 'out'))} />
          <View style={styles.contextDivider} />
        </>
      )}
      <Row icon="eye-outline" label="View Plan" onPress={act(() => props.onView(p.id))} />
      <Row icon="chatbubble-outline" label="Open Chat" onPress={act(() => props.onChat(p.id, p.title))} />
      {!!p.inviteCode && props.onShare && <Row icon="share-outline" label="Share Invite" onPress={act(() => props.onShare!(p))} />}
      <Row
        icon={props.isPinned ? 'bookmark' : 'bookmark-outline'}
        label={props.isPinned ? 'Unpin' : 'Pin to Top'}
        onPress={act(() => (props.isPinned ? props.onUnpin(p.id) : props.onPin(p.id)))}
      />
      <Row
        icon={props.isArchived ? 'arrow-up-circle-outline' : 'archive-outline'}
        label={props.isArchived ? 'Restore' : 'Archive'}
        onPress={act(() => (props.isArchived ? props.onUnarchive(p.id) : props.onArchive(p.id)))}
      />
      <View style={styles.contextDivider} />
      {p.createdBy === props.uid
        ? <Row icon="trash-outline" label="Delete Plan" danger onPress={act(() => props.onDelete(p))} />
        : <Row icon="exit-outline" label="Leave Plan" danger onPress={act(() => props.onLeave(p))} />}
    </>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  fill: { flex: 1 },
  contextOverlay: { backgroundColor: Colors.overlay },
  bottom: { flex: 1, justifyContent: 'flex-end' },
  contextSheet: {
    backgroundColor: Colors.surfaceOverlay,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    paddingTop: 12,
    paddingBottom: 36,
    paddingHorizontal: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  contextHandle: {
    width: 36,
    height: 4,
    borderRadius: 0,
    backgroundColor: Colors.borderStrong,
    alignSelf: 'center',
    marginBottom: 16,
  },
  contextTitle: {
    fontSize: FontSize.lg,
    fontWeight: FontWeight.black,
    color: Colors.text,
    paddingHorizontal: 4,
    marginBottom: 12,
    letterSpacing: -0.3,
  },
  contextDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.borderStrong,
    marginVertical: Spacing.xs,
  },
  contextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 4,
    minHeight: 48,
  },
  rowPressed: { opacity: 0.6 },
  contextLabel: {
    fontSize: FontSize.md,
    fontWeight: FontWeight.semibold,
    color: Colors.text,
  },
  contextLabelStrong: { color: Colors.error },
  active: { fontWeight: FontWeight.black },
  check: { marginLeft: 'auto' },
});
