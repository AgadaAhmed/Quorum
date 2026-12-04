import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import { mapStyleFor } from '../../lib/mapStyle';
import { THEME_META } from '../../lib/theme';
import { useThemeControls } from '../../lib/ThemeContext';
import { SOS_RED } from './HoldButton';

type Point = { lat: number; lng: number };

const isExpoGo = Constants.appOwnership === 'expo';
const initials = (name?: string) =>
  (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

/**
 * One person's live position: a red initials pin, an accuracy circle and the
 * trail since the alert started. Follows them as they move until you pan;
 * "Follow" snaps back.
 */
export default function SosMap({
  point, accuracy, name, height, showsUserLocation = true,
}: {
  point: Point | null;
  accuracy: number | null;
  name?: string;
  height: number;
  showsUserLocation?: boolean;
}) {
  const { name: themeName } = useThemeControls();
  const dark = THEME_META[themeName].dark;
  const mapRef = useRef<any>(null);
  const [follow, setFollow] = useState(true);
  const [trail, setTrail] = useState<Point[]>([]);

  const Maps = useMemo(() => {
    if (isExpoGo) return null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      return require('react-native-maps');
    } catch {
      return null;
    }
  }, []);

  // Grow the trail with each new fix (skip jitter under ~5 m).
  useEffect(() => {
    if (!point) return;
    setTrail((t) => {
      const last = t[t.length - 1];
      if (last && Math.abs(last.lat - point.lat) < 0.00005 && Math.abs(last.lng - point.lng) < 0.00005) return t;
      return [...t.slice(-400), point];
    });
    if (follow) {
      mapRef.current?.animateCamera?.({ center: { latitude: point.lat, longitude: point.lng }, zoom: 16 }, { duration: 500 });
    }
  }, [point?.lat, point?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!Maps) {
    return (
      <View style={[styles.frame, styles.center, { height }]}>
        <Ionicons name="map-outline" size={28} color="#999" />
        <Text style={styles.muted}>{point ? `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}` : 'Waiting for location…'}</Text>
      </View>
    );
  }
  const MapView = Maps.default;
  const { Marker, Circle, Polyline, PROVIDER_GOOGLE } = Maps;

  return (
    <View style={[styles.frame, { height }]}>
      <MapView
        ref={mapRef}
        provider={PROVIDER_GOOGLE}
        style={StyleSheet.absoluteFill}
        customMapStyle={mapStyleFor(dark)}
        initialRegion={
          point
            ? { latitude: point.lat, longitude: point.lng, latitudeDelta: 0.01, longitudeDelta: 0.01 }
            : { latitude: -26.2041, longitude: 28.0473, latitudeDelta: 0.4, longitudeDelta: 0.4 }
        }
        showsUserLocation={showsUserLocation}
        showsMyLocationButton={false}
        toolbarEnabled={false}
        onPanDrag={() => setFollow(false)}
      >
        {trail.length > 1 ? (
          <Polyline
            coordinates={trail.map((p) => ({ latitude: p.lat, longitude: p.lng }))}
            strokeColor={SOS_RED}
            strokeWidth={4}
            lineDashPattern={[6, 6]}
          />
        ) : null}
        {point && accuracy ? (
          <Circle
            center={{ latitude: point.lat, longitude: point.lng }}
            radius={Math.min(accuracy, 500)}
            strokeColor="rgba(225,29,72,0.6)"
            fillColor="rgba(225,29,72,0.15)"
          />
        ) : null}
        {point ? (
          <Marker coordinate={{ latitude: point.lat, longitude: point.lng }} anchor={{ x: 0.5, y: 0.5 }} zIndex={50}>
            <View style={styles.pin}>
              <Text style={styles.pinText}>{initials(name)}</Text>
            </View>
          </Marker>
        ) : null}
      </MapView>
      {!follow && point ? (
        <TouchableOpacity style={styles.follow} onPress={() => {
          setFollow(true);
          mapRef.current?.animateCamera?.({ center: { latitude: point.lat, longitude: point.lng }, zoom: 16 }, { duration: 400 });
        }} accessibilityRole="button" accessibilityLabel="Follow their location">
          <Ionicons name="locate" size={16} color="#fff" />
          <Text style={styles.followText}>Follow</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

// Fixed colours on purpose — the SOS view looks the same in every theme.
const styles = StyleSheet.create({
  frame: { overflow: 'hidden', backgroundColor: '#111' },
  center: { alignItems: 'center', justifyContent: 'center', gap: 6 },
  muted: { color: '#999', fontSize: 13 },
  pin: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: SOS_RED, borderWidth: 3, borderColor: '#fff',
    alignItems: 'center', justifyContent: 'center',
  },
  pinText: { color: '#fff', fontWeight: '900', fontSize: 14 },
  follow: {
    position: 'absolute', right: 12, bottom: 12, flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: SOS_RED, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18,
  },
  followText: { color: '#fff', fontWeight: '800', fontSize: 13 },
});
