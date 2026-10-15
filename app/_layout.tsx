import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, StyleSheet, Text, View } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { ThemeProvider, useTheme, useThemeControls, useThemedStyles } from '../lib/ThemeContext';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onAuthStateChanged, User } from 'firebase/auth';
import Constants from 'expo-constants';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { THEME_META, type ThemePalette } from '../lib/theme';
import { ToastProvider } from '../components/Toast';
import { LiveLocationProvider } from '../lib/liveLocation';
import ErrorBoundary from '../components/ErrorBoundary';
import OfflineBanner from '../components/OfflineBanner';
import AppLogo from '../components/AppLogo';
import { initErrorReporting } from '../lib/sentry';
import { RC_API_KEY_IOS, RC_API_KEY_ANDROID } from '../lib/subscription';
import { registerPushToken } from '../lib/push';
import { takePendingInvite } from '../lib/pendingInvite';
// Imported for their side effect too: they define the SOS and "on my way"
// background-location tasks at startup, which the OS needs before it can
// deliver locations to them.
import '../lib/sos';
import '../lib/onMyWay';
import SosWatcher from '../components/sos/SosWatcher';

// Initialize crash reporting as early as possible (inert without a DSN).
initErrorReporting();

// Push notifications were removed from Expo Go in SDK 53.
// Only load expo-notifications in standalone/production builds.
const isExpoGo = Constants.appOwnership === 'expo';
// RevenueCat is native-only (on web it throws without a Web Billing key).
const noPurchases = isExpoGo || Platform.OS === 'web';

if (!isExpoGo) {
  // Dynamic require avoids the module-level side-effect that crashes Expo Go
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Notifications = require('expo-notifications');
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

function SplashScreen() {
  const splashStyles = useThemedStyles(makeSplashStyles);
  const scale = useRef(new Animated.Value(0.92)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, tension: 55, friction: 8, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 300, useNativeDriver: true }),
    ]).start();
  }, [scale, opacity]);

  return (
    <View style={splashStyles.container}>
      {/* The app icon, same as the login screen, so launch → sign-in is one continuous object. */}
      <Animated.View style={{ transform: [{ scale }], opacity }}>
        <AppLogo size={128} />
      </Animated.View>
      <Animated.View style={[{ alignItems: 'center', gap: 6 }, { opacity }]}>
        <Text style={splashStyles.appName}>Quorum</Text>
        <Text style={splashStyles.tagline}>Plan together. Decide together.</Text>
      </Animated.View>
    </View>
  );
}

const makeSplashStyles = (Colors: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background, alignItems: 'center', justifyContent: 'center', gap: 28 },
  appName: { fontSize: 30, fontWeight: '800', color: Colors.text, letterSpacing: -0.5 },
  tagline: { fontSize: 14, color: Colors.textMuted, fontWeight: '500', letterSpacing: 0.1 },
});

function RootNavigator() {
  const Colors = useTheme();
  const { name } = useThemeControls();
  const [user, setUser] = useState<User | null | undefined>(undefined);
  // Whether the signed-in user has a completed profile doc. `undefined` = still
  // loading (or signed out). Drives the complete-profile gate for social/phone
  // sign-ins, which authenticate before a users/{uid} doc exists.
  const [profileComplete, setProfileComplete] = useState<boolean | undefined>(undefined);
  const router = useRouter();
  const segments = useSegments();
  const inviteChecked = useRef(false);

  useEffect(() => {
    if (noPurchases) return;
    // Lazy require: react-native-purchases is a native module absent from Expo
    // Go; a top-level import would crash the app on launch there.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Purchases = require('react-native-purchases').default;
    const apiKey = Platform.OS === 'ios' ? RC_API_KEY_IOS : RC_API_KEY_ANDROID;
    Purchases.configure({ apiKey });
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (u) {
        registerPushToken(u.uid);
        // Identify the user to RevenueCat so its app_user_id == Firebase uid.
        // The revenuecatWebhook keys on app_user_id to write the correct user's
        // subscriptionTier; without this it would use an anonymous id.
        if (!noPurchases) {
          // eslint-disable-next-line @typescript-eslint/no-require-imports
          require('react-native-purchases').default.logIn(u.uid).catch(() => {});
        }
      } else if (!noPurchases) {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        require('react-native-purchases').default.logOut().catch(() => {});
      }
    });
    return unsub;
  }, []);

  // Track whether the signed-in user has a profile doc with a username. Live via
  // onSnapshot so completing the profile promotes them into the app immediately.
  useEffect(() => {
    if (!user) {
      setProfileComplete(undefined);
      return;
    }
    setProfileComplete(undefined);
    const unsub = onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => setProfileComplete(snap.exists() && !!snap.data()?.username),
      // On a read error, don't strand the user on a blank splash — treat as
      // incomplete so the complete-profile screen can recover them.
      () => setProfileComplete(false),
    );
    return unsub;
  }, [user]);

  useEffect(() => {
    if (user === undefined) return;
    const inAuth = segments[0] === '(auth)';
    const inTabs = segments[0] === '(tabs)';
    const onCompleteProfile = inAuth && (segments[1] as string) === 'complete-profile';
    // These are valid authenticated routes — don't redirect away from them
    const inModal = [
      'plan-detail', 'create-plan', 'chat', 'social', 'settings', 'user-profile', 'join', 'customize-profile', 'inbox',
      'sos', 'sos-watch', 'sos-contacts',
    ].includes(segments[0] as string);

    if (!user) {
      if (!inAuth) router.replace('/(auth)/login');
      return;
    }
    // Signed in — wait until we know whether a profile doc exists.
    if (profileComplete === undefined) return;
    if (!profileComplete) {
      if (!onCompleteProfile) router.replace('/(auth)/complete-profile' as any);
      return;
    }
    // Signed in with a complete profile.
    if (inAuth) {
      router.replace('/(tabs)');
    } else if (!inTabs && !inModal) {
      router.replace('/(tabs)');
    }
  }, [user, profileComplete, segments, router]);

  // Finish an invite link that was opened while signed out (the join screen
  // parked its code). Runs once per sign-in, after the profile is complete,
  // wherever sign-in navigated to.
  useEffect(() => {
    if (!user || profileComplete !== true) {
      inviteChecked.current = false;
      return;
    }
    if (inviteChecked.current) return;
    inviteChecked.current = true;
    takePendingInvite().then((code) => {
      if (code) router.push(`/join/${code}` as any);
    });
  }, [user, profileComplete, router]);

  useEffect(() => {
    if (isExpoGo) return;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Notifications = require('expo-notifications');
    const sub = Notifications.addNotificationResponseReceivedListener((response: any) => {
      // Expo pushes carry the payload in content.data; notifications FCM showed
      // while the app was closed carry it on the remote message instead.
      const request = response.notification.request;
      const contentData = request.content?.data;
      const data =
        (contentData && Object.keys(contentData).length ? contentData : request.trigger?.remoteMessage?.data) || {};
      const planId = data.planId as string | undefined;
      const type = data.type as string | undefined;
      if (type === 'sos' && data.alertId) {
        router.push({ pathname: '/sos-watch', params: { alert: data.alertId } } as any);
      } else if (type === 'sos_ack' && data.alertId) {
        router.push({ pathname: '/sos', params: { alert: data.alertId } } as any);
      } else if (type === 'sos_request' || type === 'sos_contacts') {
        router.push('/sos-contacts' as any);
      } else if (type === 'dm' && data.roomId) {
        router.push({ pathname: '/chat', params: { roomId: data.roomId, kind: 'dm' } } as any);
      } else if (type === 'free_match' || type === 'weekly') {
        router.push('/planner' as any);
      } else if (type === 'idea_ready') {
        router.push({ pathname: '/ideas', params: data.ideaId ? { focus: String(data.ideaId) } : {} } as any);
      } else if (type === 'plan_reminder_2h' && planId) {
        // "2 hours to go. Tap if you're on your way." → straight to On my way.
        router.push({ pathname: '/plan-detail', params: { id: planId, onMyWay: '1' } });
      } else if (type === 'wrapped') {
        router.push('/wrapped' as any);
      } else if (type === 'birthday' && data.birthdayUid) {
        router.push({ pathname: '/create-plan', params: { surpriseFor: String(data.birthdayUid) } } as any);
      } else if (type === 'streak' && data.squadId) {
        router.push({ pathname: '/squad', params: { id: String(data.squadId) } } as any);
      } else if ((type === 'album' || type === 'memory') && planId) {
        router.push({ pathname: '/plan-detail', params: { id: planId, tab: 'Moments' } });
      } else if (planId) {
        router.push({ pathname: '/plan-detail', params: { id: planId } });
      } else if (type === 'friend_request' || type === 'friend_accepted') {
        router.push('/social' as any);
      }
    });
    return () => sub.remove();
  }, [router]);

  if (user === undefined || (user && profileComplete === undefined)) return <SplashScreen />;

  return (
    <>
      <StatusBar style={THEME_META[name].dark ? 'light' : 'dark'} backgroundColor={Colors.background} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Colors.background }, animation: 'slide_from_right' }}>
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="plan-detail" options={{ animation: 'slide_from_bottom', presentation: 'modal' }} />
        <Stack.Screen name="create-plan" options={{ animation: 'slide_from_bottom', presentation: 'modal' }} />
        <Stack.Screen name="chat" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="social" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="settings" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="user-profile" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="customize-profile" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="inbox" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="join/[code]" options={{ animation: 'slide_from_bottom', presentation: 'modal' }} />
        <Stack.Screen name="sos" options={{ animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="sos-watch" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="sos-contacts" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="planner" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="ideas" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="squads" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="squad" options={{ animation: 'slide_from_right' }} />
      </Stack>
      <OfflineBanner />
      {user && profileComplete ? <SosWatcher uid={user.uid} /> : null}
    </>
  );
}

export default function RootLayout() {
  return (
    <ErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <ThemeProvider>
          <SafeAreaProvider>
            <ToastProvider>
              <LiveLocationProvider>
                <RootNavigator />
              </LiveLocationProvider>
            </ToastProvider>
          </SafeAreaProvider>
        </ThemeProvider>
      </GestureHandlerRootView>
    </ErrorBoundary>
  );
}
