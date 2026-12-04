import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { FontSize, FontWeight, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';
import { formatClock, nextRate, rateLabel } from '../../lib/voiceCore';

/**
 * One player for the whole chat: tapping a voice note plays it (and stops any
 * other), like WhatsApp. The chat screen owns it via useVoicePlayer() and
 * hands it down through VoicePlayerContext.
 */
type VoicePlayer = {
  activeId: string | null;
  playing: boolean;
  positionMs: number;
  durationMs: number;
  rate: number;
  toggle: (id: string, url: string) => void;
  cycleRate: () => void;
};

export const VoicePlayerContext = createContext<VoicePlayer | null>(null);

export function useVoicePlayer(): VoicePlayer {
  const player = useAudioPlayer(null, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [rate, setRate] = useState(1);

  // Finished: back to the start, nothing active.
  useEffect(() => {
    if (status.didJustFinish) {
      setActiveId(null);
      player.seekTo(0).catch(() => {});
    }
  }, [status.didJustFinish, player]);

  const toggle = useCallback((id: string, url: string) => {
    if (id === activeId) {
      if (status.playing) player.pause();
      else player.play();
      return;
    }
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
    player.replace({ uri: url });
    player.setPlaybackRate(rate);
    setActiveId(id);
    player.play();
  }, [activeId, status.playing, player, rate]);

  const cycleRate = useCallback(() => {
    const r = nextRate(rate);
    setRate(r);
    player.setPlaybackRate(r);
  }, [rate, player]);

  return useMemo(() => ({
    activeId,
    playing: !!activeId && status.playing,
    positionMs: (status.currentTime || 0) * 1000,
    durationMs: (status.duration || 0) * 1000,
    rate,
    toggle,
    cycleRate,
  }), [activeId, status.playing, status.currentTime, status.duration, rate, toggle, cycleRate]);
}

/** A voice note bubble: play/pause, progress, length (or time left), speed. */
export default function VoiceMessage({ id, url, durationMs, isOwn }: {
  id: string;
  url: string;
  durationMs?: number;
  isOwn: boolean;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const voice = useContext(VoicePlayerContext);
  const active = voice?.activeId === id;
  const total = (active && voice.durationMs) || durationMs || 0;
  const pos = active ? voice.positionMs : 0;
  const progress = total > 0 ? Math.min(1, pos / total) : 0;
  const ink = isOwn ? Colors.background : Colors.text;
  const playing = active && !!voice?.playing;

  return (
    <View style={styles.row}>
      <TouchableOpacity
        style={[styles.play, { borderColor: ink }]}
        onPress={() => voice?.toggle(id, url)}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={playing ? 'Pause voice note' : `Play voice note, ${formatClock(total)}`}
      >
        <Ionicons name={playing ? 'pause' : 'play'} size={18} color={ink} />
      </TouchableOpacity>
      <View style={styles.middle}>
        <View style={[styles.track, { backgroundColor: isOwn ? 'rgba(255,255,255,0.35)' : Colors.border }]}>
          <View style={[styles.fill, { width: `${progress * 100}%`, backgroundColor: ink }]} />
        </View>
        <View style={styles.meta}>
          <Text style={[styles.time, { color: ink }]}>{formatClock(active && pos > 0 ? total - pos : total)}</Text>
          {active ? (
            <TouchableOpacity onPress={voice?.cycleRate} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Speed ${rateLabel(voice!.rate)}. Change`}>
              <Text style={[styles.rate, { color: ink, borderColor: ink }]}>{rateLabel(voice!.rate)}</Text>
            </TouchableOpacity>
          ) : (
            <Ionicons name="mic" size={12} color={ink} />
          )}
        </View>
      </View>
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, width: 220, paddingVertical: 2 },
  play: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  middle: { flex: 1, gap: 6 },
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 4 },
  meta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  time: { fontSize: FontSize.xs, fontWeight: FontWeight.semibold, fontVariant: ['tabular-nums'] },
  rate: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, borderWidth: 1, paddingHorizontal: 5, paddingVertical: 1 },
});
