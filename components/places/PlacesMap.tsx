import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import VenueStatsLine from './VenueStatsLine';
import { placePhotoUrl, type LatLng, type Place } from '../../lib/places';
import { mapStyleFor } from '../../lib/mapStyle';
import { FontSize, FontWeight, Radius, Spacing, THEME_META, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemeControls, useThemedStyles } from '../../lib/ThemeContext';

interface Props {
  center: LatLng;
  places: Place[];
  onPickVenue: (place: Place) => void;
  /** Label for the preview's primary action. Defaults to starting a plan; the
   *  chat place-picker overrides it to "Send this place". */
  actionLabel?: string;
}

// react-native-maps is a native module: it isn't bundled in Expo Go, so a
// top-level import would crash the app there. Load it lazily and fall back to a
// friendly message (same pattern as googleAuth / netinfo / RevenueCat).
const isExpoGo = Constants.appOwnership === 'expo';

export default function PlacesMap({ center, places, onPickVenue, actionLabel = 'Start a plan here' }: Props) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { name: themeName } = useThemeControls();
  const dark = THEME_META[themeName].dark;
  const [selected, setSelected] = useState<Place | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);

  // Resolve a larger photo for the selected venue's popup.
  useEffect(() => {
    let cancelled = false;
    setPhotoUrl(null);
    if (selected?.photoRef) {
      placePhotoUrl(selected.photoRef, 800).then((u) => {
        if (!cancelled) setPhotoUrl(u);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [selected?.photoRef]);

  const Maps = useMemo(() => {
    if (isExpoGo) return null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      return require('react-native-maps');
    } catch {
      return null;
    }
  }, []);

  if (!Maps) {
    // Two distinct reasons the module is missing — say which, so a blank map in
    // a real build isn't mistaken for the (expected) Expo Go limitation.
    return (
      <View style={styles.unavailable}>
        <Ionicons name="map-outline" size={32} color={Colors.textMuted} />
        <Text style={styles.unavailableTitle}>
          {isExpoGo ? 'Map needs the full app' : "Map couldn't load"}
        </Text>
        <Text style={styles.unavailableText}>
          {isExpoGo
            ? 'Maps aren’t available in Expo Go — open the installed build to see venues on the map. Use the Places tab list in the meantime.'
            : 'The map component failed to load on this build. Please reinstall the latest build; if it persists, let us know.'}
        </Text>
      </View>
    );
  }

  const MapView = Maps.default;
  const { Marker, PROVIDER_GOOGLE } = Maps;

  return (
    <View style={styles.fill}>
      <MapView
        provider={PROVIDER_GOOGLE}
        style={StyleSheet.absoluteFill}
        customMapStyle={mapStyleFor(dark)}
        initialRegion={{
          latitude: center.lat,
          longitude: center.lng,
          latitudeDelta: 0.06,
          longitudeDelta: 0.06,
        }}
        showsUserLocation
        showsMyLocationButton={false}
        toolbarEnabled={false}
        onPress={() => setSelected(null)}
      >
        {places.map((p) => (
          // Native pin (no custom child view). Custom marker views render as
          // black boxes on Android because the vector-icon child isn't ready when
          // the marker is rasterized; the native pin always draws. title +
          // description give a tappable callout with the venue info.
          <Marker
            key={p.placeId}
            coordinate={{ latitude: p.lat, longitude: p.lng }}
            onPress={() => setSelected(p)}
            pinColor="#222222"
            title={p.name}
            description={[
              p.category,
              typeof p.rating === 'number'
                ? `★ ${p.rating.toFixed(1)}${p.userRatingCount ? ` (${p.userRatingCount})` : ''}`
                : null,
            ]
              .filter(Boolean)
              .join('  ·  ')}
          />
        ))}
      </MapView>

      {selected ? (
        <View style={styles.previewWrap}>
          {photoUrl ? (
            <ExpoImage
              source={{ uri: photoUrl }}
              style={styles.previewPhoto}
              contentFit="cover"
              cachePolicy="memory-disk"
              recyclingKey={photoUrl}
              transition={150}
              accessibilityIgnoresInvertColors
            />
          ) : (
            <View style={[styles.previewPhoto, styles.previewPhotoPlaceholder]}>
              <Ionicons name="image-outline" size={28} color={Colors.textMuted} />
            </View>
          )}
          <Text style={styles.previewName} numberOfLines={1}>{selected.name}</Text>
          {selected.category || typeof selected.rating === 'number' ? (
            <Text style={styles.previewMeta} numberOfLines={1}>
              {[
                selected.category || null,
                typeof selected.rating === 'number'
                  ? `★ ${selected.rating.toFixed(1)}${selected.userRatingCount ? ` (${selected.userRatingCount})` : ''}`
                  : null,
              ]
                .filter(Boolean)
                .join('  ·  ')}
            </Text>
          ) : null}
          <VenueStatsLine placeId={selected.placeId} />
          <TouchableOpacity
            style={styles.startBtn}
            onPress={() => onPickVenue(selected)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={`Start a plan at ${selected.name}`}
          >
            <Text style={styles.startBtnText}>{actionLabel}</Text>
            <Ionicons name="arrow-forward" size={16} color={Colors.background} />
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) =>
  StyleSheet.create({
    fill: { flex: 1 },
    pin: {
      width: 30,
      height: 30,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: Colors.background,
      borderWidth: 2,
      borderColor: Colors.text,
    },
    pinActive: { backgroundColor: Colors.text, borderColor: Colors.text },
    previewWrap: {
      position: 'absolute',
      left: Spacing.sm,
      right: Spacing.sm,
      bottom: Spacing.sm,
      backgroundColor: Colors.background,
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: Colors.border,
      padding: Spacing.sm,
    },
    previewPhoto: {
      width: '100%',
      height: 150,
      borderRadius: Radius.md,
      marginBottom: Spacing.xs,
    },
    previewPhotoPlaceholder: {
      backgroundColor: Colors.surfaceOverlay,
      alignItems: 'center',
      justifyContent: 'center',
    },
    previewName: {
      fontSize: FontSize.md,
      fontWeight: FontWeight.bold,
      color: Colors.text,
    },
    previewMeta: {
      fontSize: FontSize.xs,
      color: Colors.textMuted,
      marginTop: 2,
    },
    startBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: Spacing.xs,
      minHeight: 44,
      marginTop: Spacing.xs,
      borderRadius: Radius.md,
      backgroundColor: Colors.primary,
    },
    startBtnText: {
      color: Colors.background,
      fontSize: FontSize.md,
      fontWeight: FontWeight.bold,
    },
    unavailable: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: Spacing.xs,
      paddingHorizontal: Spacing.lg,
    },
    unavailableTitle: {
      fontSize: FontSize.lg,
      fontWeight: FontWeight.heavy,
      color: Colors.text,
      marginTop: Spacing.xs,
    },
    unavailableText: {
      fontSize: FontSize.sm,
      color: Colors.textMuted,
      textAlign: 'center',
      lineHeight: 20,
    },
  });
