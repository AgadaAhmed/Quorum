import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import ScreenWrapper from '../components/ScreenWrapper';
import OrbitLoader from '../components/motion/OrbitLoader';
import { cachedBalances, fetchBalances } from '../lib/balances';
import { balanceLine, formatRand, totals, type Balance } from '../lib/balancesCore';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/ThemeContext';

/**
 * Money between you and each friend across your plans with chip in. Each
 * person opens their own screen with the plans behind it and how to settle.
 */
export default function BalancesScreen() {
  const router = useRouter();
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [people, setPeople] = useState<Balance[] | null>(cachedBalances());
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setPeople(await fetchBalances());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  // Fresh every time you come back (after settling up on someone's screen).
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const sum = people ? totals(people) : null;
  return (
    <ScreenWrapper>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile' as any))} hitSlop={12}
          accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="arrow-back" size={24} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Balances</Text>
        <View style={styles.spacer} />
      </View>
      {!people ? (
        <View style={styles.center}>
          {failed ? <Text style={styles.muted}>Couldn’t load your balances. Pull to try again.</Text> : <OrbitLoader />}
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        >
          <View style={styles.summary}>
            <View style={styles.sumCol}>
              <Text style={styles.sumLabel}>YOU OWE</Text>
              <Text style={styles.sumValue}>{formatRand(sum!.owe)}</Text>
            </View>
            <View style={styles.sumCol}>
              <Text style={styles.sumLabel}>YOU’RE OWED</Text>
              <Text style={styles.sumValue}>{formatRand(sum!.owed)}</Text>
            </View>
          </View>
          {people.length === 0 ? (
            <Text style={styles.muted}>All square. When a host sets up chip in on a plan you’re in, it adds up here.</Text>
          ) : (
            people.map((b) => (
              <TouchableOpacity key={b.uid} style={styles.row} onPress={() => router.push({ pathname: '/balance', params: { uid: b.uid } } as any)}
                accessibilityRole="button" accessibilityLabel={`${balanceLine(b)}. Open`}>
                <View style={styles.flex}>
                  <Text style={styles.line}>{balanceLine(b)}</Text>
                  <Text style={styles.sub}>{b.plans.length} {b.plans.length === 1 ? 'plan' : 'plans'}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
              </TouchableOpacity>
            ))
          )}
          <Text style={styles.foot}>Quorum never touches the money. Pay in your banking app (PayShap or EFT), then mark it here.</Text>
        </ScrollView>
      )}
    </ScreenWrapper>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.md, paddingVertical: Spacing.md },
  headerTitle: { color: Colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.black, textTransform: 'uppercase', letterSpacing: 1.5 },
  spacer: { width: 24 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.lg },
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xxl },
  summary: { flexDirection: 'row', gap: Spacing.md },
  sumCol: { flex: 1, padding: Spacing.md, borderWidth: 2, borderColor: Colors.borderStrong },
  sumLabel: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.heavy, letterSpacing: 1.5 },
  sumValue: { color: Colors.text, fontSize: FontSize.xxl, fontWeight: FontWeight.black, fontVariant: ['tabular-nums'], marginTop: 4 },
  muted: { color: Colors.textSecondary, fontSize: FontSize.sm, textAlign: 'center' },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, padding: Spacing.md,
    borderWidth: 2, borderColor: Colors.border, borderRadius: Radius.md,
  },
  line: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.heavy },
  sub: { color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: 2 },
  foot: { color: Colors.textMuted, fontSize: FontSize.xs, textAlign: 'center', marginTop: Spacing.sm },
});
