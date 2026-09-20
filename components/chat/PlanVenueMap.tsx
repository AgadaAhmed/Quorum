import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import type { SharedPlace } from '../../lib/chatShares';
import { mapStyleFor } from '../../lib/mapStyle';
import { FontSize, FontWeight, Spacing, THEME_META, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemeControls, useThemedStyles } from '../../lib/ThemeContext';

// react-native-maps is native — absent in Expo Go. Load lazily; fall back to a
// tappable venue strip when it can't load (Expo Go, or a genuine load failure).
const isExpoGo = Constants.appOwnership === 'expo';

/** A small, non-interactive map pinned to a plan's venue, shown at the top of a
 *  plan chat. Tapping it invokes onPress (open the venue / start a plan). */
export default function PlanVenueMap({ place, onPress }: { place: SharedPlace; onPress?: () => void }) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { name: themeName } = useThemeControls();
  const dark = THEME_META[themeName].dark;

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
    return (
      <TouchableOpacity style={styles.fallback} onPress={onPress} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={`Venue: ${place.name}`}>
        <Ionicons name="location" size={16} color={Colors.text} />
        <Text style={styles.fallbackText} numberOfLines={1}>{place.name}</Text>
        <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
      </TouchableOpacity>
    );
  }

  const MapView = Maps.default;
  const { Marker, PROVIDER_GOOGLE } = Maps;

  return (
    <TouchableOpacity style={styles.wrap} onPress={onPress} activeOpacity={0.9} accessibilityRole="button" accessibilityLabel={`Venue: ${place.name}. Tap to open`}>
      <MapView
        provider={PROVIDER_GOOGLE}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
        customMapStyle={mapStyleFor(dark)}
        initialRegion={{ latitude: place.lat, longitude: place.lng, latitudeDelta: 0.02, longitudeDelta: 0.02 }}
      >
        <Marker coordinate={{ latitude: place.lat, longitude: place.lng }} pinColor="#222222" title={place.name} />
      </MapView>
      <View style={styles.labelBar}>
        <Ionicons name="location" size={13} color={Colors.onDark} />
        <Text style={styles.labelText} numberOfLines={1}>{place.name}</Text>
      </View>
    </TouchableOpacity>
  );
}

const makeStyles = (Colors: ThemePalette) =>
  StyleSheet.create({
    wrap: {
      height: 140,
      borderBottomWidth: 1,
      borderBottomColor: Colors.border,
      backgroundColor: Colors.surfaceRaised,
    },
    labelBar: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 6,
      backgroundColor: 'rgba(0,0,0,0.55)',
    },
    labelText: { flex: 1, color: Colors.onDark, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
    fallback: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: Colors.border,
      backgroundColor: Colors.surfaceRaised,
    },
    fallbackText: { flex: 1, color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  });
