import React from 'react';
import { Image } from 'expo-image';

// The Quorum logo (the double-outline Q, same as the Play Store icon) — launch, sign-in, intro, Home.
const ICON = require('../assets/images/logo.png');

export default function AppLogo({ size = 120, decorative = false }: { size?: number; /** Next to the word "Quorum": hide from screen readers. */ decorative?: boolean }) {
  return (
    <Image
      source={ICON}
      style={{ width: size, height: size }}
      contentFit="cover"
      accessible={!decorative}
      accessibilityRole="image"
      accessibilityLabel="Quorum"
      accessibilityIgnoresInvertColors
    />
  );
}
