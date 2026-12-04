import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Avatar from '../Avatar';
import type { LatLng } from '../../lib/geo';
import { areaName } from '../../lib/liveLocation';
import { openDirections } from '../../lib/openInMaps';
import { compass, freshness, kmh, separation } from '../../lib/liveLocationCore';
import type { MiniUser } from '../../hooks/useUsers';
import type { MapFriend } from './QuorumMap';
import { FontSize, FontWeight, Radius, Spacing, blockShadow, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

interface Props {
  f: MapFriend;
  user?: MiniUser;
  me: LatLng | null;
  meAccuracy: number | null;
  onClose: () => void;
  onMessage: () => void;
}

/** Who, where, how fresh, moving or not, and how far from me — the website's friend card. */
export default function FriendCard({ f, user, me, meAccuracy, onClose, onMessage }: Props) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [area, setArea] = useState('');
  useEffect(() => {
    let alive = true;
    areaName(f).then((a) => alive && setArea(a));
    return () => { alive = false; };
  }, [f.lat, f.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  const fresh = freshness(f.updatedAtMs);
  const speed = kmh(f.speed);
  const dir = compass(f.heading);
  const apart = me ? separation({ ...me, accuracy: meAccuracy }, f) : null;
  const name = user?.displayName?.split(' ')[0] || 'Friend';

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Avatar
          name={user?.displayName}
          uploadUrl={user?.avatarUrl}
          gifUrl={user?.avatarGifUrl}
          stillUrl={user?.avatarStillUrl}
          decorationId={user?.decorationId ?? null}
          imageStyle={styles.avatar}
          fallbackStyle={styles.avatarFallback}
          initialStyle={styles.avatarInitial}
        />
        <View style={styles.info}>
          <Text style={styles.name} numberOfLines={1}>{name}</Text>
          <Text style={styles.meta} numberOfLines={1}>
            {f.moving ? `Moving${speed ? ` · ${speed} km/h` : ''}${dir ? ` · ${dir}` : ''}` : 'Still'} · {fresh}
          </Text>
          {area ? <Text style={styles.area} numberOfLines={1}>◉ {area}</Text> : null}
          {apart ? (
            <Text style={styles.apart}>
              {apart.together ? 'You’re together' : apart.metres < 1000 ? `${Math.round(apart.metres)} m from you` : `${(apart.metres / 1000).toFixed(1)} km from you`}
            </Text>
          ) : null}
        </View>
        <TouchableOpacity onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
          <Ionicons name="close" size={20} color={Colors.text} />
        </TouchableOpacity>
      </View>
      <View style={styles.actions}>
        <TouchableOpacity style={[styles.message, styles.flex]} onPress={onMessage} accessibilityRole="button" accessibilityLabel={`Message ${name}`}>
          <Text style={styles.messageText}>Message {name}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.directions}
          onPress={() => openDirections({ name: `${name}'s location`, lat: f.lat, lng: f.lng })}
          accessibilityRole="link"
          accessibilityLabel={`Directions to ${name}`}
        >
          <Ionicons name="navigate-outline" size={16} color={Colors.text} />
          <Text style={styles.directionsText}>Directions</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const mono = { fontSize: 10, fontWeight: FontWeight.heavy, letterSpacing: 1.2, textTransform: 'uppercase' as const };

const makeStyles = (Colors: ThemePalette) =>
  StyleSheet.create({
    card: { backgroundColor: Colors.background, borderWidth: 2, borderColor: Colors.border, padding: Spacing.sm, ...blockShadow(Colors, 4) },
    row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
    flex: { flex: 1 },
    actions: { flexDirection: 'row', gap: Spacing.xs, marginTop: Spacing.sm },
    directions: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: Spacing.sm, borderWidth: 2, borderColor: Colors.border },
    directionsText: { ...mono, color: Colors.text },
    avatar: { width: 44, height: 44, borderRadius: Radius.round },
    avatarFallback: { width: 44, height: 44, borderRadius: Radius.round, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.surfaceRaised, borderWidth: 2, borderColor: Colors.border },
    avatarInitial: { color: Colors.text, fontWeight: FontWeight.heavy },
    info: { flex: 1, gap: 2 },
    name: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.black, textTransform: 'uppercase' },
    meta: { ...mono, color: Colors.textSecondary },
    area: { ...mono, color: Colors.text },
    apart: { ...mono, color: Colors.textMuted },
    message: { borderWidth: 2, borderColor: Colors.border, paddingVertical: 8, alignItems: 'center' },
    messageText: { ...mono, color: Colors.text },
  });
