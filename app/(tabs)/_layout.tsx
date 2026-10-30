import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Tabs, useRouter, usePathname, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, onSnapshot, Unsubscribe } from 'firebase/firestore';
import { auth, db } from '../../lib/firebase';
import { Spacing, blockShadow, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

// Profile is intentionally NOT a bottom tab — it's reached via the pfp avatar
// in the top-right of the main screens (ProfileAvatarButton). Keeping 4 tabs
// (2 left + 2 right) is what lets the center "+" sit dead-center.
const TABS = [
  { name: 'index',    label: 'Home',     icon: 'home-outline' as const,          iconActive: 'home' as const },
  { name: 'discover', label: 'Discover', icon: 'compass-outline' as const,       iconActive: 'compass' as const },
  { name: 'map',      label: 'Map',      icon: 'map-outline' as const,           iconActive: 'map' as const },
  // Social holds Chat / Friends / Activity (activity is no longer its own
  // tab, but its route stays registered below so deep links still work).
  { name: 'connect',  label: 'Social',   icon: 'people-outline' as const,        iconActive: 'people' as const },
];

function CustomTabBar() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const [badge, setBadge] = useState(0);
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);

  // Track auth state rather than reading auth.currentUser once: on a cold
  // start the session restores asynchronously, and a one-shot read would
  // leave the friend-request badge permanently unsubscribed.
  useEffect(() => {
    let unsubBadge: Unsubscribe | null = null;
    const unsubAuth = onAuthStateChanged(auth, (u) => {
      unsubBadge?.();
      unsubBadge = null;
      if (!u) {
        setBadge(0);
        return;
      }
      unsubBadge = onSnapshot(doc(db, 'users', u.uid), (snap) => {
        const d = snap.data();
        setBadge(d?.friendRequests?.length || 0);
      });
    });
    return () => {
      unsubAuth();
      unsubBadge?.();
    };
  }, []);

  const activeRoute = (name: string) => {
    if (name === 'index') return pathname === '/' || pathname === '/index';
    return pathname.startsWith(`/${name}`);
  };

  return (
    <View style={[styles.barWrap, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {/* Thin top border with glow */}
      <View style={styles.topBorder} />
      <View style={styles.bar}>
        {/* Left two tabs */}
        {TABS.slice(0, 2).map((tab) => (
          <TabBtn
            key={tab.name}
            tab={tab}
            isActive={activeRoute(tab.name)}
            badge={0}
            onPress={() => router.push((tab.name === 'index' ? '/' : `/${tab.name}`) as Href)}
          />
        ))}

        {/* Center create button */}
        <TouchableOpacity
          style={styles.createBtnWrap}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            router.push('/create-plan');
          }}
          activeOpacity={0.85}
          accessibilityLabel="Create new plan"
          accessibilityRole="button"
        >
          <View style={styles.createBtn}>
            <Ionicons name="add" size={26} color={Colors.background} />
          </View>
        </TouchableOpacity>

        {/* Right two tabs */}
        {TABS.slice(2).map((tab) => (
          <TabBtn
            key={tab.name}
            tab={tab}
            isActive={activeRoute(tab.name)}
            badge={tab.name === 'connect' ? badge : 0}
            onPress={() => router.push(`/${tab.name}` as Href)}
          />
        ))}
      </View>
    </View>
  );
}

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

function TabBtn({
  tab,
  isActive,
  badge,
  onPress,
}: {
  tab: (typeof TABS)[0];
  isActive: boolean;
  badge: number;
  onPress: () => void;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const scale = useRef(new Animated.Value(1)).current;
  const indicatorOpacity = useRef(new Animated.Value(isActive ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(indicatorOpacity, {
      toValue: isActive ? 1 : 0,
      duration: 200,
      useNativeDriver: true,
    }).start();
  }, [isActive, indicatorOpacity]);

  const press = () => {
    // Tabs are tapped constantly — keep the press crisp and small (no bounce),
    // or it starts to feel slow and toy-like.
    Animated.sequence([
      Animated.timing(scale, { toValue: 0.92, duration: 90, easing: EASE_OUT, useNativeDriver: true }),
      Animated.timing(scale, { toValue: 1, duration: 140, easing: EASE_OUT, useNativeDriver: true }),
    ]).start();
    Haptics.selectionAsync();
    onPress();
  };

  return (
    <TouchableOpacity style={styles.tab} onPress={press} activeOpacity={1}>
      <Animated.View style={[styles.iconWrap, { transform: [{ scale }] }]}>
        {/* Active pill background */}
        <Animated.View style={[styles.activePill, { opacity: indicatorOpacity }]} />
        <Ionicons
          name={isActive ? tab.iconActive : tab.icon}
          size={22}
          color={isActive ? Colors.primary : Colors.textMuted}
        />
        {badge > 0 && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge > 9 ? '9+' : badge}</Text>
          </View>
        )}
      </Animated.View>
      <Text style={[styles.tabLabel, isActive && styles.tabLabelActive]}>
        {tab.label}
      </Text>
    </TouchableOpacity>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={() => <CustomTabBar />}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="discover" />
      <Tabs.Screen name="map" />
      <Tabs.Screen name="connect" />
      <Tabs.Screen name="activity" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  barWrap: {
    backgroundColor: Colors.background,
    borderTopWidth: 2,
    borderTopColor: Colors.border,
  },
  topBorder: { height: 0 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.sm,
    paddingTop: 6,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
    paddingVertical: 2,
  },
  iconWrap: {
    width: 46,
    height: 32,
    borderRadius: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activePill: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'transparent',
    borderRadius: 0,
    borderTopWidth: 2,
    borderTopColor: Colors.primary,
    borderWidth: 0,
  },
  // Mono caps, like the website's nav links.
  tabLabel: {
    fontSize: 9,
    color: Colors.textMuted,
    fontWeight: '600',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  tabLabelActive: {
    color: Colors.primary,
    fontWeight: '700',
  },
  badge: {
    position: 'absolute',
    top: 2,
    right: 4,
    backgroundColor: Colors.notification,
    borderRadius: 99,
    minWidth: 15,
    height: 15,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: Colors.background,
  },
  badgeText: { color: Colors.notificationText, fontSize: 8, fontWeight: '800' },
  createBtnWrap: {
    width: 60,
    alignItems: 'center',
    marginTop: -20,
  },
  createBtn: {
    width: 52,
    height: 52,
    borderRadius: 0,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Colors.border,
    // The one raised block in the bar, like the website's shadowed buttons.
    ...blockShadow(Colors, 3),
  },
});
