import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  FadeInDown,
  FadeOutDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import PressableScale from '../motion/PressableScale';
import OrbitLoader from '../motion/OrbitLoader';
import { Fonts, FontSize, FontWeight, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

/**
 * The chat message bar. One roomy pill for typing, a single "+" that opens an
 * attachment tray (sticker, photo, GIF, place, location) instead of four buttons
 * squeezing the input, and a send button that appears inside the pill once
 * there's something to send.
 */

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const TRAY_IN = FadeInDown.duration(220).easing(EASE_OUT.factory());
const TRAY_OUT = FadeOutDown.duration(180).easing(EASE_OUT.factory());

type Props = {
  value: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  canSend: boolean;
  uploading?: boolean;
  placeholder?: string;
  onPhoto: () => void;
  onGif: () => void;
  onSticker: () => void;
  onPlace: () => void;
  onLocation: () => void;
  /** Shows a mic (record a voice note) while there's nothing typed. */
  onVoice?: () => void;
};

export default function Composer({
  value, onChangeText, onSend, canSend, uploading, placeholder = 'Message',
  onPhoto, onGif, onSticker, onPlace, onLocation, onVoice,
}: Props) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const reduced = useReducedMotion();
  const [trayOpen, setTrayOpen] = useState(false);

  const plus = useSharedValue(0);
  const send = useSharedValue(canSend ? 1 : 0);

  useEffect(() => {
    plus.set(withTiming(trayOpen ? 1 : 0, { duration: 200, easing: EASE_OUT }));
  }, [trayOpen, plus]);
  useEffect(() => {
    send.set(reduced ? (canSend ? 1 : 0) : withTiming(canSend ? 1 : 0, { duration: 160, easing: EASE_OUT }));
  }, [canSend, reduced, send]);

  const plusStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${plus.get() * 45}deg` }] }));
  const sendStyle = useAnimatedStyle(() => ({
    opacity: send.get(),
    transform: [{ scale: 0.6 + 0.4 * send.get() }],
  }));

  const pick = useCallback((fn: () => void) => {
    setTrayOpen(false);
    fn();
  }, []);

  return (
    <View style={styles.wrap}>
      {trayOpen && (
        <Animated.View entering={TRAY_IN} exiting={TRAY_OUT} style={styles.tray}>
          <TrayItem icon="happy-outline" label="Sticker" onPress={() => pick(onSticker)} styles={styles} color={Colors.text} />
          <TrayItem icon="image-outline" label="Photo" onPress={() => pick(onPhoto)} styles={styles} color={Colors.text} />
          <TrayItem label="GIF" onPress={() => pick(onGif)} styles={styles} color={Colors.text} />
          <TrayItem icon="map-outline" label="Place" onPress={() => pick(onPlace)} styles={styles} color={Colors.text} />
          <TrayItem icon="navigate-outline" label="Location" onPress={() => pick(onLocation)} styles={styles} color={Colors.text} />
        </Animated.View>
      )}

      <View style={styles.bar}>
        <PressableScale
          style={[styles.plusBtn, trayOpen && styles.plusBtnOpen]}
          pressedScale={0.92}
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            setTrayOpen((o) => !o);
          }}
          hitSlop={6}
          disabled={uploading}
          accessibilityRole="button"
          accessibilityLabel={trayOpen ? 'Close attachments' : 'Add a sticker, photo, GIF, place or location'}
          accessibilityState={{ expanded: trayOpen, disabled: !!uploading }}
        >
          {uploading ? (
            <OrbitLoader size="small" color={Colors.textMuted} />
          ) : (
            <Animated.View style={plusStyle}>
              <Ionicons name="add" size={26} color={trayOpen ? Colors.background : Colors.text} />
            </Animated.View>
          )}
        </PressableScale>

        <View style={styles.pill}>
          <TextInput
            style={styles.input}
            value={value}
            onChangeText={onChangeText}
            onFocus={() => setTrayOpen(false)}
            placeholder={placeholder}
            placeholderTextColor={Colors.textMuted}
            multiline
            textAlignVertical="center"
            accessibilityLabel="Message"
          />
          {onVoice && !canSend ? (
            <View style={styles.sendSlot}>
              <PressableScale
                style={styles.micBtn}
                pressedScale={0.9}
                onPress={() => {
                  setTrayOpen(false);
                  onVoice();
                }}
                disabled={uploading}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Record a voice note"
              >
                <Ionicons name="mic-outline" size={21} color={Colors.text} />
              </PressableScale>
            </View>
          ) : (
          <Animated.View style={[styles.sendSlot, sendStyle]} pointerEvents={canSend ? 'auto' : 'none'}>
            <PressableScale
              style={styles.sendBtn}
              pressedScale={0.9}
              onPress={onSend}
              disabled={!canSend}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Send message"
              accessibilityState={{ disabled: !canSend }}
            >
              <Ionicons name="arrow-up" size={20} color={Colors.background} />
            </PressableScale>
          </Animated.View>
          )}
        </View>
      </View>
    </View>
  );
}

function TrayItem({
  icon, label, onPress, styles, color,
}: {
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  styles: ReturnType<typeof makeStyles>;
  color: string;
}) {
  return (
    <Pressable style={styles.trayItem} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <View style={styles.trayIcon}>
        {icon ? <Ionicons name={icon} size={22} color={color} /> : <Text style={styles.gifGlyph}>GIF</Text>}
      </View>
      <Text style={styles.trayLabel}>{label}</Text>
    </Pressable>
  );
}

const SEND = 36;

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  wrap: {
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    backgroundColor: Colors.backgroundAlt,
    paddingHorizontal: Spacing.sm + 2,
    paddingTop: Spacing.sm,
    paddingBottom: Platform.OS === 'ios' ? 28 : Spacing.sm + 2,
  },
  tray: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingBottom: Spacing.sm,
    marginBottom: Spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  trayItem: { alignItems: 'center', gap: 6, minWidth: 64, paddingVertical: 4 },
  trayIcon: {
    width: 52,
    height: 52,
    borderRadius: 0,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 2,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gifGlyph: {
    fontFamily: Fonts.bodyBold,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.heavy,
    color: Colors.text,
    letterSpacing: 0.5,
  },
  trayLabel: { fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: FontWeight.semibold },
  bar: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.xs + 2 },
  plusBtn: {
    width: 44,
    height: 44,
    borderRadius: 0,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 2,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusBtnOpen: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  pill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    minHeight: 44,
    borderRadius: 0,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 2,
    borderColor: Colors.border,
    paddingLeft: Spacing.md,
    paddingRight: 4,
  },
  input: {
    flex: 1,
    maxHeight: 132,
    paddingTop: Platform.OS === 'ios' ? 12 : 9,
    paddingBottom: Platform.OS === 'ios' ? 12 : 9,
    paddingRight: Spacing.xs,
    color: Colors.text,
    fontFamily: Fonts.body,
    fontSize: FontSize.md,
    lineHeight: 21,
  },
  sendSlot: { paddingBottom: 3 },
  micBtn: {
    width: SEND,
    height: SEND,
    borderRadius: SEND / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtn: {
    width: SEND,
    height: SEND,
    borderRadius: SEND / 2,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
