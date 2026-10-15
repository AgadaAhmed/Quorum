import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import ScreenWrapper from '../components/ScreenWrapper';
import OrbitLoader from '../components/motion/OrbitLoader';
import { useToast } from '../components/Toast';
import { auth } from '../lib/firebase';
import { cachedBalances, fetchBalances, markIPaid, markReceived } from '../lib/balances';
import { balanceLine, formatRand, payKind, payText, type Balance } from '../lib/balancesCore';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/ThemeContext';

/**
 * One person's balance: the plans behind it, what to pay where (copy it for
 * your banking app), and settling up. Its own screen — nothing here jumps
 * into a plan.
 */
export default function BalanceScreen() {
  const router = useRouter();
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const { uid: who } = useLocalSearchParams<{ uid: string }>();
  const me = auth.currentUser?.uid ?? '';
  const find = (list: Balance[] | null) => list?.find((b) => b.uid === who) ?? null;
  const [b, setB] = useState<Balance | null>(find(cachedBalances()));
  const [state, setState] = useState<'loading' | 'ready' | 'square' | 'failed'>(b ? 'ready' : 'loading');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetchBalances()
      .then((list) => {
        const found = find(list);
        setB(found);
        setState(found ? 'ready' : 'square');
      })
      .catch(() => setState((s) => (s === 'ready' ? s : 'failed')));
  }, [who]); // eslint-disable-line react-hooks/exhaustive-deps

  const back = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/balances' as any)), [router]);
  const copy = async (text: string) => {
    await Clipboard.setStringAsync(text).catch(() => {});
    Haptics.selectionAsync().catch(() => {});
    showToast('Copied. Paste it into your banking app');
  };
  const settle = async () => {
    if (!b || busy) return;
    setBusy(true);
    try {
      const owe = b.plans.filter((p) => !p.theyOweMe).map((p) => p.planId);
      const owed = b.plans.filter((p) => p.theyOweMe).map((p) => p.planId);
      if (owe.length) await markIPaid(me, owe);
      if (owed.length) await markReceived(b.uid, owed);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showToast(b.net < 0 ? `Marked as paid to ${b.name}` : `Marked as received from ${b.name}`);
      back();
    } catch {
      showToast('Couldn’t update that. Try again.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenWrapper>
      <View style={styles.header}>
        <TouchableOpacity onPress={back} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back to balances">
          <Ionicons name="arrow-back" size={24} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>{b?.name ?? 'Balance'}</Text>
        <View style={styles.spacer} />
      </View>
      {state === 'loading' ? (
        <View style={styles.center}><OrbitLoader /></View>
      ) : !b ? (
        <View style={styles.center}>
          <Text style={styles.muted}>{state === 'failed' ? 'Couldn’t load this. Try again in a bit.' : 'You’re all square.'}</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.hero}>
            <Text style={styles.heroLabel}>{b.net < 0 ? 'YOU OWE' : 'OWES YOU'}</Text>
            <Text style={styles.heroValue}>{formatRand(Math.abs(b.net))}</Text>
            <Text style={styles.heroLine}>{balanceLine(b)}</Text>
          </View>
          <Text style={styles.section}>THE PLANS BEHIND IT</Text>
          {b.plans.map((p) => (
            <View key={p.planId} style={styles.plan}>
              <View style={styles.flex}>
                <Text style={styles.planTitle} numberOfLines={2}>{p.title}</Text>
                <Text style={styles.planSub}>
                  {p.theyOweMe ? `${b.name} owes you ${formatRand(p.amount)}` : `You owe ${formatRand(p.amount)} · ${payKind(p.payTo)}`}
                </Text>
                {!p.theyOweMe ? <Text style={styles.payTo} selectable>{p.payTo || `Ask ${b.name} how to pay`}</Text> : null}
              </View>
              {!p.theyOweMe ? (
                <TouchableOpacity style={styles.copy} onPress={() => copy(payText(p, b.name))} accessibilityRole="button" accessibilityLabel={`Copy pay details for ${p.title}`}>
                  <Ionicons name="copy-outline" size={14} color={Colors.text} />
                  <Text style={styles.copyText}>Copy</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ))}
          <TouchableOpacity style={[styles.settle, busy && styles.dim]} onPress={settle} disabled={busy} accessibilityRole="button"
            accessibilityLabel={b.net < 0 ? `I've paid ${b.name}` : `Got it from ${b.name}`}>
            <Text style={styles.settleText}>{busy ? 'Saving…' : b.net < 0 ? `I’ve paid ${b.name}` : `Got it from ${b.name}`}</Text>
          </TouchableOpacity>
          <Text style={styles.foot}>Copy the details, pay in your banking app (PayShap or EFT), then mark it here.</Text>
        </ScrollView>
      )}
    </ScreenWrapper>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.md },
  headerTitle: { flex: 1, textAlign: 'center', color: Colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.black, textTransform: 'uppercase', letterSpacing: 1.5 },
  spacer: { width: 24 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.lg },
  muted: { color: Colors.textSecondary, fontSize: FontSize.sm, textAlign: 'center' },
  content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xxl },
  hero: { padding: Spacing.lg, borderWidth: 2, borderColor: Colors.borderStrong, alignItems: 'center' },
  heroLabel: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.heavy, letterSpacing: 2 },
  heroValue: { color: Colors.text, fontSize: 44, fontWeight: FontWeight.black, fontVariant: ['tabular-nums'], marginTop: 4 },
  heroLine: { color: Colors.textSecondary, fontSize: FontSize.sm, marginTop: 4 },
  section: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.heavy, letterSpacing: 1.5, marginTop: Spacing.sm },
  plan: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, padding: Spacing.md,
    borderWidth: 2, borderColor: Colors.border, borderRadius: Radius.md,
  },
  planTitle: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.heavy },
  planSub: { color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: 2 },
  payTo: { color: Colors.text, fontSize: FontSize.sm, marginTop: 4 },
  copy: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 7, borderWidth: 2, borderColor: Colors.borderStrong, borderRadius: Radius.md },
  copyText: { color: Colors.text, fontSize: FontSize.xs, fontWeight: FontWeight.heavy },
  settle: { marginTop: Spacing.sm, paddingVertical: 14, alignItems: 'center', backgroundColor: Colors.primary, borderRadius: Radius.md },
  settleText: { color: Colors.background, fontSize: FontSize.md, fontWeight: FontWeight.heavy },
  dim: { opacity: 0.5 },
  foot: { color: Colors.textMuted, fontSize: FontSize.xs, textAlign: 'center' },
});
