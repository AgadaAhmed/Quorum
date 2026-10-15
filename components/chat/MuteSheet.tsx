import React from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FontSize, FontWeight, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';
import { MUTE_OPTIONS, type MuteOption } from '../../lib/quietCore';

/**
 * Mute a chat's notifications for 8 hours, a week, or until turned back on.
 * The chat still shows new messages in the inbox; plan updates still come.
 */
export default function MuteSheet({ visible, mutedLabel, onPick, onClose }: {
  visible: boolean;
  /** "Muted until 18:00" when muted now (shows Unmute), else null. */
  mutedLabel: string | null;
  onPick: (option: MuteOption | null) => void;
  onClose: () => void;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <View style={styles.grabber} />
        <Text style={styles.title}>{mutedLabel ?? 'Mute this chat'}</Text>
        <Text style={styles.sub}>
          No notifications for new messages. They still show here and in your inbox, and plan updates still come.
        </Text>
        {mutedLabel ? (
          <Row icon="notifications-outline" label="Unmute" onPress={() => onPick(null)} styles={styles} color={Colors.text} />
        ) : null}
        {MUTE_OPTIONS.map((o) => (
          <Row key={o.key} icon="notifications-off-outline" label={o.label} onPress={() => onPick(o.key)} styles={styles} color={Colors.text} />
        ))}
      </View>
    </Modal>
  );
}

function Row({ icon, label, onPress, styles, color }: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  styles: ReturnType<typeof makeStyles>;
  color: string;
}) {
  return (
    <TouchableOpacity style={styles.row} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={20} color={color} />
      <Text style={styles.rowText}>{label}</Text>
    </TouchableOpacity>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: Colors.overlay },
  sheet: {
    backgroundColor: Colors.background, paddingBottom: Spacing.lg,
    borderTopWidth: 2, borderColor: Colors.border,
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: Colors.textDisabled, marginTop: 8 },
  title: {
    fontSize: FontSize.lg, fontWeight: FontWeight.heavy, color: Colors.text,
    paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm,
  },
  sub: { fontSize: FontSize.sm, color: Colors.textSecondary, paddingHorizontal: Spacing.lg, paddingTop: 4, paddingBottom: Spacing.sm, lineHeight: 19 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    paddingHorizontal: Spacing.lg, paddingVertical: 14, borderTopWidth: 1, borderTopColor: Colors.border,
  },
  rowText: { fontSize: FontSize.md, fontWeight: FontWeight.semibold, color: Colors.text },
});
