import React, { memo, useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { distanceKm, placePhotoUrl, type LatLng, type Place } from '../../lib/places';
import { regionFor } from '../../lib/region';
import { openInMaps } from '../../lib/openInMaps';
import { hoursLine, priceText } from '../../lib/venueCore';
import { FontSize, FontWeight, Spacing, blockShadow, type ThemePalette } from '../../lib/theme';
import { useThemedStyles } from '../../lib/ThemeContext';

interface Props {
  place: Place;
  n: number;
  center: LatLng;
  selected: boolean;
  onPress: (p: Place) => void;
  onStart: (p: Place) => void;
}

/** A venue in the Map tab's list — the website's place card: photo with its map
 *  number, name + rating, area tag + distance, address, a review, and actions. */
function VenueCard({ place: p, n, center, selected, onPress, onStart }: Props) {
  const styles = useThemedStyles(makeStyles);
  const [photo, setPhoto] = useState<string | null>(p.thumbUrl ?? null);
  useEffect(() => {
    let alive = true;
    if (p.photoRef) placePhotoUrl(p.photoRef).then((u) => alive && u && setPhoto(u));
    return () => { alive = false; };
  }, [p.photoRef]);

  const km = distanceKm(center, p);
  const region = regionFor(p);
  const review = p.reviews?.find((r) => r.text);
  const details = [priceText(p.priceLevel), hoursLine(p)].filter(Boolean).join(' · ');

  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={() => onPress(p)}
      style={[styles.card, selected && styles.cardOn]}
      accessibilityRole="button"
      accessibilityLabel={`${n}. ${p.name}`}
    >
      <View style={styles.photoWrap}>
        {photo ? (
          <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" recyclingKey={photo} transition={120} />
        ) : null}
        <View style={[styles.num, selected && styles.numOn]}>
          <Text style={[styles.numText, selected && styles.numTextOn]}>{n}</Text>
        </View>
      </View>
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text style={styles.name} numberOfLines={2}>{p.name}</Text>
          {typeof p.rating === 'number' ? (
            <Text style={styles.rating}>★ {p.rating.toFixed(1)}{p.userRatingCount ? ` (${p.userRatingCount})` : ''}</Text>
          ) : null}
        </View>
        <View style={styles.metaRow}>
          {region ? (
            <View style={styles.region}>
              <Text style={styles.regionText} numberOfLines={1}>◉ {region}</Text>
            </View>
          ) : null}
          <Text style={styles.distance}>{km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`}</Text>
        </View>
        {details ? <Text style={styles.details}>{details}</Text> : null}
        {p.address ? <Text style={styles.address} numberOfLines={2}>{p.address}</Text> : null}
        {review ? (
          <Text style={styles.review} numberOfLines={3}>“{review.text}” — {review.author}</Text>
        ) : null}
        <View style={styles.actions}>
          <TouchableOpacity style={styles.start} onPress={() => onStart(p)} accessibilityRole="button" accessibilityLabel={`Start a quorum at ${p.name}`}>
            <Text style={styles.startText}>Start a quorum</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.maps} onPress={() => openInMaps(p)} accessibilityRole="link" accessibilityLabel={`Open ${p.name} in maps`}>
            <Text style={styles.mapsText}>Maps</Text>
          </TouchableOpacity>
        </View>
      </View>
    </TouchableOpacity>
  );
}

export default memo(VenueCard);

const mono = { fontSize: 10, fontWeight: FontWeight.heavy, letterSpacing: 1.5, textTransform: 'uppercase' as const };

const makeStyles = (Colors: ThemePalette) =>
  StyleSheet.create({
    card: { borderWidth: 2, borderColor: Colors.border, backgroundColor: Colors.background, marginBottom: Spacing.md },
    cardOn: { ...blockShadow(Colors, 6) },
    photoWrap: { height: 150, backgroundColor: Colors.surfaceRaised, borderBottomWidth: 2, borderBottomColor: Colors.border },
    num: {
      position: 'absolute', left: Spacing.xs, top: Spacing.xs, width: 28, height: 28,
      alignItems: 'center', justifyContent: 'center',
      backgroundColor: Colors.text, borderWidth: 2, borderColor: Colors.border,
    },
    numOn: { backgroundColor: Colors.background },
    numText: { color: Colors.background, fontSize: FontSize.xs, fontWeight: FontWeight.heavy },
    numTextOn: { color: Colors.text },
    body: { padding: Spacing.md },
    titleRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.sm },
    name: { flex: 1, color: Colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.black, textTransform: 'uppercase', letterSpacing: -0.3 },
    rating: { color: Colors.text, fontSize: FontSize.xs, fontWeight: FontWeight.heavy },
    metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.xs, marginTop: Spacing.xs },
    region: { borderWidth: 1, borderColor: Colors.border, paddingHorizontal: 6, paddingVertical: 2, maxWidth: '75%' },
    regionText: { ...mono, color: Colors.text, letterSpacing: 1 },
    distance: { ...mono, color: Colors.textMuted },
    address: { color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: Spacing.xs },
    details: { ...mono, color: Colors.text, marginTop: Spacing.xs, letterSpacing: 1 },
    review: {
      color: Colors.textSecondary, fontSize: FontSize.xs, fontStyle: 'italic', marginTop: Spacing.sm,
      borderLeftWidth: 2, borderLeftColor: Colors.border, paddingLeft: Spacing.xs,
    },
    actions: { flexDirection: 'row', gap: Spacing.xs, marginTop: Spacing.md },
    start: { flex: 1, backgroundColor: Colors.text, borderWidth: 2, borderColor: Colors.border, paddingVertical: 10, alignItems: 'center' },
    startText: { ...mono, color: Colors.background },
    maps: { borderWidth: 2, borderColor: Colors.border, paddingVertical: 10, paddingHorizontal: Spacing.md, alignItems: 'center' },
    mapsText: { ...mono, color: Colors.text },
  });
