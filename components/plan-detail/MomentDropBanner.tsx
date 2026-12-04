import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import { useToast } from '../Toast';
import { addAlbumPhotos } from '../../lib/album';
import { countdown, dropPhase } from '../../lib/dropCore';
import { planStartMs } from '../../lib/mapCore';
import { FontSize, FontWeight, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

/**
 * "Moment drop · 1:43 left · Snap it": the camera, and the photo goes in the
 * album as part of the drop. For half an hour after, you can still add yours (late).
 */
export default function MomentDropBanner({ plan, uid, onSnapped }: { plan: any; uid: string; onSnapped?: () => void }) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const sentMs = planStartMs(plan?.dropSentAt);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const phase = dropPhase(sentMs, now);
  useEffect(() => {
    if (!phase) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [phase?.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!phase || !plan?.dropId || !(plan.participants || []).includes(uid)) return null;

  const snap = async () => {
    if (busy) return;
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      showToast('Allow the camera for Quorum to snap the moment', 'error');
      return;
    }
    const shot = await ImagePicker.launchCameraAsync({ quality: 0.7 });
    if (shot.canceled || !shot.assets?.[0]) return;
    setBusy(true);
    try {
      const { added } = await addAlbumPhotos(plan.id, uid, [shot.assets[0].uri], undefined, { drop: plan.dropId });
      if (added) {
        setDone(true);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        showToast('Your moment’s in the album');
        onSnapped?.();
      } else {
        showToast('Couldn’t add it. Try again.', 'error');
      }
    } finally {
      setBusy(false);
    }
  };

  const live = phase.phase === 'live';
  return (
    <View style={styles.box} accessibilityLiveRegion="polite">
      <View style={styles.text}>
        <Text style={styles.kicker}>MOMENT DROP</Text>
        <Text style={styles.big}>
          {live ? `${countdown(phase.secondsLeft)} left` : `${phase.minutesAgo} min ago`}
        </Text>
        <Text style={styles.sub}>
          {done ? 'Yours is in. See everyone’s in Moments.' : live ? 'Everyone’s snapping right now.' : 'You can still add yours. It’ll say late.'}
        </Text>
      </View>
      {!done ? (
        <TouchableOpacity style={[styles.btn, busy && styles.dim]} onPress={snap} disabled={busy} accessibilityRole="button"
          accessibilityLabel={live ? 'Snap the moment' : 'Add your moment, late'}>
          <Ionicons name="camera" size={18} color={Colors.text} />
          <Text style={styles.btnText}>{busy ? '…' : live ? 'Snap it' : 'Add yours'}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  box: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md, marginBottom: Spacing.md,
    backgroundColor: Colors.text,
  },
  text: { flex: 1 },
  kicker: { color: Colors.background, opacity: 0.7, fontSize: FontSize.xs, fontWeight: FontWeight.heavy, letterSpacing: 2 },
  big: { color: Colors.background, fontSize: FontSize.xxl, fontWeight: FontWeight.black, fontVariant: ['tabular-nums'] },
  sub: { color: Colors.background, opacity: 0.8, fontSize: FontSize.xs },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: Colors.background },
  btnText: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.heavy },
  dim: { opacity: 0.5 },
});
