import React, { useState } from 'react';
import { Linking, Modal, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { useToast } from '../Toast';
import { SOS_RED } from '../sos/HoldButton';
import { FontSize, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';
import { planDateLabel } from '../../lib/mapCore';

export default function SOSModal({
  visible, onClose, plan, emergencyContact, onOpenSos,
}: {
  visible: boolean;
  onClose: () => void;
  plan: any;
  emergencyContact: { name: string; phone: string } | null;
  /** Open the hold-to-SOS sheet (alerts your SOS contacts with your live location). */
  onOpenSos: () => void;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const [locating, setLocating] = useState(false);

  // Share where you ACTUALLY are (GPS), with the plan as context. It used to
  // share the plan's typed venue, which isn't where you are in an emergency.
  const shareLocation = async () => {
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        showToast('Allow location for Quorum to share where you are', 'error');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const { latitude, longitude, accuracy } = pos.coords;
      const link = `https://maps.google.com/?q=${latitude.toFixed(6)},${longitude.toFixed(6)}`;
      const msg = `I need help. I'm here: ${link}${accuracy ? ` (±${Math.round(accuracy)} m)` : ''}`
        + `${plan?.title ? `\nPlan: ${plan.title}${plan.location ? ` (${plan.location})` : ''}` : ''}\nSent via Quorum SOS.`;
      await Share.share({ message: msg });
    } catch {
      showToast('Couldn’t get your location', 'error');
    } finally {
      setLocating(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Ionicons name="shield-outline" size={28} color={Colors.error} />
            <Text style={styles.title}>Emergency SOS</Text>
          </View>
          <TouchableOpacity
            style={styles.sosBtn}
            onPress={onOpenSos}
            accessibilityRole="button"
            accessibilityLabel="Alert my SOS contacts"
          >
            <Ionicons name="shield" size={18} color="#fff" style={styles.iconMr8} />
            <Text style={styles.sosBtnText}>Alert my SOS contacts</Text>
          </TouchableOpacity>
          <View style={styles.infoCard}>
            <Text style={styles.infoLabel}>CURRENT PLAN</Text>
            <Text style={styles.infoValue}>{plan?.title}</Text>
            {plan?.location ? (
              <Text style={styles.infoSub}>
                {plan.location}
              </Text>
            ) : null}
            {plan && planDateLabel(plan.date, plan.dateTimestamp) ? (
              <Text style={styles.infoSub}>
                {planDateLabel(plan.date, plan.dateTimestamp)}
              </Text>
            ) : null}
          </View>
          {emergencyContact ? (
            <View style={styles.contactCard}>
              <Text style={styles.infoLabel}>EMERGENCY CONTACT</Text>
              <Text style={styles.contactName}>{emergencyContact.name}</Text>
              <Text style={styles.contactPhone}>{emergencyContact.phone}</Text>
            </View>
          ) : (
            <Text style={styles.noContact}>No emergency contact set. Add one in your Profile.</Text>
          )}
          <TouchableOpacity
            style={[styles.copyBtn, locating && styles.dim]}
            disabled={locating}
            onPress={shareLocation}
            accessibilityRole="button"
            accessibilityLabel="Share my current location"
          >
            <Ionicons name="navigate-outline" size={18} color={Colors.text} style={styles.iconMr8} />
            <Text style={styles.copyBtnText}>{locating ? 'Finding you…' : 'Share my location'}</Text>
          </TouchableOpacity>
          {emergencyContact?.phone ? (
            <TouchableOpacity
              style={styles.callBtn}
              onPress={() => Linking.openURL(`tel:${emergencyContact.phone}`).catch(() => showToast('Unable to start call', 'error'))}
              accessibilityRole="button"
              accessibilityLabel={`Call ${emergencyContact.name}`}
            >
              <Ionicons name="call-outline" size={18} color={Colors.background} style={styles.iconMr8} />
              <Text style={styles.callBtnText}>Call {emergencyContact.name}</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
            <Text style={styles.closeBtnText}>Close</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  dim: { opacity: 0.4 },
  iconMr8: { marginRight: 8 },
  sosBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: SOS_RED, borderRadius: Radius.md, paddingVertical: 16, marginBottom: 12,
  },
  sosBtnText: { color: '#fff', fontSize: FontSize.md, fontWeight: '900' },
  overlay: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: Colors.surfaceRaised,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: Spacing.md,
    paddingBottom: 40,
    borderWidth: 2,
    borderColor: Colors.border,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 0,
    backgroundColor: Colors.border,
    alignSelf: 'center',
    marginBottom: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 16,
  },
  title: {
    fontSize: FontSize.xl,
    fontWeight: '800',
    color: Colors.error,
  },
  infoCard: {
    backgroundColor: Colors.background,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: 12,
    borderWidth: 2,
    borderColor: Colors.border,
  },
  infoLabel: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    color: Colors.textMuted,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  infoValue: {
    fontSize: FontSize.lg,
    fontWeight: '700',
    color: Colors.text,
  },
  infoSub: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    marginTop: 4,
  },
  contactCard: {
    backgroundColor: Colors.background,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Colors.error + '44',
  },
  contactName: {
    fontSize: FontSize.lg,
    fontWeight: '700',
    color: Colors.text,
  },
  contactPhone: {
    fontSize: FontSize.md,
    color: Colors.primary,
    marginTop: 2,
  },
  noContact: {
    fontSize: FontSize.sm,
    color: Colors.textMuted,
    textAlign: 'center',
    marginBottom: 12,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surfaceRaised,
    borderRadius: Radius.full,
    paddingVertical: 14,
    marginBottom: 10,
    borderWidth: 2,
    borderColor: Colors.border,
  },
  copyBtnText: {
    fontSize: FontSize.md,
    fontWeight: '600',
    color: Colors.text,
  },
  callBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.error,
    borderRadius: Radius.full,
    paddingVertical: 14,
    marginBottom: 10,
  },
  callBtnText: {
    fontSize: FontSize.md,
    fontWeight: '700',
    color: Colors.background,
  },
  closeBtn: {
    alignItems: 'center',
    paddingVertical: 14,
  },
  closeBtnText: {
    fontSize: FontSize.md,
    color: Colors.textMuted,
  },
});
