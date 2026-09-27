import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import type { LatLng, Place } from '../../lib/places';
import type { FriendLocation } from '../../lib/liveLocationCore';
import { mapStyleFor } from '../../lib/mapStyle';
import { FontSize, FontWeight, Spacing, blockShadow, THEME_META, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemeControls, useThemedStyles } from '../../lib/ThemeContext';

export type MapFriend = FriendLocation & { name?: string };

interface Props {
  center: LatLng;
  /** Bump to fly the camera to `center` again. */
  recenterKey: number;
  places: Place[];
  selectedId: string | null;
  onSelect: (p: Place) => void;
  friends: MapFriend[];
  onFriend: (f: MapFriend) => void;
  onRecenter: () => void;
  /** Overlay (friend card / venue preview) drawn over the bottom of the map. */
  children?: React.ReactNode;
  height: number;
}

// react-native-maps isn't in Expo Go; load it lazily (same as PlacesMap).
const isExpoGo = Constants.appOwnership === 'expo';

const initials = (name?: string) =>
  (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

/** The website's map, on the phone: numbered square venue pins (the selected one
 *  inverts), friends as round initials pins, and a Recentre block. Pins are
 *  plain Views + Text — icon fonts rasterise as black boxes on Android. */
export default function QuorumMap({
  center, recenterKey, places, selectedId, onSelect, friends, onFriend, onRecenter, children, height,
}: Props) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { name: themeName } = useThemeControls();
  const dark = THEME_META[themeName].dark;
  const mapRef = useRef<any>(null);

  const Maps = useMemo(() => {
    if (isExpoGo) return null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      return require('react-native-maps');
    } catch {
      return null;
    }
  }, []);

  // Custom markers are snapshotted on Android; keep them live briefly after any
  // change so the new number/colour is drawn, then freeze for smooth panning.
  const [track, setTrack] = useState(true);
  const trackKey = `${places.map((p) => p.placeId).join()}|${selectedId}|${friends.map((f) => f.uid + f.moving).join()}|${dark}`;
  useEffect(() => {
    setTrack(true);
    const t = setTimeout(() => setTrack(false), 800);
    return () => clearTimeout(t);
  }, [trackKey]);

  useEffect(() => {
    if (recenterKey === 0) return;
    mapRef.current?.animateToRegion?.(
      { latitude: center.lat, longitude: center.lng, latitudeDelta: 0.03, longitudeDelta: 0.03 },
      450,
    );
  }, [recenterKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!Maps) {
    return (
      <View style={[styles.frame, styles.unavailable, { height }]}>
        <Ionicons name="map-outline" size={28} color={Colors.textMuted} />
        <Text style={styles.unavailableText}>
          {isExpoGo ? 'The map needs the installed app (not Expo Go).' : "The map couldn't load on this build."}
        </Text>
      </View>
    );
  }
  const MapView = Maps.default;
  const { Marker, PROVIDER_GOOGLE } = Maps;

  return (
    <View style={[styles.frame, { height }]}>
      <MapView
        ref={mapRef}
        provider={PROVIDER_GOOGLE}
        style={StyleSheet.absoluteFill}
        customMapStyle={mapStyleFor(dark)}
        initialRegion={{ latitude: center.lat, longitude: center.lng, latitudeDelta: 0.06, longitudeDelta: 0.06 }}
        showsUserLocation
        showsMyLocationButton={false}
        toolbarEnabled={false}
      >
        {places.map((p, i) => {
          const on = p.placeId === selectedId;
          return (
            <Marker
              key={p.placeId}
              coordinate={{ latitude: p.lat, longitude: p.lng }}
              anchor={{ x: 0.5, y: 0.5 }}
              tracksViewChanges={track}
              zIndex={on ? 10 : 1}
              onPress={() => onSelect(p)}
            >
              <View style={[styles.pin, on && styles.pinOn]}>
                <Text style={[styles.pinText, on && styles.pinTextOn]}>{i + 1}</Text>
              </View>
            </Marker>
          );
        })}
        {friends.map((f) => (
          <Marker
            key={`friend-${f.uid}`}
            coordinate={{ latitude: f.lat, longitude: f.lng }}
            anchor={{ x: 0.5, y: 0.5 }}
            tracksViewChanges={track}
            zIndex={20}
            onPress={() => onFriend(f)}
          >
            <View style={[styles.friend, f.moving && styles.friendMoving]}>
              <Text style={styles.friendText}>{initials(f.name)}</Text>
            </View>
          </Marker>
        ))}
      </MapView>

      <TouchableOpacity
        style={styles.recenter}
        onPress={onRecenter}
        accessibilityRole="button"
        accessibilityLabel="Recentre the map"
        activeOpacity={0.8}
      >
        <Text style={styles.recenterText}>Recentre</Text>
      </TouchableOpacity>

      {children ? <View style={styles.overlay} pointerEvents="box-none">{children}</View> : null}
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) =>
  StyleSheet.create({
    frame: {
      borderWidth: 2,
      borderColor: Colors.border,
      backgroundColor: Colors.surfaceRaised,
      overflow: 'hidden',
    },
    unavailable: { alignItems: 'center', justifyContent: 'center', gap: Spacing.xs, padding: Spacing.lg },
    unavailableText: { color: Colors.textMuted, fontSize: FontSize.sm, textAlign: 'center' },
    // Venue pin: ink square, paper number, paper keyline + ink outline (web .qm-place).
    pin: {
      width: 28,
      height: 28,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: Colors.text,
      borderWidth: 2,
      borderColor: Colors.background,
    },
    pinOn: { backgroundColor: Colors.background, borderColor: Colors.text, transform: [{ scale: 1.2 }] },
    pinText: { color: Colors.background, fontSize: 11, fontWeight: FontWeight.heavy },
    pinTextOn: { color: Colors.text },
    friend: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: Colors.background,
      borderWidth: 3,
      borderColor: Colors.text,
    },
    friendMoving: { borderStyle: 'dashed' },
    friendText: { color: Colors.text, fontSize: 12, fontWeight: FontWeight.heavy },
    recenter: {
      position: 'absolute',
      left: Spacing.sm,
      top: Spacing.sm,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 7,
      backgroundColor: Colors.background,
      borderWidth: 2,
      borderColor: Colors.border,
      ...blockShadow(Colors, 3),
    },
    recenterText: { color: Colors.text, fontSize: 10, fontWeight: FontWeight.heavy, letterSpacing: 1.5, textTransform: 'uppercase' },
    overlay: { position: 'absolute', left: Spacing.sm, right: Spacing.sm, bottom: Spacing.sm },
  });
