import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useToast } from '../components/Toast';
import { signOut, deleteUser, sendPasswordResetEmail } from 'firebase/auth';
import { doc, onSnapshot, updateDoc, deleteDoc } from 'firebase/firestore';
import { subscribePrivateProfile } from '../lib/privateProfile';
import * as Haptics from 'expo-haptics';
import { auth, db } from '../lib/firebase';
import ThemePicker from '../components/ThemePicker';
import ScreenWrapper from '../components/ScreenWrapper';
import { FontSize, FontWeight, Spacing, Radius, Fonts, type ThemePalette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/ThemeContext';
import { Ionicons } from '@expo/vector-icons';
import { SUPPORT_EMAIL, PRIVACY_URL, TERMS_URL, supportMailto } from '../lib/support';
import { getPushDiagnostics, registerPushToken, type PushDiagnostics } from '../lib/push';
import DateTimePicker from '@react-native-community/datetimepicker';
import { DEFAULT_QUIET, fromHhmm, quietFrom, toHhmm, type QuietHours } from '../lib/quietCore';
import { saveQuietHours } from '../lib/quiet';
import { calendarClashesOn, setCalendarClashes } from '../lib/calendarBusy';

type IconName = keyof typeof Ionicons.glyphMap;

const APP_VERSION = 'Quorum v1.0.0';

// Shared inline-style replacements (declared once, not per-render).
const FLEX_1 = { flex: 1 } as const;
const HEADER_SPACER = { width: 36 } as const;

// Push categories people can turn off one by one (users/{uid}.notificationPrefs;
// absent = on). The Cloud Functions check these before sending.
type NotifCategory = 'messages' | 'votes' | 'nudges' | 'reminders' | 'waitlist' | 'oneMoreYes' | 'free' | 'weekly' | 'ideas'
  | 'recap' | 'chipIn' | 'weather' | 'lifts' | 'birthdays' | 'drops';
const NOTIF_CATEGORIES: { key: NotifCategory; label: string; description: string; icon: IconName }[] = [
  { key: 'messages', label: 'Chat messages', description: 'Direct messages and plan group chats', icon: 'chatbubbles-outline' },
  { key: 'votes', label: 'Votes on your plans', description: 'When someone in a plan says they’re in', icon: 'thumbs-up-outline' },
  { key: 'reminders', label: 'Plan reminders', description: 'The day before at 18:00, and 2 hours before', icon: 'alarm-outline' },
  { key: 'nudges', label: 'Nudges from friends', description: 'When someone in a plan is waiting on your answer', icon: 'hand-left-outline' },
  { key: 'oneMoreYes', label: '"1 more yes" alerts', description: 'When a plan you’re in is one yes away', icon: 'flash-outline' },
  { key: 'waitlist', label: 'Waitlist spots', description: 'When a spot opens and you move in', icon: 'hourglass-outline' },
  { key: 'free', label: 'Friends free too', description: 'When friends are free the same night or weekend as you', icon: 'sunny-outline' },
  { key: 'weekly', label: 'Thursday weekend nudge', description: '“What’s the weekend plan?” on Thursday evenings', icon: 'calendar-outline' },
  { key: 'ideas', label: 'Ideas taking off', description: 'When enough friends would go to an idea', icon: 'bulb-outline' },
  { key: 'recap', label: 'Recaps & photos', description: '“Did it happen?”, new photos in the album, squad streaks', icon: 'images-outline' },
  { key: 'chipIn', label: 'Chip in', description: 'When a host sets up chip in or reminds you to pay', icon: 'cash-outline' },
  { key: 'weather', label: 'Weather heads-ups', description: 'The afternoon before, when rain’s likely for a plan you’re in', icon: 'rainy-outline' },
  { key: 'lifts', label: 'Lifts', description: 'When someone takes a seat in your car, or your lift changes', icon: 'car-outline' },
  { key: 'birthdays', label: 'Friends’ birthdays', description: 'Two weeks before a friend’s birthday, so you can plan something', icon: 'gift-outline' },
  { key: 'drops', label: 'Moment drops', description: '“2 minutes to snap it”, once during a plan you’re at', icon: 'camera-outline' },
];

export default function SettingsScreen() {
  const router = useRouter();
  const { showToast } = useToast();

  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [notifPrefs, setNotifPrefs] = useState<Record<NotifCategory, boolean>>({
    messages: true, votes: true, nudges: true, reminders: true, waitlist: true, oneMoreYes: true,
    free: true, weekly: true, ideas: true, recap: true, chipIn: true, weather: true, lifts: true, birthdays: true, drops: true,
  });
  const [showInSearch, setShowInSearch] = useState(true);
  const [showLocation, setShowLocation] = useState(true);
  const [allowDMs, setAllowDMs] = useState(true);
  const [privateProfile, setPrivateProfile] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [pushDiag, setPushDiag] = useState<PushDiagnostics | null>(null);
  const [hasToken, setHasToken] = useState(false);
  const [reRegistering, setReRegistering] = useState(false);
  const [quiet, setQuiet] = useState<QuietHours>(DEFAULT_QUIET);
  const [pickingQuiet, setPickingQuiet] = useState<'from' | 'to' | null>(null);
  const [calendarOn, setCalendarOn] = useState(false);
  useEffect(() => { calendarClashesOn().then(setCalendarOn); }, []);
  const onToggleCalendar = useCallback(async (v: boolean) => {
    Haptics.selectionAsync();
    const r = await setCalendarClashes(v);
    if (r === 'denied') showToast('Allow calendar access for Quorum in your phone settings', 'error');
    setCalendarOn(r === 'on');
  }, [showToast]);
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);

  const user = auth.currentUser;
  const uid = user?.uid ?? '';
  const email = user?.email ?? '';

  // Redirect unauthenticated users to login.
  useEffect(() => {
    if (!auth.currentUser) router.replace('/(auth)/login');
  }, [router]);

  // Live-sync preference toggles from Firestore.
  useEffect(() => {
    if (!uid) return;
    const unsub = onSnapshot(doc(db, 'users', uid), (snap) => {
      const data = snap.data();
      setNotificationsEnabled(data?.notificationsEnabled !== false);
      const prefs = data?.notificationPrefs || {};
      setNotifPrefs({
        messages: prefs.messages !== false,
        votes: prefs.votes !== false,
        nudges: prefs.nudges !== false,
        reminders: prefs.reminders !== false,
        waitlist: prefs.waitlist !== false,
        oneMoreYes: prefs.oneMoreYes !== false,
        free: prefs.free !== false,
        weekly: prefs.weekly !== false,
        ideas: prefs.ideas !== false,
        recap: prefs.recap !== false,
        chipIn: prefs.chipIn !== false,
        weather: prefs.weather !== false,
        lifts: prefs.lifts !== false,
        birthdays: prefs.birthdays !== false,
        drops: prefs.drops !== false,
      });
      setShowInSearch(data?.showInSearch !== false);
      setShowLocation(data?.showLocation ?? true);
      setAllowDMs(data?.allowDMs !== false);
      setPrivateProfile(data?.privateProfile ?? false);
    });
    const unsubPriv = subscribePrivateProfile(uid, (p) => {
      setHasToken(!!(p.fcmToken || p.pushToken));
      setQuiet(quietFrom(p.quietHours));
    });
    return () => {
      unsub();
      unsubPriv();
    };
  }, [uid]);

  // Read current push permission/support for the diagnostic status line.
  useEffect(() => {
    getPushDiagnostics().then(setPushDiag).catch(() => {});
  }, []);

  // Human-readable delivery status combining OS permission + whether a token is
  // actually stored on the user doc (what the sender functions push to).
  const pushStatus = useMemo(() => {
    if (!pushDiag) return 'Checking…';
    if (!pushDiag.supported) return 'Only works in the installed app';
    if (pushDiag.permission === 'denied') return 'Blocked — enable in system settings, then tap to retry';
    if (pushDiag.permission === 'granted' && hasToken) return 'Active on this device';
    return 'Not registered — tap to retry';
  }, [pushDiag, hasToken]);

  const handleReRegister = useCallback(async () => {
    if (!uid || reRegistering) return;
    Haptics.selectionAsync();
    setReRegistering(true);
    const diag = await registerPushToken(uid);
    setPushDiag(diag);
    if (diag.tokenRegistered) showToast('Notifications enabled on this device');
    else if (diag.permission === 'denied') showToast('Enable notifications in system settings', 'error');
    else if (!diag.supported) showToast('Only available in the installed app', 'info');
    else showToast(diag.error || 'Could not enable notifications', 'error');
    setReRegistering(false);
  }, [uid, reRegistering, showToast]);

  // Single optimistic-update helper for all boolean prefs. Applies local state
  // immediately, persists, and reverts + toasts on failure.
  const updatePref = useCallback(
    async (
      key: 'notificationsEnabled' | 'showInSearch' | 'showLocation' | 'privateProfile' | 'allowDMs',
      value: boolean,
      setLocal: (v: boolean) => void,
    ) => {
      if (!uid) return;
      Haptics.selectionAsync();
      setLocal(value);
      try {
        await updateDoc(doc(db, 'users', uid), { [key]: value });
      } catch {
        setLocal(!value);
        showToast('Failed to save setting', 'error');
      }
    },
    [uid, showToast],
  );

  const onToggleNotifications = useCallback(
    (v: boolean) => updatePref('notificationsEnabled', v, setNotificationsEnabled),
    [updatePref],
  );

  const onToggleCategory = useCallback(
    async (key: NotifCategory, value: boolean) => {
      if (!uid) return;
      Haptics.selectionAsync();
      setNotifPrefs((p) => ({ ...p, [key]: value }));
      try {
        await updateDoc(doc(db, 'users', uid), { [`notificationPrefs.${key}`]: value });
      } catch {
        setNotifPrefs((p) => ({ ...p, [key]: !value }));
        showToast('Failed to save setting', 'error');
      }
    },
    [uid, showToast],
  );

  // Quiet hours live in private/info (only you see them); the server holds pushes back.
  const onQuietChange = useCallback(
    async (next: QuietHours) => {
      if (!uid) return;
      Haptics.selectionAsync();
      const before = quiet;
      setQuiet(next);
      try {
        await saveQuietHours(uid, next);
      } catch {
        setQuiet(before);
        showToast('Failed to save setting', 'error');
      }
    },
    [uid, quiet, showToast],
  );

  const onToggleDMs = useCallback(
    (v: boolean) => updatePref('allowDMs', v, setAllowDMs),
    [updatePref],
  );
  const onToggleSearch = useCallback(
    (v: boolean) => updatePref('showInSearch', v, setShowInSearch),
    [updatePref],
  );
  const onToggleLocation = useCallback(
    (v: boolean) => updatePref('showLocation', v, setShowLocation),
    [updatePref],
  );
  const onTogglePrivate = useCallback(
    (v: boolean) => updatePref('privateProfile', v, setPrivateProfile),
    [updatePref],
  );

  const openUrl = useCallback(
    (url: string) => {
      Linking.openURL(url).catch(() => showToast('Could not open link', 'error'));
    },
    [showToast],
  );

  const handleSignOut = useCallback(() => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          try {
            await signOut(auth);
            router.replace('/(auth)/login');
          } catch {
            showToast('Failed to sign out', 'error');
          }
        },
      },
    ]);
  }, [router, showToast]);

  const handleChangePassword = useCallback(async () => {
    if (!email) {
      showToast('No email on file', 'error');
      return;
    }
    try {
      await sendPasswordResetEmail(auth, email);
      Alert.alert('Email Sent', `A password reset link has been sent to ${email}.`);
    } catch {
      Alert.alert('Error', 'Failed to send reset email. Please try again.');
    }
  }, [email, showToast]);

  const handleDeleteAccount = useCallback(() => {
    Alert.alert(
      'Delete Account',
      'This will permanently delete your account and all your data. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete My Account',
          style: 'destructive',
          onPress: () => {
            Alert.alert(
              'Are you absolutely sure?',
              'Your plans, friends, and profile will be deleted forever.',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Yes, Delete',
                  style: 'destructive',
                  onPress: async () => {
                    const current = auth.currentUser;
                    if (!current || !uid) return;
                    setDeleting(true);
                    try {
                      await deleteDoc(doc(db, 'users', uid));
                      await deleteUser(current);
                      router.replace('/(auth)/login');
                    } catch (e) {
                      const msg =
                        e instanceof Error
                          ? e.message
                          : 'Failed to delete account. You may need to sign in again.';
                      Alert.alert('Error', msg);
                    } finally {
                      setDeleting(false);
                    }
                  },
                },
              ],
            );
          },
        },
      ],
    );
  }, [router, uid]);

  const handleBack = useCallback(() => router.back(), [router]);
  const contactSupport = useCallback(() => openUrl(supportMailto('Quorum Support')), [openUrl]);
  const openPrivacy = useCallback(() => openUrl(PRIVACY_URL), [openUrl]);
  const openTerms = useCallback(() => openUrl(TERMS_URL), [openUrl]);

  const shortUid = useMemo(() => (uid ? `${uid.slice(0, 16)}…` : '—'), [uid]);

  return (
    <ScreenWrapper>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={handleBack}
          style={styles.backBtn}
          activeOpacity={0.6}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={HIT_SLOP}
        >
          <Ionicons name="arrow-back" size={24} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>Settings</Text>
        <View style={HEADER_SPACER} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Appearance */}
        <Text style={styles.sectionLabel}>Appearance</Text>
        <View style={[styles.section, styles.sectionPadded]}>
          <ThemePicker />
        </View>

        {/* Notifications */}
        <Text style={styles.sectionLabel}>Notifications</Text>
        <View style={styles.section}>
          <SettingRow
            label="Push Notifications"
            description="Get notified about plan updates and friend requests"
            value={notificationsEnabled}
            onValueChange={onToggleNotifications}
            icon="notifications-outline"
          />
          <View style={styles.divider} />
          <ActionRow
            icon="notifications-circle-outline"
            label="Notification delivery"
            description={pushStatus}
            onPress={handleReRegister}
            disabled={reRegistering}
          />
          {notificationsEnabled && (
            <>
              <View style={styles.divider} />
              <SettingRow
                label="Quiet hours"
                description={quiet.on
                  ? `No notifications ${quiet.from}–${quiet.to}, except SOS and plans happening tonight`
                  : 'Pause notifications at night, except SOS and plans happening tonight'}
                value={quiet.on}
                onValueChange={(v: boolean) => onQuietChange({ ...quiet, on: v })}
                icon="moon-outline"
              />
              {quiet.on && (
                <View style={styles.quietTimes}>
                  {(['from', 'to'] as const).map((which) => (
                    <TouchableOpacity
                      key={which}
                      style={styles.quietChip}
                      onPress={() => setPickingQuiet(which)}
                      accessibilityRole="button"
                      accessibilityLabel={`${which === 'from' ? 'Quiet from' : 'Quiet until'} ${quiet[which]}. Change`}
                    >
                      <Text style={styles.quietChipLabel}>{which === 'from' ? 'FROM' : 'UNTIL'}</Text>
                      <Text style={styles.quietChipTime}>{quiet[which]}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
              {pickingQuiet && (
                <DateTimePicker
                  value={fromHhmm(quiet[pickingQuiet])}
                  mode="time"
                  is24Hour
                  onChange={(e, d) => {
                    const which = pickingQuiet;
                    setPickingQuiet(null);
                    if (e.type === 'set' && d) onQuietChange({ ...quiet, [which]: toHhmm(d) });
                  }}
                />
              )}
            </>
          )}
          {notificationsEnabled &&
            NOTIF_CATEGORIES.map((c) => (
              <React.Fragment key={c.key}>
                <View style={styles.divider} />
                <SettingRow
                  label={c.label}
                  description={c.description}
                  value={notifPrefs[c.key]}
                  onValueChange={(v: boolean) => onToggleCategory(c.key, v)}
                  icon={c.icon}
                />
              </React.Fragment>
            ))}
        </View>

        {/* Privacy */}
        <Text style={styles.sectionLabel}>Privacy</Text>
        <View style={styles.section}>
          <SettingRow
            label="Calendar clashes"
            description="Mark plans and times that clash with your phone’s calendar. Your calendar never leaves your phone."
            value={calendarOn}
            onValueChange={onToggleCalendar}
            icon="calendar-clear-outline"
          />
          <View style={styles.divider} />
          <SettingRow
            label="Appear in Search"
            description="Allow other users to find you by name or username"
            value={showInSearch}
            onValueChange={onToggleSearch}
            icon="eye-outline"
          />
          <View style={styles.divider} />
          <SettingRow
            label="Show location on profile"
            description="Display your city publicly"
            value={showLocation}
            onValueChange={onToggleLocation}
            icon="location-outline"
          />
          <View style={styles.divider} />
          <SettingRow
            label="Allow direct messages"
            description="Let people who aren't friends message you (friends always can)"
            value={allowDMs}
            onValueChange={onToggleDMs}
            icon="chatbubble-ellipses-outline"
          />
          <View style={styles.divider} />
          <SettingRow
            label="Private profile"
            description="Only friends can see your plans"
            value={privateProfile}
            onValueChange={onTogglePrivate}
            icon="lock-closed-outline"
          />
        </View>

        {/* Safety */}
        <Text style={styles.sectionLabel}>Safety</Text>
        <View style={styles.section}>
          <ActionRow
            icon="shield-outline"
            label="SOS contacts"
            description="Up to 3 friends who see your live location if you hold SOS"
            onPress={() => router.push('/sos-contacts' as any)}
            emphasize
          />
        </View>

        {/* Help & About */}
        <Text style={styles.sectionLabel}>Help & About</Text>
        <View style={styles.section}>
          <ActionRow
            icon="mail-outline"
            label="Contact Support"
            description={SUPPORT_EMAIL}
            onPress={contactSupport}
            emphasize
          />
          <View style={styles.divider} />
          <ActionRow icon="document-text-outline" label="Privacy Policy" onPress={openPrivacy} />
          <View style={styles.divider} />
          <ActionRow icon="shield-checkmark-outline" label="Terms of Service" onPress={openTerms} />
        </View>

        {/* Account */}
        <Text style={styles.sectionLabel}>Account</Text>
        <View style={styles.section}>
          <View style={styles.infoRow}>
            <Ionicons name="mail-outline" size={18} color={Colors.textMuted} style={styles.infoIcon} />
            <Text style={styles.infoLabel}>Email</Text>
            <Text style={styles.infoValue} numberOfLines={1}>
              {email || '—'}
            </Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.infoRow}>
            <Ionicons
              name="finger-print-outline"
              size={18}
              color={Colors.textMuted}
              style={styles.infoIcon}
            />
            <Text style={styles.infoLabel}>User ID</Text>
            <Text style={styles.infoValueMono} numberOfLines={1}>
              {shortUid}
            </Text>
          </View>
          <View style={styles.divider} />
          <ActionRow
            icon="key-outline"
            label="Change Password"
            description="Send a reset link to your email"
            onPress={handleChangePassword}
            emphasize
          />
        </View>

        {/* Actions */}
        <Text style={styles.sectionLabel}>Actions</Text>
        <View style={styles.section}>
          <ActionRow icon="log-out-outline" label="Sign Out" onPress={handleSignOut} />
        </View>

        {/* Danger Zone */}
        <View style={styles.dangerLabelRow}>
          <Ionicons name="alert-circle" size={14} color={Colors.error} />
          <Text style={[styles.sectionLabel, styles.dangerLabel]}>Danger Zone</Text>
        </View>
        <View style={[styles.section, styles.dangerSection]}>
          <ActionRow
            icon="warning-outline"
            label="Delete Account"
            description="Permanently delete all your data"
            onPress={handleDeleteAccount}
            disabled={deleting}
            danger
          />
        </View>
        <Text style={styles.dangerCaption}>This action is permanent and cannot be undone.</Text>

        <Text style={styles.version}>{APP_VERSION}</Text>
      </ScrollView>
    </ScreenWrapper>
  );
}

const HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 } as const;

const SettingRow = React.memo(function SettingRow({
  label,
  description,
  value,
  onValueChange,
  icon,
}: {
  label: string;
  description: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
  icon?: IconName;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  // Off = visible grey track with light thumb; On = solid black track with white
  // thumb. Gives a clear, legible two-state read without relying on hue.
  const switchTrack = useMemo(
    () => ({ false: Colors.surfaceBright, true: Colors.primary }),
    [Colors]
  );
  return (
    <View style={styles.settingRow}>
      {icon && <Ionicons name={icon} size={20} color={Colors.textSecondary} style={styles.rowIcon} />}
      <View style={FLEX_1}>
        <Text style={styles.settingLabel}>{label}</Text>
        <Text style={styles.settingDesc}>{description}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={switchTrack}
        thumbColor={value ? Colors.background : Colors.surfaceRaised}
        ios_backgroundColor={Colors.surfaceBright}
        accessibilityLabel={label}
      />
    </View>
  );
});

const ActionRow = React.memo(function ActionRow({
  icon,
  label,
  description,
  onPress,
  disabled,
  emphasize,
  danger,
}: {
  icon: IconName;
  label: string;
  description?: string;
  onPress: () => void;
  disabled?: boolean;
  emphasize?: boolean;
  danger?: boolean;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const tint = danger ? Colors.error : emphasize ? Colors.primary : Colors.textSecondary;
  const labelStyle = danger || emphasize ? [styles.actionLabel, { color: tint }] : styles.actionLabel;
  return (
    <TouchableOpacity
      style={[styles.actionRow, disabled && styles.actionRowDisabled]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.6}
      hitSlop={HIT_SLOP}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
    >
      <Ionicons name={icon} size={22} color={tint} />
      {description ? (
        <View style={FLEX_1}>
          <Text style={labelStyle}>{label}</Text>
          <Text style={styles.actionDesc}>{description}</Text>
        </View>
      ) : (
        <Text style={labelStyle}>{label}</Text>
      )}
      <Ionicons name="chevron-forward" size={20} color={Colors.textMuted} />
    </TouchableOpacity>
  );
});

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderStrong,
  },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -8 },
  title: {
    fontFamily: Fonts.headingBold,
    fontSize: FontSize.lg,
    fontWeight: FontWeight.black,
    color: Colors.text,
    letterSpacing: 2.5,
    textTransform: 'uppercase',
  },
  content: { paddingBottom: Spacing.xxl },

  // ── Section header label ────────────────────────────────────────────────
  sectionLabel: {
    fontFamily: Fonts.bodyBold,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.heavy,
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1.5,
    marginTop: Spacing.lg,
    marginBottom: Spacing.sm,
    paddingHorizontal: Spacing.container,
  },

  // ── Grouped section container ───────────────────────────────────────────
  section: {
    backgroundColor: Colors.backgroundAlt,
    borderRadius: Radius.xs,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: Colors.borderStrong,
    overflow: 'hidden',
  },
  // The theme tiles line up with the rest of the screen's content.
  sectionPadded: { paddingHorizontal: Spacing.container - Spacing.xs },
  divider: { height: 1, backgroundColor: Colors.border, marginLeft: Spacing.container + Spacing.md + Spacing.sm },

  // ── Danger zone (carries caution via weight + accent, not hue) ──────────
  dangerLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.container,
    marginTop: Spacing.lg,
    marginBottom: Spacing.sm,
  },
  dangerLabel: {
    color: Colors.error,
    fontWeight: FontWeight.black,
    marginTop: 0,
    marginBottom: 0,
    paddingHorizontal: 0,
  },
  dangerSection: {
    borderColor: Colors.borderStrong,
    borderLeftWidth: 3,
    borderLeftColor: Colors.error,
  },
  dangerCaption: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    paddingHorizontal: Spacing.container,
    marginTop: Spacing.sm,
    lineHeight: 17,
  },

  // ── Quiet hours times ───────────────────────────────────────────────────
  quietTimes: {
    flexDirection: 'row',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.container,
    paddingBottom: Spacing.gutter,
    paddingLeft: Spacing.container + 24 + Spacing.sm,
  },
  quietChip: {
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    minWidth: 96,
  },
  quietChipLabel: {
    fontFamily: Fonts.bodyBold,
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    letterSpacing: 1.2,
  },
  quietChipTime: {
    fontFamily: Fonts.headingBold,
    fontSize: FontSize.lg,
    color: Colors.text,
    fontVariant: ['tabular-nums'],
  },

  // ── Icons ───────────────────────────────────────────────────────────────
  rowIcon: { marginRight: Spacing.xs, width: 24, textAlign: 'center' },
  infoIcon: { marginRight: Spacing.sm, width: 20, textAlign: 'center' },

  // ── Toggle row (label + description + Switch) ───────────────────────────
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.container,
    paddingVertical: Spacing.gutter,
    minHeight: 64,
  },
  settingLabel: {
    fontFamily: Fonts.bodySemibold,
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
    color: Colors.text,
  },
  settingDesc: {
    fontFamily: Fonts.body,
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    marginTop: 3,
    lineHeight: 20,
  },

  // ── Read-only info row (label + value) ──────────────────────────────────
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.container,
    paddingVertical: Spacing.gutter,
    minHeight: 56,
  },
  infoLabel: {
    fontFamily: Fonts.bodySemibold,
    fontSize: FontSize.md,
    color: Colors.text,
    fontWeight: FontWeight.semibold,
  },
  infoValue: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    maxWidth: '55%',
    textAlign: 'right',
  },
  // Identifiers/figures: tabular + mono so they read as data and don't jitter.
  infoValueMono: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    maxWidth: '55%',
    textAlign: 'right',
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.3,
  },

  // ── Action / navigation row ─────────────────────────────────────────────
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.container,
    paddingVertical: Spacing.gutter,
    minHeight: 56,
  },
  actionRowDisabled: { opacity: 0.4 },
  actionLabel: {
    flex: 1,
    fontFamily: Fonts.bodySemibold,
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
    color: Colors.text,
  },
  actionDesc: {
    fontFamily: Fonts.body,
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    marginTop: 3,
    lineHeight: 18,
  },

  version: {
    textAlign: 'center',
    color: Colors.textMuted,
    fontSize: FontSize.xs,
    marginTop: Spacing.xl,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
});
