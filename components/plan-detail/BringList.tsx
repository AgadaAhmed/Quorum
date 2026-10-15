import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useToast } from '../Toast';
import { addBring, claimBring, releaseBring, removeBring, subscribeBring } from '../../lib/bring';
import { BRING_MAX, bringSummary, bringerLabel, cleanBringText, suggestionsLeft, type BringItem } from '../../lib/bringCore';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

/**
 * Who's bringing what. Anyone in the plan adds things and taps the ones they'll
 * bring; the day before, the reminder tells each person their list (and the
 * host what nobody's bringing yet).
 */
export default function BringList({ planId, uid, isHost, nameOf }: {
  planId: string;
  uid: string;
  isHost: boolean;
  nameOf: (uid: string) => string;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const [items, setItems] = useState<BringItem[]>([]);
  const [text, setText] = useState('');

  useEffect(() => subscribeBring(planId, setItems), [planId]);

  const run = async (fn: () => Promise<unknown>, fail: string) => {
    try {
      await fn();
    } catch {
      showToast(fail, 'error');
    }
  };
  const add = (raw: string, mine = false) => {
    const t = cleanBringText(raw);
    if (!t) return;
    if (items.length >= BRING_MAX) {
      showToast(`That's plenty — up to ${BRING_MAX} things`, 'info');
      return;
    }
    Haptics.selectionAsync().catch(() => {});
    setText('');
    run(() => addBring(planId, uid, t, mine), 'Couldn’t add that');
  };
  const remove = (item: BringItem) =>
    Alert.alert('Remove from the list?', item.text, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => run(() => removeBring(planId, item.id), 'Couldn’t remove it') },
    ]);

  const summary = bringSummary(items);
  const ideas = suggestionsLeft(items).slice(0, items.length ? 0 : 8);

  return (
    <View>
      <View style={styles.header}>
        <Ionicons name="basket-outline" size={18} color={Colors.text} />
        <Text style={styles.title}>Bring list</Text>
        {summary ? <Text style={styles.summary}>{summary}</Text> : null}
      </View>

      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder="Add something to bring…"
          placeholderTextColor={Colors.textMuted}
          onSubmitEditing={() => add(text)}
          returnKeyType="done"
          maxLength={80}
        />
        <TouchableOpacity
          onPress={() => add(text)}
          style={[styles.addBtn, !text.trim() && styles.dim]}
          disabled={!text.trim()}
          accessibilityRole="button"
          accessibilityLabel="Add to the bring list"
        >
          <Ionicons name="add" size={22} color={Colors.text} />
        </TouchableOpacity>
      </View>

      {items.length === 0 ? (
        <>
          <Text style={styles.empty}>Who’s bringing what? Add things, then tap the ones you’ll bring.</Text>
          <View style={styles.chips}>
            {ideas.map((s) => (
              <TouchableOpacity key={s} style={styles.chip} onPress={() => add(s)} accessibilityRole="button" accessibilityLabel={`Add ${s}`}>
                <Text style={styles.chipText}>+ {s}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      ) : (
        items.map((item, i) => {
          const label = bringerLabel(item, uid, nameOf);
          const mine = item.bringer === uid;
          const canRemove = item.addedBy === uid || isHost;
          return (
            <View key={item.id} style={[styles.row, i === items.length - 1 && styles.lastRow]}>
              <Ionicons
                name={item.bringer ? 'checkmark-circle' : 'ellipse-outline'}
                size={20}
                color={item.bringer ? Colors.text : Colors.textMuted}
              />
              <View style={styles.rowText}>
                <Text style={styles.itemText}>{item.text}</Text>
                {label ? <Text style={styles.who}>{label}</Text> : null}
              </View>
              {!item.bringer ? (
                <TouchableOpacity
                  style={styles.claim}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    run(() => claimBring(planId, item.id, uid), 'Someone just took that one');
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`I'll bring ${item.text}`}
                >
                  <Text style={styles.claimText}>I’ll bring it</Text>
                </TouchableOpacity>
              ) : mine || isHost ? (
                <TouchableOpacity
                  onPress={() => run(() => releaseBring(planId, item.id), 'Couldn’t change that')}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={mine ? `Let go of ${item.text}` : `Free up ${item.text}`}
                >
                  <Text style={styles.letGo}>{mine ? 'Let go' : 'Free up'}</Text>
                </TouchableOpacity>
              ) : null}
              {canRemove ? (
                <TouchableOpacity onPress={() => remove(item)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Remove ${item.text}`}>
                  <Ionicons name="trash-outline" size={18} color={Colors.textMuted} />
                </TouchableOpacity>
              ) : null}
            </View>
          );
        })
      )}
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: Spacing.sm },
  title: { flex: 1, color: Colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.heavy },
  summary: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: FontWeight.heavy, textTransform: 'uppercase', letterSpacing: 1 },
  inputRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.sm },
  input: {
    flex: 1, borderWidth: 2, borderColor: Colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.sm,
    paddingVertical: 9, color: Colors.text, fontSize: FontSize.md, backgroundColor: Colors.background,
  },
  addBtn: {
    width: 44, borderWidth: 2, borderColor: Colors.borderStrong, borderRadius: Radius.md,
    alignItems: 'center', justifyContent: 'center',
  },
  dim: { opacity: 0.4 },
  empty: { color: Colors.textSecondary, fontSize: FontSize.sm, marginBottom: Spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderWidth: 2, borderColor: Colors.border, borderRadius: Radius.md },
  chipText: { color: Colors.text, fontSize: FontSize.xs, fontWeight: FontWeight.bold },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  lastRow: { borderBottomWidth: 0 },
  rowText: { flex: 1 },
  itemText: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.semibold },
  who: { color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: 2 },
  claim: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.md, backgroundColor: Colors.primary },
  claimText: { color: Colors.background, fontSize: FontSize.xs, fontWeight: FontWeight.heavy },
  letGo: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: FontWeight.bold, textDecorationLine: 'underline' },
});
