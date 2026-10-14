import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import OrbitLoader from '../motion/OrbitLoader';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

/**
 * For someone who isn't in a full plan: their place in the queue (with a way
 * out), or a way in. Spots are handed out automatically, first come first
 * served, when someone drops out.
 */
export default function WaitlistCard({
  position,
  onJoin,
  onLeave,
  busy,
}: {
  /** 1-based place in the queue; null when not on it. */
  position: number | null;
  onJoin: () => void;
  onLeave: () => void;
  busy: boolean;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const waiting = position != null;
  return (
    <View>
      <View style={styles.header}>
        <Ionicons name={waiting ? 'hourglass-outline' : 'people-outline'} size={18} color={Colors.text} />
        <Text style={styles.title}>{waiting ? `You're #${position} on the waitlist` : 'This plan is full'}</Text>
      </View>
      <Text style={styles.body}>
        {waiting
          ? 'When a spot opens you move in automatically, and we\'ll let you know.'
          : 'Join the waitlist. When someone drops out, the first person waiting moves in automatically.'}
      </Text>
      <TouchableOpacity
        style={[styles.btn, waiting ? styles.btnQuiet : styles.btnMain, busy && styles.dim]}
        onPress={waiting ? onLeave : onJoin}
        disabled={busy}
        accessibilityRole="button"
      >
        {busy ? (
          <OrbitLoader size="small" color={waiting ? Colors.text : Colors.background} />
        ) : (
          <Text style={[styles.btnText, waiting ? styles.btnTextQuiet : styles.btnTextMain]}>
            {waiting ? 'Leave waitlist' : 'Join waitlist'}
          </Text>
        )}
      </TouchableOpacity>
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: Spacing.xs },
  title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.text, flexShrink: 1 },
  body: { fontSize: FontSize.sm, color: Colors.textSecondary, lineHeight: 19, marginBottom: Spacing.md },
  btn: { minHeight: 48, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  btnMain: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  btnQuiet: { backgroundColor: Colors.surfaceRaised, borderColor: Colors.borderStrong },
  btnText: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
  btnTextMain: { color: Colors.background },
  btnTextQuiet: { color: Colors.text },
  dim: { opacity: 0.6 },
});
