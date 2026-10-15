import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import CategoryPillRow from '../CategoryPill';
import { useToast } from '../Toast';
import { PLACE_FILTERS } from '../../lib/placeFilters';
import { searchPlaces, type LatLng, type Place } from '../../lib/places';
import { PICK_MAX, startPlacePick } from '../../lib/pickPlace';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

/** The host shortlists 2–10 places from a filter near the plan; everyone then swipes. */
export default function PickPlaceSetup({ visible, planId, center, onClose }: {
  visible: boolean; planId: string; center: LatLng; onClose: () => void;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const [category, setCategory] = useState('');
  const [places, setPlaces] = useState<Place[]>([]);
  const [loading, setLoading] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    let live = true;
    setLoading(true);
    searchPlaces(center, category).then((rows) => {
      if (!live) return;
      setPlaces(rows);
      setChosen(rows.slice(0, 6).map((r) => r.placeId));
      setLoading(false);
    });
    return () => { live = false; };
  }, [visible, category, center.lat, center.lng]);

  const toggle = (id: string) => setChosen((c) => {
    if (c.includes(id)) return c.filter((x) => x !== id);
    if (c.length >= PICK_MAX) { showToast(`Up to ${PICK_MAX} places`); return c; }
    return [...c, id];
  });

  const start = async () => {
    const options = places.filter((p) => chosen.includes(p.placeId)).map((p) => ({
      placeId: p.placeId, name: p.name, address: p.address, lat: p.lat, lng: p.lng,
      rating: p.rating ?? null, userRatingCount: p.userRatingCount ?? null, photoRef: p.photoRef ?? null, category: p.category || '',
    }));
    setBusy(true);
    try {
      await startPlacePick(planId, options);
      showToast('Shortlist sent. Everyone can swipe now');
      onClose();
    } catch {
      showToast('Couldn’t start it', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={Colors.text} />
          </TouchableOpacity>
          <Text style={styles.title}>Pick a place together</Text>
          <View style={styles.headerSpacer} />
        </View>
        <Text style={styles.hint}>Choose up to {PICK_MAX}. Everyone swipes yes or no; the first place enough people like wins.</Text>
        <CategoryPillRow pills={PLACE_FILTERS} selected={category} onSelect={setCategory} />
        {loading ? (
          <ActivityIndicator style={styles.loading} color={Colors.text} />
        ) : (
          <FlatList
            data={places}
            keyExtractor={(p) => p.placeId}
            contentContainerStyle={styles.list}
            ListEmptyComponent={<Text style={styles.hint}>No places found here. Try another filter.</Text>}
            renderItem={({ item }) => {
              const on = chosen.includes(item.placeId);
              return (
                <TouchableOpacity style={[styles.row, on && styles.rowOn]} onPress={() => toggle(item.placeId)}
                  accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
                  <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? Colors.primary : Colors.textMuted} />
                  <View style={styles.flex1}>
                    <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
                    <Text style={styles.meta} numberOfLines={1}>
                      {typeof item.rating === 'number' ? `★ ${item.rating.toFixed(1)} · ` : ''}{item.region || item.address}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            }}
          />
        )}
        <TouchableOpacity style={[styles.start, (chosen.length < 2 || busy) && styles.dim]} onPress={start}
          disabled={chosen.length < 2 || busy} accessibilityRole="button">
          <Text style={styles.startText}>{busy ? 'Starting…' : chosen.length < 2 ? 'Pick at least 2' : `Start with ${chosen.length} places`}</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background, paddingTop: Spacing.xl },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.container },
  headerSpacer: { width: 24 },
  title: { color: Colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.heavy },
  hint: { color: Colors.textSecondary, fontSize: FontSize.sm, paddingHorizontal: Spacing.container, marginVertical: Spacing.sm },
  loading: { marginTop: Spacing.xl },
  list: { paddingHorizontal: Spacing.container, paddingBottom: Spacing.xl, gap: Spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, padding: Spacing.sm, borderRadius: Radius.md, borderWidth: 2, borderColor: Colors.border },
  rowOn: { borderColor: Colors.primary, backgroundColor: Colors.primaryDim },
  flex1: { flex: 1 },
  name: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  meta: { color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: 2 },
  start: { margin: Spacing.container, paddingVertical: 14, borderRadius: Radius.md, backgroundColor: Colors.primary, alignItems: 'center' },
  startText: { color: Colors.background, fontSize: FontSize.md, fontWeight: FontWeight.heavy },
  dim: { opacity: 0.4 },
});
