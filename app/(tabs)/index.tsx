import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import {
  collection,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  updateDoc,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  arrayRemove,
  arrayUnion,
} from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, db } from '../../lib/firebase';
import ScreenWrapper from '../../components/ScreenWrapper';
import { useToast } from '../../components/Toast';
import Intro from '../../components/Intro';
import AppLogo from '../../components/AppLogo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import CategoryPillRow from '../../components/CategoryPill';
import FriendPlanCard from '../../components/home/FriendPlanCard';
import FreeNowBar from '../../components/home/FreeNowBar';
import WrappedBanner from '../../components/home/WrappedBanner';
import { useNextPlanWidget } from '../../hooks/useNextPlanWidget';
import PlanCardSkeleton from '../../components/home/PlanCardSkeleton';
import SwipeablePlanCard from '../../components/home/SwipeablePlanCard';
import ContextSheet from '../../components/home/ContextSheet';
import WaitingDeck from '../../components/home/WaitingDeck';
import EmptyState from '../../components/EmptyState';
import { subscribeSquads } from '../../lib/hangouts';
import { planPrefill, type Squad } from '../../lib/hangoutsCore';
import { FirstRunEmptyState, FilteredEmptyState } from '../../components/home/EmptyStates';
import {
  FILTER_PILLS,
  SKELETON_KEYS,
  HIT_SLOP,
  StatusFilter,
  Plan,
  FriendPlan,
  getGreeting,
} from '../../components/home/shared';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';
import { isPastPlan } from '../../lib/planExpiry';
import { leavePlanFields, setRsvp } from '../../lib/rsvp';
import { inviteShareMessage } from '../../lib/invite';
import { awaitingMe, type RsvpChoice } from '../../lib/rsvpCore';
import { Ionicons } from '@expo/vector-icons';
import Avatar from '../../components/Avatar';
import NotificationDot from '../../components/NotificationDot';
import { useNotificationBadges } from '../../hooks/useNotificationBadges';

const SWIPE_PEEK_KEY = 'quorum.swipePeekDone';
// Bump when the intro changes enough that everyone should see it again.
// (Stored as users.tutorialVersion — the intro replaced the old tutorial.)
const TUTORIAL_VERSION = 2;

export default function HomeScreen() {
  const router = useRouter();
  const { showToast } = useToast();
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { friendRequests, hasUnreadDMs } = useNotificationBadges();

  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [uid, setUid] = useState(auth.currentUser?.uid || '');
  useNextPlanWidget(plans, uid);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [friendPlans, setFriendPlans] = useState<FriendPlan[]>([]);
  const [contextPlan, setContextPlan] = useState<Plan | null>(null);
  const [displayName, setDisplayName] = useState(
    auth.currentUser?.displayName || auth.currentUser?.email?.split('@')[0] || ''
  );

  const [photoURL, setPhotoURL] = useState<string | null>(
    auth.currentUser?.photoURL || null
  );
  // GIF/animated avatar fields — Home showed only uploaded avatars before.
  const [avatarGifUrl, setAvatarGifUrl] = useState<string | undefined>();
  const [avatarStillUrl, setAvatarStillUrl] = useState<string | undefined>();
  const [decorationId, setDecorationId] = useState<string | null>(null);

  // ---- Auth (single listener feeds uid + display name + avatar) ----
  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      setUid(u?.uid || '');
      setDisplayName(u?.displayName || u?.email?.split('@')[0] || '');
      setPhotoURL(u?.photoURL || null);
    });
  }, []);

  // ---- Live profile overrides ----
  // The profile screen saves displayName/avatarUrl to the Firestore user doc,
  // not to the Firebase Auth profile, so the auth values above are only a
  // first-paint fallback. Subscribe to the doc so edits show up immediately.
  useEffect(() => {
    if (!uid) return;
    const unsub = onSnapshot(doc(db, 'users', uid), (snap) => {
      const data = snap.data();
      if (data?.displayName) setDisplayName(data.displayName);
      if (data?.avatarUrl) setPhotoURL(data.avatarUrl);
      setAvatarGifUrl(data?.avatarGifUrl || undefined);
      setAvatarStillUrl(data?.avatarStillUrl || undefined);
      setDecorationId(data?.decorationId ?? null);
    });
    return unsub;
  }, [uid]);

  // ---- Onboarding check ----
  useEffect(() => {
    if (!uid) return;
    let active = true;
    getDoc(doc(db, 'users', uid))
      .then((snap) => {
        // Versioned so a new intro is shown once to existing users too
        // (they already have onboardingDone from the old intro slides).
        if (active && snap.exists() && (snap.data()?.tutorialVersion ?? 0) < TUTORIAL_VERSION) {
          setShowOnboarding(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [uid]);

  // ---- One-time swipe hint ----
  // The first time real plans show up (and the intro isn't open), the top
  // card slides open to reveal its actions once, then springs back.
  const [peekFirst, setPeekFirst] = useState(false);
  const hasPlans = plans.length > 0;
  useEffect(() => {
    if (!hasPlans || showOnboarding) return;
    let active = true;
    AsyncStorage.getItem(SWIPE_PEEK_KEY)
      .then((v) => {
        if (!active || v) return;
        setPeekFirst(true);
        AsyncStorage.setItem(SWIPE_PEEK_KEY, '1').catch(() => {});
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [hasPlans, showOnboarding]);

  const handleOnboardingDone = useCallback(async () => {
    setShowOnboarding(false);
    if (!uid) return;
    try {
      await updateDoc(doc(db, 'users', uid), { onboardingDone: true, tutorialVersion: TUTORIAL_VERSION });
    } catch {
      /* non-fatal */
    }
  }, [uid]);

  // ---- Friends' plans ----
  // Re-runs on pull-to-refresh (via refreshTick): this tab stays mounted for
  // the whole session, so a mount-only fetch would never pick up new plans.
  const [refreshTick, setRefreshTick] = useState(0);
  useEffect(() => {
    if (!uid) {
      setFriendPlans([]);
      return;
    }
    let active = true;
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'users', uid));
        const friendIds: string[] = snap.data()?.friends || [];
        if (friendIds.length === 0) {
          if (active) setFriendPlans([]);
          return;
        }
        const friendDocs = await Promise.all(
          friendIds.slice(0, 10).map((fid) => getDoc(doc(db, 'users', fid)))
        );
        const nameMap: Record<string, string> = {};
        friendDocs.forEach((d) => {
          if (d.exists()) {
            nameMap[d.id] = d.data()?.displayName || d.data()?.username || 'Friend';
          }
        });
        const friendPlanSnap = await getDocs(
          query(
            collection(db, 'plans'),
            where('isPublic', '==', true),
            orderBy('createdAt', 'desc'),
            limit(30)
          )
        );
        const results: FriendPlan[] = [];
        friendPlanSnap.docs.forEach((d) => {
          const data = d.data();
          const participants: string[] = data.participants || [];
          if (participants.includes(uid)) return;
          const friendMatch = friendIds.find((fid) => participants.includes(fid));
          if (friendMatch) {
            results.push({
              id: d.id,
              title: data.title,
              friendName: nameMap[friendMatch] || 'Friend',
              status: data.status,
              category: data.category,
            });
          }
        });
        if (active) setFriendPlans(results.slice(0, 8));
      } catch {
        if (active) setFriendPlans([]);
      }
    })();
    return () => {
      active = false;
    };
  }, [uid, refreshTick]);

  // ---- My plans subscription (re-subscribes when uid resolves) ----
  useEffect(() => {
    if (!uid) {
      setPlans([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const q = query(
      collection(db, 'plans'),
      where('participants', 'array-contains', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setPlans(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Plan)));
        setLoading(false);
        setRefreshing(false);
      },
      () => {
        setLoading(false);
        setRefreshing(false);
        showToast('Could not load plans', 'error');
      }
    );
    return unsub;
  }, [uid, showToast]);

  const onRefresh = useCallback(() => {
    // onSnapshot is realtime; surface a brief spinner that clears on next emit.
    setRefreshing(true);
    // Friends' plans are fetched (not subscribed) — reload them too.
    setRefreshTick((t) => t + 1);
  }, []);

  // ---- Membership helpers (memoized as callbacks bound to uid) ----
  const isArchivedForMe = useCallback(
    (plan: Plan) => plan.archivedBy?.includes(uid) === true,
    [uid]
  );
  const isPinnedForMe = useCallback(
    (plan: Plan) => plan.pinnedBy?.includes(uid) === true,
    [uid]
  );

  // ---- Actions ----
  const handleArchive = useCallback(
    async (planId: string) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      try {
        await updateDoc(doc(db, 'plans', planId), { archivedBy: arrayUnion(uid) });
        showToast('Plan archived', 'success', {
          label: 'Undo',
          onPress: () => {
            updateDoc(doc(db, 'plans', planId), { archivedBy: arrayRemove(uid) })
              .catch(() => showToast('Couldn’t undo', 'error'));
          },
        });
      } catch {
        showToast('Failed to archive plan', 'error');
      }
    },
    [uid, showToast]
  );

  const handleUnarchive = useCallback(
    async (planId: string) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      try {
        await updateDoc(doc(db, 'plans', planId), { archivedBy: arrayRemove(uid) });
        showToast('Plan restored');
      } catch {
        showToast('Failed to restore plan', 'error');
      }
    },
    [uid, showToast]
  );

  const handlePin = useCallback(
    async (planId: string) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      try {
        await updateDoc(doc(db, 'plans', planId), { pinnedBy: arrayUnion(uid) });
        showToast('Plan pinned');
      } catch {
        showToast('Failed to pin plan', 'error');
      }
    },
    [uid, showToast]
  );

  const handleUnpin = useCallback(
    async (planId: string) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      try {
        await updateDoc(doc(db, 'plans', planId), { pinnedBy: arrayRemove(uid) });
        showToast('Plan unpinned');
      } catch {
        showToast('Failed to unpin plan', 'error');
      }
    },
    [uid, showToast]
  );

  const handleDeletePlan = useCallback(
    (item: Plan) => {
      Alert.alert('Delete Plan', 'This cannot be undone.', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            try {
              await deleteDoc(doc(db, 'plans', item.id));
              showToast('Plan deleted');
            } catch {
              showToast('Failed to delete plan', 'error');
            }
          },
        },
      ]);
    },
    [showToast]
  );

  const handleLeavePlan = useCallback(
    (item: Plan) => {
      Alert.alert('Leave Plan', 'You will be removed from this plan.', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Leave',
          style: 'destructive',
          onPress: async () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
            try {
              await updateDoc(doc(db, 'plans', item.id), leavePlanFields(uid));
              showToast('Left plan');
            } catch {
              showToast('Failed to leave plan', 'error');
            }
          },
        },
      ]);
    },
    [uid, showToast]
  );

  // ---- Context sheet ----
  const showContextMenu = useCallback((plan: Plan) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setContextPlan(plan);
  }, []);
  const hideContextMenu = useCallback(() => setContextPlan(null), []);
  const handleShareInvite = useCallback((p: Plan) => {
    if (!p.inviteCode) return;
    Share.share({ message: inviteShareMessage(p.title, p.inviteCode) }).catch(() => {});
  }, []);

  // ---- Navigation helpers ----
  const openPlan = useCallback(
    (id: string) => router.push({ pathname: '/plan-detail', params: { id } }),
    [router]
  );
  const openChat = useCallback(
    (id: string, title: string) =>
      router.push({ pathname: '/chat', params: { planId: id, planTitle: title } }),
    [router]
  );
  const openCreatePlan = useCallback(() => router.push('/create-plan'), [router]);

  // The squad you planned with most recently (else your newest), for the
  // empty state's "Plan something with …".
  const [squads, setSquads] = useState<Squad[]>([]);
  useEffect(() => (uid ? subscribeSquads(uid, setSquads) : undefined), [uid]);
  const lastSquad = useMemo(() => {
    const used = plans.map((p: any) => p.squadId as string | undefined).filter(Boolean);
    return squads.find((s) => s.id === used[0])
      ?? squads.find((s) => used.includes(s.id))
      ?? [...squads].sort((a, b) => b.createdAtMs - a.createdAtMs)[0]
      ?? null;
  }, [plans, squads]);
  const planWithSquad = useCallback(() => {
    if (!lastSquad) { openCreatePlan(); return; }
    router.push({
      pathname: '/create-plan',
      params: planPrefill({ invite: lastSquad.members.filter((m) => m !== uid), inviteLabel: `${lastSquad.name} squad`, squadId: lastSquad.id }),
    } as any);
  }, [lastSquad, uid, router, openCreatePlan]);

  // ---- Filtered + sorted list ----
  const filteredPlans = useMemo(() => {
    const term = search.trim().toLowerCase();
    return plans
      .filter((p) => {
        const archived = p.archivedBy?.includes(uid) === true;
        if (filter === 'archived') return archived;
        if (archived) return false;
        // Over plans move to History (profile → History); nothing is deleted.
        if (isPastPlan(p)) return false;
        if (filter === 'all') return true;
        return p.status === filter;
      })
      .filter((p) => !term || (p.title || '').toLowerCase().includes(term))
      .sort((a, b) => {
        const aPinned = a.pinnedBy?.includes(uid) ? 1 : 0;
        const bPinned = b.pinnedBy?.includes(uid) ? 1 : 0;
        return bPinned - aPinned;
      });
  }, [plans, filter, search, uid]);

  const hasPastPlans = useMemo(() => plans.some((p) => isPastPlan(p)), [plans]);

  const keyExtractor = useCallback((item: Plan) => item.id, []);

  const renderPlanItem = useCallback(
    ({ item, index }: { item: Plan; index: number }) => (
      <SwipeablePlanCard
        item={item}
        index={index}
        uid={uid}
        isArchived={isArchivedForMe(item)}
        isPinned={isPinnedForMe(item)}
        onPress={openPlan}
        onLongPress={showContextMenu}
        onArchive={handleArchive}
        onUnarchive={handleUnarchive}
        onDelete={handleDeletePlan}
        onLeave={handleLeavePlan}
        onPin={handlePin}
        onUnpin={handleUnpin}
        peek={peekFirst && index === 0}
      />
    ),
    [
      peekFirst,
      uid,
      isArchivedForMe,
      isPinnedForMe,
      openPlan,
      showContextMenu,
      handleArchive,
      handleUnarchive,
      handleDeletePlan,
      handleLeavePlan,
      handlePin,
      handleUnpin,
    ]
  );

  const greeting = useMemo(getGreeting, []);
  const firstName = displayName.split(' ')[0];
  const avatarLetter = firstName ? firstName[0].toUpperCase() : '?';

  const showFriendCarousel = friendPlans.length > 0 && !search && filter === 'all';

  // Plans waiting on your answer: the swipe deck at the top.
  const waiting = useMemo(() => awaitingMe(plans, uid), [plans, uid]);
  const handleAnswer = useCallback(async (p: Plan, choice: RsvpChoice) => {
    try {
      const { confirmed, next } = await setRsvp(p, uid, choice);
      showToast(confirmed ? `"${p.title}" is on!` : next === 'in' ? "You're in" : next === 'out' ? "Marked can't make it" : 'Answer cleared');
    } catch (e) {
      showToast("Couldn't save that", 'error');
      throw e;
    }
  }, [uid, showToast]);

  // Everything under the top bar scrolls with the plans (not pinned in place).
  const listHeader = (
    <View style={styles.listHeader}>
      {!search && filter === 'all' && (
        <WaitingDeck plans={waiting} onAnswer={handleAnswer} onOpen={openPlan} />
      )}
      <View style={styles.greetingWrap}>
        {/* Greeting row */}
        <View style={styles.greetingRow}>
          <View style={styles.greetingTextWrap}>
            <Text style={styles.greetingLine}>{greeting},</Text>
            <Text style={styles.greetingName} numberOfLines={1}>
              {firstName || 'there'}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.avatarCircle}
            onPress={() => router.push('/profile')}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Open profile"
          >
            <Avatar
              testID="home-avatar"
              name={displayName}
              uploadUrl={photoURL || undefined}
              gifUrl={avatarGifUrl}
              stillUrl={avatarStillUrl}
              decorationId={decorationId}
              imageStyle={styles.avatarImage}
              fallbackStyle={styles.avatarFallback}
              initialStyle={styles.avatarLetter}
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* December: your year in plans */}
      <WrappedBanner />

      {/* Free tonight / this weekend + who else is (→ planner) */}
      <FreeNowBar />

      {/* Filter pills */}
      <View style={styles.pillsWrapper}>
        <CategoryPillRow
          pills={FILTER_PILLS}
          selected={filter}
          onSelect={(v) => setFilter(v as StatusFilter)}
        />
      </View>

      {/* Search bar */}
      <View style={styles.searchContainer}>
        <Ionicons name="search-outline" size={18} color={Colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search plans..."
          placeholderTextColor={Colors.textMuted}
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="never"
        />
        {search.length > 0 && (
          <TouchableOpacity
            onPress={() => setSearch('')}
            hitSlop={HIT_SLOP}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
          >
            <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      {/* Friends' plans carousel */}
      {showFriendCarousel && (
        <View style={styles.friendSection}>
          <Text style={styles.sectionLabel}>Friends&apos; Plans</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.friendScroll}
          >
            {friendPlans.map((item) => (
              <FriendPlanCard key={item.id} item={item} onPress={openPlan} />
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );

  // ------------------------------------------------------------------------
  // Render
  // ------------------------------------------------------------------------
  return (
    <ScreenWrapper>
      <Intro visible={showOnboarding} onDone={handleOnboardingDone} />

      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View style={styles.brand}>
            <AppLogo size={30} decorative />
            <Text style={styles.appTitle}>Quorum</Text>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={[styles.iconBtn, styles.iconBtnGhost]}
              onPress={() => router.push('/social' as any)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Friends"
              hitSlop={HIT_SLOP}
            >
              <Ionicons name="people-outline" size={22} color={Colors.textSecondary} />
              {friendRequests > 0 && <NotificationDot count={friendRequests} style={styles.headerDot} />}
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.iconBtn, styles.iconBtnGhost]}
              onPress={() => router.push('/inbox' as any)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Messages"
              hitSlop={HIT_SLOP}
            >
              <Ionicons name="chatbubble-ellipses-outline" size={22} color={Colors.textSecondary} />
              {hasUnreadDMs && <NotificationDot style={styles.headerDot} />}
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.iconBtn, styles.iconBtnGhost]}
              onPress={() => router.push('/activity')}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Notifications"
              hitSlop={HIT_SLOP}
            >
              <Ionicons name="notifications-outline" size={22} color={Colors.textSecondary} />
            </TouchableOpacity>
          </View>
        </View>

      </View>

      {/* Plan list: the greeting, Free?, filters and search scroll away with it */}
        <FlatList
          data={loading ? NO_PLANS : filteredPlans}
          ListHeaderComponent={listHeader}
          ListFooterComponent={
            !loading && hasPastPlans && filter !== 'archived' ? (
              <TouchableOpacity style={styles.historyLink} onPress={() => router.push('/history' as any)}
                accessibilityRole="button" accessibilityLabel="See your past plans">
                <Ionicons name="time-outline" size={16} color={Colors.textSecondary} />
                <Text style={styles.historyLinkText}>Past plans are in History</Text>
              </TouchableOpacity>
            ) : null
          }
          keyExtractor={keyExtractor}
          removeClippedSubviews
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.listContent}
          initialNumToRender={6}
          maxToRenderPerBatch={8}
          windowSize={9}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={Colors.text}
              colors={[Colors.text]}
            />
          }
          ListEmptyComponent={
            loading ? (
              <View style={styles.skeletonWrap}>
                {SKELETON_KEYS.map((k) => (
                  <PlanCardSkeleton key={k} />
                ))}
              </View>
            ) : filter === 'all' && !search ? (
              lastSquad ? (
                <EmptyState
                  icon="calendar-outline"
                  title="No plans yet"
                  body="Get something on the go. Your squad's a tap away."
                  primary={{ label: `Plan something with ${lastSquad.name}`, onPress: planWithSquad }}
                  secondary={{ label: 'Create a plan', onPress: openCreatePlan }}
                />
              ) : (
                <FirstRunEmptyState onCreate={openCreatePlan} onProfile={() => router.push('/profile')} />
              )
            ) : (
              <FilteredEmptyState search={search} filter={filter} />
            )
          }
          renderItem={renderPlanItem}
        />

      {/* Long-press context sheet */}
      <ContextSheet
        plan={contextPlan}
        uid={uid}
        isPinned={contextPlan ? isPinnedForMe(contextPlan) : false}
        isArchived={contextPlan ? isArchivedForMe(contextPlan) : false}
        onClose={hideContextMenu}
        onView={openPlan}
        onChat={openChat}
        onPin={handlePin}
        onUnpin={handleUnpin}
        onArchive={handleArchive}
        onUnarchive={handleUnarchive}
        onDelete={handleDeletePlan}
        onLeave={handleLeavePlan}
        onShare={handleShareInvite}
        onRsvp={(p, c) => { handleAnswer(p, c).catch(() => {}); }}
      />
    </ScreenWrapper>
  );
}

// ---------------------------------------------------------------------------
// Styles — Monochrome design system
// ---------------------------------------------------------------------------

const NO_PLANS: Plan[] = [];

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  // The greeting (now scrolls with the list) keeps the header's side padding.
  greetingWrap: { paddingHorizontal: Spacing.container, paddingTop: Spacing.md, paddingBottom: Spacing.sm },
  // Inside the list (which pads its sides for the cards): undo that for the header.
  listHeader: { marginHorizontal: -Spacing.container },
  // Header
  header: {
    paddingHorizontal: Spacing.container,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    backgroundColor: Colors.backgroundAlt,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs + 2 },
  appTitle: {
    fontSize: FontSize.xl,
    fontWeight: FontWeight.black,
    color: Colors.text,
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 2,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Ghost variant: header icons recede (the tab bar's centre + is the one primary).
  iconBtnGhost: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
  },
  // Nudge the notification badge inward from the 44px icon button's corner so it
  // hugs the icon glyph rather than floating in the empty corner.
  headerDot: { top: 6, right: 6 },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  greetingTextWrap: { flex: 1 },
  greetingLine: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    fontWeight: FontWeight.medium,
    letterSpacing: 0.1,
  },
  greetingName: {
    fontSize: FontSize.xxl,
    fontWeight: FontWeight.black,
    color: Colors.text,
    letterSpacing: -0.8,
    marginTop: 2,
  },
  // No overflow:'hidden' — a decoration frame extends past the circle; the
  // photo and fallback are round on their own.
  historyLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    paddingVertical: Spacing.lg,
  },
  historyLinkText: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, color: Colors.textSecondary, textDecorationLine: 'underline' },
  avatarCircle: {
    width: 50,
    height: 50,
    borderRadius: Radius.round,
    borderWidth: 2,
    borderColor: Colors.primaryBorder,
  },
  avatarImage: { width: '100%', height: '100%', borderRadius: Radius.round },
  avatarFallback: {
    width: '100%',
    height: '100%',
    borderRadius: Radius.round,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primary,
  },
  avatarLetter: {
    fontSize: FontSize.lg,
    fontWeight: FontWeight.black,
    color: Colors.background,
  },

  // Filter pills
  pillsWrapper: { paddingVertical: Spacing.sm },

  // Search
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: Spacing.container,
    marginBottom: Spacing.sm,
    // An underline, not a box — the site's inputs.
    borderBottomWidth: 2,
    borderBottomColor: Colors.border,
    paddingVertical: 2,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    color: Colors.text,
    fontSize: FontSize.md,
    paddingVertical: 12,
  },

  // Friends carousel
  friendSection: {
    paddingTop: Spacing.xs,
    paddingBottom: Spacing.sm,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: FontWeight.heavy,
    color: Colors.textSecondary,
    paddingHorizontal: Spacing.container,
    marginBottom: Spacing.sm,
    marginTop: Spacing.lg,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  friendScroll: {
    paddingHorizontal: Spacing.container,
    gap: 10,
    paddingVertical: 4,
  },

  // Plan list
  skeletonWrap: {},
  listContent: {
    paddingHorizontal: Spacing.container,
    paddingBottom: 110,
    flexGrow: 1,
  },
});
