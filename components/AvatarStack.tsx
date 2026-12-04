// A few overlapping faces and "+N": who's in, at a glance. New faces pop in;
// the rest slide over to make room.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { LinearTransition, ZoomIn, useReducedMotion } from 'react-native-reanimated';
import Avatar from './Avatar';
import { usePeople, type PersonLite } from '../lib/peopleCache';
import { FontSize, FontWeight, type ThemePalette } from '../lib/theme';
import { useThemedStyles } from '../lib/ThemeContext';

/** A round face at a given size (initials until the photo loads). */
export function PersonAvatar({ person, size }: { person?: PersonLite; size: number }) {
  const styles = useThemedStyles(makeStyles);
  const box = { width: size, height: size, borderRadius: size / 2 };
  return (
    <Avatar
      name={person?.name ?? '?'}
      uploadUrl={person?.avatarUrl}
      gifUrl={person?.avatarGifUrl}
      stillUrl={person?.avatarStillUrl}
      animated={false}
      imageStyle={box}
      fallbackStyle={[box, styles.fallback]}
      initialStyle={[styles.initial, { fontSize: Math.max(9, size * 0.4) }]}
    />
  );
}

type Props = {
  uids: string[];
  max?: number;
  size?: number;
  /** Ring colour — the surface the stack sits on. */
  ringColor?: string;
};

const POP = ZoomIn.springify().damping(14).stiffness(220);
const SLIDE = LinearTransition.springify().damping(18).stiffness(200);

export default function AvatarStack({ uids, max = 4, size = 24, ringColor }: Props) {
  const styles = useThemedStyles(makeStyles);
  const reduced = useReducedMotion();
  const shown = uids.slice(0, max);
  const people = usePeople(shown);
  if (uids.length === 0) return null;
  const extra = uids.length - shown.length;
  const label = shown.map((u) => people[u]?.name ?? 'Someone').join(', ');
  const ring = ringColor ? { borderColor: ringColor } : null;
  const outer = size + 2;

  return (
    <View style={styles.row} accessible accessibilityLabel={label}>
      {shown.map((u, i) => (
        <Animated.View
          key={u}
          entering={reduced ? undefined : POP}
          layout={reduced ? undefined : SLIDE}
          style={[styles.face, ring, { width: outer, height: outer, borderRadius: outer / 2, marginLeft: i === 0 ? 0 : -size * 0.3, zIndex: max - i }]}
        >
          <PersonAvatar person={people[u]} size={size} />
        </Animated.View>
      ))}
      {extra > 0 && (
        <Animated.View
          layout={reduced ? undefined : SLIDE}
          style={[styles.more, ring, { height: outer, minWidth: outer, borderRadius: outer / 2, marginLeft: -size * 0.3 }]}
        >
          <Text style={styles.moreText}>+{extra}</Text>
        </Animated.View>
      )}
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  face: { borderWidth: 1, borderColor: Colors.background, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  fallback: { backgroundColor: Colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  initial: { fontWeight: FontWeight.bold, color: Colors.text },
  more: { borderWidth: 1, borderColor: Colors.background, backgroundColor: Colors.surfaceRaised, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  moreText: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.text },
});
