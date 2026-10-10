import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { httpsCallable } from 'firebase/functions';
import { auth, functions } from '../../lib/firebase';
import { savePendingInvite } from '../../lib/pendingInvite';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';
import OrbitLoader from '../../components/motion/OrbitLoader';

/**
 * Deep-link join target: `quorum://join/<code>` (see lib/invite.ts). Auto-joins
 * the plan via the joinPlanByCode Cloud Function, then routes to the plan.
 * Unauthenticated users are sent to login with the code parked in
 * lib/pendingInvite, and land back here once signed in.
 */
export default function JoinByLink() {
  const params = useLocalSearchParams<{ code?: string | string[] }>();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const attempted = useRef(false);
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);

  useEffect(() => {
    if (attempted.current) return;
    attempted.current = true;

    const raw = Array.isArray(params.code) ? params.code[0] : params.code;
    const code = (raw || '').trim().toUpperCase();

    (async () => {
      if (!code) {
        setError('This invite link is missing its code.');
        return;
      }
      if (!auth.currentUser) {
        // Park the code; the root layout reopens this link after sign-in.
        await savePendingInvite(code);
        router.replace('/(auth)/login');
        return;
      }
      try {
        const join = httpsCallable<{ code: string }, { planId: string }>(functions, 'joinPlanByCode');
        const { data } = await join({ code });
        router.replace({ pathname: '/plan-detail', params: { id: data.planId } });
      } catch (e: any) {
        setError(e?.message || "That invite link didn't work.");
      }
    })();
  }, [params.code, router]);

  return (
    <View style={styles.container}>
      {error ? (
        <>
          <Text style={styles.title}>Couldn&apos;t join</Text>
          <Text style={styles.message}>{error}</Text>
          <TouchableOpacity
            style={styles.button}
            onPress={() => router.replace('/(tabs)')}
            accessibilityRole="button"
            accessibilityLabel="Go home"
          >
            <Text style={styles.buttonText}>Go home</Text>
          </TouchableOpacity>
        </>
      ) : (
        <>
          <OrbitLoader color={Colors.text} />
          <Text style={styles.message}>Joining plan...</Text>
        </>
      )}
    </View>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.background,
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  title: {
    fontSize: FontSize.xl,
    fontWeight: FontWeight.black,
    color: Colors.text,
    letterSpacing: -0.5,
  },
  message: {
    fontSize: FontSize.md,
    color: Colors.textSecondary,
    textAlign: 'center',
    fontWeight: FontWeight.medium,
  },
  button: {
    marginTop: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: Colors.primary,
  },
  buttonText: {
    color: Colors.background,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.bold,
    letterSpacing: 0.2,
  },
});
