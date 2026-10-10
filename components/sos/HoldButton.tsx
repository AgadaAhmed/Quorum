import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { holdSecondsLeft } from '../../lib/sosCore';
import { FontWeight } from '../../lib/theme';

/** SOS red — a deliberate exception to the monochrome palette, like the
 *  notification badge: an emergency control must look like one in every theme. */
export const SOS_RED = '#E11D48';

/**
 * Press and hold to confirm. A fill grows over `holdMs`, the seconds count down,
 * and the phone ticks every second (harder for the last three). Letting go
 * before the end cancels — nothing happens. Used for "hold 10 s to send SOS"
 * and "hold 2 s to end it".
 */
export default function HoldButton({
  holdMs, size = 168, label, sublabel, color = SOS_RED, textColor = '#ffffff', onComplete, disabled, testID,
}: {
  holdMs: number;
  size?: number;
  label: string;
  sublabel?: string;
  color?: string;
  textColor?: string;
  onComplete: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  const progress = useRef(new Animated.Value(0)).current;
  const anim = useRef<Animated.CompositeAnimation | null>(null);
  const ticker = useRef<ReturnType<typeof setInterval> | null>(null);
  const done = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startedAt = useRef(0);
  const [left, setLeft] = useState<number | null>(null); // seconds left while holding

  const clearTimers = () => {
    if (ticker.current) clearInterval(ticker.current);
    if (done.current) clearTimeout(done.current);
    ticker.current = null;
    done.current = null;
  };
  useEffect(() => () => { clearTimers(); anim.current?.stop(); }, []);

  const onPressIn = useCallback(() => {
    if (disabled) return;
    startedAt.current = Date.now();
    setLeft(holdSecondsLeft(0, holdMs));
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    // The fill is only a picture of the hold. Whether it COMPLETES is decided
    // by a plain timer — never by an animation callback, which can finish
    // early (reduced motion, test renderers, dropped frames).
    anim.current = Animated.timing(progress, {
      toValue: 1, duration: holdMs, easing: Easing.linear, useNativeDriver: true,
    });
    anim.current.start();
    done.current = setTimeout(() => {
      clearTimers();
      startedAt.current = 0;
      setLeft(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      progress.setValue(0);
      onComplete();
    }, holdMs);
    let lastShown = holdSecondsLeft(0, holdMs);
    ticker.current = setInterval(() => {
      const s = holdSecondsLeft(Date.now() - startedAt.current, holdMs);
      if (s !== lastShown && s > 0) {
        lastShown = s;
        setLeft(s);
        Haptics.impactAsync(s <= 3 ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }
    }, 100);
  }, [disabled, holdMs, onComplete, progress]);

  const onPressOut = useCallback(() => {
    if (!startedAt.current) return; // not holding (or it already fired)
    startedAt.current = 0;
    clearTimers();
    anim.current?.stop();
    setLeft(null);
    Animated.timing(progress, { toValue: 0, duration: 200, useNativeDriver: true }).start();
  }, [progress]);

  const holding = left !== null;
  return (
    <Pressable
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={`Press and hold for ${Math.round(holdMs / 1000)} seconds`}
      testID={testID}
      style={[styles.wrap, { width: size, height: size, borderRadius: size / 2, borderColor: color, opacity: disabled ? 0.4 : 1 }]}
    >
      {/* The fill grows from the centre as you hold. */}
      <Animated.View
        style={[
          styles.fill,
          { width: size, height: size, borderRadius: size / 2, backgroundColor: color, transform: [{ scale: progress }] },
        ]}
      />
      <View style={[styles.face, { width: size - 20, height: size - 20, borderRadius: (size - 20) / 2, backgroundColor: holding ? 'transparent' : color }]}>
        <Text style={[styles.label, { color: textColor, fontSize: size * 0.15 }]} numberOfLines={1} adjustsFontSizeToFit>
          {holding ? `Hold ${left}` : label}
        </Text>
        {sublabel && !holding ? (
          <Text style={[styles.sublabel, { color: textColor }]} numberOfLines={2}>{sublabel}</Text>
        ) : null}
        {holding ? <Text style={[styles.sublabel, { color: textColor }]}>Let go to cancel</Text> : null}
      </View>
    </Pressable>
  );
}

// Fixed (not theme-designed) on purpose: an SOS control should look the same
// in every theme, so this uses a plain StyleSheet, not useThemedStyles.
const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', borderWidth: 4, overflow: 'hidden' },
  fill: { position: 'absolute', opacity: 0.9 },
  face: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  label: { fontWeight: FontWeight.black, letterSpacing: 1, textTransform: 'uppercase' },
  sublabel: { marginTop: 4, fontSize: 12, fontWeight: FontWeight.semibold, textAlign: 'center', opacity: 0.9 },
});
