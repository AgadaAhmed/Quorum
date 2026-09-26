import React, { useEffect, useState } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import PlacesMap from '../places/PlacesMap';
import { searchPlaces, type LatLng, type Place } from '../../lib/places';
import { FontSize, FontWeight, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';
import OrbitLoader from '../motion/OrbitLoader';

// Fallback centre when location permission is denied (Johannesburg).
const FALLBACK_CENTER: LatLng = { lat: -26.2041, lng: 28.0473 };

/** Full-screen venue picker for sharing a place into a chat. Reuses the Places
 *  map; picking a venue calls onPick with the full Place. */
export default function PlacePickerModal({
  visible,
  onClose,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (place: Place) => void;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [center, setCenter] = useState<LatLng | null>(null);
  const [places, setPlaces] = useState<Place[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        let c = FALLBACK_CENTER;
        try {
          const { status } = await Location.requestForegroundPermissionsAsync();
          if (status === 'granted') {
            const pos = await Location.getCurrentPositionAsync({});
            c = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          }
        } catch {
          // Location unavailable — fall back to the default centre.
        }
        if (cancelled) return;
        setCenter(c);
        const found = await searchPlaces(c);
        if (!cancelled) setPlaces(found);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Share a place</Text>
          <TouchableOpacity onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={Colors.text} />
          </TouchableOpacity>
        </View>
        {loading || !center ? (
          <View style={styles.loading}>
            <OrbitLoader color={Colors.primary} />
          </View>
        ) : (
          <PlacesMap center={center} places={places} onPickVenue={onPick} actionLabel="Send this place" />
        )}
      </View>
    </Modal>
  );
}

const makeStyles = (Colors: ThemePalette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: Colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: Spacing.md,
      paddingTop: Spacing.xl,
      paddingBottom: Spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: Colors.border,
    },
    title: { fontSize: FontSize.lg, fontWeight: FontWeight.heavy, color: Colors.text },
    loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  });
