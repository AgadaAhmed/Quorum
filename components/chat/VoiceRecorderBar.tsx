import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import {
  RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState,
  type RecordingOptions,
} from 'expo-audio';
import PressableScale from '../motion/PressableScale';
import { Fonts, FontSize, FontWeight, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';
import { VOICE_MAX_MS, VOICE_MIN_MS, formatClock } from '../../lib/voiceCore';

// Mono AAC at 64 kbps: clear speech, ~1 MB for the full 2 minutes.
const VOICE_OPTIONS: RecordingOptions = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000 };

export type RecorderEnd = 'denied' | 'short' | 'cancel' | 'error';

/**
 * Takes the composer's place while a voice note records: a live timer, a bin
 * to throw it away and send. Starts recording as soon as it appears and stops
 * by itself at 2 minutes.
 */
export default function VoiceRecorderBar({ onSend, onEnd }: {
  onSend: (uri: string, durationMs: number) => void;
  onEnd: (why: RecorderEnd) => void;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const recorder = useAudioRecorder(VOICE_OPTIONS);
  const state = useAudioRecorderState(recorder, 200);
  const [live, setLive] = useState(false);
  const done = useRef(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        done.current = true;
        onEnd('denied');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      if (!alive) return;
      recorder.record();
      setLive(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    })().catch(() => {
      done.current = true;
      onEnd('error');
    });
    return () => {
      alive = false;
      if (!done.current) {
        done.current = true;
        try {
          recorder.stop().catch(() => {});
        } catch {
          // already released with the screen
        }
      }
      setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    };
    // Record once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = useCallback(async (send: boolean) => {
    if (done.current) return;
    done.current = true;
    const ms = state.durationMillis;
    try {
      await recorder.stop();
    } catch {
      // nothing recorded
    }
    await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    const uri = recorder.uri;
    if (!send) onEnd('cancel');
    else if (!uri || ms < VOICE_MIN_MS) onEnd('short');
    else onSend(uri, Math.min(ms, VOICE_MAX_MS));
  }, [recorder, state.durationMillis, onEnd, onSend]);

  // The 2-minute limit: send what's there.
  useEffect(() => {
    if (live && state.durationMillis >= VOICE_MAX_MS) finish(true);
  }, [live, state.durationMillis, finish]);

  return (
    <View style={styles.wrap}>
      <PressableScale
        style={styles.binBtn}
        pressedScale={0.92}
        onPress={() => finish(false)}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel="Delete voice note"
      >
        <Ionicons name="trash-outline" size={22} color={Colors.text} />
      </PressableScale>
      <View style={styles.pill} accessibilityLiveRegion="polite">
        <View style={[styles.dot, !live && styles.dotIdle]} />
        <Text style={styles.clock}>{formatClock(state.durationMillis)}</Text>
        <Text style={styles.hint} numberOfLines={1}>
          {live ? `Recording · up to ${formatClock(VOICE_MAX_MS)}` : 'Getting the mic ready…'}
        </Text>
      </View>
      <PressableScale
        style={styles.sendBtn}
        pressedScale={0.9}
        onPress={() => finish(true)}
        disabled={!live}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel="Send voice note"
      >
        <Ionicons name="arrow-up" size={20} color={Colors.background} />
      </PressableScale>
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs + 2,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    backgroundColor: Colors.backgroundAlt,
    paddingHorizontal: Spacing.sm + 2,
    paddingTop: Spacing.sm,
    paddingBottom: Platform.OS === 'ios' ? 28 : Spacing.sm + 2,
  },
  binBtn: {
    width: 44, height: 44, backgroundColor: Colors.surfaceRaised, borderWidth: 2, borderColor: Colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
  pill: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 44,
    backgroundColor: Colors.surfaceRaised, borderWidth: 2, borderColor: Colors.border, paddingHorizontal: Spacing.md,
  },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: Colors.error },
  dotIdle: { backgroundColor: Colors.textMuted },
  clock: { fontFamily: Fonts.bodyBold, fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.text, fontVariant: ['tabular-nums'] },
  hint: { flex: 1, fontSize: FontSize.sm, color: Colors.textSecondary },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
});
