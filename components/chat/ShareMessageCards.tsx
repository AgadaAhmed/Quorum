import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { placePhotoUrl } from '../../lib/places';
import { openInMaps } from '../../lib/openInMaps';
import type { SharedLocation, SharedPlace } from '../../lib/chatShares';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

/** A venue shared into a chat. Tapping it seeds a new quorum at that place. */
export function PlaceMessageCard({
  place,
  onPress,
}: {
  place: SharedPlace;
  onPress: () => void;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [photo, setPhoto] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPhoto(null);
    if (place.photoRef) {
      placePhotoUrl(place.photoRef).then((u) => {
        if (!cancelled) setPhoto(u);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [place.photoRef]);

  const meta = [
    place.category || null,
    typeof place.rating === 'number'
      ? `★ ${place.rating.toFixed(1)}${place.userRatingCount ? ` (${place.userRatingCount})` : ''}`
      : null,
  ]
    .filter(Boolean)
    .join('  ·  ');

  return (
    <TouchableOpacity
      style={styles.card}
      onPress={onPress}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={`${place.name}. Tap to start a quorum here`}
    >
      {photo ? (
        <Image source={{ uri: photo }} style={styles.photo} contentFit="cover" cachePolicy="memory-disk" recyclingKey={photo} accessibilityIgnoresInvertColors />
      ) : (
        <View style={[styles.photo, styles.photoPlaceholder]}>
          <Ionicons name="location" size={22} color={Colors.textMuted} />
        </View>
      )}
      <View style={styles.body}>
        <Text style={styles.name} numberOfLines={1}>{place.name}</Text>
        {place.address ? (
          // Its own touch target: the address opens maps, the card starts a quorum.
          <TouchableOpacity
            onPress={() => openInMaps(place)}
            hitSlop={{ top: 6, bottom: 6 }}
            accessibilityRole="link"
            accessibilityLabel={`Open ${place.address} in maps`}
            style={styles.addrRow}
          >
            <Ionicons name="navigate-outline" size={11} color={Colors.textSecondary} />
            <Text style={[styles.sub, styles.addrLink]} numberOfLines={1}>{place.address}</Text>
          </TouchableOpacity>
        ) : null}
        {meta ? <Text style={styles.meta} numberOfLines={1}>{meta}</Text> : null}
        <View style={styles.ctaRow}>
          <Ionicons name="add-circle-outline" size={13} color={Colors.primary} />
          <Text style={styles.cta}>Start a quorum here</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

/** A raw GPS location shared into a chat. Tapping it opens the coordinates. */
export function LocationMessageCard({
  location,
  onPress,
}: {
  location: SharedLocation;
  onPress: () => void;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <TouchableOpacity
      style={styles.card}
      onPress={onPress}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={`${location.label || 'Shared location'}. Tap to open in maps`}
    >
      <View style={[styles.photo, styles.photoPlaceholder]}>
        <Ionicons name="navigate" size={22} color={Colors.textMuted} />
      </View>
      <View style={styles.body}>
        <Text style={styles.name} numberOfLines={1}>{location.label || 'Shared location'}</Text>
        <Text style={styles.sub} numberOfLines={1}>
          {location.lat.toFixed(4)}, {location.lng.toFixed(4)}
        </Text>
        <View style={styles.ctaRow}>
          <Ionicons name="open-outline" size={13} color={Colors.primary} />
          <Text style={styles.cta}>Open in maps</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const CARD_WIDTH = 232;
const makeStyles = (Colors: ThemePalette) =>
  StyleSheet.create({
    card: {
      flexDirection: 'row',
      width: CARD_WIDTH,
      gap: Spacing.sm,
      padding: Spacing.xs,
      borderRadius: Radius.md,
      backgroundColor: Colors.surfaceRaised,
      borderWidth: 1,
      borderColor: Colors.border,
    },
    photo: { width: 56, height: 56, borderRadius: Radius.sm },
    photoPlaceholder: {
      backgroundColor: Colors.surfaceOverlay,
      alignItems: 'center',
      justifyContent: 'center',
    },
    body: { flex: 1, justifyContent: 'center' },
    name: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.text },
    sub: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 1 },
    meta: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 1 },
    ctaRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 3 },
    addrRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
    addrLink: { textDecorationLine: 'underline', flexShrink: 1 },
    cta: { fontSize: FontSize.xs, fontWeight: FontWeight.semibold, color: Colors.primary },
  });
