import React from 'react';
import { StyleProp, StyleSheet, ViewStyle } from 'react-native';
import { Image, ImageStyle } from 'expo-image';

type Props = {
  gifUrl?: string;
  stillUrl?: string;
  /** True only on the full profile screens, where the banner animates. */
  animated?: boolean;
  height?: number;
  /** Fill the parent (absolute) instead of using a fixed height. Used as the
   *  hero background, where a fixed height would leave the banner as a strip. */
  fill?: boolean;
  /** Edge-to-edge strip inside horizontally-padded content: set no explicit
   *  width and let the parent stretch it, so the caller's negative horizontal
   *  margins span the full safe viewport. Avoids the Dimensions.width hack,
   *  which overflows (and clips on the right) on devices with side insets. */
  fullBleed?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

const DEFAULT_HEIGHT = 150;

export default function ProfileBanner({ gifUrl, stillUrl, animated = false, height = DEFAULT_HEIGHT, fill = false, fullBleed = false, style, testID }: Props) {
  const uri = animated ? gifUrl ?? stillUrl : stillUrl ?? gifUrl;
  if (!uri) return null;
  const baseStyle = fill
    ? StyleSheet.absoluteFill
    : fullBleed
    ? { height, alignSelf: 'stretch' as const }
    : { width: '100%' as const, height };
  return (
    <Image
      testID={testID ?? 'profile-banner'}
      source={{ uri }}
      style={[baseStyle, style as StyleProp<ImageStyle>]}
      contentFit="cover"
      cachePolicy="memory-disk"
      recyclingKey={uri}
      autoplay={animated && !!gifUrl}
      accessibilityIgnoresInvertColors
    />
  );
}
