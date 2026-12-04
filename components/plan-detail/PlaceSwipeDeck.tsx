import React, { useEffect, useMemo, useState } from 'react';
import { Image, Modal, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useToast } from '../Toast';
import { placePhotoUrl } from '../../lib/places';
import { leftToSwipe, pickRanking, swipePlace, type PickOption } from '../../lib/pickPlace';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

const SWIPE_AT = 110;

/** One card per shortlisted place: swipe right (or ✓) for yes, left (or ✕) for no. */
export default function PlaceSwipeDeck({ visible, planId, uid, options, mine, counts, needed, onClose }: {
  visible: boolean; planId: string; uid: string; options: PickOption[];
  mine: Record<string, boolean> | undefined; counts: Record<string, number>; needed: number; onClose: () => void;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const { width } = useWindowDimensions();
  // Decided this session but not yet back from Firestore: skip them straight away.
  const [decided, setDecided] = useState<Record<string, boolean>>({});
  const left = useMemo(() => leftToSwipe(options, { ...mine, ...decided }), [options, mine, decided]);
  const card = left[0];
  const [photo, setPhoto] = useState<string | null>(null);
  const x = useSharedValue(0);

  useEffect(() => {
    let live = true;
    setPhoto(null);
    x.set(0);
    if (card?.photoRef) placePhotoUrl(card.photoRef, 800).then((u) => { if (live) setPhoto(u); });
    return () => { live = false; };
  }, [card?.placeId]); // eslint-disable-line react-hooks/exhaustive-deps

  const decide = (yes: boolean) => {
    if (!card) return;
    Haptics.selectionAsync().catch(() => {});
    setDecided((d) => ({ ...d, [card.placeId]: yes }));
    swipePlace(planId, uid, card.placeId, yes).catch(() => {
      setDecided((d) => { const n = { ...d }; delete n[card.placeId]; return n; });
      showToast('Couldn’t save that swipe', 'error');
    });
  };
  const fling = (yes: boolean) => x.set(withTiming(yes ? width : -width, { duration: 160 }));

  const pan = Gesture.Pan()
    .runOnJS(true)
    .onUpdate((e) => x.set(e.translationX))
    .onEnd((e) => {
      if (Math.abs(e.translationX) > SWIPE_AT) {
        const yes = e.translationX > 0;
        fling(yes);
        setTimeout(() => decide(yes), 170);
      } else {
        x.set(withSpring(0));
      }
    });
  const cardStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { rotate: `${x.get() / 22}deg` }] }));
  const yesStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, x.get() / SWIPE_AT)) }));
  const noStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, -x.get() / SWIPE_AT)) }));
  const tap = (yes: boolean) => { fling(yes); setTimeout(() => decide(yes), 170); };

  const done = !card;
  const ranking = pickRanking(options, counts);
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.screen}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={Colors.text} />
          </TouchableOpacity>
          <Text style={styles.title}>{done ? 'All swiped' : `${options.length - left.length + 1} of ${options.length}`}</Text>
          <View style={styles.headerSpacer} />
        </View>

        {done ? (
          <View style={styles.results}>
            <Text style={styles.hint}>A place wins at {needed} {needed === 1 ? 'yes' : 'yeses'}. You’ll get a notification when it’s a match.</Text>
            {ranking.map(({ o, yes }) => (
              <View key={o.placeId} style={styles.resultRow}>
                <Text style={styles.resultName} numberOfLines={1}>{o.name}</Text>
                <Text style={styles.resultYes}>{yes} / {needed}</Text>
              </View>
            ))}
            <TouchableOpacity style={styles.primary} onPress={onClose} accessibilityRole="button">
              <Text style={styles.primaryText}>Done</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <GestureDetector gesture={pan}>
              <Animated.View style={[styles.card, cardStyle]} accessible accessibilityLabel={`${card.name}${card.rating ? `, rated ${card.rating.toFixed(1)}` : ''}. Swipe right for yes, left for no, or use the buttons.`}>
                {photo ? <Image source={{ uri: photo }} style={styles.photo} resizeMode="cover" /> : <View style={[styles.photo, styles.photoEmpty]}><Ionicons name="image-outline" size={40} color={Colors.textMuted} /></View>}
                <Animated.View style={[styles.stamp, styles.stampYes, yesStyle]}><Text style={styles.stampText}>YES</Text></Animated.View>
                <Animated.View style={[styles.stamp, styles.stampNo, noStyle]}><Text style={styles.stampText}>NO</Text></Animated.View>
                <View style={styles.info}>
                  <Text style={styles.name} numberOfLines={2}>{card.name}</Text>
                  {typeof card.rating === 'number' ? (
                    <Text style={styles.meta}>★ {card.rating.toFixed(1)}{card.userRatingCount ? ` (${card.userRatingCount})` : ''}</Text>
                  ) : null}
                  {card.address ? <Text style={styles.meta} numberOfLines={2}>{card.address}</Text> : null}
                </View>
              </Animated.View>
            </GestureDetector>
            <View style={styles.buttons}>
              <TouchableOpacity style={[styles.round, styles.roundNo]} onPress={() => tap(false)} accessibilityRole="button" accessibilityLabel={`No to ${card.name}`}>
                <Ionicons name="close" size={32} color={Colors.text} />
              </TouchableOpacity>
              <TouchableOpacity style={[styles.round, styles.roundYes]} onPress={() => tap(true)} accessibilityRole="button" accessibilityLabel={`Yes to ${card.name}`}>
                <Ionicons name="checkmark" size={32} color={Colors.background} />
              </TouchableOpacity>
            </View>
          </>
        )}
      </GestureHandlerRootView>
    </Modal>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background, paddingTop: Spacing.xl },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.container, marginBottom: Spacing.md },
  headerSpacer: { width: 24 },
  title: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.heavy, letterSpacing: 1 },
  card: {
    flex: 1,
    marginHorizontal: Spacing.container,
    borderRadius: Radius.lg,
    borderWidth: 2,
    borderColor: Colors.border,
    backgroundColor: Colors.backgroundAlt,
    overflow: 'hidden',
  },
  photo: { width: '100%', flex: 1, backgroundColor: Colors.surfaceRaised },
  photoEmpty: { alignItems: 'center', justifyContent: 'center' },
  stamp: { position: 'absolute', top: 24, paddingHorizontal: 14, paddingVertical: 6, borderWidth: 4, borderRadius: Radius.sm },
  stampYes: { left: 20, borderColor: Colors.success, transform: [{ rotate: '-12deg' }] },
  stampNo: { right: 20, borderColor: Colors.error, transform: [{ rotate: '12deg' }] },
  stampText: { color: Colors.text, fontSize: FontSize.xl, fontWeight: FontWeight.black, letterSpacing: 2 },
  info: { padding: Spacing.md, gap: 4 },
  name: { color: Colors.text, fontSize: FontSize.xl, fontWeight: FontWeight.black },
  meta: { color: Colors.textSecondary, fontSize: FontSize.sm },
  buttons: { flexDirection: 'row', justifyContent: 'center', gap: Spacing.xl, paddingVertical: Spacing.lg },
  round: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  roundNo: { borderColor: Colors.borderStrong, backgroundColor: Colors.background },
  roundYes: { borderColor: Colors.primary, backgroundColor: Colors.primary },
  results: { paddingHorizontal: Spacing.container, gap: Spacing.sm },
  hint: { color: Colors.textSecondary, fontSize: FontSize.sm, lineHeight: 19 },
  resultRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  resultName: { flex: 1, color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.bold, marginRight: Spacing.sm },
  resultYes: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.heavy },
  primary: { marginTop: Spacing.lg, paddingVertical: 14, borderRadius: Radius.md, backgroundColor: Colors.primary, alignItems: 'center' },
  primaryText: { color: Colors.background, fontSize: FontSize.md, fontWeight: FontWeight.heavy },
});
