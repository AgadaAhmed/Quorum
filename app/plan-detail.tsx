import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Image,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import * as Haptics from 'expo-haptics';
import { useRouter, useLocalSearchParams } from 'expo-router';
import PlanCover from '../components/PlanCover';
import {
  doc,
  onSnapshot,
  updateDoc,
  arrayUnion,
  arrayRemove,
  deleteDoc,
  deleteField,
  getDoc,
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, db, storage } from '../lib/firebase';
import { getPrivateProfile } from '../lib/privateProfile';
import { inviteShareMessage, inviteWebLink } from '../lib/invite';
import * as Clipboard from 'expo-clipboard';
import ScreenWrapper from '../components/ScreenWrapper';
import QuorumBurst, { type QuorumBurstRef } from '../components/motion/QuorumBurst';
import SkeletonCard from '../components/SkeletonLoader';
import QuorumProgressBar from '../components/QuorumProgressBar';
import AnimatedCard from '../components/AnimatedCard';
import { useToast } from '../components/Toast';
import ReportModal from '../components/ReportModal';
import StarRating from '../components/StarRating';
import SafetyTimerModal from '../components/SafetyTimerModal';
import MomentsGallery from '../components/MomentsGallery';
import { hasScamKeywords } from '../lib/scamDetection';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/ThemeContext';
import { Ionicons } from '@expo/vector-icons';
import ReactionButton from '../components/plan-detail/ReactionButton';
import ReactionBar from '../components/plan-detail/ReactionBar';
import ReactionsSheet from '../components/chat/ReactionsSheet';
import SosSheet from '../components/sos/SosSheet';

import StickerPicker from '../components/StickerPicker';
import StickerMessage, { type StickerRef } from '../components/chat/StickerMessage';
import BringList from '../components/plan-detail/BringList';
import VenueChecks from '../components/plan-detail/VenueChecks';
import PlaylistCard from '../components/plan-detail/PlaylistCard';
import QrJoinModal from '../components/plan-detail/QrJoinModal';
import { shareStoryCard } from '../lib/storyShare';
import MomentDropBanner from '../components/plan-detail/MomentDropBanner';
import TicketsCard from '../components/plan-detail/TicketsCard';
import StopsCard from '../components/plan-detail/StopsCard';
import AddToPlan, { type ExtraKey } from '../components/plan-detail/AddToPlan';
import { useBringItems, useTickets } from '../hooks/usePlanExtras';
import { drivers as liftDrivers } from '../lib/liftsCore';
import { stopsOf } from '../lib/stopsCore';
import { useBusy } from '../lib/calendarBusy';
import { clashLine, clashWith, freeOptionIds } from '../lib/calendarCore';
import { planDateLabel, planStartMs } from '../lib/mapCore';
import PollTab from '../components/plan-detail/PollTab';
import SOSModal from '../components/plan-detail/SOSModal';
import EditPlanModal from '../components/plan-detail/EditPlanModal';
import {
  Notifications,
  REACTIONS,
  REACTION_ICON,
  DetailTab,
  VisibleTab,
  Friend,
  CommentEntry,
  ONE_DAY_MS,
  AVATAR_OVERLAP,
  MAX_VISIBLE_AVATARS,
  HIT_SLOP,
  formatTimeAgo,
} from '../components/plan-detail/shared';
import { sendFriendRequest, canSendFriendRequest } from '../lib/friendActions';
import Avatar from '../components/Avatar';
import OrbitLoader from '../components/motion/OrbitLoader';
import RollingNumber from '../components/motion/RollingNumber';
import { openInMaps } from '../lib/openInMaps';
import FloatUp from '../components/motion/FloatUp';
import TimeOptionsCard, { type Person } from '../components/plan-detail/TimeOptionsCard';
import WaitlistCard from '../components/plan-detail/WaitlistCard';
import GuestsStepper from '../components/plan-detail/GuestsStepper';
import OnMyWayCard from '../components/plan-detail/OnMyWayCard';
import CalendarPrompt from '../components/plan-detail/CalendarPrompt';
import DidItHappenCard from '../components/plan-detail/DidItHappenCard';
import WeatherChip from '../components/plan-detail/WeatherChip';
import PickPlaceCard from '../components/plan-detail/PickPlaceCard';
import LiftsCard from '../components/plan-detail/LiftsCard';
import SurpriseBanner from '../components/plan-detail/SurpriseBanner';
import ChipInCard from '../components/plan-detail/ChipInCard';
import LastTime from '../components/plan-detail/LastTime';
import {
  callableCode,
  canNudge,
  clearMember,
  guestCount,
  isTimeUnlocked,
  joinWaitlist,
  joinWouldQueue,
  leaveWaitlist,
  lockedOption,
  lockPlanTime,
  nudgeFriend,
  onMyWayAvailable,
  optionLabel,
  setAvailability,
  setPlusOnes,
  subscribeMembers,
  waitlistPosition,
  type PlanMember,
} from '../lib/coordination';
import { addOrUpdatePlanEvent, calendarPromptState, dismissCalendarPrompt } from '../lib/planCalendar';
import { activeTrip, stopTrip } from '../lib/onMyWay';
import { leavePlanFields, setRsvp } from '../lib/rsvp';
import { rsvpCounts, rsvpOf, type RsvpChoice } from '../lib/rsvpCore';
import StickyVoteBar, { VOTE_BAR_SPACE } from '../components/plan-detail/StickyVoteBar';
import QuorumTakeover from '../components/QuorumTakeover';
import { hasSeenQuorum, markQuorumSeen } from '../lib/quorumSeen';

const ALL_REACTIONS = '__all__';

export default function PlanDetailScreen() {
  const router = useRouter();
  const { id, onMyWay: onMyWayParam, tab: tabParam } = useLocalSearchParams<{ id: string; onMyWay?: string; tab?: string }>();
  const { showToast } = useToast();
  const [plan, setPlan] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [participantNames, setParticipantNames] = useState<Record<string, string>>({});
  const [participantAvatars, setParticipantAvatars] = useState<
    Record<string, { avatarUrl?: string; avatarGifUrl?: string; avatarStillUrl?: string; decorationId?: string | null }>
  >({});
  const [friends, setFriends] = useState<Friend[]>([]);
  const [showInvite, setShowInvite] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  // Phase 5: the join QR code, and the tall share card for Status / stories.
  const [showQr, setShowQr] = useState(false);
  const [sharingStory, setSharingStory] = useState(false);
  const [voting, setVoting] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [hostRating, setHostRating] = useState(0);
  const [submittingRating, setSubmittingRating] = useState(false);
  const [creatorName, setCreatorName] = useState('');
  const [creatorUsername, setCreatorUsername] = useState('');
  const [activeTab, setActiveTab] = useState<DetailTab>('Overview');
  // Participants I've sent a friend request to this session (optimistic — flips
  // the row's button to a "Requested" state so it can't be tapped twice).
  const [sentFriendReqs, setSentFriendReqs] = useState<Set<string>>(new Set());
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);

  const visibleTabs = useMemo(() => {
    const tabs: VisibleTab[] = [{ key: 'Overview', label: 'Overview' }];
    if (plan?.poll?.question) tabs.push({ key: 'Poll', label: 'Poll' });
    tabs.push({ key: 'Chat', label: 'Chat' });
    if (plan?.status === 'confirmed') tabs.push({ key: 'Moments', label: 'Moments' });
    return tabs;
  }, [plan?.poll?.question, plan?.status]);

  useEffect(() => {
    if (!visibleTabs.some((t) => t.key === activeTab)) {
      setActiveTab('Overview');
    }
  }, [visibleTabs, activeTab]);
  // Opened from a notification for one tab (e.g. new album photos): switch once
  // the plan has loaded and the tab exists.
  const tabParamApplied = useRef(false);
  useEffect(() => {
    if (tabParamApplied.current || !tabParam) return;
    const wanted = visibleTabs.find((t) => t.key === tabParam);
    if (wanted) {
      tabParamApplied.current = true;
      setActiveTab(wanted.key as DetailTab);
    }
  }, [tabParam, visibleTabs]);

  // Safety features
  const [timerActive, setTimerActive] = useState(false);
  const [timerEndsAt, setTimerEndsAt] = useState<number>(0);
  const [timerNotifId, setTimerNotifId] = useState<string>('');
  const [timerCountdown, setTimerCountdown] = useState('');
  const [showSafetyTimer, setShowSafetyTimer] = useState(false);
  const [showSOS, setShowSOS] = useState(false);
  const [showSosSheet, setShowSosSheet] = useState(false);
  const [emergencyContact, setEmergencyContact] = useState<{ name: string; phone: string } | null>(null);

  const burstRef = useRef<QuorumBurstRef>(null);
  // Bumped on each of *your* votes to replay the "+1" rising off the count.
  const [plusOneKey, setPlusOneKey] = useState(0);
  const [reactionBarOpen, setReactionBarOpen] = useState(false);
  // Who reacted: null = closed, ALL_REACTIONS = the All tab, else one reaction's tab.
  const [reactionsSheetKey, setReactionsSheetKey] = useState<string | null>(null);
  const [showStickerPicker, setShowStickerPicker] = useState(false);

  const [uid, setUid] = useState(auth.currentUser?.uid || '');

  // Coordination: everyone's record in the plan (times, +1s, on my way).
  const [members, setMembers] = useState<PlanMember[]>([]);
  const [timeBusy, setTimeBusy] = useState(false);
  const [waitBusy, setWaitBusy] = useState(false);
  const [nudged, setNudged] = useState<Set<string>>(new Set());
  const [calendarPrompt, setCalendarPrompt] = useState<'add' | 'update' | null>(null);

  useEffect(() => {
    return onAuthStateChanged(auth, (u) => setUid(u?.uid || ''));
  }, []);

  const fetchParticipantNames = useCallback(async (participantIds: string[]) => {
    if (!participantIds.length) return;
    const names: Record<string, string> = {};
    const avatars: Record<string, { avatarUrl?: string; avatarGifUrl?: string; avatarStillUrl?: string; decorationId?: string | null }> = {};
    await Promise.all(
      participantIds.map(async (pid) => {
        try {
          const snap = await getDoc(doc(db, 'users', pid));
          const data = snap.data();
          names[pid] = data?.displayName || data?.username || 'Unknown';
          avatars[pid] = {
            avatarUrl: data?.avatarUrl,
            avatarGifUrl: data?.avatarGifUrl,
            avatarStillUrl: data?.avatarStillUrl,
            decorationId: data?.decorationId ?? null,
          };
        } catch {
          names[pid] = 'Unknown';
        }
      })
    );
    setParticipantNames((prev) => ({ ...prev, ...names }));
    setParticipantAvatars((prev) => ({ ...prev, ...avatars }));
  }, []);

  useEffect(() => {
    if (!id) return;
    const unsub = onSnapshot(
      doc(db, 'plans', id),
      (snap) => {
        if (!snap.exists()) {
          setPlan(null);
          setLoading(false);
          return;
        }
        const data = { id: snap.id, ...snap.data() };
        setPlan(data);
        setLoading(false);
        fetchParticipantNames((data as any).participants || []);
      },
      () => setLoading(false)
    );
    return unsub;
  }, [id, fetchParticipantNames]);

  // Member records are readable by the people in the plan only.
  const inPlan = !!plan && !!uid && (plan.participants?.includes(uid) || plan.createdBy === uid);
  useEffect(() => {
    if (!id || !inPlan) { setMembers([]); return; }
    return subscribeMembers(id, setMembers);
  }, [id, inPlan]);

  // Calendar: offer it once the plan has a confirmed time, or when that time moves.
  const confirmedStart = plan?.status === 'confirmed' ? plan?.dateTimestamp : null;
  useEffect(() => {
    if (!plan?.id || !inPlan || !confirmedStart) { setCalendarPrompt(null); return; }
    let live = true;
    calendarPromptState({ id: plan.id, dateTimestamp: confirmedStart })
      .then((s) => { if (live) setCalendarPrompt(s); })
      .catch(() => {});
    return () => { live = false; };
  }, [plan?.id, inPlan, confirmedStart]);

  useEffect(() => {
    if (!uid) return;
    getDoc(doc(db, 'users', uid)).then(async (snap) => {
      const friendIds: string[] = snap.data()?.friends || [];
      if (friendIds.length === 0) return;
      const friendDocs = await Promise.all(friendIds.map((fid) => getDoc(doc(db, 'users', fid))));
      setFriends(friendDocs.map((d) => ({ id: d.id, ...d.data() } as Friend)));
    });
  }, [uid]);

  useEffect(() => {
    if (!plan?.createdBy) return;
    getDoc(doc(db, 'users', plan.createdBy)).then((snap) => {
      setCreatorName(snap.data()?.displayName || 'the host');
      setCreatorUsername(snap.data()?.username || '');
    });
  }, [plan?.createdBy]);

  // Load safety timer + emergency contact on mount
  useEffect(() => {
    if (!uid) return;
    getDoc(doc(db, 'users', uid)).then((snap) => {
      const data = snap.data();
      const timer = data?.safetyTimer;
      if (timer && timer.endsAt > Date.now()) {
        setTimerActive(true);
        setTimerEndsAt(timer.endsAt);
        setTimerNotifId(timer.notificationId || '');
      }
    });
    getPrivateProfile(uid)
      .then((p) => setEmergencyContact(p.emergencyContact || null))
      .catch(() => {});
  }, [uid]);

  useEffect(() => {
    if (!auth.currentUser) router.replace('/(auth)/login');
  }, [router]);

  // Countdown interval for safety timer
  useEffect(() => {
    if (!timerActive || !timerEndsAt) return;
    const tick = () => {
      const remaining = timerEndsAt - Date.now();
      if (remaining <= 0) {
        setTimerCountdown('00:00');
        return;
      }
      const totalSecs = Math.floor(remaining / 1000);
      const hrs = Math.floor(totalSecs / 3600);
      const mins = Math.floor((totalSecs % 3600) / 60);
      const secs = totalSecs % 60;
      if (hrs > 0) {
        setTimerCountdown(`${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`);
      } else {
        setTimerCountdown(`${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`);
      }
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [timerActive, timerEndsAt]);

  // Pre-event safety notification: schedule 24h-before notification for confirmed public plans
  useEffect(() => {
    if (!plan || !uid || !id) return;
    if (plan.status !== 'confirmed') return;
    if (!plan.isPublic) return;
    if (!plan.participants?.includes(uid)) return;
    if (!plan.date) return;

    const schedulePreEventNotif = async () => {
      const eventDate = new Date(plan.date);
      if (isNaN(eventDate.getTime())) return;
      const notifAt = eventDate.getTime() - ONE_DAY_MS;
      if (notifAt <= Date.now()) return;

      const userRef = doc(db, 'users', uid);
      const snap = await getDoc(userRef);
      const safetyNotifs: Record<string, boolean> = snap.data()?.safetyNotifs || {};
      if (safetyNotifs[id]) return;

      await Notifications.scheduleNotificationAsync({
        content: {
          title: `Plan tomorrow: ${plan.title}`,
          body: 'Meet in a public place, tell someone where you\'re going, keep your phone charged. Stay safe!',
          data: { planId: id },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(notifAt),
        },
      });
      await updateDoc(userRef, { [`safetyNotifs.${id}`]: true });
    };

    schedulePreEventNotif().catch(() => {});
    // Deps are the exact plan fields this effect reads; depending on the whole
    // `plan` object would re-run it (an extra getDoc) on every snapshot update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan?.status, plan?.isPublic, plan?.participants, plan?.date, plan?.title, id, uid]);

  const [takeover, setTakeover] = useState(false);
  const openTakeover = useCallback(() => {
    if (plan?.id) markQuorumSeen(plan.id);
    setTakeover(true);
  }, [plan?.id]);

  // Everyone else sees "Quorum reached" the first time they open the plan
  // after it confirms (not the people who said they can't make it).
  useEffect(() => {
    if (!plan?.id || plan.status !== 'confirmed' || !uid) return;
    if (!plan.participants?.includes(uid) || plan.declines?.includes(uid)) return;
    let live = true;
    hasSeenQuorum(plan.id).then((seen) => { if (live && !seen) openTakeover(); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan?.id, plan?.status, uid, openTakeover]);

  const handleRsvp = async (choice: RsvpChoice) => {
    if (!plan || voting) return;
    setVoting(true);
    try {
      const wasIn = rsvpOf(plan, uid) === 'in';
      const { next, confirmed } = await setRsvp(plan, uid, choice);
      if (next === 'in' && !wasIn) setPlusOneKey((k) => k + 1);
      if (confirmed) openTakeover();
    } catch {
      showToast(choice === 'in' ? 'Failed to register vote' : "Couldn't save that", 'error');
    } finally {
      setVoting(false);
    }
  };

  const handleReact = useCallback(async (emoji: string) => {
    if (!plan) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const reactionKey = `reactions.${emoji}`;
    const currentReactions: string[] = plan.reactions?.[emoji] || [];
    const hasReacted = currentReactions.includes(uid);
    try {
      await updateDoc(doc(db, 'plans', plan.id), {
        [reactionKey]: hasReacted ? arrayRemove(uid) : arrayUnion(uid),
      });
    } catch {
      showToast('Failed to react', 'error');
    }
  }, [plan, uid, showToast]);

  const handleInvite = async (friendId: string) => {
    if (!plan) return;
    // Only the creator can invite; friendId must be in the user's actual friends list
    if (plan.createdBy !== uid) { showToast('Only the creator can invite', 'error'); return; }
    if (!friends.find((f) => f.id === friendId)) { showToast('You can only invite your friends', 'error'); return; }
    Haptics.selectionAsync();
    try {
      await updateDoc(doc(db, 'plans', plan.id), { participants: arrayUnion(friendId) });
      showToast('Friend invited!');
    } catch {
      showToast('Failed to invite friend', 'error');
    }
  };

  // Send a friend request to another participant straight from the plan roster.
  // Optimistically flips the row to "Requested"; rolls back on failure. The
  // recipient gets the standard "New friend request" push via onUserUpdate.
  const handleAddFriend = async (pid: string, name: string) => {
    if (!uid || sentFriendReqs.has(pid)) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSentFriendReqs((prev) => new Set(prev).add(pid));
    try {
      await sendFriendRequest(uid, pid);
      showToast(`Friend request sent to ${name}`);
    } catch {
      setSentFriendReqs((prev) => {
        const next = new Set(prev);
        next.delete(pid);
        return next;
      });
      showToast('Failed to send request', 'error');
    }
  };

  const handleDelete = () => {
    Alert.alert('Delete Plan', 'Are you sure? This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          try {
            await deleteDoc(doc(db, 'plans', plan.id));
            router.replace('/(tabs)');
          } catch {
            showToast('Failed to delete plan', 'error');
          }
        },
      },
    ]);
  };

  const handleLeave = () => {
    Alert.alert('Leave Plan', 'You will be removed from this plan.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave', style: 'destructive',
        onPress: async () => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
          try {
            await updateDoc(doc(db, 'plans', plan.id), leavePlanFields(uid));
            // My times, +1s and any "on my way" go with me; a spot may open
            // for the waitlist (the server moves the next person in).
            const trip = await activeTrip();
            if (trip?.planId === plan.id) await stopTrip();
            await clearMember(plan.id, uid);
            router.replace('/(tabs)');
          } catch {
            showToast('Failed to leave plan', 'error');
          }
        },
      },
    ]);
  };

  const handleArchive = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await updateDoc(doc(db, 'plans', plan.id), { archivedBy: arrayUnion(uid) });
      showToast('Plan archived');
      router.replace('/(tabs)');
    } catch {
      showToast('Failed to archive plan', 'error');
    }
  };

  // One calendar entry per plan (with the venue and a link back); a moved
  // time updates it instead of adding another.
  const handleAddToCalendar = async () => {
    if (!plan?.dateTimestamp) { showToast('No date set for this plan', 'error'); return; }
    try {
      const result = await addOrUpdatePlanEvent(plan);
      if (result === 'denied') { showToast('Calendar access denied', 'error'); return; }
      if (result === 'no-calendar') { showToast('No writable calendar found', 'error'); return; }
      if (result === 'no-time') { showToast('No date set for this plan', 'error'); return; }
      setCalendarPrompt(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast(result === 'updated' ? 'Calendar updated' : 'Added to your calendar!');
    } catch {
      showToast('Failed to add to calendar', 'error');
    }
  };

  const handleDismissCalendar = () => {
    setCalendarPrompt(null);
    if (plan?.id) dismissCalendarPrompt(plan.id);
  };

  // ── Coordination ──
  const personOf = useCallback((pid: string): Person => ({
    name: participantNames[pid] || 'Someone',
    ...(participantAvatars[pid] ?? {}),
  }), [participantNames, participantAvatars]);

  const handleToggleTime = async (optionId: string) => {
    if (!plan || !uid) return;
    const mine = members.find((m) => m.uid === uid)?.availability ?? [];
    const next = mine.includes(optionId) ? mine.filter((x) => x !== optionId) : [...mine, optionId];
    Haptics.selectionAsync().catch(() => {});
    setTimeBusy(true);
    try {
      await setAvailability(plan.id, uid, next);
    } catch {
      showToast('Couldn\'t save your times', 'error');
    } finally {
      setTimeBusy(false);
    }
  };

  // Extras (bring list, lifts, playlist, tickets, stops): a card only once it's in
  // use; the rest sit in one "Add to this plan" row instead of empty cards.
  const bringItems = useBringItems(plan?.id);
  const myTickets = useTickets(plan?.id, uid);
  const [openedExtras, setOpenedExtras] = useState<Partial<Record<ExtraKey, boolean>>>({});
  const extraStart = planStartMs(plan?.startAt) ?? planStartMs(plan?.dateTimestamp);
  const extrasLive = !!plan && plan.status !== 'cancelled' && (extraStart == null || extraStart > Date.now() - 6 * 3600_000);
  const inThisPlan = !!plan && (plan.participants?.includes(uid) || plan.createdBy === uid);
  const hasExtra: Record<ExtraKey, boolean> = {
    bring: bringItems.length > 0,
    playlist: !!plan?.playlist?.url,
    tickets: myTickets.length > 0,
    stops: !!plan && stopsOf(plan).length >= 2,
    lifts: !!plan && (liftDrivers(members, plan.participants || []).length > 0 || members.some((m) => m.uid === uid && !!(m as any).rideWith)),
  };
  const showExtra = (k: ExtraKey) => hasExtra[k] || !!openedExtras[k];
  const addableExtras = (['bring', 'lifts', 'playlist', 'tickets', 'stops'] as ExtraKey[]).filter((k) =>
    !showExtra(k) && extrasLive && inThisPlan
    && (k !== 'stops' || plan?.createdBy === uid)
    && (k !== 'tickets' && k !== 'lifts' ? true : plan?.participants?.includes(uid)));

  // Calendar clashes (on this phone only, when turned on in Settings).
  const busyBlocks = useBusy();
  const clashFor = useMemo(
    () => (busyBlocks ? (startMs: number) => { const c = clashWith(busyBlocks, startMs); return c ? clashLine(c) : null; } : undefined),
    [busyBlocks],
  );
  const handleTickFree = async () => {
    if (!plan || !uid || !busyBlocks) return;
    const free = freeOptionIds((plan.timeOptions || []).map((o: any) => ({ id: o.id, startMs: planStartMs(o.start) })), busyBlocks);
    if (!free.length) return showToast('Your calendar’s busy for all of these', 'info');
    setTimeBusy(true);
    try {
      await setAvailability(plan.id, uid, free);
      showToast(`Ticked ${free.length} ${free.length === 1 ? 'time' : 'times'}. Change any you like`);
    } catch {
      showToast('Couldn\'t save your times', 'error');
    } finally {
      setTimeBusy(false);
    }
  };

  const handleLockTime = (optionId: string, label: string) => {
    if (!plan) return;
    Alert.alert(`Lock ${label}?`, 'Everyone in the plan is told it\'s on. People who can\'t make it stay in the plan.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Lock it',
        onPress: async () => {
          setTimeBusy(true);
          try {
            await lockPlanTime(plan.id, optionId);
            triggerCelebration();
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            showToast(`Locked: ${label}`);
          } catch (e: any) {
            showToast(e?.message || 'Couldn\'t lock that time', 'error');
          } finally {
            setTimeBusy(false);
          }
        },
      },
    ]);
  };

  const handleJoinWaitlist = async () => {
    if (!plan) return;
    setWaitBusy(true);
    try {
      const r = await joinWaitlist(plan.id);
      if (r.waitlisted) showToast(`You're #${r.position} on the waitlist`);
      else showToast(`Joined "${plan.title}"`);
    } catch (e: any) {
      showToast(e?.message || 'Couldn\'t join the waitlist', 'error');
    } finally {
      setWaitBusy(false);
    }
  };

  const handleLeaveWaitlist = async () => {
    if (!plan) return;
    setWaitBusy(true);
    try {
      await leaveWaitlist(plan.id);
      showToast('You left the waitlist');
      router.replace('/(tabs)');
    } catch {
      showToast('Couldn\'t leave the waitlist', 'error');
    } finally {
      setWaitBusy(false);
    }
  };

  const handleNudge = async (pid: string, name: string) => {
    if (!plan) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setNudged((prev) => new Set(prev).add(pid));
    try {
      await nudgeFriend(plan.id, pid);
      showToast(`Nudged ${name}`);
    } catch (e) {
      if (callableCode(e) === 'resource-exhausted') {
        showToast(`You already nudged ${name} today`);
      } else {
        setNudged((prev) => { const next = new Set(prev); next.delete(pid); return next; });
        showToast('Couldn\'t nudge them', 'error');
      }
    }
  };

  const handlePlusOnes = async (n: number) => {
    if (!plan || !uid) return;
    Haptics.selectionAsync().catch(() => {});
    try {
      await setPlusOnes(plan.id, uid, n);
    } catch {
      showToast('Couldn\'t save that', 'error');
    }
  };

  const handleShare = async () => {
    if (!plan) return;
    const text = `Check out this plan on Quorum!\n\nPlan: ${plan.title}${plan.description ? `\n${plan.description}` : ''}${planDateLabel(plan.date, plan.dateTimestamp) ? `\nDate: ${planDateLabel(plan.date, plan.dateTimestamp)}` : ''}${plan.location ? `\nLocation: ${plan.location}` : ''}\n\nVotes: ${plan.votes?.length || 0}/${plan.requiredVotes}`;
    try {
      await Sharing.shareAsync('data:text/plain;base64,' + btoa(text), { mimeType: 'text/plain', dialogTitle: 'Share Plan' });
    } catch {
      Alert.alert('Share', text);
    }
  };

  const handleAddPhoto = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') { showToast('Photo library access denied', 'error'); return; }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
    });
    if (result.canceled || !result.assets[0]) return;
    setUploadingPhoto(true);
    try {
      const uri = result.assets[0].uri;
      const blob = await new Promise<Blob>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.onload = () => resolve(xhr.response);
        xhr.onerror = () => reject(new Error('Network request failed'));
        xhr.responseType = 'blob';
        xhr.open('GET', uri, true);
        xhr.send(null);
      });
      const photoId = `${uid}_${Date.now()}`;
      const storageRef = ref(storage, `plan-photos/${plan.id}/${photoId}`);
      await uploadBytes(storageRef, blob);
      const url = await getDownloadURL(storageRef);
      await updateDoc(doc(db, 'plans', plan.id), { photos: arrayUnion(url) });
      showToast('Photo added!');
    } catch {
      showToast('Failed to upload photo', 'error');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveAsTemplate = async () => {
    if (!plan || !isCreator) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const template = {
      id: `${plan.id}_${Date.now()}`,
      name: plan.title,
      description: plan.description || '',
      location: plan.location || '',
      category: plan.category || '',
      requiredVotes: plan.requiredVotes || 3,
      isPublic: plan.isPublic ?? false,
      maxParticipants: plan.maxParticipants || null,
    };
    try {
      const userRef = doc(db, 'users', uid);
      const snap = await getDoc(userRef);
      const existing: any[] = snap.data()?.templates || [];
      await updateDoc(userRef, { templates: [...existing, template] });
      showToast('Saved as template!');
    } catch {
      showToast('Failed to save template', 'error');
    }
  };

  const handleTellFriend = () => {
    if (!plan) return;
    Share.share({
      message: `I'm going to "${plan.title}"${planDateLabel(plan.date, plan.dateTimestamp) ? ` on ${planDateLabel(plan.date, plan.dateTimestamp)}` : ''}${plan.location ? ` at ${plan.location}` : ''}. If you don't hear from me after, check on me! (Sent from Quorum)`,
    }).catch(() => {});
  };

  const copyText = (text: string, done: string) => {
    Clipboard.setStringAsync(text).then(
      () => {
        Haptics.selectionAsync().catch(() => {});
        showToast(done);
      },
      () => showToast('Couldn’t copy', 'error'),
    );
  };

  // The tall card for WhatsApp Status / Instagram: the invite, or the recap once it happened.
  const handleShareStory = async () => {
    if (!plan?.inviteCode || sharingStory) return;
    setSharingStory(true);
    try {
      await shareStoryCard(plan.inviteCode, plan.happened === 'yes');
    } catch {
      showToast('Couldn’t share the card. Try again.', 'error');
    } finally {
      setSharingStory(false);
    }
  };

  const handleShareCode = () => {
    if (!plan?.inviteCode) return;
    Share.share({
      message: inviteShareMessage(plan.title, plan.inviteCode),
    }).catch(() => {});
  };

  const handleRateHost = async () => {
    if (!plan || !hostRating || submittingRating) return;
    setSubmittingRating(true);
    try {
      // The host's average is updated server-side (onPlanUpdate) — clients
      // can't write another user's profile.
      await updateDoc(doc(db, 'plans', plan.id), {
        [`hostRatings.${uid}`]: hostRating,
      });
      showToast('Thanks for rating!');
    } catch {
      showToast('Failed to submit rating', 'error');
    } finally {
      setSubmittingRating(false);
    }
  };

  const handleAddComment = async () => {
    if (!newComment.trim() || !plan) return;
    Haptics.selectionAsync();
    const commentId = `${uid}_${Date.now()}`;
    const myName = participantNames[uid] || auth.currentUser?.email?.split('@')[0] || 'You';
    const text = newComment.trim().slice(0, 500);
    setNewComment('');
    try {
      await updateDoc(doc(db, 'plans', plan.id), {
        [`comments.${commentId}`]: {
          text,
          authorId: uid,
          authorName: myName.slice(0, 50),
          timestamp: Date.now(),
        },
      });
    } catch {
      setNewComment(text);
      showToast('Failed to add comment', 'error');
    }
  };

  const handleStickerComment = async (sticker: StickerRef) => {
    setShowStickerPicker(false);
    if (!plan) return;
    Haptics.selectionAsync();
    const commentId = `${uid}_${Date.now()}`;
    const myName = participantNames[uid] || auth.currentUser?.email?.split('@')[0] || 'You';
    try {
      await updateDoc(doc(db, 'plans', plan.id), {
        [`comments.${commentId}`]: {
          text: '',
          sticker,
          authorId: uid,
          authorName: myName.slice(0, 50),
          timestamp: Date.now(),
        },
      });
    } catch {
      showToast('Failed to add sticker', 'error');
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!plan) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await updateDoc(doc(db, 'plans', plan.id), {
        [`comments.${commentId}`]: deleteField(),
      });
    } catch {
      showToast('Failed to delete comment', 'error');
    }
  };

  const triggerCelebration = () => {
    burstRef.current?.play();
  };

  const handleImSafe = async () => {
    if (timerNotifId) {
      await Notifications.cancelScheduledNotificationAsync(timerNotifId).catch(() => {});
    }
    await updateDoc(doc(db, 'users', uid), { safetyTimer: null }).catch(() => {});
    setTimerActive(false);
    setTimerEndsAt(0);
    setTimerNotifId('');
    setTimerCountdown('');
    showToast('Stay safe!');
  };

  const voteCount = plan?.votes?.length || 0;
  const required = plan?.requiredVotes || 3;
  const isCreator = plan?.createdBy === uid;
  const isArchived = plan?.archivedBy?.includes(uid) === true;
  const nonParticipantFriends = useMemo(
    () => friends.filter((f) => !plan?.participants?.includes(f.id)),
    [friends, plan?.participants]
  );
  const isParticipant = plan?.participants?.includes(uid) === true;
  const isHost = !!plan && (plan.createdBy === uid || (plan.admins || []).includes(uid));
  const timeOpen = isTimeUnlocked(plan);
  const rsvpTally = rsvpCounts(plan ?? {});
  const myRsvp = rsvpOf(plan ?? {}, uid);
  const showVoteBar = isParticipant && !timeOpen;
  const locked = plan?.lockedOptionId ? lockedOption(plan) : null;
  const myWaitPos = plan ? waitlistPosition(plan, uid) : null;
  // Not in the plan but queued, or looking at a full public plan.
  const showWaitlist = !!plan && !isParticipant && (myWaitPos != null || (plan.isPublic && joinWouldQueue(plan)));
  const guests = guestCount(members, plan?.participants || []);
  const myPlusOnes = members.find((m) => m.uid === uid)?.plusOnes ?? 0;
  const showOnMyWay = !!plan && onMyWayAvailable(plan, uid);
  const friendIds = useMemo(() => friends.map((f) => f.id), [friends]);
  const scamFlagged = useMemo(
    () => hasScamKeywords((plan?.title || '') + ' ' + (plan?.description || '')),
    [plan?.title, plan?.description]
  );
  const planDateMs = plan?.date ? new Date(plan.date).getTime() : NaN;
  const planDateNotPassed = !isNaN(planDateMs) && planDateMs > Date.now();

  const commentEntries = useMemo(() => {
    const map: Record<string, CommentEntry> = plan?.comments || {};
    return Object.entries(map)
      .map(([cid, c]) => ({ id: cid, ...c }))
      .sort((a, b) => a.timestamp - b.timestamp);
  }, [plan?.comments]);

  if (loading) {
    return (
      <ScreenWrapper>
        <View style={styles.loadingHeader}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.menuBtn}
            hitSlop={HIT_SLOP}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="arrow-back" size={24} color={Colors.text} />
          </TouchableOpacity>
          <Text style={styles.title}>Plan Detail</Text>
          <View style={{ width: 44 }} />
        </View>
        <View style={styles.loadingBody}>
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </View>
      </ScreenWrapper>
    );
  }

  if (!plan) {
    return (
      <ScreenWrapper>
        <View style={styles.loadingHeader}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.menuBtn}
            hitSlop={HIT_SLOP}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="arrow-back" size={24} color={Colors.text} />
          </TouchableOpacity>
          <Text style={styles.title}>Plan Detail</Text>
          <View style={{ width: 44 }} />
        </View>
        <View style={styles.notFoundState}>
          <View style={styles.notFoundIconWrap}>
            <Ionicons name="calendar-clear-outline" size={36} color={Colors.textMuted} />
          </View>
          <Text style={styles.notFoundTitle}>Plan not found</Text>
          <Text style={styles.notFoundText}>
            This plan may have been deleted, or you no longer have access to it.
          </Text>
          <TouchableOpacity
            style={styles.notFoundBtn}
            onPress={() => router.replace('/(tabs)')}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Back to plans"
          >
            <Text style={styles.notFoundBtnText}>Back to Plans</Text>
          </TouchableOpacity>
        </View>
      </ScreenWrapper>
    );
  }

  // ─── Overview tab content ───────────────────────────────────────────────────
  const renderOverview = () => (
    <>
      {/* Plan Info */}
      {/* Press and hold the plan card to react. */}
      <AnimatedCard
        index={0}
        style={{ marginBottom: Spacing.md }}
        onLongPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          setReactionBarOpen(true);
        }}
      >
        <Text style={styles.upcomingLabel}>{plan.status === 'confirmed' ? 'CONFIRMED PLAN' : 'UPCOMING PLAN'}</Text>
        <Text style={styles.planTitle}>{plan.title}</Text>
        {plan.category ? (
          <View style={styles.categoryTagRow}>
            <View style={styles.categoryTag}>
              <Text style={styles.categoryTagText}>{plan.category}</Text>
            </View>
          </View>
        ) : null}
        {scamFlagged && (
          <View style={styles.scamBanner}>
            <Ionicons name="warning-outline" size={16} color={Colors.error} style={{ marginRight: 8 }} />
            <Text style={styles.scamBannerText}>
              This event mentions payment or transfers. Quorum never facilitates money. Exercise caution.
            </Text>
          </View>
        )}
        {plan.description ? <Text style={styles.planDesc}>{plan.description}</Text> : null}
        <View style={styles.metaGrid}>
          {!!planDateLabel(plan.date, plan.dateTimestamp) && (
            <View style={styles.metaItem}>
              <Ionicons name="calendar-outline" size={14} color={Colors.textMuted} />
              <Text style={styles.metaText}>{planDateLabel(plan.date, plan.dateTimestamp)}</Text>
            </View>
          )}
          {plan.location && (
            // Tap to open in the maps app — the exact venue when the plan has one.
            <TouchableOpacity
              style={styles.metaItem}
              onPress={() =>
                openInMaps(
                  plan.place
                    ? { name: plan.place.name, address: plan.location, placeId: plan.place.placeId, lat: plan.place.lat, lng: plan.place.lng }
                    : { address: plan.location },
                ).then((ok) => { if (!ok) showToast('Could not open maps', 'error'); })
              }
              accessibilityRole="link"
              accessibilityLabel={`Open ${plan.location} in maps`}
            >
              <Ionicons name="location-outline" size={14} color={Colors.textMuted} />
              <Text style={[styles.metaText, styles.metaLink]}>{plan.location}</Text>
              <Ionicons name="open-outline" size={12} color={Colors.textMuted} />
            </TouchableOpacity>
          )}
          <WeatherChip plan={plan} />
          <VenueChecks plan={plan} />
          {(() => {
            const start = planStartMs(plan.startAt) ?? planStartMs(plan.dateTimestamp);
            const c = clashFor && start != null && start > Date.now() ? clashFor(start) : null;
            return c ? (
              <View style={styles.clashRow} accessible accessibilityLabel={`Heads up: ${c}`}>
                <Ionicons name="calendar-clear-outline" size={14} color={Colors.text} />
                <Text style={styles.clashText}>{c}</Text>
              </View>
            ) : null;
          })()}
          <View style={styles.metaItem}>
            <Ionicons name={plan.isPublic ? 'globe-outline' : 'lock-closed-outline'} size={14} color={Colors.textMuted} />
            <Text style={styles.metaText}>{plan.isPublic ? 'Public' : 'Private'}</Text>
          </View>
          <View style={styles.metaItem}>
            <Ionicons
              name={plan.isPaid && plan.price ? 'card-outline' : 'pricetag-outline'}
              size={14}
              color={Colors.textMuted}
            />
            <Text style={styles.metaText}>
              {plan.isPaid && plan.price
                ? `R${plan.price % 1 === 0 ? plan.price : plan.price.toFixed(2)}`
                : 'Free'}
            </Text>
          </View>
          {plan.voteDeadline && (
            <View style={styles.metaItem}>
              <Ionicons name="timer-outline" size={14} color={Colors.textMuted} />
              <Text style={styles.metaText}>
                Vote by {new Date(plan.voteDeadline).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.statusBadgeRow}>
          {plan.status === 'confirmed' ? (
            <View style={styles.autoBadge}>
              <Text style={styles.autoBadgeText}>AUTO READY</Text>
            </View>
          ) : (
            <View style={styles.pendingBadge}>
              <Text style={styles.pendingBadgeText}>
                {Math.max(0, (plan.requiredVotes || 3) - (plan.votes?.length || 0))} more needed
              </Text>
            </View>
          )}
        </View>

        {/* Tell a Friend */}
        <TouchableOpacity
          style={styles.tellFriendBtn}
          onPress={handleTellFriend}
          accessibilityRole="button"
          accessibilityLabel="Tell a friend you are attending"
        >
          <Ionicons name="people-outline" size={15} color={Colors.textSecondary} style={styles.iconMr6} />
          <Text style={styles.tellFriendText}>Tell a Friend</Text>
        </TouchableOpacity>

        {/* Reactions: only the ones people have used; new ones come from press-and-hold. */}
        {REACTIONS.some((r) => (plan.reactions?.[r]?.length || 0) > 0) ? (
          <View style={styles.reactionsRow}>
            {REACTIONS.filter((r) => (plan.reactions?.[r]?.length || 0) > 0).map((emoji) => (
              <ReactionButton
                key={emoji}
                emoji={emoji}
                count={plan.reactions?.[emoji]?.length || 0}
                reacted={!!plan.reactions?.[emoji]?.includes(uid)}
                onPress={handleReact}
                onLongPress={(k) => setReactionsSheetKey(k)}
              />
            ))}
            <TouchableOpacity
              onPress={() => setReactionsSheetKey(ALL_REACTIONS)}
              hitSlop={HIT_SLOP}
              accessibilityRole="button"
              accessibilityLabel="See who reacted"
            >
              <Text style={styles.whoReacted}>Who reacted</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <Text style={styles.reactHint}>Press and hold this card to react</Text>
        )}

        {/* Last time…: photos from the squad's last plan that happened */}
        <LastTime uid={uid} squadId={plan.squadId} planId={plan.id} />

        {/* Quorum Details Box */}
        <View style={styles.detailsBox}>
          <Text style={styles.detailsBoxLabel}>QUORUM DETAILS</Text>
          <View style={styles.detailsBoxRow}>
            <Text style={styles.detailsBoxKey}>HOST</Text>
            <Text style={styles.detailsBoxValue}>
              {creatorUsername ? `@${creatorUsername}` : creatorName || 'host'}
            </Text>
          </View>
          <View style={styles.detailsBoxDivider} />
          <View style={styles.detailsBoxRow}>
            <Text style={styles.detailsBoxKey}>SPOTS</Text>
            <Text style={styles.detailsBoxValue}>{plan.maxParticipants || 'Unlimited'}</Text>
          </View>
          {plan.category ? (
            <>
              <View style={styles.detailsBoxDivider} />
              <View style={styles.detailsBoxRow}>
                <Text style={styles.detailsBoxKey}>TYPE</Text>
                <Text style={styles.detailsBoxValue}>{plan.category}</Text>
              </View>
            </>
          ) : null}
        </View>

        {/* Creator actions */}
        {isCreator ? (
          <View style={styles.creatorActions}>
            <TouchableOpacity
              style={[styles.editBtn, styles.btnRow]}
              onPress={() => setShowEdit(true)}
              accessibilityRole="button"
              accessibilityLabel="Edit plan"
            >
              <Ionicons name="create-outline" size={14} color={Colors.text} style={styles.iconMr4} />
              <Text style={styles.editBtnText}>Edit</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.archiveBtn, styles.btnRow]}
              onPress={handleArchive}
              accessibilityRole="button"
              accessibilityLabel={isArchived ? 'Restore plan' : 'Archive plan'}
            >
              <Ionicons name="archive-outline" size={14} color={Colors.gold} style={styles.iconMr4} />
              <Text style={styles.archiveBtnText}>{isArchived ? 'Restore' : 'Archive'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.deleteBtn, styles.btnRow]}
              onPress={handleDelete}
              accessibilityRole="button"
              accessibilityLabel="Delete plan"
            >
              <Ionicons name="trash-outline" size={14} color={Colors.error} style={styles.iconMr4} />
              <Text style={styles.deleteBtnText}>Delete</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.creatorActions}>
            <TouchableOpacity
              style={[styles.archiveBtn, styles.btnRow]}
              onPress={handleArchive}
              accessibilityRole="button"
              accessibilityLabel={isArchived ? 'Restore plan' : 'Archive plan'}
            >
              <Ionicons name="archive-outline" size={14} color={Colors.gold} style={styles.iconMr4} />
              <Text style={styles.archiveBtnText}>{isArchived ? 'Restore' : 'Archive'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.leaveBtn, styles.btnRow]}
              onPress={handleLeave}
              accessibilityRole="button"
              accessibilityLabel="Leave plan"
            >
              <Ionicons name="exit-outline" size={14} color={Colors.textMuted} style={styles.iconMr4} />
              <Text style={styles.leaveBtnText}>Leave Plan</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Save as Template */}
        {isCreator && (
          <TouchableOpacity
            style={[styles.calendarBtn, styles.templateBtn]}
            onPress={handleSaveAsTemplate}
            accessibilityRole="button"
            accessibilityLabel="Save plan as template"
          >
            <Ionicons name="bookmark-outline" size={14} color={Colors.primary} style={styles.iconMr4} />
            <Text style={[styles.calendarBtnText, styles.templateBtnText]}>Save as Template</Text>
          </TouchableOpacity>
        )}

        {/* Invite Code */}
        {plan.inviteCode && (
          <View style={styles.inviteCodeSection}>
            <View style={styles.inviteCodeRow}>
              <Ionicons name="key-outline" size={14} color={Colors.primary} />
              <Text style={styles.inviteCodeLabel}>Invite Code</Text>
              <TouchableOpacity
                onPress={handleShareCode}
                onLongPress={() => copyText(plan.inviteCode!, 'Code copied')}
                style={styles.inviteCodeBadge}
                accessibilityRole="button"
                accessibilityLabel={`Share invite code ${plan.inviteCode}`}
                accessibilityHint="Press and hold to copy the code"
              >
                <Text style={styles.inviteCodeText}>{plan.inviteCode}</Text>
                <Ionicons name="share-outline" size={12} color={Colors.primary} style={styles.iconMl6} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => copyText(inviteWebLink(plan.inviteCode!), 'Invite link copied')}
                style={styles.inviteCodeBadge}
                accessibilityRole="button"
                accessibilityLabel="Copy the invite link"
              >
                <Ionicons name="link-outline" size={12} color={Colors.primary} />
                <Text style={[styles.inviteCodeText, styles.iconMl6]}>Copy link</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setShowQr(true)}
                style={styles.inviteCodeBadge}
                accessibilityRole="button"
                accessibilityLabel="Show a QR code to join"
              >
                <Ionicons name="qr-code-outline" size={12} color={Colors.primary} />
                <Text style={[styles.inviteCodeText, styles.iconMl6]}>QR</Text>
              </TouchableOpacity>
              {!plan.surpriseFor && (
                <TouchableOpacity
                  onPress={handleShareStory}
                  disabled={sharingStory}
                  style={[styles.inviteCodeBadge, sharingStory && styles.dim]}
                  accessibilityRole="button"
                  accessibilityLabel={plan.happened === 'yes' ? 'Share the recap to your Status or story' : 'Share the plan to your Status or story'}
                >
                  <Ionicons name="phone-portrait-outline" size={12} color={Colors.primary} />
                  <Text style={[styles.inviteCodeText, styles.iconMl6]}>{plan.happened === 'yes' ? 'Share recap' : 'Status'}</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {/* Calendar: a one-tap prompt once it's on (or when its time moves), else the button */}
        {plan.status === 'confirmed' && plan.dateTimestamp && (
          calendarPrompt ? (
            <CalendarPrompt mode={calendarPrompt} onAdd={handleAddToCalendar} onDismiss={handleDismissCalendar} />
          ) : (
            <TouchableOpacity
              style={[styles.calendarBtn, styles.btnRow]}
              onPress={handleAddToCalendar}
              accessibilityRole="button"
              accessibilityLabel="Add to calendar"
            >
              <Ionicons name="calendar-outline" size={14} color={Colors.success} style={styles.iconMr4} />
              <Text style={styles.calendarBtnText}>Add to Calendar</Text>
            </TouchableOpacity>
          )
        )}

        {/* Safety Timer (confirmed plans only) */}
        {plan.status === 'confirmed' && (
          timerActive ? (
            <View style={styles.timerActiveBanner}>
              <View style={{ flex: 1 }}>
                <Text style={styles.timerActiveTitle}>Timer active — tap when safe</Text>
                <Text style={styles.timerCountdown}>{timerCountdown} remaining</Text>
              </View>
              <TouchableOpacity
                style={styles.imSafeBtn}
                onPress={handleImSafe}
                accessibilityRole="button"
                accessibilityLabel="Mark yourself safe and stop the check-in timer"
              >
                <Text style={styles.imSafeBtnText}>I&apos;m Safe</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={styles.safetyTimerBtn}
              onPress={() => setShowSafetyTimer(true)}
            >
              <Ionicons name="shield-outline" size={14} color={Colors.textSecondary} style={{ marginRight: 6 }} />
              <Text style={styles.safetyTimerBtnText}>Start Check-In Timer</Text>
            </TouchableOpacity>
          )
        )}
      </AnimatedCard>

      {/* After the plan: "Did it happen?", then the recap */}
      <SurpriseBanner forUid={plan.surpriseFor} isHost={isHost} />
      <DidItHappenCard plan={plan} uid={uid} members={members} onAddPhotos={() => setActiveTab('Moments')} />
      <PickPlaceCard plan={plan} uid={uid} members={members} isHost={isHost} />

      {/* Waitlist: your place in the queue, or a way in to a full public plan */}
      {showWaitlist && (
        <AnimatedCard index={1} style={{ marginBottom: Spacing.md }}>
          <WaitlistCard
            position={myWaitPos}
            onJoin={handleJoinWaitlist}
            onLeave={handleLeaveWaitlist}
            busy={waitBusy}
          />
        </AnimatedCard>
      )}

      {/* Find a time: tick the times you can make (replaces the vote until one locks) */}
      {timeOpen ? (
        <AnimatedCard index={1} style={{ marginBottom: Spacing.md }}>
          <TimeOptionsCard
            plan={plan}
            uid={uid}
            members={members}
            isParticipant={isParticipant}
            isHost={isHost}
            personOf={personOf}
            onToggle={handleToggleTime}
            onLock={handleLockTime}
            onJoin={plan.isPublic && !isParticipant && !showWaitlist ? handleJoinWaitlist : undefined}
            busy={timeBusy || waitBusy}
            clashFor={clashFor}
            onTickFree={busyBlocks ? handleTickFree : undefined}
          />
        </AnimatedCard>
      ) : (
      <>
      {/* Quorum & Vote */}
      <AnimatedCard index={1} style={{ marginBottom: Spacing.md }}>
        <View style={styles.quorumHeader}>
          <Text style={styles.sectionTitleTight}>Quorum Progress</Text>
          {/* Odometer count: each new vote rolls in rather than blinking. */}
          <View style={styles.quorumCountRow} accessible accessibilityLabel={`${voteCount} of ${required} votes`}>
            <RollingNumber value={voteCount} style={styles.quorumCount} />
            <Text style={styles.quorumCountDim}>/{required}</Text>
            {plusOneKey > 0 && (
              <FloatUp key={plusOneKey} style={styles.plusOne} textStyle={styles.plusOneText} />
            )}
          </View>
        </View>
        <Text style={styles.quorumSub}>
          {plan.status === 'confirmed'
            ? locked
              ? `Time locked: ${optionLabel(locked.start)}`
              : 'Quorum reached — this plan is confirmed'
            : `${Math.max(0, required - voteCount)} more ${Math.max(0, required - voteCount) === 1 ? 'vote' : 'votes'} to confirm`}
        </Text>
        <View style={styles.quorumBarWrap}>
          <QuorumProgressBar votes={voteCount} required={required} />
        </View>
        {/* Host rating prompt */}
        {plan.status === 'confirmed' &&
          plan.dateTimestamp &&
          new Date(plan.dateTimestamp) < new Date() &&
          uid !== plan.createdBy &&
          plan.participants?.includes(uid) &&
          !plan.hostRatings?.[uid] && (
            <View style={styles.ratingCard}>
              <View style={styles.ratingCardHeader}>
                <Ionicons name="star-half-outline" size={18} color={Colors.gold} style={{ marginRight: 6 }} />
                <Text style={styles.ratingCardTitle}>Rate your experience</Text>
              </View>
              <Text style={styles.ratingCardSub}>How was {creatorName} as a host?</Text>
              <StarRating value={hostRating} onChange={setHostRating} size={32} />
              {hostRating > 0 && (
                <TouchableOpacity
                  style={[styles.ratingSubmitBtn, submittingRating && { opacity: 0.5 }]}
                  onPress={handleRateHost}
                  disabled={submittingRating}
                >
                  <Text style={styles.ratingSubmitText}>
                    {submittingRating ? 'Submitting...' : 'Submit Rating'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}
      </AnimatedCard>
      </>
      )}

      {/* On my way: live ETAs around the start time */}
      {showOnMyWay && (
        <AnimatedCard index={2} style={{ marginBottom: Spacing.md }}>
          <OnMyWayCard
            plan={plan}
            uid={uid}
            members={members}
            personOf={personOf}
            highlight={onMyWayParam === '1'}
          />
        </AnimatedCard>
      )}

      {/* Chip in: shares, who's paid (the host sets it up) */}
      {isParticipant && (
        <ChipInCard
          plan={plan}
          uid={uid}
          members={members}
          nameOf={(u) => participantNames[u] || 'Someone'}
          hostName={creatorName || 'the host'}
        />
      )}

      {/* Lifts: seats in each other's cars, or an Uber / Bolt to the venue (once someone's on it) */}
      {isParticipant && showExtra('lifts') && (
        <LiftsCard plan={plan} uid={uid} members={members} nameOf={(u) => participantNames[u] || 'Someone'} />
      )}

      {/* Participants */}
      <AnimatedCard index={2} style={{ marginBottom: Spacing.md }}>
        <Text style={styles.liveActivityLabel}>LIVE ACTIVITY</Text>
        <View style={styles.sectionHeader}>
          <View style={styles.flex1}>
            <Text style={styles.sectionTitle}>
              Participants ({plan.participants?.length || 0}{plan.maxParticipants ? `/${plan.maxParticipants}` : ''})
              {plan.maxParticipants && plan.participants?.length >= plan.maxParticipants ? ' · Full' : ''}
            </Text>
            {(guests > 0 || (plan.waitlist?.length || 0) > 0) && (
              <Text style={styles.headcount}>
                {[
                  guests > 0 ? `+${guests} ${guests === 1 ? 'guest' : 'guests'}` : null,
                  (plan.waitlist?.length || 0) > 0 ? `${plan.waitlist.length} on the waitlist` : null,
                ].filter(Boolean).join(' · ')}
              </Text>
            )}
          </View>
          {isCreator && (!plan.maxParticipants || plan.participants?.length < plan.maxParticipants) && (
            <TouchableOpacity
              onPress={() => setShowInvite(!showInvite)}
              style={styles.rowCenter}
              hitSlop={HIT_SLOP}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={showInvite ? 'Done inviting' : 'Invite friends'}
            >
              <Ionicons name={showInvite ? 'checkmark' : 'person-add-outline'} size={16} color={Colors.primary} />
              <Text style={styles.inviteToggle}>{showInvite ? 'Done' : 'Invite'}</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* WHO'S IN strip */}
        {plan.participants && plan.participants.length > 0 && (
          <View style={styles.whoIsInSection}>
            <Text style={styles.whoIsInLabel}>WHO&apos;S IN</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.whoIsInScroll}
            >
              {plan.participants.slice(0, MAX_VISIBLE_AVATARS).map((pid: string, i: number) => {
                const pName = participantNames[pid];
                const av = participantAvatars[pid];
                const avatarStyle = [styles.whoIsInAvatar, i > 0 && styles.whoIsInAvatarOverlap];
                return (
                  <Avatar
                    key={pid}
                    name={pName || pid.charAt(0)}
                    uploadUrl={av?.avatarUrl}
                    gifUrl={av?.avatarGifUrl}
                    stillUrl={av?.avatarStillUrl}
                    decorationId={av?.decorationId ?? null}
                    imageStyle={avatarStyle}
                    fallbackStyle={avatarStyle}
                    initialStyle={styles.whoIsInInitial}
                  />
                );
              })}
              {plan.participants.length > MAX_VISIBLE_AVATARS && (
                <View style={[styles.whoIsInAvatar, styles.whoIsInAvatarOverlap, styles.whoIsInAvatarMore]}>
                  <Text style={styles.whoIsInMoreText}>
                    +{plan.participants.length - MAX_VISIBLE_AVATARS}
                  </Text>
                </View>
              )}
            </ScrollView>
          </View>
        )}

        {plan.participants?.map((pid: string) => {
          const name = participantNames[pid] || 'Loading...';
          const hasVotedP = plan.votes?.includes(pid);
          const theirGuests = members.find((m) => m.uid === pid)?.plusOnes ?? 0;
          return (
            <View key={pid} style={styles.participantRow}>
              <TouchableOpacity
                style={styles.participantTouchable}
                onPress={() => pid !== uid && router.push({ pathname: '/user-profile', params: { userId: pid } } as any)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`View ${name}'s profile`}
              >
                <Avatar
                  name={name}
                  uploadUrl={participantAvatars[pid]?.avatarUrl}
                  gifUrl={participantAvatars[pid]?.avatarGifUrl}
                  stillUrl={participantAvatars[pid]?.avatarStillUrl}
                  decorationId={participantAvatars[pid]?.decorationId ?? null}
                  animated
                  imageStyle={styles.participantAvatar}
                  fallbackStyle={styles.participantAvatar}
                  initialStyle={styles.avatarInitial}
                />
                <Text style={styles.participantName}>
                  {name}{pid === uid ? ' (You)' : ''}
                  {theirGuests > 0 ? <Text style={styles.guestNote}>{`  +${theirGuests}`}</Text> : null}
                </Text>
              </TouchableOpacity>
              {hasVotedP && (
                <View style={styles.votedBadge}><Text style={styles.votedText}>Voted</Text></View>
              )}
              {canNudge(plan, members, uid, pid, nudged) && (
                <TouchableOpacity
                  style={styles.nudgeBtn}
                  onPress={() => handleNudge(pid, name)}
                  hitSlop={HIT_SLOP}
                  accessibilityRole="button"
                  accessibilityLabel={`Nudge ${name}`}
                >
                  <Ionicons name="notifications-outline" size={15} color={Colors.text} />
                </TouchableOpacity>
              )}
              {nudged.has(pid) && <Text style={styles.requestedText}>Nudged</Text>}
              {canSendFriendRequest(pid, uid, friendIds, sentFriendReqs) && (
                <TouchableOpacity
                  style={styles.addFriendBtn}
                  onPress={() => handleAddFriend(pid, name)}
                  accessibilityRole="button"
                  accessibilityLabel={`Add ${name} as a friend`}
                >
                  <Ionicons name="person-add-outline" size={13} color={Colors.text} />
                  <Text style={styles.addFriendText}>Add</Text>
                </TouchableOpacity>
              )}
              {sentFriendReqs.has(pid) && (
                <Text style={styles.requestedText}>Requested</Text>
              )}
            </View>
          );
        })}

        {showInvite && nonParticipantFriends.length > 0 && (
          <View style={styles.inviteSection}>
            <Text style={styles.inviteSectionTitle}>Invite Friends</Text>
            {nonParticipantFriends.map((f) => (
              <View key={f.id} style={styles.inviteRow}>
                <View style={styles.participantAvatar}>
                  <Text style={styles.avatarInitial}>{f.displayName?.[0]?.toUpperCase() || '?'}</Text>
                </View>
                <TouchableOpacity
                  style={styles.flex1}
                  onPress={() => router.push({ pathname: '/user-profile', params: { userId: f.id } } as any)}
                  accessibilityRole="button"
                  accessibilityLabel={`View ${f.displayName}'s profile`}
                >
                  <Text style={styles.participantName}>{f.displayName}</Text>
                  {f.username && <Text style={styles.inviteHandle}>@{f.username}</Text>}
                </TouchableOpacity>
                <TouchableOpacity style={styles.inviteBtn} onPress={() => handleInvite(f.id)}>
                  <Text style={styles.inviteBtnText}>+ Add</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}
        {showInvite && nonParticipantFriends.length === 0 && (
          <Text style={styles.noFriendsText}>All your friends are already in this plan!</Text>
        )}

        {isParticipant && plan.status !== 'cancelled' && (
          <GuestsStepper value={myPlusOnes} onChange={handlePlusOnes} />
        )}
      </AnimatedCard>

      {/* Photos */}
      {plan.status === 'confirmed' && (
        <AnimatedCard index={3} style={{ marginBottom: Spacing.md }}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Photos</Text>
            <TouchableOpacity
              onPress={handleAddPhoto}
              disabled={uploadingPhoto}
              style={[styles.rowCenter, uploadingPhoto && styles.dim]}
              hitSlop={HIT_SLOP}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Add photo"
            >
              {uploadingPhoto
                ? <OrbitLoader size="small" color={Colors.primary} />
                : <Ionicons name="camera-outline" size={16} color={Colors.primary} />}
              <Text style={styles.inviteToggle}>{uploadingPhoto ? 'Uploading...' : 'Add Photo'}</Text>
            </TouchableOpacity>
          </View>
          {plan.photos?.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(plan.photos as string[]).map((url: string, i: number) => (
                  <Image key={i} source={{ uri: url }} style={styles.photoThumb} resizeMode="cover" />
                ))}
              </View>
            </ScrollView>
          ) : (
            <View style={styles.photoEmpty}>
              <Ionicons name="images-outline" size={36} color={Colors.textMuted} style={{ marginBottom: 6 }} />
              <Text style={styles.photoEmptyText}>No photos yet. Be the first to add one!</Text>
            </View>
          )}
        </AnimatedCard>
      )}

      {/* Extras in use: a night out with stops, the playlist, tickets, the bring list */}
      {(isParticipant || isCreator) && showExtra('stops') && (
        <AnimatedCard index={4} style={{ marginBottom: Spacing.md }}>
          <StopsCard plan={plan} isHost={isCreator} autoPick={!!openedExtras.stops && !hasExtra.stops} />
        </AnimatedCard>
      )}
      {(isParticipant || isCreator) && showExtra('playlist') && (
        <AnimatedCard index={4} style={{ marginBottom: Spacing.md }}>
          <PlaylistCard planId={plan.id} playlist={plan.playlist} uid={uid} isHost={isCreator} startAdding={!!openedExtras.playlist && !hasExtra.playlist} />
        </AnimatedCard>
      )}
      {isParticipant && showExtra('tickets') && (
        <AnimatedCard index={4} style={{ marginBottom: Spacing.md }}>
          <TicketsCard
            planId={plan.id}
            uid={uid}
            participants={plan.participants || []}
            nameOf={(id) => participantNames[id] || 'Someone'}
            tickets={myTickets}
          />
        </AnimatedCard>
      )}
      {(isParticipant || isCreator) && showExtra('bring') && (
        <AnimatedCard index={4} style={{ marginBottom: Spacing.md }}>
          <BringList
            planId={plan.id}
            uid={uid}
            isHost={isCreator}
            nameOf={(id) => participantNames[id] || 'Someone'}
            items={bringItems}
          />
        </AnimatedCard>
      )}
      {/* The rest, in one row instead of a stack of empty cards */}
      <AddToPlan keys={addableExtras} onPick={(k) => setOpenedExtras((o) => ({ ...o, [k]: true }))} />

      {/* Comments */}
      <AnimatedCard index={5} style={{ marginBottom: Spacing.md }}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Comments</Text>
          {commentEntries.length > 0 && (
            <Text style={styles.countLabel}>{commentEntries.length}</Text>
          )}
        </View>

        {commentEntries.map((comment, idx) => {
          const isOwn = comment.authorId === uid;
          const canDelete = isOwn || isCreator;
          return (
            <View
              key={comment.id}
              style={[styles.commentItem, idx === commentEntries.length - 1 && styles.noBorderBottom]}
            >
              <View style={styles.commentAvatar}>
                <Text style={styles.commentAvatarText}>
                  {comment.authorName[0]?.toUpperCase() || '?'}
                </Text>
              </View>
              <View style={styles.flex1}>
                <View style={styles.commentHeaderRow}>
                  <Text style={styles.commentAuthor}>{isOwn ? 'You' : comment.authorName}</Text>
                  <Text style={styles.commentTime}>{formatTimeAgo(comment.timestamp)}</Text>
                </View>
                {comment.sticker ? (
                  <StickerMessage sticker={comment.sticker} size={96} />
                ) : (
                  <Text style={styles.commentText}>{comment.text}</Text>
                )}
              </View>
              {canDelete && (
                <TouchableOpacity
                  onPress={() => handleDeleteComment(comment.id)}
                  hitSlop={HIT_SLOP}
                  accessibilityRole="button"
                  accessibilityLabel="Delete comment"
                >
                  <Ionicons name="close-circle" size={16} color={Colors.textMuted} />
                </TouchableOpacity>
              )}
            </View>
          );
        })}

        {commentEntries.length === 0 && (
          <View style={styles.commentsEmpty}>
            <Ionicons name="chatbubble-outline" size={28} color={Colors.textMuted} style={styles.mb6} />
            <Text style={styles.commentsEmptyText}>No comments yet</Text>
          </View>
        )}

        <View style={[styles.checklistInputRow, styles.commentInputRow]}>
          <TouchableOpacity
            onPress={() => setShowStickerPicker(true)}
            hitSlop={HIT_SLOP}
            accessibilityRole="button"
            accessibilityLabel="Add a sticker"
            style={styles.commentStickerBtn}
          >
            <Ionicons name="happy-outline" size={20} color={Colors.textSecondary} />
          </TouchableOpacity>
          <TextInput
            style={styles.checklistInput}
            value={newComment}
            onChangeText={setNewComment}
            placeholder="Add a comment..."
            placeholderTextColor={Colors.textMuted}
            onSubmitEditing={handleAddComment}
            returnKeyType="send"
            maxLength={500}
          />
          <TouchableOpacity
            onPress={handleAddComment}
            style={[styles.checklistAddBtn, !newComment.trim() && styles.dim]}
            disabled={!newComment.trim()}
            accessibilityRole="button"
            accessibilityLabel="Send comment"
          >
            <Ionicons name="send" size={18} color={Colors.text} />
          </TouchableOpacity>
        </View>
      </AnimatedCard>

      {/* Safety Tips Card */}
      {plan.status === 'confirmed' && plan.isPublic && isParticipant && planDateNotPassed && (
        <AnimatedCard index={99} accentColor={Colors.success} style={{ marginBottom: Spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <Ionicons name="shield-checkmark-outline" size={18} color={Colors.success} />
            <Text style={[styles.sectionTitle, { marginBottom: 0, color: Colors.success }]}>Stay Safe</Text>
          </View>
          <View style={styles.safetyTipRow}>
            <Ionicons name="checkmark-circle-outline" size={16} color={Colors.success} style={{ marginRight: 8, marginTop: 2 }} />
            <Text style={styles.safetyTipText}>Meet somewhere public first</Text>
          </View>
          <View style={styles.safetyTipRow}>
            <Ionicons name="checkmark-circle-outline" size={16} color={Colors.success} style={{ marginRight: 8, marginTop: 2 }} />
            <Text style={styles.safetyTipText}>Share this plan with a trusted contact</Text>
          </View>
          <View style={styles.safetyTipRow}>
            <Ionicons name="checkmark-circle-outline" size={16} color={Colors.success} style={{ marginRight: 8, marginTop: 2 }} />
            <Text style={styles.safetyTipText}>Trust your gut — it&apos;s okay to leave</Text>
          </View>
        </AnimatedCard>
      )}
    </>
  );

  // ─── Chat tab content ───────────────────────────────────────────────────────
  const renderChat = () => (
    <AnimatedCard index={0} style={{ marginBottom: Spacing.md }}>
      <TouchableOpacity
        style={styles.chatCard}
        onPress={() => router.push({ pathname: '/chat', params: { planId: plan.id, planTitle: plan.title } })}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel="Open plan chat"
      >
        <View style={styles.chatCardIcon}>
          <Ionicons name="chatbubbles-outline" size={22} color={Colors.text} />
        </View>
        <View style={styles.flex1}>
          <Text style={styles.chatCardTitle}>Plan Chat</Text>
          <Text style={styles.chatCardSub}>Discuss this plan with participants</Text>
        </View>
        <Ionicons name="chevron-forward" size={22} color={Colors.textMuted} />
      </TouchableOpacity>
    </AnimatedCard>
  );

  // ─── Moments tab content ────────────────────────────────────────────────────
  const renderMoments = () => {
    if (plan.status !== 'confirmed') {
      return (
        <View style={styles.tabEmptyState}>
          <Ionicons name="lock-closed-outline" size={40} color={Colors.textMuted} style={{ marginBottom: 12 }} />
          <Text style={styles.tabEmptyTitle}>Moments are locked</Text>
          <Text style={styles.tabEmptyText}>Moments unlock after the plan is confirmed</Text>
        </View>
      );
    }
    return (
      <>
        {isCreator && !plan.dropSentAt ? (
          <View style={styles.dropToggle}>
            <View style={styles.flex1}>
              <Text style={styles.dropToggleTitle}>Moment drop</Text>
              <Text style={styles.dropToggleSub}>Once during the plan, everyone going gets 2 minutes to snap it.</Text>
            </View>
            <Switch
              value={plan.noDrop !== true}
              onValueChange={(on) => updateDoc(doc(db, 'plans', plan.id), { noDrop: !on }).catch(() => showToast('Couldn’t change that', 'error'))}
              trackColor={{ false: Colors.surfaceBright, true: Colors.primary }}
              thumbColor={Colors.background}
              accessibilityLabel="Moment drop during the plan"
            />
          </View>
        ) : null}
        <MomentsGallery
          planId={plan.id}
          isParticipant={isParticipant}
          dropId={plan.dropId ?? null}
          dropSentAtMs={planStartMs(plan.dropSentAt)}
        />
      </>
    );
  };

  return (
    <ScreenWrapper>
      <ScrollView
        contentContainerStyle={[styles.content, showVoteBar && { paddingBottom: VOTE_BAR_SPACE + 40 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => { setRefreshing(true); setTimeout(() => setRefreshing(false), 800); }}
            tintColor={Colors.primary}
          />
        }
      >
        {/* Cover image with floating header */}
        <View style={styles.coverWrapper}>
          <PlanCover
            category={plan.category}
            seed={plan.id}
            photoRef={plan.place?.photoRef}
            coverGifUrl={plan.coverGifUrl}
            coverStillUrl={plan.coverStillUrl}
            coverImageUrl={plan.coverImageUrl}
            variant="hero"
            style={styles.heroCover}
          />
          <View style={styles.floatHeader}>
            <TouchableOpacity
              style={styles.floatBtn}
              onPress={() => router.back()}
              activeOpacity={0.7}
              hitSlop={HIT_SLOP}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <Ionicons name="chevron-back" size={22} color={Colors.onDark} />
            </TouchableOpacity>
            <View style={styles.floatActions}>
              <TouchableOpacity
                style={styles.floatBtn}
                onPress={() => setShowSOS(true)}
                activeOpacity={0.7}
                hitSlop={HIT_SLOP}
                accessibilityRole="button"
                accessibilityLabel="Emergency SOS"
              >
                <Ionicons name="shield-outline" size={20} color={Colors.onDark} />
              </TouchableOpacity>
              {plan && uid !== plan.createdBy && (
                <TouchableOpacity
                  style={styles.floatBtn}
                  onPress={() => setShowReport(true)}
                  activeOpacity={0.7}
                  hitSlop={HIT_SLOP}
                  accessibilityRole="button"
                  accessibilityLabel="Report this plan"
                >
                  <Ionicons name="flag-outline" size={20} color={Colors.onDark} />
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={styles.floatBtn}
                onPress={handleShare}
                activeOpacity={0.7}
                hitSlop={HIT_SLOP}
                accessibilityRole="button"
                accessibilityLabel="Share plan"
              >
                <Ionicons name="share-outline" size={22} color={Colors.onDark} />
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Vote deadline banner */}
        {plan?.voteDeadline && plan.status === 'pending' && (() => {
          const deadlineMs = plan.voteDeadline?.seconds
            ? plan.voteDeadline.seconds * 1000
            : new Date(plan.voteDeadline).getTime();
          const diff = deadlineMs - Date.now();
          if (diff <= 0 || diff > 7 * 24 * 60 * 60 * 1000) return null;
          const totalHours = Math.floor(diff / 3600000);
          const days = Math.floor(totalHours / 24);
          const hours = totalHours % 24;
          const label = days > 0 ? `${days}d ${hours}h` : `${totalHours}h`;
          return (
            <View style={styles.deadlineBanner}>
              <Ionicons name="timer-outline" size={14} color={Colors.gold} />
              <Text style={styles.deadlineText}>Vote closes in {label}</Text>
            </View>
          );
        })()}

        {/* Moment drop: "2 minutes to snap it" while it's on, then "add yours (late)". */}
        <View style={styles.dropWrap}>
          <MomentDropBanner plan={plan} uid={uid} onSnapped={() => setActiveTab('Moments')} />
        </View>

        {/* Tab bar */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsBar}>
          {visibleTabs.map((t) => (
            <TouchableOpacity
              key={t.key}
              onPress={() => setActiveTab(t.key as DetailTab)}
              style={[styles.detailTab, activeTab === t.key && styles.detailTabActive]}
              activeOpacity={0.7}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === t.key }}
              accessibilityLabel={t.label}
            >
              <Text style={[styles.detailTabLabel, activeTab === t.key && styles.detailTabLabelActive]}>{t.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Tab content */}
        <View style={styles.tabContent}>
          {activeTab === 'Overview' && renderOverview()}
          {activeTab === 'Poll' && <PollTab plan={plan} uid={uid} />}
          {activeTab === 'Chat' && renderChat()}
          {activeTab === 'Moments' && renderMoments()}
        </View>
      </ScrollView>

      {/* Edit Modal */}
      {plan.inviteCode ? (
        <QrJoinModal visible={showQr} code={plan.inviteCode} title={plan.title || 'Join the plan'} onClose={() => setShowQr(false)} />
      ) : null}
      <EditPlanModal
        visible={showEdit}
        onClose={() => setShowEdit(false)}
        plan={plan}
        uid={uid}
      />

      {/* Quorum reached: the voters converge on the plan (monochrome, no confetti) */}
      <QuorumBurst ref={burstRef} />
      {showVoteBar && (
        <StickyVoteBar
          counts={rsvpTally}
          mine={myRsvp}
          confirmed={plan.status === 'confirmed'}
          busy={voting}
          onChoose={handleRsvp}
          onAddToCalendar={plan.dateTimestamp ? handleAddToCalendar : undefined}
        />
      )}
      <QuorumTakeover
        visible={takeover}
        title={plan.title}
        when={planDateLabel(plan.date, plan.dateTimestamp)}
        where={plan.location}
        cover={{
          category: plan.category,
          seed: plan.id,
          photoRef: plan.place?.photoRef,
          coverGifUrl: plan.coverGifUrl,
          coverStillUrl: plan.coverStillUrl,
          coverImageUrl: plan.coverImageUrl,
        }}
        going={plan.votes ?? []}
        onAddToCalendar={plan.dateTimestamp ? () => { setTakeover(false); handleAddToCalendar(); } : undefined}
        onOpenChat={() => { setTakeover(false); router.push({ pathname: '/chat', params: { planId: plan.id, planTitle: plan.title } }); }}
        onClose={() => setTakeover(false)}
      />

      <StickerPicker
        visible={showStickerPicker}
        onSelect={handleStickerComment}
        onClose={() => setShowStickerPicker(false)}
      />

      <ReactionsSheet
        visible={reactionsSheetKey !== null}
        reactions={plan?.reactions}
        initialKey={reactionsSheetKey === ALL_REACTIONS ? null : reactionsSheetKey}
        myUid={uid}
        iconFor={(k) => REACTION_ICON[k] ?? 'ellipse'}
        onRemoveMine={(k) => handleReact(k)}
        onPressPerson={(id) => {
          setReactionsSheetKey(null);
          router.push({ pathname: '/user-profile', params: { userId: id } } as any);
        }}
        onClose={() => setReactionsSheetKey(null)}
      />

      <ReactionBar
        visible={reactionBarOpen}
        reactions={REACTIONS}
        mine={(r) => !!plan?.reactions?.[r]?.includes(uid)}
        onPick={(r) => {
          setReactionBarOpen(false);
          handleReact(r);
        }}
        onClose={() => setReactionBarOpen(false)}
      />

      <ReportModal
        visible={showReport}
        planId={plan?.id || ''}
        planTitle={plan?.title}
        onClose={() => setShowReport(false)}
      />

      {/* Safety Timer Modal */}
      <SafetyTimerModal
        visible={showSafetyTimer}
        onClose={() => setShowSafetyTimer(false)}
        onStarted={(notifId, endsAt) => {
          setTimerNotifId(notifId);
          setTimerEndsAt(endsAt);
          setTimerActive(true);
          showToast('Safety timer started');
        }}
        planTitle={plan?.title || ''}
        planId={plan?.id || ''}
      />

      {/* SOS Modal */}
      <SOSModal
        visible={showSOS}
        onClose={() => setShowSOS(false)}
        plan={plan}
        emergencyContact={emergencyContact}
        onOpenSos={() => {
          // One modal at a time: close this sheet, then open the hold-to-SOS one.
          setShowSOS(false);
          setTimeout(() => setShowSosSheet(true), 250);
        }}
      />
      <SosSheet visible={showSosSheet} onClose={() => setShowSosSheet(false)} />
    </ScreenWrapper>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  loadingHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: Spacing.md, paddingVertical: Spacing.md,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  menuBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.text, flex: 1, textAlign: 'center' },
  loadingBody: { paddingHorizontal: Spacing.container, paddingTop: Spacing.md, gap: Spacing.sm },
  // Not-found state
  notFoundState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.xxl,
  },
  notFoundIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 0,
    backgroundColor: Colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  notFoundTitle: {
    fontSize: FontSize.xl,
    fontWeight: FontWeight.heavy,
    color: Colors.text,
    marginBottom: Spacing.xs,
    textAlign: 'center',
  },
  notFoundText: {
    fontSize: FontSize.md,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: Spacing.lg,
    maxWidth: 300,
  },
  notFoundBtn: {
    minHeight: 48,
    paddingHorizontal: Spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.full,
    backgroundColor: Colors.primary,
  },
  notFoundBtnText: {
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
    color: Colors.background,
  },
  content: { paddingBottom: 40 },
  // Cover / float header
  coverWrapper: { position: 'relative' },
  heroCover: { width: '100%', height: 220 },
  floatHeader: {
    position: 'absolute', top: 0, left: 0, right: 0,
    flexDirection: 'row', justifyContent: 'space-between',
    padding: 16, zIndex: 10,
  },
  floatBtn: {
    width: 44, height: 44, borderRadius: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)',
  },
  floatActions: { flexDirection: 'row', gap: 8 },
  // Shared utility styles (hoisted to avoid inline objects in render)
  flex1: { flex: 1 },
  dim: { opacity: 0.4 },
  mb6: { marginBottom: 6 },
  noBorderBottom: { borderBottomWidth: 0 },
  countLabel: { color: Colors.textMuted, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  iconMr4: { marginRight: 4 },
  iconMr6: { marginRight: 6 },
  iconMl6: { marginLeft: 6 },
  avatarInitial: { color: Colors.text, fontWeight: FontWeight.bold },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  participantTouchable: { flexDirection: 'row', alignItems: 'center', flex: 1, gap: 10 },
  btnRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  // Tabs
  dropWrap: { paddingHorizontal: Spacing.md },
  clashRow: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: Spacing.sm },
  clashText: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.heavy },
  dropToggle: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginHorizontal: Spacing.md, marginBottom: Spacing.sm,
    padding: Spacing.sm, borderWidth: 1.5, borderColor: Colors.border, borderRadius: Radius.md,
  },
  dropToggleTitle: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.heavy },
  dropToggleSub: { color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: 2 },
  tabsBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    paddingHorizontal: Spacing.container,
  },
  detailTab: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    marginBottom: -1,
  },
  detailTabActive: {
    borderBottomColor: Colors.primary,
  },
  detailTabLabel: {
    fontSize: FontSize.sm,
    fontWeight: FontWeight.semibold,
    color: Colors.textMuted,
  },
  detailTabLabelActive: {
    color: Colors.primary,
    fontWeight: FontWeight.bold,
  },
  tabContent: { paddingHorizontal: Spacing.container, paddingTop: Spacing.sm },
  // Tab empty states
  tabEmptyState: { alignItems: 'center', paddingVertical: 60, paddingHorizontal: Spacing.xl },
  tabEmptyTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.text, marginBottom: 6 },
  tabEmptyText: { fontSize: FontSize.md, color: Colors.textMuted, textAlign: 'center' },
  // Plan info
  planTitle: {
    fontSize: FontSize.xxl,
    fontWeight: FontWeight.black,
    color: Colors.text,
    letterSpacing: -0.5,
    lineHeight: 38,
    marginBottom: Spacing.sm,
  },
  categoryTagRow: { flexDirection: 'row', marginBottom: Spacing.sm },
  categoryTag: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 2,
    borderColor: Colors.border,
  },
  categoryTagText: {
    color: Colors.textSecondary,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.bold,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  planDesc: { fontSize: FontSize.md, color: Colors.textSecondary, marginBottom: Spacing.sm, lineHeight: 24 },
  metaGrid: { gap: 8, marginBottom: 12 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  metaLink: { textDecorationLine: 'underline', flexShrink: 1 },
  metaText: { fontSize: FontSize.md, color: Colors.textSecondary },
  reactionsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
  reactHint: { fontSize: FontSize.xs, color: Colors.textMuted, marginBottom: 12 },
  whoReacted: {
    fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: FontWeight.semibold,
    textDecorationLine: 'underline', paddingHorizontal: 4,
  },
  creatorActions: { flexDirection: 'row', gap: 8, marginTop: 4, flexWrap: 'wrap' },
  editBtn: {
    flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: Radius.md,
    backgroundColor: Colors.surfaceRaised, borderWidth: 2, borderColor: Colors.border,
  },
  editBtnText: { color: Colors.text, fontWeight: '600', fontSize: FontSize.sm },
  archiveBtn: {
    flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: Radius.md,
    backgroundColor: Colors.goldDim, borderWidth: 2, borderColor: Colors.goldBorder,
  },
  archiveBtnText: { color: Colors.gold, fontWeight: '600', fontSize: FontSize.sm },
  deleteBtn: {
    flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: Radius.md,
    backgroundColor: Colors.tertiaryDim, borderWidth: 2, borderColor: Colors.tertiaryBorder,
  },
  deleteBtnText: { color: Colors.error, fontWeight: '600', fontSize: FontSize.sm },
  leaveBtn: {
    flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: Radius.md,
    borderWidth: 2, borderColor: Colors.border,
  },
  leaveBtnText: { color: Colors.textMuted, fontWeight: '600', fontSize: FontSize.sm },
  calendarBtn: {
    marginTop: 8, paddingVertical: 12, alignItems: 'center', borderRadius: Radius.md,
    backgroundColor: Colors.successDim, borderWidth: 2, borderColor: Colors.secondaryBorder,
    flexDirection: 'row', justifyContent: 'center',
  },
  calendarBtnText: { color: Colors.success, fontWeight: '700', fontSize: FontSize.sm },
  templateBtn: { marginTop: 4, borderColor: Colors.primaryBorder, backgroundColor: Colors.primaryDim },
  templateBtnText: { color: Colors.primary },
  sectionTitle: { fontSize: FontSize.lg, fontWeight: '700', color: Colors.text, marginBottom: 12 },
  sectionTitleTight: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.text },
  quorumHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs,
  },
  quorumCount: {
    fontSize: FontSize.xl,
    fontWeight: FontWeight.black,
    color: Colors.text,
    fontVariant: ['tabular-nums'],
  },
  quorumCountDim: {
    fontSize: FontSize.lg,
    fontWeight: FontWeight.bold,
    color: Colors.textMuted,
    marginBottom: 2,
  },
  quorumCountRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  plusOne: { left: 0, top: -6 },
  plusOneText: { fontSize: FontSize.sm, fontWeight: FontWeight.black, color: Colors.text },
  quorumSub: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    fontWeight: FontWeight.medium,
    marginBottom: Spacing.sm,
  },
  quorumBarWrap: { marginBottom: Spacing.md },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  inviteToggle: { color: Colors.primary, fontWeight: '700', fontSize: FontSize.sm },
  chatCard: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 48 },
  chatCardIcon: {
    width: 44, height: 44, borderRadius: 0,
    backgroundColor: Colors.surfaceRaised,
    alignItems: 'center', justifyContent: 'center',
  },
  chatCardTitle: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.text, marginBottom: 2 },
  chatCardSub: { fontSize: FontSize.sm, color: Colors.textSecondary, lineHeight: 18 },
  participantRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, gap: 10 },
  participantAvatar: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: Colors.primary + '44', alignItems: 'center', justifyContent: 'center',
  },
  participantName: { flex: 1, color: Colors.text, fontSize: FontSize.md },
  votedBadge: {
    backgroundColor: Colors.successDim,
    paddingHorizontal: 8, paddingVertical: 3,
    borderRadius: Radius.md,
  },
  votedText: { color: Colors.success, fontSize: FontSize.xs, fontWeight: '700' },
  addFriendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
  },
  addFriendText: { color: Colors.text, fontSize: FontSize.xs, fontWeight: '700' },
  headcount: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold, marginTop: -6, marginBottom: 10 },
  guestNote: { color: Colors.textMuted, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  nudgeBtn: {
    width: 32,
    height: 32,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  requestedText: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: '600' },
  inviteSection: { marginTop: 12, borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 12 },
  inviteSectionTitle: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '700', marginBottom: 8 },
  inviteRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, gap: 10 },
  inviteHandle: { color: Colors.primary, fontSize: FontSize.xs },
  inviteBtn: {
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.md,
    backgroundColor: Colors.primaryDim, borderWidth: 1, borderColor: Colors.primaryBorder,
  },
  inviteBtnText: { color: Colors.primary, fontWeight: '700', fontSize: FontSize.sm },
  noFriendsText: { color: Colors.textSecondary, fontSize: FontSize.sm, marginTop: 8, textAlign: 'center' },
  inviteCodeSection: { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: Colors.border },
  inviteCodeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  inviteCodeLabel: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '600', flex: 1 },
  inviteCodeBadge: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.primary + '22', paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.primary + '44',
  },
  inviteCodeText: { color: Colors.primary, fontWeight: '800', fontSize: FontSize.md, letterSpacing: 2 },
  photoThumb: { width: 90, height: 90, borderRadius: Radius.md },
  photoEmpty: { alignItems: 'center', paddingVertical: Spacing.lg, gap: Spacing.xs },
  photoEmptyText: { color: Colors.textMuted, fontSize: FontSize.sm, textAlign: 'center', lineHeight: 20 },
  checklistInputRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  checklistInput: {
    flex: 1, backgroundColor: Colors.background, borderWidth: 2, borderColor: Colors.border,
    borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: 10,
    color: Colors.text, fontSize: FontSize.md,
  },
  checklistAddBtn: {
    width: 44, height: 44, borderRadius: Radius.md, backgroundColor: Colors.primary,
    alignItems: 'center', justifyContent: 'center',
  },
  checklistEmpty: { alignItems: 'center', paddingVertical: 20 },
  checklistEmptyText: { color: Colors.textMuted, fontSize: FontSize.sm, textAlign: 'center' },
  commentItem: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: Colors.border + '55',
  },
  commentAvatar: {
    width: 28, height: 28, borderRadius: 14, backgroundColor: Colors.primary + '44',
    alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 2,
  },
  commentAvatarText: { color: Colors.text, fontWeight: '700', fontSize: 12 },
  commentHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  commentAuthor: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.text },
  commentTime: { fontSize: FontSize.xs, color: Colors.textMuted },
  commentText: { fontSize: FontSize.md, color: Colors.textSecondary, lineHeight: 20 },
  commentInputRow: { marginTop: 12, marginBottom: 0 },
  commentStickerBtn: { justifyContent: 'center', paddingRight: 8 },
  commentsEmpty: { alignItems: 'center', paddingVertical: 16 },
  commentsEmptyText: { color: Colors.textMuted, fontSize: FontSize.sm },
  ratingCard: {
    backgroundColor: Colors.gold + '12',
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.gold + '44',
    padding: Spacing.md,
    marginTop: Spacing.sm,
    gap: 10,
  },
  ratingCardHeader: { flexDirection: 'row', alignItems: 'center' },
  ratingCardTitle: { fontSize: FontSize.md, fontWeight: '700', color: Colors.gold },
  ratingCardSub: { fontSize: FontSize.sm, color: Colors.textSecondary },
  ratingSubmitBtn: {
    backgroundColor: Colors.gold,
    paddingVertical: 10,
    borderRadius: Radius.full,
    alignItems: 'center',
  },
  ratingSubmitText: { color: Colors.background, fontWeight: '700', fontSize: FontSize.sm },
  scamBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: Colors.error + '22',
    borderWidth: 1,
    borderColor: Colors.error + '44',
    borderRadius: Radius.md,
    padding: Spacing.sm,
    marginBottom: 10,
  },
  scamBannerText: {
    flex: 1,
    fontSize: FontSize.sm,
    color: Colors.error,
    lineHeight: 18,
  },
  tellFriendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: Radius.full,
    borderWidth: 2,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
    alignSelf: 'flex-start',
    marginBottom: 12,
  },
  tellFriendText: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  timerActiveBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.success + '18',
    borderWidth: 1,
    borderColor: Colors.success + '44',
    borderRadius: Radius.md,
    padding: Spacing.sm,
    marginTop: 8,
    gap: 10,
  },
  timerActiveTitle: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: Colors.success,
  },
  timerCountdown: {
    fontSize: FontSize.xs,
    color: Colors.success,
    marginTop: 2,
  },
  imSafeBtn: {
    backgroundColor: Colors.success,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.full,
  },
  imSafeBtnText: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: Colors.background,
  },
  safetyTimerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    paddingVertical: 10,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
  },
  safetyTimerBtnText: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  safetyTipRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  safetyTipText: {
    fontSize: FontSize.md,
    color: Colors.textSecondary,
    flex: 1,
    lineHeight: 20,
  },
  deadlineBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: Colors.goldDim,
    borderRadius: Radius.sm, paddingHorizontal: 12, paddingVertical: 8,
    marginHorizontal: 16, marginBottom: 8, borderWidth: 1, borderColor: Colors.gold + '33',
  },
  deadlineText: { fontSize: FontSize.sm, color: Colors.gold, fontWeight: FontWeight.semibold },
  // Stitch: Plan Detail - Social Focus
  upcomingLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 2,
    marginBottom: 6,
  },
  statusBadgeRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    marginBottom: 8,
  },
  autoBadge: {
    backgroundColor: Colors.secondary,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radius.md,
  },
  autoBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: Colors.background,
    letterSpacing: 1,
  },
  pendingBadge: {
    backgroundColor: Colors.surfaceRaised,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.border,
  },
  pendingBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.textSecondary,
    letterSpacing: 0.5,
  },
  detailsBox: {
    backgroundColor: Colors.surfaceRaised,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.border,
    marginTop: Spacing.md,
    marginBottom: Spacing.sm,
    overflow: 'hidden',
  },
  detailsBoxLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 2,
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  detailsBoxRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: 11,
  },
  detailsBoxKey: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  detailsBoxValue: {
    fontSize: FontSize.sm,
    fontWeight: FontWeight.semibold,
    color: Colors.text,
  },
  detailsBoxDivider: {
    height: 1,
    backgroundColor: Colors.border,
    marginHorizontal: Spacing.md,
  },
  whoIsInSection: {
    paddingHorizontal: Spacing.container,
    paddingVertical: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    marginVertical: Spacing.sm,
  },
  whoIsInLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 2,
    marginBottom: 10,
  },
  whoIsInScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: Spacing.sm,
  },
  whoIsInAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Colors.background,
  },
  whoIsInAvatarOverlap: { marginLeft: AVATAR_OVERLAP },
  whoIsInAvatarMore: {
    backgroundColor: Colors.surfaceRaised,
    borderColor: Colors.background,
  },
  whoIsInInitial: {
    fontSize: FontSize.sm,
    fontWeight: FontWeight.bold,
    color: Colors.background,
  },
  whoIsInMoreText: {
    fontSize: FontSize.xs,
    fontWeight: FontWeight.heavy,
    color: Colors.textSecondary,
  },
  lastTimeSection: {
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  lastTimeLabelText: {
    fontSize: 10,
    fontWeight: '800',
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 2,
    paddingHorizontal: Spacing.container,
    marginBottom: 10,
  },
  lastTimeScroll: {
    paddingHorizontal: Spacing.container,
    gap: 8,
  },
  lastTimePhoto: {
    width: 120,
    height: 90,
    borderRadius: Radius.md,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 2,
    borderColor: Colors.border,
  },
  liveActivityLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 2,
    paddingHorizontal: Spacing.container,
    paddingTop: Spacing.sm,
    paddingBottom: 8,
  },
});
