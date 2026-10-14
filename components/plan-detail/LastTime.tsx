import React, { useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { lastSquadPlan, subscribeMomentUrls } from '../../lib/afterplan';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useThemedStyles } from '../../lib/ThemeContext';

/** "Last time…": photos from the squad's last plan that happened (nothing when there's none). */
export default function LastTime({ uid, squadId, planId }: { uid: string; squadId?: string; planId: string }) {
  const router = useRouter();
  const styles = useThemedStyles(makeStyles);
  const [last, setLast] = useState<{ id: string; title: string } | null>(null);
  const [urls, setUrls] = useState<string[]>([]);

  useEffect(() => {
    if (!uid || !squadId) { setLast(null); return; }
    let live = true;
    lastSquadPlan(uid, squadId, planId).then((p) => { if (live) setLast(p); }).catch(() => {});
    return () => { live = false; };
  }, [uid, squadId, planId]);
  useEffect(() => (last ? subscribeMomentUrls(last.id, 8, setUrls) : undefined), [last]);

  if (!last || urls.length === 0) return null;
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>LAST TIME…</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {urls.map((u) => (
          <TouchableOpacity
            key={u}
            onPress={() => router.push({ pathname: '/plan-detail', params: { id: last.id } })}
            accessibilityRole="imagebutton"
            accessibilityLabel={`Photo from ${last.title}`}
          >
            <Image source={{ uri: u }} style={styles.photo} />
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  wrap: { marginTop: Spacing.md },
  label: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.heavy, letterSpacing: 1.5, marginBottom: Spacing.xs },
  scroll: { gap: 8 },
  photo: { width: 84, height: 84, borderRadius: Radius.md },
});
