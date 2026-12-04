// The payoff: the plan's cover fills the screen, QUORUM REACHED stamps in,
// faces pop in one by one, confetti, then what to do next. Swipe down to close.
import React, { useEffect, useRef } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue,
  withDelay, withSpring, withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import PlanCover from './PlanCover';
import { PersonAvatar } from './AvatarStack';
import ConfettiParticles, { type ConfettiRef } from './ConfettiParticles';
import { usePeople, type PersonLite } from '../lib/peopleCache';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../lib/theme';
import { useThemedStyles } from '../lib/ThemeContext';

type CoverProps = React.ComponentProps<typeof PlanCover>;

type Props = {
  visible: boolean;
  title: string;
  when?: string | null;
  where?: string | null;
  cover: Omit<CoverProps, 'variant' | 'style'>;
  going: string[];
  onAddToCalendar?: () => void;
  onOpenChat: () => void;
  onClose: () => void;
};

const STAMP = { damping: 9, stiffness: 260, mass: 0.8 };
const SOFT = { damping: 18, stiffness: 160 };
const FACES_AT = 520;
const FACE_GAP_MS = 40;
const MAX_FACES = 8;

function Face({ index, person, reduced }: { index: number; person?: PersonLite; reduced: boolean }) {
  const styles = useThemedStyles(makeStyles);
  const s = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (reduced) return;
    const delay = FACES_AT + index * FACE_GAP_MS;
    s.value = 0;
    s.value = withDelay(delay, withSpring(1, { damping: 12, stiffness: 240 }));
    const t = setTimeout(() => Haptics.selectionAsync().catch(() => {}), delay);
    return () => clearTimeout(t);
  }, [index, reduced, s]);
  const st = useAnimatedStyle(() => ({ opacity: s.value, transform: [{ scale: 0.6 + 0.4 * s.value }] }));
  return (
    <Animated.View style={[styles.face, st]}>
      <PersonAvatar person={person} size={40} />
    </Animated.View>
  );
}

export default function QuorumTakeover({ visible, title, when, where, cover, going, onAddToCalendar, onOpenChat, onClose }: Props) {
  const styles = useThemedStyles(makeStyles);
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const confetti = useRef<ConfettiRef>(null);
  const faces = going.slice(0, MAX_FACES);
  const people = usePeople(faces);

  const zoom = useSharedValue(1.08);
  const scrim = useSharedValue(0);
  const stamp = useSharedValue(0);
  const actions = useSharedValue(0);
  const dragY = useSharedValue(0);

  useEffect(() => {
    if (!visible) return;
    dragY.value = 0;
    if (reduced) {
      zoom.value = 1;
      stamp.value = 1;
      scrim.value = withTiming(1, { duration: 200 });
      actions.value = withTiming(1, { duration: 200 });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      return;
    }
    zoom.value = 1.08; scrim.value = 0; stamp.value = 0; actions.value = 0;
    zoom.value = withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) });
    scrim.value = withTiming(1, { duration: 300 });
    stamp.value = withDelay(220, withSpring(1, STAMP));
    const hit = setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {}), 260);
    const facesDone = FACES_AT + faces.length * FACE_GAP_MS;
    const boom = setTimeout(() => confetti.current?.fire({ accent: true }), facesDone);
    actions.value = withDelay(facesDone + 180, withSpring(1, SOFT));
    return () => { clearTimeout(hit); clearTimeout(boom); };
  }, [visible, reduced, faces.length, zoom, scrim, stamp, actions, dragY]);

  const pan = Gesture.Pan()
    .activeOffsetY(10)
    .onUpdate((e) => { dragY.value = Math.max(0, e.translationY); })
    .onEnd((e) => {
      if (e.translationY > 140 || e.velocityY > 900) {
        dragY.value = withTiming(height, { duration: 220 }, (done) => { if (done) runOnJS(onClose)(); });
      } else {
        dragY.value = withSpring(0, SOFT);
      }
    });

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: dragY.value }] }));
  const zoomStyle = useAnimatedStyle(() => ({ transform: [{ scale: zoom.value }] }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: 0.6 * scrim.value }));
  const stampStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, stamp.value * 1.5),
    transform: [{ scale: 1.4 - 0.4 * stamp.value }, { rotate: `${(1 - stamp.value) * -6}deg` }],
  }));
  const actionsStyle = useAnimatedStyle(() => ({ opacity: actions.value, transform: [{ translateY: (1 - actions.value) * 24 }] }));

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.fill}>
        <GestureDetector gesture={pan}>
          <Animated.View style={[styles.sheet, sheetStyle]}>
            <Animated.View style={[StyleSheet.absoluteFill, zoomStyle]}>
              <PlanCover {...cover} variant="hero" style={styles.cover} />
            </Animated.View>
            <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, scrimStyle]} />
            <View style={[styles.content, { paddingTop: insets.top + Spacing.md, paddingBottom: insets.bottom + Spacing.lg }]}>
              <Pressable onPress={onClose} hitSlop={12} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
                <Ionicons name="close" size={26} color="#fff" />
              </Pressable>
              <View style={styles.middle}>
                <Animated.Text style={[styles.stamp, stampStyle]} accessibilityRole="header">{'QUORUM\nREACHED'}</Animated.Text>
                <Text style={styles.title} numberOfLines={2}>{title}</Text>
                {!!(when || where) && <Text style={styles.meta} numberOfLines={2}>{[when, where].filter(Boolean).join(' · ')}</Text>}
                <View style={styles.faces}>
                  {faces.map((u, i) => <Face key={u} index={i} person={people[u]} reduced={reduced} />)}
                  {going.length > MAX_FACES && <Text style={styles.more}>+{going.length - MAX_FACES}</Text>}
                </View>
              </View>
              <Animated.View style={[styles.actions, actionsStyle]}>
                {onAddToCalendar && (
                  <Pressable onPress={onAddToCalendar} style={({ pressed }) => [styles.btn, styles.btnPrimary, pressed && styles.pressed]} accessibilityRole="button">
                    <Ionicons name="calendar-outline" size={18} color="#000" />
                    <Text style={styles.btnPrimaryText}>Add to calendar</Text>
                  </Pressable>
                )}
                <Pressable onPress={onOpenChat} style={({ pressed }) => [styles.btn, pressed && styles.pressed]} accessibilityRole="button">
                  <Ionicons name="chatbubble-outline" size={18} color="#fff" />
                  <Text style={styles.btnText}>Open chat</Text>
                </Pressable>
              </Animated.View>
            </View>
          </Animated.View>
        </GestureDetector>
        {!reduced && <ConfettiParticles ref={confetti} />}
      </GestureHandlerRootView>
    </Modal>
  );
}

// The takeover sits on a photo, so it's light-on-dark in every theme (the
// palette is ignored; the theme still supplies the type).
const makeStyles = (_: ThemePalette) => StyleSheet.create({
  cover: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, height: '100%' },
  fill: { flex: 1 },
  sheet: { flex: 1, backgroundColor: '#000', overflow: 'hidden' },
  scrim: { backgroundColor: '#000' },
  content: { flex: 1, paddingHorizontal: Spacing.container, justifyContent: 'space-between' },
  close: { alignSelf: 'flex-end', padding: 6 },
  middle: { alignItems: 'center', gap: Spacing.sm },
  stamp: { fontSize: 56, lineHeight: 60, fontWeight: FontWeight.black, color: '#fff', textAlign: 'center', letterSpacing: -1 },
  title: { fontSize: FontSize.xl, fontWeight: FontWeight.black, color: '#fff', textAlign: 'center', marginTop: Spacing.sm },
  meta: { fontSize: FontSize.sm, color: 'rgba(255,255,255,0.85)', textAlign: 'center' },
  faces: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: Spacing.md },
  face: { borderWidth: 1, borderColor: '#fff', borderRadius: 21, overflow: 'hidden' },
  more: { color: '#fff', fontWeight: FontWeight.bold, alignSelf: 'center' },
  actions: { gap: Spacing.sm },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 52, borderRadius: Radius.md, borderWidth: 1, borderColor: '#fff' },
  btnPrimary: { backgroundColor: '#fff' },
  pressed: { opacity: 0.85 },
  btnText: { color: '#fff', fontSize: FontSize.md, fontWeight: FontWeight.bold },
  btnPrimaryText: { color: '#000', fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
