import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { INTEREST_OPTIONS, MAX_INTERESTS, cleanInterest, toggleInterest } from '../../lib/interestsCore';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

/** Pick your social interests (up to 8) from the list, or add your own. */
export default function InterestsEditor({ visible, initial, onSave, onClose }: {
  visible: boolean;
  initial: string[];
  onSave: (interests: string[]) => void;
  onClose: () => void;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [picked, setPicked] = useState<string[]>(initial);
  const [custom, setCustom] = useState('');
  useEffect(() => {
    if (visible) {
      setPicked(initial);
      setCustom('');
    }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (x: string) => {
    Haptics.selectionAsync().catch(() => {});
    setPicked((p) => toggleInterest(p, x));
  };
  const addCustom = () => {
    const c = cleanInterest(custom);
    if (!c) return;
    setPicked((p) => (p.some((x) => x.toLowerCase() === c.toLowerCase()) ? p : toggleInterest(p, c)));
    setCustom('');
  };
  const options = [...new Set([...INTEREST_OPTIONS, ...picked])];
  const full = picked.length >= MAX_INTERESTS;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <View style={styles.grabber} />
        <View style={styles.head}>
          <Text style={styles.title}>Your interests</Text>
          <Text style={styles.count}>{picked.length}/{MAX_INTERESTS}</Text>
        </View>
        <Text style={styles.sub}>They show on your profile, so friends know what to invite you to.</Text>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
          {options.map((x) => {
            const on = picked.some((p) => p.toLowerCase() === x.toLowerCase());
            return (
              <TouchableOpacity
                key={x}
                style={[styles.chip, on && styles.chipOn, !on && full && styles.dim]}
                onPress={() => toggle(x)}
                disabled={!on && full}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on, disabled: !on && full }}
                accessibilityLabel={x}
              >
                {on ? <Ionicons name="checkmark" size={14} color={Colors.background} /> : null}
                <Text style={[styles.chipText, on && styles.chipTextOn]}>{x}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        <View style={styles.addRow}>
          <TextInput
            style={styles.input}
            value={custom}
            onChangeText={setCustom}
            placeholder="Something else? Add it"
            placeholderTextColor={Colors.textMuted}
            maxLength={24}
            onSubmitEditing={addCustom}
            returnKeyType="done"
            editable={!full}
          />
          <TouchableOpacity style={[styles.addBtn, (!custom.trim() || full) && styles.dim]} onPress={addCustom} disabled={!custom.trim() || full}
            accessibilityRole="button" accessibilityLabel="Add interest">
            <Ionicons name="add" size={20} color={Colors.text} />
          </TouchableOpacity>
        </View>
        <TouchableOpacity style={styles.save} onPress={() => onSave(picked)} accessibilityRole="button" accessibilityLabel="Save interests">
          <Text style={styles.saveText}>Save</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: Colors.overlay },
  sheet: { maxHeight: '80%', backgroundColor: Colors.background, padding: Spacing.lg, paddingTop: Spacing.sm, borderTopWidth: 2, borderColor: Colors.border },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: Colors.textDisabled, marginBottom: Spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: Colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.heavy },
  count: { color: Colors.textMuted, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  sub: { color: Colors.textSecondary, fontSize: FontSize.sm, marginTop: 4, marginBottom: Spacing.md },
  scroll: { flexGrow: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: Spacing.sm, paddingVertical: 8,
    borderRadius: Radius.md, borderWidth: 2, borderColor: Colors.borderStrong, minHeight: 36,
  },
  chipOn: { backgroundColor: Colors.text, borderColor: Colors.text },
  chipText: { color: Colors.text, fontSize: FontSize.xs, fontWeight: FontWeight.bold },
  chipTextOn: { color: Colors.background },
  dim: { opacity: 0.4 },
  addRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md },
  input: {
    flex: 1, borderWidth: 2, borderColor: Colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.sm,
    paddingVertical: 9, color: Colors.text, fontSize: FontSize.md,
  },
  addBtn: { width: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: Colors.borderStrong, borderRadius: Radius.md },
  save: { marginTop: Spacing.md, paddingVertical: 13, alignItems: 'center', backgroundColor: Colors.primary, borderRadius: Radius.md },
  saveText: { color: Colors.background, fontSize: FontSize.md, fontWeight: FontWeight.heavy },
});
