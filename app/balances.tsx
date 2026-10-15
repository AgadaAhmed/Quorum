import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import ScreenWrapper from '../components/ScreenWrapper';
import OrbitLoader from '../components/motion/OrbitLoader';
import { useToast } from '../components/Toast';
import { auth } from '../lib/firebase';
import { fetchBalances, markIPaid, markReceived } from '../lib/balances';
import { balanceLine, formatRand, payKind, payText, totals, type Balance } from '../lib/balancesCore';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/ThemeContext';

/**
 * Money between you and each friend across your plans with chip in: who owes
 * who, the plans behind it, and how to settle (copy the pay details for your
 * banking app's PayShap or EFT, then mark it paid).
 */
export default function BalancesScreen() {
  const router = useRouter();
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const uid = auth.currentUser?.uid ?? '';
  const [people, setPeople] = useState<Balance[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setPeople(await fetchBalances());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const copy = async (text: string) => {
    await Clipboard.setStringAsync(text).catch(() => {});
    Haptics.selectionAsync().catch(() => {});
    showToast('Copied. Paste it into your banking app');
  };
  const settle = async (b: Balance) => {
    try {
      const owe = b.plans.filter((p) => !p.theyOweMe).map((p) => p.planId);
      const owed = b.plans.filter((p) => p.theyOweMe).map((p) => p.planId);
      if (owe.length) await markIPaid(uid, owe);
      if (owed.length) await markReceived(b.uid, owed);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showToast(b.net < 0 ? `Marked as paid to ${b.name}` : `Marked as received from ${b.name}`);
      setOpen(null);
      load();
    } catch {
      showToast('Couldn’t update that. Try again.', 'error');
    }
  };

  const sum = people ? totals(people) : null;
  return (
    <ScreenWrapper>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Go back">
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
            people.map((b) => {
              const expanded = open === b.uid;
              return (
                <View key={b.uid} style={styles.card}>
                  <TouchableOpacity style={styles.cardHead} onPress={() => setOpen(expanded ? null : b.uid)} accessibilityRole="button"
                    accessibilityState={{ expanded }} accessibilityLabel={`${balanceLine(b)}. ${expanded ? 'Hide' : 'Show'} the plans`}>
                    <Text style={styles.line}>{balanceLine(b)}</Text>
                    <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={Colors.textMuted} />
                  </TouchableOpacity>
                  {expanded ? (
                    <View style={styles.plans}>
                      {b.plans.map((p) => (
                        <View key={p.planId} style={styles.planRow}>
                          <TouchableOpacity style={styles.flex} onPress={() => router.push({ pathname: '/plan-detail', params: { id: p.planId } })}
                            accessibilityRole="link" accessibilityLabel={`${p.title}, ${formatRand(p.amount)}`}>
                            <Text style={styles.planTitle} numberOfLines={1}>{p.title}</Text>
                            <Text style={styles.planSub}>
                              {p.theyOweMe ? `${b.name} owes you ${formatRand(p.amount)}` : `${formatRand(p.amount)} · ${payKind(p.payTo)}: ${p.payTo || 'ask how to pay'}`}
                            </Text>
                          </TouchableOpacity>
                          {!p.theyOweMe ? (
                            <TouchableOpacity style={styles.copy} onPress={() => copy(payText(p, b.name))} accessibilityRole="button" accessibilityLabel={`Copy pay details for ${p.title}`}>
                              <Ionicons name="copy-outline" size={14} color={Colors.text} />
                              <Text style={styles.copyText}>Copy</Text>
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      ))}
                      <TouchableOpacity style={styles.settle} onPress={() => settle(b)} accessibilityRole="button"
                        accessibilityLabel={b.net < 0 ? `I've paid ${b.name}` : `Got it from ${b.name}`}>
                        <Text style={styles.settleText}>{b.net < 0 ? `I’ve paid ${b.name}` : `Got it from ${b.name}`}</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                </View>
              );
            })
          )}
          <Text style={styles.foot}>Quorum never touches the money. Copy the details, pay in your banking app (PayShap or EFT), then mark it here.</Text>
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
  card: { borderWidth: 2, borderColor: Colors.border, borderRadius: Radius.md, overflow: 'hidden' },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, padding: Spacing.md },
  line: { flex: 1, color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.heavy },
  plans: { borderTopWidth: 1, borderTopColor: Colors.border, padding: Spacing.md, gap: Spacing.sm },
  planRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  planTitle: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  planSub: { color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: 2 },
  copy: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 2, borderColor: Colors.borderStrong, borderRadius: Radius.md },
  copyText: { color: Colors.text, fontSize: FontSize.xs, fontWeight: FontWeight.heavy },
  settle: { marginTop: Spacing.xs, paddingVertical: 11, alignItems: 'center', backgroundColor: Colors.primary, borderRadius: Radius.md },
  settleText: { color: Colors.background, fontSize: FontSize.sm, fontWeight: FontWeight.heavy },
  foot: { color: Colors.textMuted, fontSize: FontSize.xs, textAlign: 'center', marginTop: Spacing.sm },
});
