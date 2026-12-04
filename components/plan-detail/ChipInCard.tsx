import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useToast } from '../Toast';
import {
  chipInGoing, chipInShare, confirmPaid, formatRand, paidStatus, remindChipIn, setChipIn, setPaid,
  type AfterPlan, type ChipIn,
} from '../../lib/afterplan';
import { callableCode, type PlanMember } from '../../lib/coordination';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

/**
 * Chip in: the host sets an amount (each, or a total to split) and how to
 * pay; everyone going sees their share and marks "I've paid"; the host can
 * confirm payments and remind the rest. Quorum never touches the money.
 */
export default function ChipInCard({
  plan,
  uid,
  members,
  nameOf,
  hostName,
}: {
  plan: AfterPlan & { id: string };
  uid: string;
  members: PlanMember[];
  nameOf: (uid: string) => string;
  hostName: string;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const isHost = plan.createdBy === uid;
  const ci = plan.chipIn;
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState(ci ? String(ci.amount) : '');
  const [mode, setMode] = useState<ChipIn['mode']>(ci?.mode ?? 'each');
  const [payTo, setPayTo] = useState(ci?.payTo ?? '');
  const [busy, setBusy] = useState(false);

  const going = chipInGoing(plan);
  const share = ci ? chipInShare(ci, going.length) : 0;
  const goingNotHost = going.filter((u) => u !== plan.createdBy);
  const paidCount = goingNotHost.filter((u) => paidStatus(plan, members, u) !== 'unpaid').length;
  const myStatus = paidStatus(plan, members, uid);

  if (!ci && !isHost) return null;

  const save = async () => {
    const value = Math.round(Number(amount.replace(',', '.')) * 100) / 100;
    if (!(value > 0 && value <= 100000)) { showToast('Enter an amount', 'error'); return; }
    setBusy(true);
    try {
      await setChipIn(plan.id, { amount: value, mode, payTo: payTo.trim().slice(0, 200) });
      setEditing(false);
      showToast('Chip in set. Everyone going gets told their share');
    } catch {
      showToast('Couldn’t save that', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!ci || editing) {
    if (!editing) {
      return (
        <TouchableOpacity style={styles.setup} onPress={() => setEditing(true)} accessibilityRole="button">
          <Ionicons name="wallet-outline" size={18} color={Colors.text} />
          <View style={styles.flex1}>
            <Text style={styles.title}>Chip in</Text>
            <Text style={styles.sub}>Split the cost and see who’s paid. Quorum doesn’t handle money.</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
        </TouchableOpacity>
      );
    }
    return (
      <View style={styles.ruledSection}>
        <Text style={styles.title}>Chip in</Text>
        <View style={styles.modeRow}>
          {(['each', 'split'] as const).map((m) => (
            <TouchableOpacity key={m} style={[styles.mode, mode === m && styles.modeOn]} onPress={() => setMode(m)} accessibilityRole="button" accessibilityState={{ selected: mode === m }}>
              <Text style={[styles.modeText, mode === m && styles.modeTextOn]}>{m === 'each' ? 'Amount each' : 'Total to split'}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.amountRow}>
          <Text style={styles.currency}>R</Text>
          <TextInput
            style={[styles.input, styles.flex1]}
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder={mode === 'each' ? '150' : '900'}
            placeholderTextColor={Colors.textMuted}
          />
        </View>
        <TextInput
          style={styles.input}
          value={payTo}
          onChangeText={setPayTo}
          placeholder="How to pay — SnapScan link, PayShap number, bank details"
          placeholderTextColor={Colors.textMuted}
          maxLength={200}
          multiline
        />
        <Text style={styles.sub}>People pay you directly. Quorum just keeps track.</Text>
        <View style={styles.actions}>
          {ci && (
            <TouchableOpacity onPress={() => setChipIn(plan.id, null).then(() => setEditing(false), () => showToast('Couldn’t remove it', 'error'))} accessibilityRole="button">
              <Text style={styles.danger}>Remove</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={() => setEditing(false)} accessibilityRole="button">
            <Text style={styles.cancel}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.primary, busy && styles.dim]} onPress={save} disabled={busy} accessibilityRole="button">
            <Text style={styles.primaryText}>Save</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const remind = async () => {
    setBusy(true);
    try {
      const n = await remindChipIn(plan.id);
      showToast(n ? `Reminded ${n} ${n === 1 ? 'person' : 'people'}` : 'Everyone’s paid');
    } catch (e) {
      showToast(callableCode(e) === 'resource-exhausted' ? 'You already reminded everyone today' : 'Couldn’t send reminders', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.ruledSection}>
      <View style={styles.headerRow}>
        <Ionicons name="wallet-outline" size={18} color={Colors.text} />
        <Text style={[styles.title, styles.flex1]}>Chip in · {formatRand(share)} each</Text>
        {isHost && (
          <TouchableOpacity onPress={() => setEditing(true)} hitSlop={8} accessibilityRole="button">
            <Text style={styles.link}>Edit</Text>
          </TouchableOpacity>
        )}
      </View>
      {ci.mode === 'split' && (
        <Text style={styles.sub}>{formatRand(ci.amount)} split {going.length} {going.length === 1 ? 'way' : 'ways'}</Text>
      )}
      {!!ci.payTo && (
        <TouchableOpacity
          style={styles.payBox}
          onPress={() => Clipboard.setStringAsync(ci.payTo || '').then(() => showToast('Pay details copied'))}
          accessibilityRole="button"
          accessibilityLabel="Copy pay details"
        >
          <Text style={styles.payText}>{ci.payTo}</Text>
          <Ionicons name="copy-outline" size={16} color={Colors.textMuted} />
        </TouchableOpacity>
      )}
      <Text style={styles.sub}>Quorum doesn’t handle money. Pay {isHost ? 'you' : hostName} directly.</Text>

      <Text style={styles.progress}>
        {goingNotHost.length ? `${paidCount} of ${goingNotHost.length} paid` : 'Nobody else is going yet'}
      </Text>
      {goingNotHost.map((u) => {
        const st = paidStatus(plan, members, u);
        return (
          <View key={u} style={styles.person}>
            <Ionicons
              name={st === 'unpaid' ? 'ellipse-outline' : 'checkmark-circle'}
              size={18}
              color={st === 'unpaid' ? Colors.textMuted : Colors.success}
            />
            <Text style={[styles.personName, styles.flex1]} numberOfLines={1}>{u === uid ? 'You' : nameOf(u)}</Text>
            <Text style={styles.personStatus}>{st === 'confirmed' ? 'Confirmed' : st === 'paid' ? 'Says paid' : 'Not yet'}</Text>
            {isHost && (
              <TouchableOpacity
                onPress={() => confirmPaid(plan.id, u, st !== 'confirmed').catch(() => showToast('Couldn’t update', 'error'))}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={st === 'confirmed' ? `Undo confirming ${nameOf(u)}` : `Confirm ${nameOf(u)} paid`}
              >
                <Text style={styles.link}>{st === 'confirmed' ? 'Undo' : 'Confirm'}</Text>
              </TouchableOpacity>
            )}
          </View>
        );
      })}

      {!isHost && going.includes(uid) && myStatus !== 'confirmed' && (
        <TouchableOpacity
          style={[styles.primary, myStatus === 'paid' && styles.quiet]}
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            setPaid(plan.id, uid, myStatus !== 'paid').catch(() => showToast('Couldn’t save that', 'error'));
          }}
          accessibilityRole="button"
        >
          <Text style={myStatus === 'paid' ? styles.quietText : styles.primaryText}>{myStatus === 'paid' ? 'Undo “I’ve paid”' : 'I’ve paid'}</Text>
        </TouchableOpacity>
      )}
      {isHost && paidCount < goingNotHost.length && (
        <TouchableOpacity style={[styles.quiet, busy && styles.dim]} onPress={remind} disabled={busy} accessibilityRole="button">
          <Text style={styles.quietText}>Remind who hasn’t paid</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  flex1: { flex: 1 },
  // `ruledSection`: the website design opens this box into a ruled section.
  ruledSection: {
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.border,
    backgroundColor: Colors.backgroundAlt,
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  setup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: Colors.borderStrong,
    marginBottom: Spacing.md,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: Colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.heavy },
  sub: { color: Colors.textSecondary, fontSize: FontSize.xs, lineHeight: 17 },
  link: { color: Colors.primary, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  modeRow: { flexDirection: 'row', gap: Spacing.sm },
  mode: { flex: 1, paddingVertical: 9, borderRadius: Radius.md, borderWidth: 2, borderColor: Colors.borderStrong, alignItems: 'center' },
  modeOn: { borderColor: Colors.primary, backgroundColor: Colors.primaryDim },
  modeText: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  modeTextOn: { color: Colors.primary, fontWeight: FontWeight.bold },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  currency: { color: Colors.text, fontSize: FontSize.xl, fontWeight: FontWeight.heavy },
  input: {
    borderWidth: 2,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 10,
    color: Colors.text,
    fontSize: FontSize.md,
    backgroundColor: Colors.background,
  },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: Spacing.md },
  cancel: { color: Colors.textMuted, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  danger: { color: Colors.error, fontSize: FontSize.sm, fontWeight: FontWeight.bold, marginRight: 'auto' },
  primary: { paddingHorizontal: 16, paddingVertical: 11, borderRadius: Radius.md, backgroundColor: Colors.primary, alignItems: 'center' },
  primaryText: { color: Colors.background, fontSize: FontSize.sm, fontWeight: FontWeight.heavy },
  quiet: { paddingHorizontal: 16, paddingVertical: 11, borderRadius: Radius.md, borderWidth: 2, borderColor: Colors.borderStrong, alignItems: 'center', backgroundColor: 'transparent' },
  quietText: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  dim: { opacity: 0.5 },
  payBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
  },
  payText: { flex: 1, color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  progress: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.bold, marginTop: 4 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  personName: { color: Colors.text, fontSize: FontSize.sm },
  personStatus: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
});
