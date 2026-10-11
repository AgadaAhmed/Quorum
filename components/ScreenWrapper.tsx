import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Image, StyleSheet, View, ViewStyle } from 'react-native';
import { Edge, SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { type ThemePalette } from '../lib/theme';
import { PATTERNS } from '../lib/themeDesign';
import { useThemeDesign, useThemedStyles } from '../lib/ThemeContext';

const DEFAULT_EDGES: readonly Edge[] = ['top', 'left', 'right'];

interface Props {
  children: React.ReactNode;
  style?: ViewStyle | ViewStyle[];
  edges?: readonly Edge[];
}

function ScreenWrapper({ children, style, edges = DEFAULT_EDGES }: Props) {
  const styles = useThemedStyles(makeStyles);
  const design = useThemeDesign();
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.timing(opacity, {
      toValue: 1,
      duration: 220,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [opacity]);

  const fillStyle = useMemo(() => [styles.fill, { opacity }], [opacity]);

  return (
    <SafeAreaView style={[styles.safe, style]} edges={edges}>
      {/* Design themes paint a backdrop behind every screen: an optional
          gradient wash, then a tiled pattern (lib/themeDesign.ts). */}
      {design.backdrop || design.pattern || design.marginLine ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none" testID="theme-backdrop">
          {design.backdrop ? (
            <LinearGradient
              colors={design.backdrop}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          ) : null}
          {design.pattern ? (
            <Image
              source={PATTERNS[design.pattern.key]}
              resizeMode="repeat"
              // Explicit 100% size: a bundled image otherwise keeps its own
              // pixel size (one 48px tile) even with absoluteFill's edges.
              style={[styles.pattern, { opacity: design.pattern.opacity }]}
            />
          ) : null}
          {design.marginLine ? (
            <View style={[styles.marginLine, { backgroundColor: design.marginLine }]} />
          ) : null}
        </View>
      ) : null}
      <Animated.View style={fillStyle}>{children}</Animated.View>
    </SafeAreaView>
  );
}

export default React.memo(ScreenWrapper);

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  fill: { flex: 1 },
  marginLine: { position: 'absolute', top: 0, bottom: 0, left: 14, width: 2 },
  pattern: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
});
