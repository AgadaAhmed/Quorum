import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import type { LatLng } from '../../lib/geo';
import { mapStyleFor } from '../../lib/mapStyle';
import { FontWeight, Radius, type ThemePalette, THEME_META } from '../../lib/theme';
import { useThemeControls, useThemedStyles } from '../../lib/ThemeContext';

export type Traveller = { uid: string; name: string; lat: number; lng: number; arrived: boolean };

const isExpoGo = Constants.appOwnership === 'expo';
const initials = (name?: string) =>
  (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

/** The venue and everyone on their way, framed together. Nothing in Expo Go (the list says it all). */
export default function TravelMap({
  venue,
  venueName,
  travellers,
  height = 200,
}: {
  venue: LatLng;
  venueName?: string;
  travellers: Traveller[];
  height?: number;
}) {
  const { name: themeName } = useThemeControls();
  const dark = THEME_META[themeName].dark;
  const styles = useThemedStyles(makeStyles);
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

  const where = travellers.map((t) => `${t.uid}:${t.lat.toFixed(4)},${t.lng.toFixed(4)}`).join('|');
  const fit = useCallback(() => {
    const pts = [venue, ...travellers].map((p) => ({ latitude: p.lat, longitude: p.lng }));
    if (pts.length > 1) {
      mapRef.current?.fitToCoordinates?.(pts, { edgePadding: { top: 48, right: 48, bottom: 48, left: 48 }, animated: true });
    }
  }, [where, venue.lat, venue.lng]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(fit, [fit]);

  if (!Maps) return null;
  const MapView = Maps.default;
  const { Marker, PROVIDER_GOOGLE } = Maps;

  return (
    <View style={[styles.frame, { height }]}>
      <MapView
        ref={mapRef}
        provider={PROVIDER_GOOGLE}
        style={StyleSheet.absoluteFill}
        customMapStyle={mapStyleFor(dark)}
        initialRegion={{ latitude: venue.lat, longitude: venue.lng, latitudeDelta: 0.05, longitudeDelta: 0.05 }}
        onMapReady={fit}
        toolbarEnabled={false}
        showsMyLocationButton={false}
      >
        <Marker coordinate={{ latitude: venue.lat, longitude: venue.lng }} title={venueName} zIndex={10}>
          <View style={styles.venuePin}>
            <Ionicons name="flag" size={14} color="#fff" />
          </View>
        </Marker>
        {travellers.map((t) => (
          <Marker
            key={t.uid}
            coordinate={{ latitude: t.lat, longitude: t.lng }}
            anchor={{ x: 0.5, y: 0.5 }}
            title={t.name}
            zIndex={20}
          >
            <View style={[styles.pin, t.arrived && styles.pinArrived]}>
              <Text style={styles.pinText}>{initials(t.name)}</Text>
            </View>
          </Marker>
        ))}
      </MapView>
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  frame: { overflow: 'hidden', borderRadius: Radius.md, backgroundColor: Colors.surfaceRaised, marginTop: 10 },
  venuePin: {
    width: 30, height: 30, borderRadius: 15, backgroundColor: '#111', borderWidth: 2, borderColor: '#fff',
    alignItems: 'center', justifyContent: 'center',
  },
  pin: {
    width: 34, height: 34, borderRadius: 17, backgroundColor: Colors.primary, borderWidth: 3, borderColor: '#fff',
    alignItems: 'center', justifyContent: 'center',
  },
  pinArrived: { backgroundColor: Colors.success },
  pinText: { color: '#fff', fontWeight: FontWeight.heavy, fontSize: 12 },
});
