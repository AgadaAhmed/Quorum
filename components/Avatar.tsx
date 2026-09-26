import React, { useEffect, useState } from 'react';
import { StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import { Image, ImageStyle } from 'expo-image';
import { resolveAvatarSource, initialsFor, DecorationId } from '../lib/profileCustomization';
import { useCatalog } from '../hooks/useCatalog';
import { resolveDecoration } from '../lib/catalogCore';

type AvatarProps = {
  name?: string;
  uploadUrl?: string;
  gifUrl?: string;
  stillUrl?: string;
  decorationId?: DecorationId | null;
  /** True only on the full profile screens, where animated pfps play. */
  animated?: boolean;
  imageStyle?: StyleProp<ImageStyle>;
  fallbackStyle?: StyleProp<ViewStyle>;
  initialStyle?: StyleProp<TextStyle>;
  testID?: string;
};

export default function Avatar({
  name,
  uploadUrl,
  gifUrl,
  stillUrl,
  decorationId,
  animated = false,
  imageStyle,
  fallbackStyle,
  initialStyle,
  testID,
}: AvatarProps) {
  const src = resolveAvatarSource({ animated, gifUrl, stillUrl, uploadUrl });
  const { decorations } = useCatalog();
  const decoration = resolveDecoration(decorationId, decorations);
  const imageTestID = testID ? `${testID}-image` : 'avatar-image';

  // If a remote avatar fails to load (broken/expired URL), fall back to initials
  // instead of a blank circle. Reset when the source changes.
  const [errored, setErrored] = useState(false);
  const uri = src.kind === 'image' ? src.uri : null;
  useEffect(() => setErrored(false), [uri]);

  return (
    <>
      {src.kind === 'image' && !errored ? (
        <Image
          testID={imageTestID}
          source={{ uri: src.uri }}
          style={imageStyle}
          contentFit="cover"
          cachePolicy="memory-disk"
          recyclingKey={src.uri}
          autoplay={src.animated}
          onError={() => setErrored(true)}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <View style={fallbackStyle}>
          <Text style={initialStyle}>{initialsFor(name)}</Text>
        </View>
      )}
      {decoration ? (
        <Image
          testID="avatar-decoration"
          source={{ uri: animated ? decoration.url : decoration.stillUrl }}
          style={styles.decoration}
          contentFit="contain"
          cachePolicy="memory-disk"
          recyclingKey={decoration.id}
          autoplay={animated}
          pointerEvents="none"
          accessibilityIgnoresInvertColors
        />
      ) : null}
    </>
  );
}

// Decorations frame the photo: 1.3x the avatar box, centred on it.
// The avatar's parent must NOT clip (no overflow:'hidden') or the frame is cut off.
const styles = StyleSheet.create({
  decoration: { position: 'absolute', top: '-15%', left: '-15%', width: '130%', height: '130%' },
});
