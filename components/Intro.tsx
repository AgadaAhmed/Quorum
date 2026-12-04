import React from 'react';
import { Modal, Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { Easing, FadeIn, FadeInDown } from 'react-native-reanimated';
import AnimatedButton from './AnimatedButton';
import AppLogo from './AppLogo';
import { FontSize, FontWeight, Spacing, type ThemePalette } from '../lib/theme';
import { useThemedStyles } from '../lib/ThemeContext';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1).factory();

/** First-run introduction: one screen, then straight into the app. */
export default function Intro({ visible, onDone }: { visible: boolean; onDone: () => void }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onDone} statusBarTranslucent>
      <SafeAreaView style={styles.root}>
        <View style={styles.body}>
          <Animated.View entering={FadeIn.duration(320)} style={styles.logo}>
            <AppLogo size={128} />
          </Animated.View>
          <Animated.View entering={FadeInDown.duration(320).delay(120).easing(EASE_OUT)} style={styles.copy}>
            <Text style={styles.title} accessibilityRole="header">Plans that actually happen</Text>
            <Text style={styles.text}>
              Quorum turns &quot;we should do something&quot; into a confirmed plan. Propose it, invite your
              people, and once enough of them say they&apos;re in, it&apos;s on.
            </Text>
          </Animated.View>
        </View>
        <View style={styles.bottom}>
          <AnimatedButton label="Get started" onPress={onDone} />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.lg },
  logo: { marginBottom: Spacing.xl },
  copy: { alignItems: 'center' },
  title: {
    fontSize: FontSize.xxl,
    fontWeight: FontWeight.black,
    color: Colors.text,
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  text: {
    fontSize: FontSize.md,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    marginTop: Spacing.sm,
    maxWidth: 340,
  },
  bottom: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.lg,
    paddingTop: Platform.OS === 'android' ? Spacing.sm : 0,
  },
});
