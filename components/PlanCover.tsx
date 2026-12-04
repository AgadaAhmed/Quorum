import React, { useEffect, useState } from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import { Image, ImageStyle } from 'expo-image';
import PlanBanner from './PlanBanner';

type Props = {
  category?: string;
  seed: string;
  /** Google place photo resource name, when the plan was made from a venue. */
  photoRef?: string | null;
  /** Custom cover set by the creator (takes precedence over the venue photo). */
  coverGifUrl?: string | null;
  coverStillUrl?: string | null;
  coverImageUrl?: string | null;
  variant?: 'hero' | 'card' | 'thumb';
  style?: StyleProp<ViewStyle>;
};

/**
 * A plan's title-card image. Precedence:
 *   1. a custom cover the creator picked — an animated GIF or an uploaded photo,
 *   2. the venue photo (place.photoRef) when the plan was made from a place,
 *   3. the generated monochrome PlanBanner.
 * The venue photo is resolved live (short-lived URL) per Google's terms.
 */
export default function PlanCover({
  category,
  seed,
  photoRef,
  coverGifUrl,
  coverStillUrl,
  coverImageUrl,
  variant = 'card',
  style,
}: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const hasCustom = !!(coverGifUrl || coverImageUrl || coverStillUrl);
  // GIF covers animate wherever they're big enough to see — the hero and the
  // Home/Discover list cards (they read as a static PNG otherwise). Only tiny
  // thumbnails stay on the still frame.
  const animated = variant !== 'thumb';

  useEffect(() => {
    let cancelled = false;
    setUrl(null);
    // Skip the venue-photo fetch entirely when a custom cover is set.
    if (!hasCustom && photoRef) {
      // Lazy require keeps lib/places (and its firebase/functions ESM import)
      // out of the static graph, so component tests need not mock firebase.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { placePhotoUrl } = require('../lib/places');
      placePhotoUrl(photoRef, variant === 'hero' ? 1000 : 600).then((u: string | null) => {
        if (!cancelled) setUrl(u);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [photoRef, variant, hasCustom]);

  if (hasCustom) {
    const uri =
      animated && coverGifUrl
        ? coverGifUrl
        : coverStillUrl || coverImageUrl || coverGifUrl || undefined;
    if (uri) {
      return (
        <Image
          source={{ uri }}
          style={style as StyleProp<ImageStyle>}
          contentFit="cover"
          cachePolicy="memory-disk"
          recyclingKey={uri}
          transition={150}
          autoplay={animated && !!coverGifUrl}
          accessibilityIgnoresInvertColors
        />
      );
    }
  }

  if (photoRef && url) {
    return (
      <Image
        source={{ uri: url }}
        style={style as StyleProp<ImageStyle>}
        contentFit="cover"
        cachePolicy="memory-disk"
        recyclingKey={url}
        transition={150}
        accessibilityIgnoresInvertColors
      />
    );
  }
  // No custom cover or venue photo (or still loading) → the generated banner.
  return <PlanBanner category={category} seed={seed} variant={variant} style={style} />;
}
