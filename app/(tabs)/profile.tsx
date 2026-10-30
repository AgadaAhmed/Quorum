import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { doc, getDoc, updateDoc, collection, query, where, getDocs, orderBy, limit, onSnapshot } from 'firebase/firestore';
import { statsFromDoc, subscribeUserStats, type UserStats } from '../../lib/afterplan';
import BirthdayRow from '../../components/profile/BirthdayRow';
import { getPrivateProfile, setPrivateProfile, type PrivateProfile } from '../../lib/privateProfile';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, db } from '../../lib/firebase';
import { useToast } from '../../components/Toast';
import InterestsEditor from '../../components/profile/InterestsEditor';
import { savedInterests } from '../../lib/interestsCore';
import { isPastPlan } from '../../lib/planExpiry';
import { useSosLinks } from '../../hooks/useSosLinks';
import { useUsers } from '../../hooks/useUsers';
import ScreenWrapper from '../../components/ScreenWrapper';
import AnimatedButton from '../../components/AnimatedButton';
import PlanBanner from '../../components/PlanBanner';
import Avatar from '../../components/Avatar';
import GifPicker from '../../components/GifPicker';
import ProfileBanner from '../../components/ProfileBanner';
import BannerPicker, { type BannerChoice } from '../../components/profile/BannerPicker';
import { useSubscription } from '../../hooks/useSubscription';
import { GifResult } from '../../lib/gifProvider';
import { bioMaxFor, resolveColor, TAGLINE_MAX } from '../../lib/profileCustomization';
import { pickAndUploadAvatar } from '../../lib/avatarUpload';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';
import { isValidUsername, USERNAME_RULE } from '../../lib/username';

type UserProfile = {
  displayName: string;
  username?: string;
  usernameLower?: string;
  email: string;
  city?: string;
  country?: string;
  friends?: string[];
  bio?: string;
  avatarUrl?: string;
  avatarGifUrl?: string;
  avatarStillUrl?: string;
  decorationId?: string | null;
  bannerGifUrl?: string;
  bannerStillUrl?: string;
  emergencyContact?: { name: string; phone: string };
  planCount?: number;
  voteCount?: number;
  ratingAvg?: number;
  tagline?: string;
  nameColor?: string;
  /** Picked on the profile (up to 8); until then they're guessed from your plans. */
  interests?: string[];
};

type Plan = {
  id: string;
  title?: string;
  category?: string;
  status?: string;
  createdBy?: string;
  coverUrl?: string;
  location?: string;
  date?: { seconds: number } | null;
  startAt?: { seconds: number } | string | null;
  dateTimestamp?: string | null;
  createdAt?: { seconds: number } | null;
};

const DEFAULT_INTERESTS = ['Music', 'Food', 'Sports', 'Art', 'Gaming', 'Travel'];

/** Number of votes assumed to constitute "full consensus" per plan. */
const VOTES_PER_QUORUM = 3;

function getConsensusPercent(voteCount: number, planCount: number): number {
  if (planCount <= 0) return 0;
  return Math.min(
    Math.round((voteCount / Math.max(planCount * VOTES_PER_QUORUM, 1)) * 100),
    100
  );
}

const ProfileStatItem = React.memo(function ProfileStatItem({
  label,
  value,
  sub,
}: {
  label: string;
  value: string | number;
  sub?: string;
}) {
  const profileStatStyles = useThemedStyles(makeProfileStatStyles);
  return (
    <View style={profileStatStyles.badge} accessible accessibilityLabel={`${value} ${label}`}>
      <Text style={profileStatStyles.value}>{value}</Text>
      {sub ? <Text style={profileStatStyles.sub}>{sub}</Text> : null}
      <Text style={profileStatStyles.label}>{label}</Text>
    </View>
  );
});

/** Plans that actually happened: all time, this year, and the week streak. */
function OutingStats({ stats, rowStyle, dividerStyle }: {
  stats: UserStats; rowStyle: StyleProp<ViewStyle>; dividerStyle: StyleProp<ViewStyle>;
}) {
  return (
    <View style={rowStyle}>
      <ProfileStatItem label="Happened" value={stats.happened} />
      <View style={dividerStyle} />
      <ProfileStatItem label="This year" value={stats.thisYear} />
      <View style={dividerStyle} />
      <ProfileStatItem
        label="Week streak"
        value={stats.weekStreak >= 2 ? `🔥 ${stats.weekStreak}` : stats.weekStreak}
        sub={stats.bestWeekStreak > stats.weekStreak ? `best ${stats.bestWeekStreak}` : undefined}
      />
    </View>
  );
}

const makeProfileStatStyles = (Colors: ThemePalette) => StyleSheet.create({
  badge: { flex: 1, alignItems: 'center', paddingVertical: Spacing.sm },
  value: {
    fontSize: FontSize.xl,
    fontWeight: FontWeight.heavy,
    color: Colors.text,
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  sub: { fontSize: FontSize.xs, color: Colors.textMuted, fontWeight: FontWeight.semibold },
  label: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    fontWeight: FontWeight.heavy,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    textAlign: 'center',
    marginTop: 4,
  },
});

type Achievement = { icon: keyof typeof Ionicons.glyphMap; label: string; unlocked: boolean };

const PlanRow = React.memo(function PlanRow({
  plan,
  onPress,
}: {
  plan: Plan;
  onPress: (id: string) => void;
}) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const handlePress = useCallback(() => onPress(plan.id), [onPress, plan.id]);
  const dateLabel =
    plan.date?.seconds != null
      ? new Date(plan.date.seconds * 1000).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        })
      : '';
  const meta = [dateLabel, plan.location].filter(Boolean).join(' · ');
  return (
    <TouchableOpacity
      style={styles.planRow}
      onPress={handlePress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`Open plan ${plan.title || 'Untitled plan'}`}
    >
      <View style={styles.planRowThumb}>
        <PlanBanner category={plan.category} seed={plan.id} variant="thumb" style={styles.planRowThumbImage} />
      </View>
      <View style={styles.planRowInfo}>
        <Text style={styles.planRowTitle} numberOfLines={1}>
          {plan.title || 'Untitled plan'}
        </Text>
        {meta ? (
          <Text style={styles.planRowMeta} numberOfLines={1}>
            {meta}
          </Text>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
    </TouchableOpacity>
  );
});

export default function ProfileScreen() {
  const router = useRouter();
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [editing, setEditing] = useState(false);
  const [bio, setBio] = useState('');
  const [tagline, setTagline] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('');
  const [usernameError, setUsernameError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [planCount, setPlanCount] = useState(0);
  const [voteCount, setVoteCount] = useState(0);
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [myPlans, setMyPlans] = useState<Plan[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const { showToast } = useToast();
  const { isPro } = useSubscription();
  const [gifTarget, setGifTarget] = useState<null | 'avatar' | 'banner'>(null);
  const [showBanners, setShowBanners] = useState(false);
  const avatarScale = useRef(new Animated.Value(0)).current;
  const [uid, setUid] = useState(auth.currentUser?.uid || '');
  const [outings, setOutings] = useState<UserStats>(() => statsFromDoc(null));

  useEffect(() => {
    return onAuthStateChanged(auth, (u) => setUid(u?.uid || ''));
  }, []);
  useEffect(() => (uid ? subscribeUserStats(uid, setOutings) : undefined), [uid]);
  // The people you asked to be SOS contacts (Settings → SOS contacts), minus anyone who said no.
  const { mine: sosLinks } = useSosLinks(uid);
  const sosContacts = useMemo(() => sosLinks.filter((l) => l.status !== 'declined'), [sosLinks]);
  const sosPeople = useUsers(useMemo(() => sosContacts.map((l) => l.contactId), [sosContacts]));

  const loadProfile = useCallback(async () => {
    if (!uid) return;
    try {
      const snap = await getDoc(doc(db, 'users', uid));
      const data = (snap.exists() ? snap.data() : {}) as UserProfile;
      setProfile(data);
      setBio(data.bio || '');
      setTagline(data.tagline || '');
      setDisplayName(data.displayName || '');
      setUsername(data.username || '');
      setCity(data.city || '');
      setCountry(data.country || '');
      const priv = await getPrivateProfile(uid).catch((): PrivateProfile => ({}));
      const ec = priv.emergencyContact || data.emergencyContact;
      setEmergencyName(ec?.name || '');
      setEmergencyPhone(ec?.phone || '');
    } catch {
      showToast('Failed to load profile', 'error');
    }
  }, [uid, showToast]);

  // Live profile subscription. The initial load above is a one-shot read, so
  // without this, edits made elsewhere (avatar upload, the Customize screen)
  // wouldn't show here until a manual refresh. Only the displayed profile is
  // synced — the edit-form fields stay as the user typed them.
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(doc(db, 'users', uid), (snap) => {
      if (snap.exists()) setProfile(snap.data() as UserProfile);
    });
  }, [uid]);

  const loadStats = useCallback(async () => {
    if (!uid) return;
    try {
      const snap = await getDocs(
        query(collection(db, 'plans'), where('participants', 'array-contains', uid))
      );
      setPlanCount(snap.size);
      let votes = 0;
      snap.docs.forEach((d) => {
        if ((d.data().votes || []).includes(uid)) votes++;
      });
      setVoteCount(votes);
    } catch {
      // Stats are non-critical; fail silently rather than blocking the screen.
    }
  }, [uid]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([loadProfile(), loadStats()]);
    } finally {
      setRefreshing(false);
    }
  }, [loadProfile, loadStats]);

  useEffect(() => {
    if (!uid) return;
    loadProfile();
    loadStats();

    Animated.spring(avatarScale, {
      toValue: 1,
      tension: 60,
      friction: 7,
      delay: 200,
      useNativeDriver: true,
    }).start();
  }, [uid, loadProfile, loadStats, avatarScale]);

  useEffect(() => {
    if (!uid) return;
    const q = query(
      collection(db, 'plans'),
      where('participants', 'array-contains', uid),
      orderBy('createdAt', 'desc'),
      limit(10)
    );
    const unsub = onSnapshot(q, (snap) => {
      setMyPlans(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Plan));
    });
    return unsub;
  }, [uid]);

  const handleSave = useCallback(async () => {
    if (!uid || saving) return;
    setUsernameError('');
    if (!displayName.trim()) {
      showToast('Display name cannot be empty', 'error');
      return;
    }
    const trimmedUsername = username.trim();
    if (trimmedUsername !== profile?.username) {
      if (!trimmedUsername) { setUsernameError('Username cannot be empty'); return; }
      if (!isValidUsername(trimmedUsername)) { setUsernameError(USERNAME_RULE); return; }
      const taken = await getDocs(query(collection(db, 'users'), where('usernameLower', '==', trimmedUsername.toLowerCase())));
      if (!taken.empty) {
        const base = trimmedUsername.replace(/\d+$/, '');
        const suggestions = [base + '1', base + '2', base + '_' + Math.floor(Math.random() * 99 + 1)];
        setUsernameError(`Taken. Try: ${suggestions.join(', ')}`);
        return;
      }
    }
    setSaving(true);
    const trimmedName = displayName.trim();
    const trimmedCity = city.trim();
    const trimmedCountry = country.trim();
    const updates: Partial<UserProfile> = {
      displayName: trimmedName,
      bio,
      tagline: tagline.trim().slice(0, TAGLINE_MAX),
      city: trimmedCity,
      country: trimmedCountry,
    };
    if (trimmedUsername !== profile?.username && trimmedUsername) {
      updates.username = trimmedUsername;
      updates.usernameLower = trimmedUsername.toLowerCase();
    }
    // Words about you (incl. tagline) are edited here; how the profile LOOKS
    // (picture, banner, decoration, name colour) is on the Customize screen.
    try {
      await Promise.all([
        updateDoc(doc(db, 'users', uid), updates),
        // Owner-only: every signed-in user can read the public profile doc.
        setPrivateProfile(uid, {
          emergencyContact: { name: emergencyName.trim(), phone: emergencyPhone.trim() },
        }),
      ]);
      setProfile((p) =>
        p
          ? {
              ...p,
              displayName: trimmedName,
              bio,
              tagline: tagline.trim().slice(0, TAGLINE_MAX),
              username: trimmedUsername || p.username,
              city: trimmedCity,
              country: trimmedCountry,
            }
          : p
      );
      setEditing(false);
      showToast('Profile saved!');
    } catch {
      showToast('Failed to save profile', 'error');
    } finally {
      setSaving(false);
    }
  }, [
    uid,
    tagline,
    saving,
    displayName,
    username,
    bio,
    city,
    country,
    emergencyName,
    emergencyPhone,
    profile?.username,
    showToast,
  ]);

  const handleAvatarPick = useCallback(async () => {
    if (!uid || uploadingAvatar) return;
    setUploadingAvatar(true);
    const res = await pickAndUploadAvatar(uid);
    setUploadingAvatar(false);
    if (res.ok) {
      setProfile((p) => (p ? { ...p, avatarUrl: res.url, avatarGifUrl: '', avatarStillUrl: '' } : p));
      showToast('Avatar updated!');
    } else if (res.reason === 'permission') {
      showToast('Photo permission is required', 'error');
    } else if (res.reason === 'failed') {
      showToast('Failed to upload photo', 'error');
    }
  }, [uid, uploadingAvatar, showToast]);

  const onAvatarPress = useCallback(() => {
    if (uploadingAvatar) return;
    Alert.alert('Change avatar', undefined, [
      { text: 'Upload photo', onPress: () => handleAvatarPick() },
      { text: 'Pick a GIF', onPress: () => setGifTarget('avatar') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }, [uploadingAvatar, handleAvatarPick]);

  const onEditBanner = useCallback(() => {
    setShowBanners(true);
  }, []);

  // Catalog banner picked from the hero's banner button: saves straight away,
  // like a GIF banner does.
  const onBannerPicked = useCallback(
    async (choice: BannerChoice) => {
      setShowBanners(false);
      if (!uid) return;
      const fields = { bannerGifUrl: choice?.gifUrl ?? '', bannerStillUrl: choice?.stillUrl ?? '' };
      try {
        await updateDoc(doc(db, 'users', uid), fields);
        setProfile((p) => (p ? { ...p, ...fields } : p));
        showToast(choice ? 'Banner updated!' : 'Banner removed');
      } catch {
        showToast('Failed to update', 'error');
      }
    },
    [uid, showToast]
  );

  const onGifSelected = useCallback(
    async (result: GifResult) => {
      if (!uid || !gifTarget) return;
      const fields =
        gifTarget === 'avatar'
          ? { avatarGifUrl: result.gifUrl, avatarStillUrl: result.stillUrl }
          : { bannerGifUrl: result.gifUrl, bannerStillUrl: result.stillUrl };
      try {
        await updateDoc(doc(db, 'users', uid), fields);
        setProfile((p) => (p ? { ...p, ...fields } : p));
        showToast(gifTarget === 'avatar' ? 'Avatar updated!' : 'Banner updated!');
      } catch {
        showToast('Failed to update', 'error');
      } finally {
        setGifTarget(null);
      }
    },
    [uid, gifTarget, showToast]
  );

  const handleSignOut = useCallback(async () => {
    try {
      await auth.signOut();
    } catch {
      showToast('Failed to sign out', 'error');
    }
  }, [showToast]);

  const openEdit = useCallback(() => setEditing(true), []);
  const closeEdit = useCallback(() => setEditing(false), []);
  const goToSettings = useCallback(() => router.push('/settings' as any), [router]);
  const goToCustomize = useCallback(() => router.push('/customize-profile' as any), [router]);
  const goToFriends = useCallback(() => router.push('/social' as any), [router]);
  // Over plans live on the History screen, not here.
  const activePlans = useMemo(() => myPlans.filter((p) => !isPastPlan(p)), [myPlans]);

  const openPlan = useCallback(
    (id: string) => router.push({ pathname: '/plan-detail', params: { id } } as any),
    [router]
  );

  const initials = useMemo(
    () => (profile?.displayName || auth.currentUser?.email || 'U').trim().charAt(0).toUpperCase() || 'U',
    [profile?.displayName]
  );

  const hasLocation = !!(profile?.city || profile?.country);
  const locationLabel = useMemo(
    () => [profile?.city, profile?.country].filter(Boolean).join(', '),
    [profile?.city, profile?.country]
  );

  const nameColorValue = resolveColor(profile?.nameColor);
  // Hero background: a banner GIF fills the whole hero when set, otherwise the
  // plain theme background. Over a GIF the text switches to light for legibility.
  const heroDark = !!profile?.bannerGifUrl;
  const heroText = heroDark ? Colors.onDark : Colors.text;
  const heroSubText = heroDark ? 'rgba(255,255,255,0.78)' : Colors.textMuted;
  const heroBodyText = heroDark ? Colors.onDark : Colors.textSecondary;

  const consensusPct = useMemo(
    () => getConsensusPercent(voteCount, planCount),
    [voteCount, planCount]
  );

  const hostedCount = useMemo(
    () => myPlans.filter((p) => p.createdBy === uid).length,
    [myPlans, uid]
  );
  const confirmedCount = useMemo(
    () => myPlans.filter((p) => p.status === 'confirmed').length,
    [myPlans]
  );
  const hasConfirmed = confirmedCount > 0;
  const friendCount = profile?.friends?.length ?? 0;

  const displayInterests = useMemo(() => {
    const categoryMap = new Map<string, number>();
    myPlans.forEach((p) => {
      if (p.category) categoryMap.set(p.category, (categoryMap.get(p.category) || 0) + 1);
    });
    const interests = [...categoryMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([cat]) => cat);
    return (interests.length > 0 ? interests : DEFAULT_INTERESTS).slice(0, 8);
  }, [myPlans]);
  // Yours once you've picked them; the guess above until then.
  const pickedInterests = useMemo(() => savedInterests(profile?.interests), [profile?.interests]);
  const shownInterests = pickedInterests ?? displayInterests;
  const [editingInterests, setEditingInterests] = useState(false);
  const saveInterests = useCallback(async (next: string[]) => {
    setEditingInterests(false);
    if (!uid) return;
    const before = profile?.interests;
    setProfile((p) => (p ? { ...p, interests: next } : p));
    try {
      await updateDoc(doc(db, 'users', uid), { interests: next });
      showToast('Interests saved');
    } catch {
      setProfile((p) => (p ? { ...p, interests: before } : p));
      showToast('Couldn’t save your interests', 'error');
    }
  }, [uid, profile?.interests, showToast]);

  const achievements = useMemo<Achievement[]>(
    () => [
      { icon: 'trophy-outline', label: 'Quorum King', unlocked: voteCount >= 10 },
      { icon: 'checkmark-circle-outline', label: 'On Target', unlocked: planCount >= 3 },
      { icon: 'people-outline', label: 'Connector', unlocked: friendCount >= 5 },
      { icon: 'flash-outline', label: 'Fast Mover', unlocked: hasConfirmed },
    ],
    [voteCount, planCount, friendCount, hasConfirmed]
  );

  const loading = !profile;

  return (
    <ScreenWrapper>
      {/* App Header */}
      <View style={styles.appHeader}>
        <Text style={styles.appHeaderTitle}>QUORUM</Text>
      </View>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={Colors.primary}
          />
        }
      >
        {/* ── Hero ── */}
        <View style={[styles.heroContainer, styles.heroClip]}>
          {/* Full-bleed background: a banner GIF fills the whole hero when set. */}
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            {heroDark ? (
              <>
                <ProfileBanner
                  gifUrl={profile?.bannerGifUrl}
                  stillUrl={profile?.bannerStillUrl}
                  animated
                  fill
                />
                <View style={styles.heroScrim} />
              </>
            ) : null}
          </View>

          {/* Change-banner affordance (always visible) */}
          <TouchableOpacity
            onPress={onEditBanner}
            style={styles.bannerEditButton}
            accessibilityLabel="Edit banner"
            hitSlop={8}
          >
            <Ionicons name="image-outline" size={16} color={Colors.onDark} />
          </TouchableOpacity>

          <View style={styles.heroRow}>
            {/* Avatar */}
            <TouchableOpacity
              onPress={onAvatarPress}
              disabled={uploadingAvatar}
              style={styles.avatarWrapper}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Change profile photo"
              accessibilityState={{ disabled: uploadingAvatar, busy: uploadingAvatar }}
            >
              <Animated.View style={[styles.avatarCircle, { transform: [{ scale: avatarScale }] }]}>
                <Avatar
                  testID="profile-avatar"
                  name={profile?.displayName || auth.currentUser?.email || undefined}
                  uploadUrl={profile?.avatarUrl}
                  gifUrl={profile?.avatarGifUrl}
                  stillUrl={profile?.avatarStillUrl}
                  decorationId={profile?.decorationId ?? null}
                  animated
                  imageStyle={styles.avatarImage}
                  fallbackStyle={styles.avatarFallback}
                  initialStyle={styles.avatarInitial}
                />
                {uploadingAvatar && (
                  <View style={styles.avatarOverlay}>
                    <Ionicons name="cloud-upload-outline" size={18} color={Colors.onDark} />
                  </View>
                )}
              </Animated.View>
              <View style={styles.cameraBadge}>
                <Ionicons name="camera" size={13} color={Colors.background} />
              </View>
            </TouchableOpacity>

            {/* Name, handle, bio, consensus — beside avatar */}
            <View style={styles.heroInfo}>
              <Text style={[styles.heroName, { color: nameColorValue || heroText }]} numberOfLines={1}>
                {profile?.displayName || (loading ? 'Loading…' : 'Unnamed')}
              </Text>
              {profile?.username ? (
                <Text style={[styles.heroHandle, { color: heroSubText }]}>@{profile.username}</Text>
              ) : null}
              {profile?.tagline ? (
                <Text style={[styles.heroTagline, { color: heroBodyText }]} numberOfLines={1}>
                  {profile.tagline}
                </Text>
              ) : null}
              {profile?.bio ? (
                <Text style={[styles.heroBio, { color: heroBodyText }]} numberOfLines={2}>
                  {profile.bio}
                </Text>
              ) : null}
              {hasLocation ? (
                <View style={styles.locationRow}>
                  <Ionicons name="location-outline" size={12} color={heroSubText} />
                  <Text style={[styles.locationText, { color: heroSubText }]} numberOfLines={1}>
                    {locationLabel}
                  </Text>
                </View>
              ) : null}
              {/* Consensus bar */}
              <View
                style={styles.consensusRow}
                accessible
                accessibilityLabel={`${consensusPct} percent consensus`}
              >
                <Text style={[styles.consensusLabel, { color: heroDark ? Colors.onDark : Colors.textSecondary }]}>
                  {consensusPct}% Consensus
                </Text>
                <View style={styles.consensusTrack}>
                  <View style={[styles.consensusFill, { width: `${consensusPct}%` }]} />
                </View>
              </View>
            </View>
          </View>
        </View>

        {/* ── Action Buttons Row ── */}
        <View style={styles.actionsRow}>
          <AnimatedButton
            label="Edit Profile"
            onPress={openEdit}
            variant="secondary"
            size="sm"
            style={styles.actionBtn}
          />
          <AnimatedButton
            label="Settings"
            onPress={goToSettings}
            variant="ghost"
            size="sm"
            style={styles.actionBtn}
          />
          <AnimatedButton
            label="Customize"
            onPress={goToCustomize}
            variant="ghost"
            size="sm"
            style={styles.actionBtn}
            icon={<Ionicons name="color-wand-outline" size={14} color={Colors.primary} />}
            accessibilityLabel="Customize profile"
          />
          <AnimatedButton
            label="Friends"
            onPress={goToFriends}
            variant="ghost"
            size="sm"
            style={styles.actionBtn}
          />
        </View>

        {/* ── Stats Grid ── */}
        <View style={styles.statsContainer}>
          <ProfileStatItem label="Plans" value={planCount} />
          <View style={styles.statDivider} />
          <ProfileStatItem label="Votes" value={voteCount} />
          <View style={styles.statDivider} />
          <ProfileStatItem label="Friends" value={friendCount} />
        </View>
        <View style={styles.statsContainerNoTop}>
          <ProfileStatItem
            label="Rating"
            value={profile?.ratingAvg ? profile.ratingAvg.toFixed(1) : '—'}
          />
          <View style={styles.statDivider} />
          <ProfileStatItem label="Hosted" value={hostedCount} />
          <View style={styles.statDivider} />
          <ProfileStatItem label="Confirmed" value={confirmedCount} />
        </View>
        <OutingStats stats={outings} rowStyle={styles.statsContainerNoTop} dividerStyle={styles.statDivider} />
        {uid ? <BirthdayRow uid={uid} /> : null}
        <TouchableOpacity style={styles.linkRow} onPress={() => router.push('/wrapped' as any)} accessibilityRole="button" accessibilityLabel="Your year in plans">
          <Text style={{ flex: 1, color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.bold }}>🎉 Your {new Date().getFullYear()} in plans</Text>
          <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.linkRow} onPress={() => router.push('/balances' as any)} accessibilityRole="button" accessibilityLabel="Balances: who owes who across your plans">
          <Ionicons name="cash-outline" size={18} color={Colors.text} />
          <Text style={{ flex: 1, color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.bold, marginLeft: 8 }}>Balances</Text>
          <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.linkRow} onPress={() => router.push('/history' as any)} accessibilityRole="button" accessibilityLabel="History: your past plans">
          <Ionicons name="time-outline" size={18} color={Colors.text} />
          <Text style={{ flex: 1, color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.bold, marginLeft: 8 }}>History</Text>
          <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
        </TouchableOpacity>

        {/* ── Social Interests ── */}
        <View style={styles.interestsSection}>
          <View style={styles.interestsHead}>
            <Text style={[styles.sectionLabel, styles.interestsLabel]}>Social Interests</Text>
            <TouchableOpacity onPress={() => setEditingInterests(true)} hitSlop={10} accessibilityRole="button"
              accessibilityLabel={pickedInterests ? 'Edit your interests' : 'Pick your interests'}>
              <Text style={styles.interestsEdit}>{pickedInterests ? 'Edit' : 'Pick yours'}</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.interestsTags}>
            {shownInterests.map((tag) => (
              <View key={tag} style={styles.interestTag}>
                <Text style={styles.interestTagText}>{tag}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* ── Achievements ── */}
        <View style={styles.achievementsSection}>
          <Text style={[styles.sectionLabel, styles.interestsLabel]}>Achievements</Text>
          <View style={styles.achievementsRow}>
            {achievements.map((a) => (
              <View
                key={a.label}
                style={[styles.achievementBadge, !a.unlocked && styles.achievementLocked]}
                accessible
                accessibilityLabel={`${a.label}, ${a.unlocked ? 'unlocked' : 'locked'}`}
              >
                <Ionicons
                  name={a.icon}
                  size={20}
                  color={a.unlocked ? Colors.background : Colors.textDisabled}
                />
                <Text style={[styles.achievementLabel, !a.unlocked && styles.achievementLabelLocked]}>
                  {a.label}
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* ── My Plans ── */}
        {activePlans.length > 0 && (
          <View style={styles.plansSection}>
            <Text style={styles.sectionLabel}>Active Plans</Text>
            {activePlans.map((plan) => (
              <PlanRow key={plan.id} plan={plan} onPress={openPlan} />
            ))}
          </View>
        )}

        {/* Recent Posts */}
        <View style={styles.recentPostsSection}>
          <Text style={[styles.sectionLabel, styles.interestsLabel]}>Recent Posts</Text>
          <View style={styles.emptyState}>
            <View style={styles.emptyStateIcon}>
              <Ionicons name="images-outline" size={22} color={Colors.textMuted} />
            </View>
            <Text style={styles.emptyStateTitle}>No posts yet</Text>
            <Text style={styles.emptyStateBody}>
              Your moments from plans will appear here.
            </Text>
          </View>
        </View>

        {/* ── Emergency Contacts Card: your SOS contacts, then the typed-in one ── */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Ionicons name="shield-checkmark-outline" size={16} color={Colors.success} />
            <Text style={[styles.cardTitle, styles.flex1]}>Emergency Contacts</Text>
            <TouchableOpacity onPress={() => router.push('/sos-contacts' as any)} hitSlop={10}
              accessibilityRole="button" accessibilityLabel="Manage your SOS contacts">
              <Text style={styles.interestsEdit}>Manage</Text>
            </TouchableOpacity>
          </View>
          {sosContacts.length > 0 ? (
            <View style={[styles.infoGroup, (emergencyName || emergencyPhone) ? styles.sosGap : null]}>
              {sosContacts.map((l) => (
                <View key={l.id} style={styles.infoRow}>
                  <Ionicons name="person-outline" size={14} color={Colors.textMuted} />
                  <Text style={[styles.infoText, styles.flex1]} numberOfLines={1}>
                    {sosPeople[l.contactId]?.displayName || l.contactName || 'Friend'}
                  </Text>
                  <Text style={styles.infoText}>{l.status === 'accepted' ? 'SOS contact' : 'Waiting to accept'}</Text>
                </View>
              ))}
            </View>
          ) : null}
          {emergencyName || emergencyPhone ? (
            <View style={styles.infoGroup}>
              {emergencyName ? (
                <View style={styles.infoRow}>
                  <Ionicons name="person-outline" size={14} color={Colors.textMuted} />
                  <Text style={styles.infoText}>{emergencyName}</Text>
                </View>
              ) : null}
              {emergencyPhone ? (
                <View style={styles.infoRow}>
                  <Ionicons name="call-outline" size={14} color={Colors.textMuted} />
                  <Text style={styles.infoText}>{emergencyPhone}</Text>
                </View>
              ) : null}
            </View>
          ) : sosContacts.length === 0 ? (
            <Text style={styles.emptyText}>No emergency contacts yet. Tap Manage to add your SOS contacts.</Text>
          ) : null}
        </View>

        {/* ── Sign Out ── */}
        <TouchableOpacity
          style={styles.signOutBtn}
          onPress={handleSignOut}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Sign out"
        >
          <Ionicons name="log-out-outline" size={16} color={Colors.error} />
          <Text style={styles.signOutText}>Sign Out</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* ── Edit Modal ── */}
      <Modal visible={editing} animationType="slide" transparent onRequestClose={closeEdit}>
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          // Android already resizes the window for the keyboard (adjustResize,
          // Expo's default softwareKeyboardLayoutMode). Adding behavior="height"
          // on top of that double-compensates and makes this bottom-anchored
          // sheet oscillate ("dancing"). Let the OS handle it on Android.
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalSheet}>
            {/* Modal header */}
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit Profile</Text>
              <TouchableOpacity
                onPress={closeEdit}
                style={styles.modalClose}
                accessibilityRole="button"
                accessibilityLabel="Close edit profile"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close" size={22} color={Colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              {/* Display Name */}
              <Text style={styles.fieldLabel}>Display Name</Text>
              <TextInput
                style={styles.fieldInput}
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Your display name"
                placeholderTextColor={Colors.textMuted}
              />

              {/* Username */}
              <Text style={styles.fieldLabel}>Username</Text>
              <View style={styles.usernameRow}>
                <Text style={styles.usernameAt}>@</Text>
                <TextInput
                  style={[styles.fieldInput, styles.usernameInput]}
                  value={username}
                  onChangeText={(t) => { setUsername(t.replace(/[^a-zA-Z0-9_]/g, '')); setUsernameError(''); }}
                  placeholder="username"
                  placeholderTextColor={Colors.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
              {usernameError ? <Text style={styles.fieldError}>{usernameError}</Text> : null}

              {/* Bio */}
              <Text style={styles.fieldLabel}>Bio</Text>
              <TextInput
                style={[styles.fieldInput, styles.bioInput]}
                value={bio}
                onChangeText={setBio}
                placeholder="Tell friends about yourself..."
                placeholderTextColor={Colors.textMuted}
                multiline
                numberOfLines={3}
                maxLength={bioMaxFor(isPro)}
              />
              <Text style={styles.charCount}>{bio.length}/{bioMaxFor(isPro)}</Text>

              {/* Tagline — a short line under your name */}
              <Text style={styles.fieldLabel}>Tagline</Text>
              <TextInput
                style={styles.fieldInput}
                value={tagline}
                onChangeText={setTagline}
                placeholder="A short line under your name"
                placeholderTextColor={Colors.textMuted}
                maxLength={TAGLINE_MAX}
                testID="edit-tagline"
              />
              <Text style={styles.charCount}>{tagline.length}/{TAGLINE_MAX}</Text>

              {/* Location */}
              <Text style={styles.fieldLabel}>City</Text>
              <TextInput
                style={styles.fieldInput}
                value={city}
                onChangeText={setCity}
                placeholder="City"
                placeholderTextColor={Colors.textMuted}
              />

              <Text style={styles.fieldLabel}>Country</Text>
              <TextInput
                style={styles.fieldInput}
                value={country}
                onChangeText={setCountry}
                placeholder="Country"
                placeholderTextColor={Colors.textMuted}
              />

              {/* Emergency Contact */}
              <View style={styles.sectionDivider} />
              <View style={styles.cardHeader}>
                <Ionicons name="shield-checkmark-outline" size={14} color={Colors.success} />
                <Text style={styles.cardHeaderLabel}>Emergency Contact</Text>
              </View>

              <Text style={styles.fieldLabel}>Contact Name</Text>
              <TextInput
                style={styles.fieldInput}
                value={emergencyName}
                onChangeText={setEmergencyName}
                placeholder="e.g. Mom, John"
                placeholderTextColor={Colors.textMuted}
              />

              <Text style={styles.fieldLabel}>Phone Number</Text>
              <TextInput
                style={styles.fieldInput}
                value={emergencyPhone}
                onChangeText={setEmergencyPhone}
                placeholder="Phone number"
                placeholderTextColor={Colors.textMuted}
                keyboardType="phone-pad"
              />

              <AnimatedButton
                label="Save Changes"
                onPress={handleSave}
                variant="primary"
                loading={saving}
                disabled={saving}
                style={styles.saveBtn}
              />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <GifPicker
        visible={gifTarget !== null}
        onSelect={onGifSelected}
        onClose={() => setGifTarget(null)}
      />
      <BannerPicker
        visible={showBanners}
        current={profile?.bannerGifUrl ? { gifUrl: profile.bannerGifUrl, stillUrl: profile.bannerStillUrl ?? '' } : null}
        draft={{
          displayName: profile?.displayName,
          avatarUrl: profile?.avatarUrl,
          avatarGifUrl: profile?.avatarGifUrl,
          avatarStillUrl: profile?.avatarStillUrl,
          decorationId: profile?.decorationId ?? null,
          tagline: profile?.tagline,
          bio: profile?.bio,
          nameColor: profile?.nameColor,
        }}
        onPick={onBannerPicked}
        onSearchGifs={() => {
          setShowBanners(false);
          setGifTarget('banner');
        }}
        onClose={() => setShowBanners(false)}
      />
      <InterestsEditor
        visible={editingInterests}
        initial={pickedInterests ?? []}
        onSave={saveInterests}
        onClose={() => setEditingInterests(false)}
      />
    </ScreenWrapper>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  scrollContent: {
    paddingBottom: 100,
  },

  // Hero
  heroContainer: {
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    backgroundColor: Colors.backgroundAlt,
  },
  // Clip the full-bleed gif/accent background to the hero bounds.
  heroClip: {
    overflow: 'hidden',
  },
  // Darkens a banner-gif background so overlaid text stays legible.
  heroScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  // Reserves room for the banner-edit affordance even when no banner is set
  // (free users / Pro users who haven't picked one yet), so the button never
  // overlaps the avatar row below it.
  heroBannerWrap: {
    position: 'relative',
    minHeight: 40,
  },
  bannerEditButton: {
    position: 'absolute',
    top: Spacing.sm,
    right: Spacing.sm,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 0,
    padding: Spacing.xs,
    zIndex: 2,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingTop: Spacing.xl,
    paddingHorizontal: Spacing.container,
    gap: Spacing.sm,
    position: 'relative',
  },
  avatarWrapper: {
    position: 'relative',
    flexShrink: 0,
  },
  avatarCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    // No overflow:'hidden' — a decoration frame extends past the circle.
    borderWidth: 2,
    borderColor: Colors.borderStrong,
  },
  // Fill the circle's content box (inside its 2px border) so the photo and any
  // decoration are centred on the ring — a fixed 72 overflowed it by the border.
  avatarImage: {
    width: '100%',
    height: '100%',
    borderRadius: 36,
  },
  avatarFallback: {
    width: '100%',
    height: '100%',
    borderRadius: 36,
    backgroundColor: Colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontSize: FontSize.xl,
    fontWeight: FontWeight.black,
    color: Colors.primary,
  },
  avatarOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: Colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 36,
  },
  cameraBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 24,
    height: 24,
    borderRadius: 0,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Colors.background,
  },
  heroInfo: {
    flex: 1,
  },
  heroName: {
    fontSize: FontSize.lg,
    fontWeight: FontWeight.heavy,
    color: Colors.text,
    letterSpacing: -0.3,
  },
  heroHandle: {
    fontSize: FontSize.md,
    color: Colors.textSecondary,
    fontWeight: FontWeight.semibold,
    marginTop: 2,
  },
  heroTagline: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    marginTop: 2,
    fontStyle: 'italic',
  },
  heroBio: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    marginTop: Spacing.xs,
    lineHeight: 20,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: Spacing.sm,
  },
  locationText: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
  },

  // Stats
  // Stat rows stay tight — three of them stacked used to fill the screen.
  statsContainer: {
    flexDirection: 'row',
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.container,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.backgroundAlt,
  },
  statsContainerNoTop: {
    flexDirection: 'row',
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.container,
    borderBottomWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.backgroundAlt,
  },
  // Wrapped / Balances / History: plain list rows under the stats.
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingHorizontal: Spacing.container,
    borderBottomWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.backgroundAlt,
  },
  statDivider: {
    width: 1,
    backgroundColor: Colors.border,
    marginVertical: 4,
  },

  // Actions
  // Four buttons don't fit one row on a phone — two by two.
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: Spacing.container,
    paddingVertical: Spacing.md,
    gap: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  actionBtn: {
    flexBasis: '45%',
    flexGrow: 1,
  },

  // Card
  card: {
    marginHorizontal: Spacing.md,
    marginBottom: Spacing.md,
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 2,
    borderColor: Colors.border,
    padding: Spacing.md,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: Spacing.sm,
  },
  cardTitle: {
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
    color: Colors.text,
  },
  cardHeaderLabel: {
    fontSize: FontSize.sm,
    fontWeight: FontWeight.semibold,
    color: Colors.textSecondary,
  },
  infoGroup: {
    gap: 6,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  infoText: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
  },
  emptyText: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
  },
  flex1: { flex: 1 },
  sosGap: { marginBottom: Spacing.sm },

  // Sign out
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    marginHorizontal: Spacing.md,
    marginBottom: Spacing.md,
    paddingVertical: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.errorDim,
    backgroundColor: 'transparent',
  },
  signOutText: {
    fontSize: FontSize.md,
    fontWeight: FontWeight.semibold,
    color: Colors.error,
  },

  // Edit Modal
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: Colors.overlay,
  },
  modalSheet: {
    backgroundColor: Colors.surfaceRaised,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    borderTopWidth: 1,
    borderColor: Colors.borderStrong,
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.md,
    maxHeight: '90%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.lg,
  },
  modalTitle: {
    fontSize: FontSize.lg,
    fontWeight: FontWeight.heavy,
    color: Colors.text,
  },
  modalClose: {
    width: 36,
    height: 36,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surfaceRaised,
  },

  // Form fields
  fieldLabel: {
    fontSize: FontSize.xs,
    fontWeight: FontWeight.heavy,
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 8,
    marginTop: Spacing.md,
  },
  fieldInput: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 12,
    minHeight: 48,
    color: Colors.text,
    fontSize: FontSize.md,
  },
  usernameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  usernameAt: {
    color: Colors.textSecondary,
    fontWeight: FontWeight.heavy,
    fontSize: FontSize.lg,
  },
  usernameInput: {
    flex: 1,
  },
  fieldError: {
    fontSize: FontSize.xs,
    color: Colors.error,
    marginTop: 4,
  },
  bioInput: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  charCount: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    textAlign: 'right',
    marginTop: 2,
  },
  saveBtn: {
    marginTop: Spacing.lg,
    marginBottom: Spacing.xl,
  },
  sectionDivider: {
    height: 1,
    backgroundColor: Colors.border,
    marginVertical: Spacing.md,
  },

  // App Header
  appHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.container,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    backgroundColor: Colors.backgroundAlt,
  },
  appHeaderTitle: {
    fontSize: FontSize.md,
    fontWeight: FontWeight.black,
    color: Colors.text,
    letterSpacing: 3,
  },
  headerIconBtn: {
    padding: 6,
  },

  // Consensus bar
  consensusRow: {
    width: '100%',
    marginTop: Spacing.sm,
    gap: 6,
  },
  consensusLabel: {
    fontSize: FontSize.xs,
    fontWeight: FontWeight.heavy,
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
    fontVariant: ['tabular-nums'],
  },
  consensusTrack: {
    height: 8,
    backgroundColor: Colors.surfaceRaised,
    borderRadius: 0,
    width: '100%',
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: Colors.border,
  },
  consensusFill: {
    height: '100%',
    backgroundColor: Colors.primary,
    borderRadius: 0,
    minWidth: 2,
  },

  // My Plans section
  plansSection: { marginBottom: Spacing.lg },
  sectionLabel: {
    fontSize: FontSize.xs,
    fontWeight: FontWeight.heavy,
    color: Colors.textSecondary,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    paddingHorizontal: Spacing.container,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.sm,
  },
  planRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.container,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    gap: 12,
    backgroundColor: Colors.backgroundAlt,
  },
  planRowThumb: {
    width: 52,
    height: 52,
    borderRadius: Radius.md,
    overflow: 'hidden',
    flexShrink: 0,
  },
  planRowThumbImage: {
    width: '100%',
    height: '100%',
  },
  planRowInfo: {
    flex: 1,
  },
  planRowTitle: {
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
    color: Colors.text,
  },
  planRowMeta: {
    fontSize: FontSize.xs,
    color: Colors.textSecondary,
    marginTop: 3,
  },

  // Social Interests
  interestsSection: {
    paddingHorizontal: Spacing.container,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  interestsHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  // For a label inside a section that already pads itself (no double indent).
  interestsLabel: { paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0 },
  interestsEdit: { fontSize: FontSize.sm, fontWeight: FontWeight.heavy, color: Colors.text, textDecorationLine: 'underline' },
  interestsTags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs + 4,
    marginTop: Spacing.sm,
  },
  interestTag: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 8,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.surface,
    minHeight: 36,
    justifyContent: 'center',
  },
  interestTagText: {
    fontSize: FontSize.xs,
    fontWeight: FontWeight.bold,
    color: Colors.text,
    letterSpacing: 0.3,
  },

  // Achievements
  achievementsSection: {
    paddingHorizontal: Spacing.container,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  achievementsRow: {
    flexDirection: 'row',
    gap: Spacing.xs + 4,
    marginTop: Spacing.sm,
    flexWrap: 'wrap',
  },
  achievementBadge: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 10,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    backgroundColor: Colors.primary,
    minWidth: 84,
    minHeight: 64,
  },
  achievementLocked: {
    backgroundColor: Colors.surface,
    borderColor: Colors.borderStrong,
  },
  achievementLabel: {
    fontSize: FontSize.xs,
    fontWeight: FontWeight.heavy,
    color: Colors.background,
    letterSpacing: 0.3,
    textAlign: 'center',
  },
  achievementLabelLocked: {
    color: Colors.textMuted,
  },

  // Recent Posts
  recentPostsSection: {
    paddingTop: Spacing.md,
    paddingHorizontal: Spacing.container,
    paddingBottom: Spacing.lg,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.lg,
    gap: Spacing.xs,
  },
  emptyStateIcon: {
    width: 48,
    height: 48,
    borderRadius: Radius.md,
    backgroundColor: Colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xs,
  },
  emptyStateTitle: {
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
    color: Colors.text,
  },
  emptyStateBody: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
});
