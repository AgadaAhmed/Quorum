import React from 'react';
import { Modal, Pressable, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { Ionicons } from '@expo/vector-icons';
import { inviteWebLink } from '../../lib/invite';
import { FontSize, FontWeight, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

/** The plan's join link as a big QR code, for people in the same room to scan. */
export default function QrJoinModal({ visible, code, title, onClose }: {
  visible: boolean;
  code: string;
  title: string;
  onClose: () => void;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const link = inviteWebLink(code);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.center} pointerEvents="box-none">
        <View style={styles.card}>
          <Text style={styles.kicker}>SCAN TO JOIN</Text>
          <Text style={styles.title} numberOfLines={2}>{title}</Text>
          <View style={styles.qr} accessible accessibilityLabel={`QR code for ${link}`}>
            {/* Always dark on light: phones' cameras read that best, whatever the theme. */}
            <QRCode value={link} size={232} color="#0b0b0b" backgroundColor="#ffffff" ecl="M" />
          </View>
          <Text style={styles.code}>{code}</Text>
          <Text style={styles.hint}>Point a phone camera at it. No app? The link opens on the website.</Text>
          <View style={styles.actions}>
            <TouchableOpacity style={styles.secondary} onPress={() => Share.share({ message: link }).catch(() => {})} accessibilityRole="button" accessibilityLabel="Share the link">
              <Ionicons name="share-outline" size={16} color={Colors.text} />
              <Text style={styles.secondaryText}>Share link</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.primary} onPress={onClose} accessibilityRole="button" accessibilityLabel="Done">
              <Text style={styles.primaryText}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: Colors.overlay },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.lg },
  card: {
    width: '100%', maxWidth: 360, alignItems: 'center', padding: Spacing.lg, gap: Spacing.sm,
    backgroundColor: Colors.background, borderWidth: 2, borderColor: Colors.borderStrong,
  },
  kicker: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.heavy, letterSpacing: 2 },
  title: { color: Colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.black, textAlign: 'center', textTransform: 'uppercase' },
  qr: { padding: 14, backgroundColor: '#ffffff', borderWidth: 2, borderColor: Colors.borderStrong, marginVertical: Spacing.sm },
  code: { color: Colors.text, fontSize: FontSize.xl, fontWeight: FontWeight.black, letterSpacing: 4 },
  hint: { color: Colors.textSecondary, fontSize: FontSize.xs, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm, alignSelf: 'stretch' },
  secondary: {
    flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingVertical: 11,
    borderWidth: 2, borderColor: Colors.borderStrong,
  },
  secondaryText: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.heavy },
  primary: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 11, backgroundColor: Colors.primary },
  primaryText: { color: Colors.background, fontSize: FontSize.sm, fontWeight: FontWeight.heavy },
});
