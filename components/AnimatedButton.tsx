import React, { useCallback, useMemo, useRef } from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
  TextStyle,
} from 'react-native';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../lib/theme';
import { useTheme, useThemeDesign, useThemedStyles } from '../lib/ThemeContext';
import OrbitLoader from './motion/OrbitLoader';

type Variant = 'primary' | 'secondary' | 'gold' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

interface Props {
  label: string;
  onPress: () => void;
  variant?: Variant;
  size?: Size;
  style?: ViewStyle | ViewStyle[];
  textStyle?: TextStyle | TextStyle[];
  disabled?: boolean;
  loading?: boolean;
  icon?: React.ReactNode;
  accessibilityLabel?: string;
}

interface SizeSpec {
  paddingVertical: number;
  paddingHorizontal: number;
  fontSize: number;
}

interface VariantSpec {
  backgroundColor: string;
  color: string;
  borderColor: string;
}

const SIZE_SPECS: Record<Size, SizeSpec> = {
  sm: { paddingVertical: 10, paddingHorizontal: Spacing.gutter, fontSize: FontSize.sm },
  md: { paddingVertical: 14, paddingHorizontal: Spacing.lg, fontSize: FontSize.md },
  lg: { paddingVertical: 18, paddingHorizontal: 28, fontSize: FontSize.lg },
};

function buildVariantSpecs(Colors: ThemePalette, outline: boolean): Record<Variant, VariantSpec> {
  return {
    // Website buttons: square, solid or outlined.
    primary: { backgroundColor: Colors.primary, color: Colors.background, borderColor: Colors.primary },
    gold: { backgroundColor: Colors.gold, color: Colors.background, borderColor: Colors.gold },
    // The website's secondary button is an outline; design themes keep a panel.
    secondary: { backgroundColor: outline ? 'transparent' : Colors.surfaceRaised, color: Colors.text, borderColor: Colors.borderStrong },
    ghost: { backgroundColor: 'transparent', color: Colors.primary, borderColor: Colors.primary },
    danger: { backgroundColor: Colors.tertiaryDim, color: Colors.tertiary, borderColor: Colors.tertiary },
  };
}

function AnimatedButton({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  style,
  textStyle,
  disabled,
  loading,
  icon,
  accessibilityLabel,
}: Props) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const scale = useRef(new Animated.Value(1)).current;

  const handlePressIn = useCallback(() => {
    Animated.spring(scale, { toValue: 0.96, useNativeDriver: true, speed: 80, bounciness: 3 }).start();
  }, [scale]);

  const handlePressOut = useCallback(() => {
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 55, bounciness: 12 }).start();
  }, [scale]);

  const isDisabled = Boolean(disabled || loading);

  const sizeSpec = SIZE_SPECS[size];
  // The website look (mono labels): small bold mono-caps labels and outlined
  // secondary buttons, like the site's. Other designs keep their own.
  const design = useThemeDesign();
  const monoLabels = Boolean(design.fonts?.label);
  const variantSpecs = useMemo(() => buildVariantSpecs(Colors, Boolean(design.outlineFills)), [Colors, design]);
  const variantSpec = variantSpecs[variant];

  const containerStyle = useMemo(
    () => ({
      transform: [{ scale }],
      backgroundColor: variantSpec.backgroundColor,
      borderColor: variantSpec.borderColor,
      paddingVertical: sizeSpec.paddingVertical,
      paddingHorizontal: sizeSpec.paddingHorizontal,
    }),
    [scale, variantSpec, sizeSpec],
  );

  const labelStyle = useMemo(
    () => monoLabels
      ? [styles.label, styles.labelMono, { color: variantSpec.color }, textStyle]
      : [styles.label, { fontSize: sizeSpec.fontSize, color: variantSpec.color }, textStyle],
    [monoLabels, styles, sizeSpec.fontSize, variantSpec.color, textStyle],
  );

  return (
    <TouchableOpacity
      activeOpacity={1}
      onPress={isDisabled ? undefined : onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: Boolean(loading) }}
    >
      <Animated.View style={[styles.button, containerStyle, isDisabled && styles.disabled, style]}>
        <View style={styles.inner}>
          {loading ? (
            <OrbitLoader size="small" color={variantSpec.color} style={styles.leading} />
          ) : icon ? (
            <View style={styles.leading}>{icon}</View>
          ) : null}
          <Text style={labelStyle} numberOfLines={1}>
            {label}
          </Text>
        </View>
      </Animated.View>
    </TouchableOpacity>
  );
}

export default React.memo(AnimatedButton);

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  // Border width lives here (not in the inline variant style) so a theme's
  // design can scale it like every other block.
  button: {
    borderRadius: Radius.md,
    borderWidth: 2,
    overflow: 'hidden',
    alignSelf: 'stretch',
    minHeight: 44,
    justifyContent: 'center',
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  leading: {
    marginRight: 6,
  },
  label: {
    letterSpacing: 0.4,
    fontWeight: FontWeight.semibold,
  },
  labelMono: {
    fontSize: 13,
    fontWeight: FontWeight.bold,
    textTransform: 'uppercase',
    letterSpacing: 1.6,
  },
  disabled: { opacity: 0.38 },
});
