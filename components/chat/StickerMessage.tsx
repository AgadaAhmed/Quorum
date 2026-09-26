import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { FontSize, Radius, type ThemePalette } from '../../lib/theme';
import { useThemedStyles } from '../../lib/ThemeContext';

/** A sticker as stored on a message/comment. URLs are copied onto the message
 *  so history survives later catalog edits. */
export type StickerRef = { id: string; url: string; stillUrl: string };

export default function StickerMessage({ sticker, size = 140 }: { sticker: StickerRef; size?: number }) {
  const styles = useThemedStyles(makeStyles);
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <View style={[styles.missing, { width: size * 0.7, height: size * 0.4 }]}>
        <Text style={styles.missingText}>Sticker unavailable</Text>
      </View>
    );
  }
  return (
    <Image
      source={{ uri: sticker.url }}
      style={{ width: size, height: size }}
      contentFit="contain"
      cachePolicy="memory-disk"
      recyclingKey={sticker.id}
      autoplay
      onError={() => setFailed(true)}
      accessibilityLabel="Sticker"
      accessibilityIgnoresInvertColors
    />
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  missing: {
    borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
  missingText: { fontSize: FontSize.xs, color: Colors.textMuted },
});
