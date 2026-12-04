import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import ScreenWrapper from '../components/ScreenWrapper';
import OrbitLoader from '../components/motion/OrbitLoader';
import PlanBanner from '../components/PlanBanner';
import { isPastPlan } from '../lib/planExpiry';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/ThemeContext';

type Stamp = { seconds: number } | string | null | undefined;
type HistoryPlan = {
  id: string;
  title?: string;
  category?: string;
  location?: string;
  date?: string;
  startAt?: Stamp;
  dateTimestamp?: Stamp;
  createdAt?: Stamp;
  happened?: 'yes' | 'no' | null;
};

const toMs = (v: Stamp): number => {
  if (!v) return 0;
  if (typeof v === 'string') return Date.parse(v) || 0;
  return v.seconds * 1000;
};
const whenMs = (p: HistoryPlan) => toMs(p.startAt) || toMs(p.dateTimestamp) || toMs(p.createdAt);

/**
 * Plans you were in that are over — newest first. Past plans leave Home and
 * the profile's Active Plans and live here (nothing is deleted).
 */
export default function HistoryScreen() {
  const router = useRouter();
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const uid = auth.currentUser?.uid ?? '';
  const [plans, setPlans] = useState<HistoryPlan[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!uid) return;
    const q = query(
      collection(db, 'plans'),
      where('participants', 'array-contains', uid),
      orderBy('createdAt', 'desc'),
      limit(300)
    );
    return onSnapshot(
      q,
      (snap) => {
        setPlans(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as HistoryPlan));
        setFailed(false);
      },
      () => setFailed(true)
    );
  }, [uid]);

  const past = useMemo(
    () => (plans ?? []).filter((p) => isPastPlan(p)).sort((a, b) => whenMs(b) - whenMs(a)),
    [plans]
  );

  const open = useCallback(
    (id: string) => router.push({ pathname: '/plan-detail', params: { id } } as any),
    [router]
  );

  return (
    <ScreenWrapper>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile' as any))} hitSlop={12}
          accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="arrow-back" size={24} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>History</Text>
        <View style={styles.spacer} />
      </View>
      {!plans ? (
        <View style={styles.center}>
          {failed ? <Text style={styles.muted}>Couldn’t load your plans. Go back and try again.</Text> : <OrbitLoader />}
        </View>
      ) : past.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.muted}>No past plans yet. Plans move here once they’re over.</Text>
        </View>
      ) : (
        <FlatList
          data={past}
          keyExtractor={(p) => p.id}
          contentContainerStyle={styles.content}
          renderItem={({ item }) => {
            const ms = whenMs(item);
            const day = ms ? new Date(ms).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
            const meta = [day, item.location].filter(Boolean).join(' · ');
            return (
              <TouchableOpacity style={styles.row} onPress={() => open(item.id)} activeOpacity={0.7}
                accessibilityRole="button" accessibilityLabel={`Open plan ${item.title || 'Untitled plan'}`}>
                <View style={styles.thumb}>
                  <PlanBanner category={item.category} seed={item.id} variant="thumb" style={styles.thumbImage} />
                </View>
                <View style={styles.info}>
                  <Text style={styles.title} numberOfLines={1}>{item.title || 'Untitled plan'}</Text>
                  {meta ? <Text style={styles.meta} numberOfLines={1}>{meta}</Text> : null}
                </View>
                {item.happened === 'yes' ? (
                  <Text style={styles.tag}>Happened</Text>
                ) : item.happened === 'no' ? (
                  <Text style={[styles.tag, styles.tagMuted]}>Didn’t happen</Text>
                ) : null}
                <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
              </TouchableOpacity>
            );
          }}
        />
      )}
    </ScreenWrapper>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.md, paddingVertical: Spacing.md },
  headerTitle: { color: Colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.black, textTransform: 'uppercase', letterSpacing: 1.5 },
  spacer: { width: 24 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.lg },
  muted: { color: Colors.textSecondary, fontSize: FontSize.sm, textAlign: 'center' },
  content: { padding: Spacing.md, gap: Spacing.sm, paddingBottom: Spacing.xxl },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, padding: Spacing.sm,
    borderWidth: 2, borderColor: Colors.border, borderRadius: Radius.md,
  },
  thumb: { width: 48, height: 48, borderRadius: Radius.md, overflow: 'hidden', flexShrink: 0 },
  thumbImage: { width: '100%', height: '100%' },
  info: { flex: 1 },
  title: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  meta: { color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: 3 },
  tag: { color: Colors.text, fontSize: FontSize.xs, fontWeight: FontWeight.heavy },
  tagMuted: { color: Colors.textMuted },
});
