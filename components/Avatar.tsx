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
  /** Animated pfps and decorations play everywhere (chats, lists, cards) by
   *  default; pass false for a still where motion would distract. */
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
  animated = true,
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

  const face =
    src.kind === 'image' && !errored ? (
      <Image
        testID={imageTestID}
        source={{ uri: src.uri }}
        style={decoration ? innerOf(imageStyle) : imageStyle}
        contentFit="cover"
        cachePolicy="memory-disk"
        recyclingKey={src.uri}
        autoplay={src.animated}
        onError={() => setErrored(true)}
        accessibilityIgnoresInvertColors
      />
    ) : (
      <View style={decoration ? innerOf(fallbackStyle) : fallbackStyle}>
        <Text style={initialStyle}>{initialsFor(name)}</Text>
      </View>
    );

  // No decoration: render exactly as before (no wrapper), so layouts are untouched.
  if (!decoration) return face;

  // With a decoration, the avatar gets its own box (taking over the call site's
  // size, margins and positioning) so the frame is centred on the photo — not on
  // whatever row the avatar sits in.
  const box = src.kind === 'image' && !errored ? imageStyle : fallbackStyle;
  return (
    <View style={outerOf(box)} testID={testID ? `${testID}-box` : 'avatar-box'}>
      {face}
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
    </View>
  );
}

// Box-level keys move to the wrapper; the face then fills the wrapper.
const OUTER_KEYS = [
  'width', 'height', 'flex', 'alignSelf', 'position', 'top', 'left', 'right', 'bottom', 'zIndex',
  'margin', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight', 'marginHorizontal', 'marginVertical',
] as const;

function outerOf(style: StyleProp<ViewStyle | ImageStyle>): ViewStyle {
  const flat = (StyleSheet.flatten(style) ?? {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of OUTER_KEYS) if (flat[k] !== undefined) out[k] = flat[k];
  return out as ViewStyle;
}

function innerOf<T extends ViewStyle | ImageStyle>(style: StyleProp<T>): T {
  const flat = { ...((StyleSheet.flatten(style) ?? {}) as Record<string, unknown>) };
  for (const k of OUTER_KEYS) delete flat[k];
  return { ...flat, width: '100%', height: '100%' } as unknown as T;
}

// Decorations frame the photo: 1.3x the avatar box, centred on it.
// The avatar's parent must NOT clip (no overflow:'hidden') or the frame is cut off.
const styles = StyleSheet.create({
  decoration: { position: 'absolute', top: '-15%', left: '-15%', width: '130%', height: '130%' },
});
