import React from 'react';
import { Image } from 'expo-image';

// The app icon (the Play Store logo) — the Q people see at launch, sign-in and the intro.
const ICON = require('../assets/images/icon.png');

export default function AppLogo({ size = 120 }: { size?: number }) {
  return (
    <Image
      source={ICON}
      style={{ width: size, height: size }}
      contentFit="cover"
      accessibilityRole="image"
      accessibilityLabel="Quorum"
      accessibilityIgnoresInvertColors
    />
  );
}
