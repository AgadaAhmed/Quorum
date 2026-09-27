import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { localMatches, queryPlaces, type LatLng, type Place } from '../../lib/places';
import { regionFor } from '../../lib/region';
import { FontSize, FontWeight, Spacing, blockShadow, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

/** Search as you type: instant matches from places already loaded, then the
 *  server's name search (with thumbnails) after a short pause. */
export default function PlaceSearch({ center, onPick }: { center: LatLng; onPick: (p: Place) => void }) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Place[]>([]);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const t = q.trim();
    const mine = ++seq.current;
    if (t.length < 2) { setRows([]); setLoading(false); return; }
    setRows(localMatches(t));
    setLoading(true);
    const timer = setTimeout(() => {
      queryPlaces(center, t).then((server) => {
        if (mine !== seq.current) return;
        const local = localMatches(t);
        const seen = new Set(server.map((p) => p.placeId));
        setRows([...server, ...local.filter((p) => !seen.has(p.placeId))].slice(0, 8));
        setLoading(false);
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [q, center]);

  const pick = (p: Place) => {
    setQ('');
    setRows([]);
    onPick(p);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.box}>
        <Ionicons name="search" size={18} color={Colors.text} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search places"
          placeholderTextColor={Colors.textMuted}
          style={styles.input}
          returnKeyType="search"
          autoCorrect={false}
          accessibilityLabel="Search places"
        />
        {loading ? <ActivityIndicator size="small" color={Colors.text} /> : q ? (
          <TouchableOpacity onPress={() => setQ('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search">
            <Ionicons name="close" size={18} color={Colors.text} />
          </TouchableOpacity>
        ) : null}
      </View>
      {rows.length > 0 ? (
        <View style={styles.results}>
          {rows.map((p, i) => (
            <TouchableOpacity key={p.placeId} style={[styles.row, i > 0 && styles.rowDivider]} onPress={() => pick(p)} accessibilityRole="button">
              <View style={styles.thumb}>
                {p.thumbUrl ? <Image source={{ uri: p.thumbUrl }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
              </View>
              <View style={styles.rowText}>
                <Text style={styles.rowName} numberOfLines={1}>{p.name}</Text>
                <Text style={styles.rowMeta} numberOfLines={1}>{regionFor(p) || p.address}</Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) =>
  StyleSheet.create({
    wrap: { zIndex: 5 },
    box: {
      flexDirection: 'row', alignItems: 'center', gap: Spacing.xs,
      borderWidth: 2, borderColor: Colors.border, backgroundColor: Colors.background,
      paddingHorizontal: Spacing.sm, minHeight: 48,
    },
    input: { flex: 1, color: Colors.text, fontSize: FontSize.md, paddingVertical: 10 },
    results: { borderWidth: 2, borderTopWidth: 0, borderColor: Colors.border, backgroundColor: Colors.background, ...blockShadow(Colors, 4) },
    row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, padding: Spacing.sm },
    rowDivider: { borderTopWidth: 1, borderTopColor: Colors.border + '33' },
    thumb: { width: 40, height: 40, backgroundColor: Colors.surfaceRaised, borderWidth: 1, borderColor: Colors.border, overflow: 'hidden' },
    rowText: { flex: 1 },
    rowName: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.black, textTransform: 'uppercase' },
    rowMeta: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 1 },
  });
