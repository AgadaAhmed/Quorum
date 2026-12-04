import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Alert,
  Animated,
  FlatList,
  Image,
  KeyboardAvoidingView,
  ListRenderItemInfo,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { hasScamKeywords, hasProhibitedContent } from '../lib/scamDetection';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { Image as ExpoImage } from 'expo-image';
import GifPicker from '../components/GifPicker';
import { GifResult } from '../lib/gifProvider';
import Avatar from '../components/Avatar';
import { PlaceMessageCard, LocationMessageCard } from '../components/chat/ShareMessageCards';
import PlacePickerModal from '../components/chat/PlacePickerModal';
import PlanVenueMap from '../components/chat/PlanVenueMap';
import {
  sharedFromPlace,
  placeSeedParam,
  type SharedPlace,
  type SharedLocation,
} from '../lib/chatShares';
import type { Place } from '../lib/places';
import {
  collection,
  onSnapshot,
  addDoc,
  serverTimestamp,
  query,
  orderBy,
  limit,
  where,
  Timestamp,
  doc,
  getDoc,
  deleteDoc,
  updateDoc,
  arrayUnion,
  arrayRemove,
  setDoc,
  deleteField,
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { auth, db, storage } from '../lib/firebase';
import { markFeedRead } from '../lib/notificationFeed';
import { dmParticipantsOf } from '../lib/dm';
import { getChatHistoryCutoff } from '../lib/subscription';
import { useSubscription } from '../hooks/useSubscription';
import { useToast } from '../components/Toast';
import ScreenWrapper from '../components/ScreenWrapper';
import { SkeletonChatBubble } from '../components/SkeletonLoader';
import { Fonts, FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/ThemeContext';
import { Ionicons } from '@expo/vector-icons';
import Composer from '../components/chat/Composer';
import { previewOf } from '../lib/chatPreview';
import { openInMaps } from '../lib/openInMaps';
import StickerMessage, { type StickerRef } from '../components/chat/StickerMessage';
import StickerPicker from '../components/StickerPicker';
import ReactionsSheet from '../components/chat/ReactionsSheet';
import MuteSheet from '../components/chat/MuteSheet';
import VoiceRecorderBar, { type RecorderEnd } from '../components/chat/VoiceRecorderBar';
import VoiceMessage, { VoicePlayerContext, useVoicePlayer } from '../components/chat/VoiceMessage';
import { subscribePrivateProfile } from '../lib/privateProfile';
import { muteChat } from '../lib/quiet';
import { muteLabel, type MuteOption } from '../lib/quietCore';
import * as Clipboard from 'expo-clipboard';

const REACTION_EMOJIS = ['+1', 'love', 'haha', 'wow', 'sad', 'fire'] as const;
// The design system bans emoji, so reactions render as monochrome Ionicons.
// The stored keys stay as these strings (don't rename — existing reactions are
// keyed by them); we only map each key to an icon at render time.
const REACTION_ICON: Record<string, React.ComponentProps<typeof Ionicons>['name']> = {
  '+1': 'thumbs-up',
  love: 'heart',
  haha: 'happy',
  wow: 'sparkles',
  sad: 'sad',
  fire: 'flame',
};

// How long a typing signal is considered "active" before it is ignored.
const TYPING_ACTIVE_MS = 4000;
// Debounce before the local user's typing signal is cleared from the room doc.
const TYPING_CLEAR_MS = 3500;

type Reactions = { [emoji: string]: string[] };

/** A quoted message a reply points at (denormalized so the bubble needs no lookup). */
type ReplyRef = { id?: string; senderName: string; preview: string };

/** The chat's pinned message (room doc `pinned`; plan chats and DMs). */
type PinnedRef = { id: string; text: string; by: string; byName: string };

type Message = {
  id: string;
  text?: string;
  type?: 'text' | 'image' | 'gif' | 'place' | 'location' | 'sticker' | 'voice';
  sticker?: StickerRef;
  /** Voice notes: the recording (chat-media/…) and its length. */
  audioUrl?: string;
  durationMs?: number;
  imageUrl?: string;
  gifUrl?: string;
  place?: SharedPlace;
  location?: SharedLocation;
  replyTo?: ReplyRef;
  senderId: string;
  senderName: string;
  timestamp?: Timestamp | null;
  reactions?: Reactions;
};


type Participant = { id: string; displayName: string; username?: string };

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function renderTextWithMentions(
  text: string,
  isOwn: boolean,
  styles: ReturnType<typeof makeStyles>
) {
  const parts = text.split(/(@\w+)/g);
  return (
    <>
      {parts.map((part, i) =>
        part.startsWith('@') ? (
          <Text key={i} style={[styles.mentionText, isOwn && styles.mentionTextOwn]}>
            {part}
          </Text>
        ) : (
          <Text key={i}>{part}</Text>
        )
      )}
    </>
  );
}

function formatTime(ts?: Timestamp | null): string {
  const date = ts?.toDate?.() ?? null;
  if (!date) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function initialOf(name?: string): string {
  const trimmed = (name || '').trim();
  return trimmed ? trimmed[0].toUpperCase() : '?';
}

// ─────────────────────────────────────────────────────────────────────────────
// Typing indicator
// ─────────────────────────────────────────────────────────────────────────────

function TypingDots() {
  const styles = useThemedStyles(makeStyles);
  const dot1 = useRef(new Animated.Value(0)).current;
  const dot2 = useRef(new Animated.Value(0)).current;
  const dot3 = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const bounce = (dot: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(dot, { toValue: -4, duration: 220, useNativeDriver: true }),
          Animated.timing(dot, { toValue: 0, duration: 220, useNativeDriver: true }),
          Animated.delay(420),
        ])
      );
    const animations = [bounce(dot1, 0), bounce(dot2, 150), bounce(dot3, 300)];
    animations.forEach((a) => a.start());
    return () => animations.forEach((a) => a.stop());
  }, [dot1, dot2, dot3]);

  return (
    <View style={styles.typingDots}>
      {[dot1, dot2, dot3].map((dot, i) => (
        <Animated.View key={i} style={[styles.typingDot, { transform: [{ translateY: dot }] }]} />
      ))}
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Chat bubble (memoized so the inverted list only re-renders changed rows)
// ─────────────────────────────────────────────────────────────────────────────

type ChatBubbleProps = {
  message: Message;
  isOwn: boolean;
  index: number;
  myUid: string;
  onLongPress: (msg: Message) => void;
  /** Double-tap the bubble → heart it (again to un-heart). */
  onDoubleTap: (msg: Message) => void;
  /** Tap a reaction pill → who reacted (that reaction's tab). */
  onShowReactions: (msg: Message, key: string) => void;
  /** Small line under the bubble, e.g. "Seen" on your last DM. */
  footnote?: string;
  onPressAuthor: (userId: string) => void;
  onPressPlace: (place: SharedPlace) => void;
  onPressLocation: (loc: SharedLocation) => void;
  avatar?: { avatarUrl?: string; avatarGifUrl?: string; avatarStillUrl?: string; decorationId?: string | null };
};

const ChatBubble = memo(function ChatBubble({
  message,
  isOwn,
  index,
  myUid,
  onLongPress,
  onDoubleTap,
  onShowReactions,
  onPressAuthor,
  onPressPlace,
  onPressLocation,
  avatar,
  footnote,
}: ChatBubbleProps) {
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);
  const slideX = useRef(new Animated.Value(isOwn ? 40 : -40)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const delay = Math.min(index * 30, 300);
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 250, delay, useNativeDriver: true }),
      Animated.spring(slideX, { toValue: 0, tension: 80, friction: 10, delay, useNativeDriver: true }),
    ]).start();
    // Run once on mount only — re-animating on prop changes would be jarring.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLongPress = useCallback(() => onLongPress(message), [message, onLongPress]);

  // Two taps within 280 ms = heart it, with a little pop on the bubble.
  const lastTap = useRef(0);
  const pop = useRef(new Animated.Value(1)).current;
  const handlePress = useCallback(() => {
    const now = Date.now();
    if (now - lastTap.current < 280) {
      lastTap.current = 0;
      onDoubleTap(message);
      Animated.sequence([
        Animated.timing(pop, { toValue: 1.06, duration: 90, useNativeDriver: true }),
        Animated.spring(pop, { toValue: 1, friction: 4, useNativeDriver: true }),
      ]).start();
    } else {
      lastTap.current = now;
    }
  }, [message, onDoubleTap, pop]);

  const activeReactions = useMemo(
    () =>
      message.reactions
        ? Object.entries(message.reactions).filter(([, uids]) => uids.length > 0)
        : [],
    [message.reactions]
  );

  const timeLabel = formatTime(message.timestamp);
  const bareMedia = !message.replyTo
    && ((message.type === 'gif' && !!message.gifUrl) || (message.type === 'image' && !!message.imageUrl));

  return (
    <Animated.View
      style={[
        styles.bubbleContainer,
        isOwn ? styles.ownBubbleContainer : styles.otherBubbleContainer,
        { opacity, transform: [{ translateX: slideX }] },
      ]}
    >
      {!isOwn && (
        <TouchableOpacity
          style={styles.senderAvatar}
          onPress={() => onPressAuthor(message.senderId)}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={`View ${message.senderName}'s profile`}
        >
          <Avatar
            name={message.senderName}
            uploadUrl={avatar?.avatarUrl}
            gifUrl={avatar?.avatarGifUrl}
            stillUrl={avatar?.avatarStillUrl}
            decorationId={avatar?.decorationId ?? null}
            imageStyle={styles.senderAvatarImg}
            initialStyle={styles.senderAvatarText}
          />
        </TouchableOpacity>
      )}
      <View style={[styles.bubbleColumn, isOwn && styles.bubbleColumnOwn]}>
        {/* Who and when sit above the bubble in small mono, like the website's
            chat — the bubble itself holds only the message. */}
        {(!isOwn || !!timeLabel) && (
          <Text style={styles.metaLine} numberOfLines={1}>
            {isOwn ? timeLabel : [message.senderName, timeLabel].filter(Boolean).join(' · ')}
          </Text>
        )}
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={handlePress}
          onLongPress={handleLongPress}
          delayLongPress={350}
          accessibilityHint="Double-tap to heart, press and hold for more"
        >
          <Animated.View style={{ transform: [{ scale: pop }] }}>
          {message.type === 'sticker' && message.sticker ? (
            // Stickers stand on their own — no bubble chrome.
            <View style={[styles.stickerWrap, isOwn && styles.stickerWrapOwn]}>
              <StickerMessage sticker={message.sticker} />
            </View>
          ) : bareMedia ? (
            // A GIF or photo is its own frame — no bubble around it.
            <ExpoImage
              source={{ uri: (message.gifUrl ?? message.imageUrl)! }}
              style={styles.chatImageBare}
              contentFit="cover"
              cachePolicy="memory-disk"
              recyclingKey={message.gifUrl ?? message.imageUrl}
              autoplay
              accessibilityIgnoresInvertColors
            />
          ) : (
          <View style={[styles.bubble, isOwn ? styles.ownBubble : styles.otherBubble]}>
            {message.replyTo ? (
              <View style={[styles.replyStrip, isOwn && styles.replyStripOwn]}>
                <Text style={[styles.replyName, isOwn && styles.ownBubbleText]} numberOfLines={1}>
                  {message.replyTo.senderName}
                </Text>
                <Text style={[styles.replyPreview, isOwn && styles.ownBubbleText]} numberOfLines={1}>
                  {message.replyTo.preview}
                </Text>
              </View>
            ) : null}
            {message.type === 'gif' && message.gifUrl ? (
              <ExpoImage
                source={{ uri: message.gifUrl }}
                style={styles.chatImage}
                contentFit="cover"
                cachePolicy="memory-disk"
                recyclingKey={message.gifUrl}
                autoplay
                accessibilityIgnoresInvertColors
              />
            ) : message.type === 'voice' && message.audioUrl ? (
              <VoiceMessage id={message.id} url={message.audioUrl} durationMs={message.durationMs} isOwn={isOwn} />
            ) : message.type === 'image' && message.imageUrl ? (
              <Image source={{ uri: message.imageUrl }} style={styles.chatImage} resizeMode="cover" />
            ) : message.type === 'place' && message.place ? (
              <PlaceMessageCard place={message.place} onPress={() => onPressPlace(message.place!)} />
            ) : message.type === 'location' && message.location ? (
              <LocationMessageCard location={message.location} onPress={() => onPressLocation(message.location!)} />
            ) : (
              <Text style={[styles.bubbleText, isOwn && styles.ownBubbleText]}>
                {renderTextWithMentions(message.text ?? '', isOwn, styles)}
              </Text>
            )}
          </View>
          )}
          </Animated.View>
        </TouchableOpacity>

        {activeReactions.length > 0 && (
          <View style={[styles.reactionsRow, isOwn && styles.reactionsRowOwn]}>
            {activeReactions.map(([emoji, uids]) => {
              const mine = uids.includes(myUid);
              return (
                <TouchableOpacity
                  key={emoji}
                  onPress={() => onShowReactions(message, emoji)}
                  style={[styles.reactionPill, mine && styles.reactionPillActive]}
                  activeOpacity={0.7}
                  hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                  accessibilityRole="button"
                  accessibilityLabel={`${emoji} reaction, ${uids.length}${
                    mine ? ', including you' : ''
                  }. Show who reacted`}
                >
                  <Ionicons
                    name={REACTION_ICON[emoji] ?? 'ellipse'}
                    size={13}
                    color={Colors.text}
                  />
                  <Text style={styles.reactionCount}>{uids.length}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
        {footnote ? <Text style={[styles.footnote, isOwn && styles.footnoteOwn]}>{footnote}</Text> : null}
      </View>
    </Animated.View>
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// Screen
// ─────────────────────────────────────────────────────────────────────────────

export default function ChatScreen({
  keyboardVerticalOffset = 0,
  embedded = false,
}: {
  /** Inside another screen's header (the Social tab), which already clears
   *  the status bar — so no status-bar padding on top of this header. */
  embedded?: boolean;
  // When rendered inside a tab (e.g. the Social tab's global chat), the bottom
  // tab bar sits below this screen and the keyboard would otherwise hide the
  // input. The embedding screen passes the tab-bar height here. Pushed
  // full-screen routes (DMs, plan chat) leave it at 0.
  keyboardVerticalOffset?: number;
} = {}) {
  const router = useRouter();
  const { planId, planTitle, roomId, title, kind } = useLocalSearchParams<{
    planId?: string;
    planTitle?: string;
    roomId?: string;
    title?: string;
    kind?: string;
  }>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(true);
  // Gates the DM message/typing subscriptions until the room doc exists, so their
  // rule check (get() on the room doc) can't be denied on a brand-new DM.
  const [dmReady, setDmReady] = useState(false);
  const [input, setInput] = useState('');
  const [senderName, setSenderName] = useState('');
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [showParticipants, setShowParticipants] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [reactionPickerMsg, setReactionPickerMsg] = useState<Message | null>(null);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [showStickerPicker, setShowStickerPicker] = useState(false);
  const [showPlacePicker, setShowPlacePicker] = useState(false);
  // The plan's venue (plan chats only), shown as a small map at the top.
  const [planPlace, setPlanPlace] = useState<SharedPlace | null>(null);
  // Cache of message senders' avatar fields, so their pfp/GIF shows on bubbles.
  const [senderAvatars, setSenderAvatars] = useState<
    Record<string, { avatarUrl?: string; avatarGifUrl?: string; avatarStillUrl?: string; decorationId?: string | null }>
  >({});
  const [replyDraft, setReplyDraft] = useState<ReplyRef | null>(null);
  // Your muted chats (owner-only private/info): this chat's bell shows it.
  const [mutedChats, setMutedChats] = useState<Record<string, number>>({});
  const [showMute, setShowMute] = useState(false);
  const [pinned, setPinned] = useState<PinnedRef | null>(null);
  // Voice notes: one player for the chat; the recorder replaces the composer.
  const voicePlayer = useVoicePlayer();
  const [recording, setRecording] = useState(false);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [typingNames, setTypingNames] = useState<Record<string, string>>({});
  const flatListRef = useRef<FlatList<Message>>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { showToast } = useToast();
  const uid = auth.currentUser?.uid || '';
  const { isPro } = useSubscription();
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);

  // One engine serves plan chat, the global room, and DMs.
  const ROOM_ID = roomId || planId || 'global';
  const chatKind = kind || (planId ? 'plan' : 'global');
  const headerTitle = title || planTitle || (chatKind === 'global' ? 'Global Chat' : 'Chat');
  const dmPeers = useMemo(() => dmParticipantsOf(ROOM_ID), [ROOM_ID]);

  // For DMs, ensure the room doc (with participants) exists so the messages
  // subcollection rules and the inbox listing work. The message/typing
  // subscriptions wait on `dmReady` so they never read the room doc before it
  // exists (which the rules would deny, permanently killing the listener).
  useEffect(() => {
    if (chatKind !== 'dm') {
      setDmReady(true); // non-DM rooms don't gate
      return;
    }
    setDmReady(false);
    if (!uid || dmPeers.length !== 2) return;
    let active = true;
    setDoc(doc(db, 'chats', ROOM_ID), { participants: dmPeers, kind: 'dm' }, { merge: true })
      .catch(() => {})
      .finally(() => {
        if (active) setDmReady(true);
      });
    return () => {
      active = false;
    };
  }, [chatKind, uid, dmPeers, ROOM_ID]);

  // Update the DM room doc's last-message summary (powers the inbox list).
  const touchRoom = useCallback(
    async (preview: string) => {
      if (chatKind !== 'dm' || dmPeers.length !== 2) return;
      try {
        await setDoc(
          doc(db, 'chats', ROOM_ID),
          {
            participants: dmPeers,
            kind: 'dm',
            lastMessage: preview,
            lastSenderId: uid,
            lastTimestamp: serverTimestamp(),
          },
          { merge: true }
        );
      } catch {
        // best-effort — the message itself already sent
      }
    },
    [chatKind, dmPeers, ROOM_ID, uid]
  );

  const goToUser = useCallback(
    (userId: string) => {
      if (userId && userId !== uid) {
        router.push({ pathname: '/user-profile', params: { userId } } as any);
      }
    },
    [router, uid]
  );

  useEffect(() => {
    if (!uid) return;
    return subscribePrivateProfile(uid, (p) => setMutedChats(p.mutedChats || {}));
  }, [uid]);
  const mutedNow = muteLabel(mutedChats, ROOM_ID);
  const onPickMute = useCallback(async (option: MuteOption | null) => {
    setShowMute(false);
    if (!uid) return;
    Haptics.selectionAsync();
    try {
      await muteChat(uid, ROOM_ID, option);
      showToast(option ? 'Chat muted' : 'Chat unmuted');
    } catch {
      showToast('Couldn’t change that. Try again.', 'error');
    }
  }, [uid, ROOM_ID, showToast]);

  const startQuorumFromDm = useCallback(() => {
    router.push({ pathname: '/create-plan', params: { fromRoomId: ROOM_ID } } as any);
  }, [router, ROOM_ID]);

  // ── Sharing a place / location into the chat ───────────────────────────────
  // Load the plan's venue (plan chats only) so it can be shown as a small map.
  useEffect(() => {
    if (chatKind !== 'plan') {
      setPlanPlace(null);
      return;
    }
    let cancelled = false;
    getDoc(doc(db, 'plans', ROOM_ID))
      .then((snap) => {
        const p = snap.data()?.place;
        if (!cancelled) setPlanPlace(p && p.placeId ? (p as SharedPlace) : null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [chatKind, ROOM_ID]);

  const sendShareMessage = useCallback(
    async (payload: Record<string, unknown>, preview: string, failMsg: string) => {
      if (!uid) return;
      const reply = replyDraft;
      setReplyDraft(null);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      try {
        await addDoc(collection(db, 'chats', ROOM_ID, 'messages'), {
          ...payload,
          senderId: uid,
          senderName: senderName || 'Anonymous',
          timestamp: serverTimestamp(),
          ...(reply ? { replyTo: reply } : {}),
        });
        touchRoom(preview);
      } catch {
        showToast(failMsg, 'error');
      }
    },
    [ROOM_ID, replyDraft, senderName, showToast, touchRoom, uid]
  );

  const handleStickerSelected = useCallback(
    (sticker: StickerRef) => {
      setShowStickerPicker(false);
      sendShareMessage({ type: 'sticker', sticker }, 'Sticker', 'Failed to send sticker');
    },
    [sendShareMessage]
  );

  const handleSharePlace = useCallback(
    (place: Place) => {
      setShowPlacePicker(false);
      const shared = sharedFromPlace(place);
      sendShareMessage({ type: 'place', place: shared }, shared.name, 'Failed to share place');
    },
    [sendShareMessage]
  );

  const handleShareLocation = useCallback(async () => {
    if (!uid) return;
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        showToast('Location permission is needed to share your location', 'error');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({});
      const loc: SharedLocation = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      // Best-effort human-readable label.
      try {
        const [geo] = await Location.reverseGeocodeAsync({ latitude: loc.lat, longitude: loc.lng });
        const label = [geo?.name, geo?.city].filter(Boolean).join(', ');
        if (label) loc.label = label;
      } catch {
        // No label — the coords card still works.
      }
      await sendShareMessage({ type: 'location', location: loc }, 'Location', 'Failed to share location');
    } catch {
      showToast('Could not get your location', 'error');
    }
  }, [sendShareMessage, showToast, uid]);


  const onPressPlaceMessage = useCallback(
    (place: SharedPlace) => {
      router.push({
        pathname: '/create-plan',
        params: { title: place.name, placeJson: placeSeedParam(place) },
      } as any);
    },
    [router]
  );

  const onPressLocationMessage = useCallback((loc: SharedLocation) => {
    openInMaps({ lat: loc.lat, lng: loc.lng, name: loc.label });
  }, []);

  // ── Messages + typing subscriptions ───────────────────────────────────────
  useEffect(() => {
    if (uid) {
      getDoc(doc(db, 'users', uid))
        .then((snap) => setSenderName(snap.data()?.username || snap.data()?.displayName || 'Anonymous'))
        .catch(() => setSenderName('Anonymous'));
    }

    // On a DM, wait until the room doc is created — otherwise the message/typing
    // reads (which the rules resolve via get() on that doc) get denied and the
    // listener dies for good.
    if (chatKind === 'dm' && !dmReady) return;

    // Newest N, newest-first, then flipped for display. Ascending + limit kept
    // the OLDEST N, so once a room passed the limit new messages never showed.
    const cutoff = getChatHistoryCutoff(isPro ? 'pro' : 'free');
    const q = cutoff
      ? query(
          collection(db, 'chats', ROOM_ID, 'messages'),
          where('timestamp', '>=', Timestamp.fromDate(cutoff)),
          orderBy('timestamp', 'desc'),
          limit(100)
        )
      : query(
          collection(db, 'chats', ROOM_ID, 'messages'),
          orderBy('timestamp', 'desc'),
          limit(200)
        );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMessages(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Message)).reverse());
        setLoadingMessages(false);
      },
      () => setLoadingMessages(false)
    );

    // Listen to typing indicators on the room doc.
    const roomRef = doc(db, 'chats', ROOM_ID);
    const unsubRoom = onSnapshot(roomRef, (snap) => {
      const pin = snap.data()?.pinned as PinnedRef | null | undefined;
      setPinned(pin && pin.id ? pin : null);
      const typing = snap.data()?.typing as Record<string, number> | undefined;
      if (!typing) {
        setTypingUsers([]);
        return;
      }
      const now = Date.now();
      const activeTypers = Object.entries(typing)
        .filter(([id, ts]) => id !== uid && now - ts < TYPING_ACTIVE_MS)
        .map(([id]) => id);
      setTypingUsers((prev) =>
        prev.length === activeTypers.length && prev.every((id, i) => id === activeTypers[i])
          ? prev
          : activeTypers
      );
    });

    return () => {
      unsub();
      unsubRoom();
      // Clear own typing on unmount.
      if (uid) {
        updateDoc(doc(db, 'chats', ROOM_ID), { [`typing.${uid}`]: deleteField() }).catch(() => {});
      }
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    };
    // ROOM_ID derives from planId; isPro/uid changes should rebuild the query.
    // chatKind/dmReady gate the DM case until the room doc exists.
  }, [ROOM_ID, isPro, uid, chatKind, dmReady]);

  // ── Mark a DM read ──────────────────────────────────────────────────────────
  // Stamp dmReads[roomId] on the user's own doc when a DM is opened and whenever
  // a new incoming message arrives while it's on screen. useNotificationBadges
  // compares this cursor against the room's lastTimestamp to drive the inbox dot.
  // Skip if the newest message is our own (nothing new to read) to avoid churn.
  useEffect(() => {
    if (chatKind !== 'dm' || !dmReady || !uid) return;
    const last = messages[messages.length - 1];
    if (last && last.senderId === uid) return;
    updateDoc(doc(db, 'users', uid), {
      [`dmReads.${ROOM_ID}`]: serverTimestamp(),
    }).catch(() => {});
  }, [chatKind, dmReady, uid, ROOM_ID, messages]);

  // Reading a chat clears its entry in the Activity notification list.
  useEffect(() => {
    if (!uid || (chatKind !== 'dm' && chatKind !== 'plan')) return;
    const last = messages[messages.length - 1];
    if (last && last.senderId === uid) return;
    markFeedRead(uid, chatKind === 'dm' ? `dm-${ROOM_ID}` : `chat-${ROOM_ID}`);
  }, [chatKind, uid, ROOM_ID, messages]);

  // Resolve avatar fields for any message senders we haven't looked up yet, so
  // their pfp/GIF shows on the bubble instead of just an initial.
  useEffect(() => {
    const missing = [...new Set(messages.map((m) => m.senderId))].filter(
      (id) => id && !senderAvatars[id]
    );
    if (missing.length === 0) return;
    let cancelled = false;
    Promise.all(missing.map((id) => getDoc(doc(db, 'users', id)).catch(() => null))).then(
      (snaps) => {
        if (cancelled) return;
        const next: Record<string, { avatarUrl?: string; avatarGifUrl?: string; avatarStillUrl?: string; decorationId?: string | null }> = {};
        snaps.forEach((s) => {
          if (s && s.exists()) {
            const d = s.data();
            next[s.id] = {
              avatarUrl: d?.avatarUrl,
              avatarGifUrl: d?.avatarGifUrl,
              avatarStillUrl: d?.avatarStillUrl,
              decorationId: d?.decorationId ?? null,
            };
          }
        });
        if (Object.keys(next).length) setSenderAvatars((prev) => ({ ...prev, ...next }));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [messages, senderAvatars]);

  // ── Resolve display names for typing users ─────────────────────────────────
  useEffect(() => {
    const unknown = typingUsers.filter((id) => !typingNames[id]);
    if (unknown.length === 0) return;
    let cancelled = false;
    Promise.all(unknown.map((id) => getDoc(doc(db, 'users', id))))
      .then((docs) => {
        if (cancelled) return;
        const newNames: Record<string, string> = {};
        docs.forEach((d) => {
          if (d.exists()) newNames[d.id] = d.data()?.username || d.data()?.displayName || 'Someone';
        });
        if (Object.keys(newNames).length) {
          setTypingNames((prev) => ({ ...prev, ...newNames }));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [typingUsers, typingNames]);

  // ── Fetch plan participants for @mention ───────────────────────────────────
  useEffect(() => {
    if (!planId) return;
    let cancelled = false;
    getDoc(doc(db, 'plans', planId))
      .then(async (snap) => {
        const participantIds: string[] = snap.data()?.participants || [];
        const others = participantIds.filter((id) => id !== uid);
        const docs = await Promise.all(others.map((id) => getDoc(doc(db, 'users', id))));
        if (cancelled) return;
        setParticipants(
          docs.filter((d) => d.exists()).map((d) => ({ id: d.id, ...d.data() } as Participant))
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [planId, uid]);

  // ── Typing broadcast ───────────────────────────────────────────────────────
  const broadcastTyping = useCallback(() => {
    if (!uid) return;
    setDoc(doc(db, 'chats', ROOM_ID), { typing: { [uid]: Date.now() } }, { merge: true }).catch(
      () => {}
    );
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      updateDoc(doc(db, 'chats', ROOM_ID), { [`typing.${uid}`]: deleteField() }).catch(() => {});
    }, TYPING_CLEAR_MS);
  }, [ROOM_ID, uid]);

  const clearTyping = useCallback(() => {
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    if (!uid) return;
    updateDoc(doc(db, 'chats', ROOM_ID), { [`typing.${uid}`]: deleteField() }).catch(() => {});
  }, [ROOM_ID, uid]);

  const handleInputChange = useCallback(
    (text: string) => {
      setInput(text);
      if (text.trim()) broadcastTyping();
      else clearTyping();
      const lastAt = text.lastIndexOf('@');
      if (lastAt !== -1) {
        const afterAt = text.slice(lastAt + 1);
        if (/^\w*$/.test(afterAt)) {
          setMentionQuery(afterAt);
          return;
        }
      }
      setMentionQuery(null);
    },
    [broadcastTyping, clearTyping]
  );

  const selectMention = useCallback(
    (p: Participant) => {
      const name = p.username || p.displayName.replace(/\s+/g, '');
      setInput((prev) => {
        const lastAt = prev.lastIndexOf('@');
        if (lastAt === -1) return prev;
        return prev.slice(0, lastAt) + '@' + name + ' ';
      });
      setMentionQuery(null);
      Haptics.selectionAsync();
    },
    []
  );

  const filteredMentions = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    return participants.filter(
      (p) =>
        (p.displayName || '').toLowerCase().startsWith(q) ||
        (p.username || '').toLowerCase().startsWith(q)
    );
  }, [mentionQuery, participants]);

  const sendMessage = useCallback(async () => {
    const text = input.trim();
    if (!text || !uid) return;

    // Hard block: hateful / explicit content is never sent (unlike the scam
    // check below, which only warns).
    if (hasProhibitedContent(text)) {
      Alert.alert(
        'Message blocked',
        'Please remove hateful or explicit language before sending.'
      );
      return;
    }

    const reply = replyDraft;
    const actualSend = async () => {
      setInput('');
      setMentionQuery(null);
      setReplyDraft(null);
      clearTyping();
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      try {
        await addDoc(collection(db, 'chats', ROOM_ID, 'messages'), {
          text,
          type: 'text',
          senderId: uid,
          senderName: senderName || 'Anonymous',
          timestamp: serverTimestamp(),
          ...(reply ? { replyTo: reply } : {}),
        });
        touchRoom(text);
      } catch {
        setInput(text);
        showToast('Failed to send message', 'error');
      }
    };

    if (hasScamKeywords(text)) {
      Alert.alert(
        'Possible scam detected',
        'Your message mentions payment or money transfers. Are you sure you want to send this?',
        [
          { text: 'Send Anyway', onPress: () => actualSend() },
          { text: 'Cancel', style: 'cancel' },
        ]
      );
    } else {
      await actualSend();
    }
  }, [ROOM_ID, clearTyping, input, senderName, showToast, uid, replyDraft, touchRoom]);

  const handleImageSend = useCallback(async () => {
    if (!uid || uploading) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
    });
    if (result.canceled || !result.assets[0]) return;
    setUploading(true);
    try {
      const uri = result.assets[0].uri;
      const resp = await fetch(uri);
      const blob = await resp.blob();
      const randomId = Math.random().toString(36).slice(2) + Date.now().toString(36);
      const storageRef = ref(storage, `chat-media/${ROOM_ID}/${randomId}.jpg`);
      await uploadBytes(storageRef, blob);
      const imageUrl = await getDownloadURL(storageRef);
      await addDoc(collection(db, 'chats', ROOM_ID, 'messages'), {
        type: 'image',
        imageUrl,
        senderId: uid,
        senderName: senderName || auth.currentUser?.displayName || 'User',
        timestamp: serverTimestamp(),
      });
      touchRoom('Photo');
    } catch {
      showToast('Failed to send image', 'error');
    } finally {
      setUploading(false);
    }
  }, [ROOM_ID, senderName, showToast, uid, uploading, touchRoom]);

  // A recorded voice note → chat-media/{room}/… → a 'voice' message.
  const sendVoice = useCallback(
    async (uri: string, durationMs: number) => {
      setRecording(false);
      if (!uid) return;
      const reply = replyDraft;
      setReplyDraft(null);
      setUploading(true);
      try {
        const blob = await (await fetch(uri)).blob();
        const randomId = Math.random().toString(36).slice(2) + Date.now().toString(36);
        const storageRef = ref(storage, `chat-media/${ROOM_ID}/${randomId}.m4a`);
        await uploadBytes(storageRef, blob, { contentType: 'audio/mp4' });
        const audioUrl = await getDownloadURL(storageRef);
        await addDoc(collection(db, 'chats', ROOM_ID, 'messages'), {
          type: 'voice',
          audioUrl,
          durationMs: Math.round(durationMs),
          senderId: uid,
          senderName: senderName || auth.currentUser?.displayName || 'User',
          timestamp: serverTimestamp(),
          ...(reply ? { replyTo: reply } : {}),
        });
        touchRoom(previewOf({ type: 'voice', durationMs }));
      } catch {
        setReplyDraft(reply);
        showToast('Voice note not sent. Try again.', 'error');
      } finally {
        setUploading(false);
      }
    },
    [uid, replyDraft, ROOM_ID, senderName, touchRoom, showToast]
  );
  const endRecording = useCallback(
    (why: RecorderEnd) => {
      setRecording(false);
      if (why === 'denied') showToast('Allow the microphone for Quorum in your phone settings to send voice notes', 'error');
      else if (why === 'short') showToast('Too short. Tap the mic, talk, then send.', 'info');
      else if (why === 'error') showToast('Couldn’t start recording. Try again.', 'error');
    },
    [showToast]
  );

  const handleGifSelected = useCallback(
    async (gif: GifResult) => {
      setShowGifPicker(false);
      if (!uid) return;
      const reply = replyDraft;
      setReplyDraft(null);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      try {
        await addDoc(collection(db, 'chats', ROOM_ID, 'messages'), {
          type: 'gif',
          gifUrl: gif.gifUrl,
          senderId: uid,
          senderName: senderName || 'Anonymous',
          timestamp: serverTimestamp(),
          ...(reply ? { replyTo: reply } : {}),
        });
        touchRoom('GIF');
      } catch {
        showToast('Failed to send GIF', 'error');
      }
    },
    [ROOM_ID, replyDraft, senderName, showToast, uid, touchRoom]
  );

  const startReply = useCallback((msg: Message) => {
    setReactionPickerMsg(null);
    setReplyDraft({ id: msg.id, senderName: msg.senderName, preview: previewOf(msg) });
  }, []);

  const handleLongPress = useCallback((msg: Message) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setReactionPickerMsg(msg);
  }, []);

  const handleReactionSelect = useCallback(
    async (emoji: string) => {
      const msg = reactionPickerMsg;
      if (!msg || !uid) return;
      setReactionPickerMsg(null);
      const alreadyReacted = msg.reactions?.[emoji]?.includes(uid);
      const reactionRef = doc(db, 'chats', ROOM_ID, 'messages', msg.id);
      try {
        await updateDoc(reactionRef, {
          [`reactions.${emoji}`]: alreadyReacted ? arrayRemove(uid) : arrayUnion(uid),
        });
      } catch {
        // Best-effort reaction write.
      }
    },
    [ROOM_ID, reactionPickerMsg, uid]
  );

  const deleteMessage = useCallback(
    async (id: string) => {
      try {
        await deleteDoc(doc(db, 'chats', ROOM_ID, 'messages', id));
      } catch {
        showToast('Failed to delete message', 'error');
      }
    },
    [ROOM_ID, showToast]
  );

  // Dismissing the menu just closes it (it used to ask to delete your own
  // message, which read like a trap — Delete is its own button now).
  const handlePickerClose = useCallback(() => setReactionPickerMsg(null), []);

  const confirmDelete = useCallback(
    (msg: Message) => {
      setReactionPickerMsg(null);
      Alert.alert('Delete message', 'Remove this message for everyone?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => deleteMessage(msg.id) },
      ]);
    },
    [deleteMessage]
  );

  // Pin a message to the top of the chat (anyone in it can pin or unpin).
  const canPin = chatKind === 'plan' || chatKind === 'dm';
  const pinMessage = useCallback(
    async (msg: Message | null) => {
      setReactionPickerMsg(null);
      if (!uid) return;
      Haptics.selectionAsync().catch(() => {});
      const value = msg
        ? {
            id: msg.id,
            text: previewOf(msg).slice(0, 200),
            by: uid,
            byName: (senderName || auth.currentUser?.displayName || 'Someone').slice(0, 80),
            at: serverTimestamp(),
          }
        : null;
      try {
        await setDoc(doc(db, 'chats', ROOM_ID), { pinned: value }, { merge: true });
        showToast(msg ? 'Pinned' : 'Unpinned');
      } catch {
        showToast('Couldn’t change the pin. Try again.', 'error');
      }
    },
    [uid, senderName, ROOM_ID, showToast]
  );

  const copyMessage = useCallback(
    async (msg: Message) => {
      setReactionPickerMsg(null);
      if (!msg.text) return;
      await Clipboard.setStringAsync(msg.text).catch(() => {});
      Haptics.selectionAsync().catch(() => {});
      showToast('Copied');
    },
    [showToast]
  );

  // Who reacted: the sheet follows the live message, so removing your own
  // reaction updates it in place.
  const [reactionsFor, setReactionsFor] = useState<{ id: string; key: string | null } | null>(null);
  const showReactions = useCallback((msg: Message, key: string | null) => {
    setReactionPickerMsg(null);
    setReactionsFor({ id: msg.id, key });
  }, []);
  const reactionsMsg = reactionsFor ? messages.find((m) => m.id === reactionsFor.id) : undefined;
  const removeMyReaction = useCallback(
    (key: string) => {
      if (!reactionsFor || !uid) return;
      updateDoc(doc(db, 'chats', ROOM_ID, 'messages', reactionsFor.id), {
        [`reactions.${key}`]: arrayRemove(uid),
      }).catch(() => showToast('Could not remove your reaction', 'error'));
    },
    [reactionsFor, uid, ROOM_ID, showToast]
  );

  // ── Jump to latest ─────────────────────────────────────────────────────────
  // The list is inverted, so offset 0 is the newest message. Scrolled up more
  // than a screenful → show the button; count what arrives meanwhile.
  const [awayFromLatest, setAwayFromLatest] = useState(false);
  const [unseenBelow, setUnseenBelow] = useState(0);
  const onListScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const away = e.nativeEvent.contentOffset.y > 400;
    setAwayFromLatest(away);
    if (!away) setUnseenBelow(0);
  }, []);
  const lastCount = useRef(messages.length);
  useEffect(() => {
    const added = messages.length - lastCount.current;
    lastCount.current = messages.length;
    if (added > 0 && awayFromLatest) setUnseenBelow((n) => n + added);
  }, [messages.length, awayFromLatest]);

  // ── Double-tap a message to heart it ──────────────────────────────────────
  const quickLove = useCallback(
    (msg: Message) => {
      if (!uid) return;
      const on = msg.reactions?.love?.includes(uid);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      updateDoc(doc(db, 'chats', ROOM_ID, 'messages', msg.id), {
        'reactions.love': on ? arrayRemove(uid) : arrayUnion(uid),
      }).catch(() => {});
    },
    [uid, ROOM_ID]
  );

  // ── "Seen" in DMs ─────────────────────────────────────────────────────────
  // The other person stamps users/{them}.dmReads[room] when they open the DM;
  // my newest message gets "Seen" once that's after it was sent.
  const dmPeer = chatKind === 'dm' ? dmPeers.find((p) => p !== uid) : undefined;
  const [peerReadMs, setPeerReadMs] = useState(0);
  useEffect(() => {
    if (!dmPeer) return;
    return onSnapshot(doc(db, 'users', dmPeer), (s) => {
      const t = s.data()?.dmReads?.[ROOM_ID];
      setPeerReadMs(t?.toMillis?.() ?? 0);
    }, () => {});
  }, [dmPeer, ROOM_ID]);
  const myLastId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) if (messages[i].senderId === uid) return messages[i].id;
    return null;
  }, [messages, uid]);
  const myLastSeen = useMemo(() => {
    const m = messages.find((x) => x.id === myLastId);
    const sent = m?.timestamp?.toMillis?.();
    return !!(dmPeer && sent && peerReadMs >= sent);
  }, [messages, myLastId, peerReadMs, dmPeer]);

  // ── List data + renderer ───────────────────────────────────────────────────
  // Inverted list expects newest-first; messages arrive oldest-first.
  const reversedMessages = useMemo(() => [...messages].reverse(), [messages]);
  const jumpToPinned = useCallback(() => {
    if (!pinned) return;
    const i = reversedMessages.findIndex((m) => m.id === pinned.id);
    if (i < 0) {
      showToast('That message is further back in the chat', 'info');
      return;
    }
    flatListRef.current?.scrollToIndex({ index: i, animated: true, viewPosition: 0.5 });
  }, [pinned, reversedMessages, showToast]);

  const keyExtractor = useCallback((m: Message) => m.id, []);

  const renderItem = useCallback(
    ({ item, index }: ListRenderItemInfo<Message>) => (
      <ChatBubble
        message={item}
        isOwn={item.senderId === uid}
        index={index}
        myUid={uid}
        onLongPress={handleLongPress}
        onDoubleTap={quickLove}
        onShowReactions={showReactions}
        onPressAuthor={goToUser}
        onPressPlace={onPressPlaceMessage}
        onPressLocation={onPressLocationMessage}
        avatar={senderAvatars[item.senderId]}
        footnote={item.id === myLastId && myLastSeen ? 'Seen' : undefined}
      />
    ),
    [handleLongPress, quickLove, showReactions, uid, goToUser, onPressPlaceMessage, onPressLocationMessage, senderAvatars, myLastId, myLastSeen]
  );

  const isOwnPickerMsg = !!reactionPickerMsg && reactionPickerMsg.senderId === uid;
  const inputDisabled = !input.trim();

  return (
    <ScreenWrapper edges={['left', 'right']}>
      <View style={[styles.header, embedded && styles.headerEmbedded]}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backBtn}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={8}
        >
          <Ionicons name="arrow-back" size={24} color={Colors.text} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.title} numberOfLines={1}>
            {headerTitle}
          </Text>
          <Text style={styles.msgCount}>
            {messages.length} msg{messages.length !== 1 ? 's' : ''}
          </Text>
        </View>
        <View style={styles.headerRight}>
        {chatKind === 'plan' || chatKind === 'dm' ? (
          <TouchableOpacity
            style={styles.participantsBtn}
            onPress={() => setShowMute(true)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={mutedNow ? `${mutedNow}. Change` : 'Mute this chat'}
            hitSlop={8}
          >
            <Ionicons name={mutedNow ? 'notifications-off-outline' : 'notifications-outline'} size={22} color={mutedNow ? Colors.textMuted : Colors.text} />
          </TouchableOpacity>
        ) : null}
        {chatKind === 'plan' ? (
          <TouchableOpacity
            style={styles.participantsBtn}
            onPress={() => setShowParticipants((v) => !v)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Toggle participants list"
            hitSlop={8}
          >
            <Ionicons name="people-outline" size={22} color={Colors.text} />
            {participants.length > 0 && (
              <View style={styles.participantsBadge}>
                <Text style={styles.participantsBadgeText}>{participants.length + 1}</Text>
              </View>
            )}
          </TouchableOpacity>
        ) : chatKind === 'dm' ? (
          <TouchableOpacity
            style={styles.participantsBtn}
            onPress={startQuorumFromDm}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Start a quorum with this person"
            hitSlop={8}
          >
            <Ionicons name="add-circle-outline" size={24} color={Colors.text} />
          </TouchableOpacity>
        ) : (
          <View style={styles.participantsBtn} />
        )}
        </View>
      </View>

      {showParticipants && participants.length > 0 && (
        <View style={styles.participantsList}>
          <Text style={styles.participantsLabel}>Participants</Text>
          {participants.map((p) => (
            <Text key={p.id} style={styles.participantItem}>
              {p.username ? `@${p.username}` : p.displayName}
            </Text>
          ))}
        </View>
      )}

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={keyboardVerticalOffset}
      >
        {pinned && canPin ? (
          <View style={styles.pinnedBar}>
            <TouchableOpacity
              style={styles.pinnedMain}
              onPress={jumpToPinned}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`Pinned by ${pinned.byName}: ${pinned.text}. Show message`}
            >
              <Ionicons name="pin" size={16} color={Colors.text} />
              <View style={styles.flex}>
                <Text style={styles.pinnedText} numberOfLines={1}>{pinned.text}</Text>
                <Text style={styles.pinnedBy}>Pinned by {pinned.by === uid ? 'you' : pinned.byName}</Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => pinMessage(null)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Unpin"
            >
              <Ionicons name="close" size={18} color={Colors.textMuted} />
            </TouchableOpacity>
          </View>
        ) : null}
        {planPlace ? (
          <PlanVenueMap
            place={planPlace}
            onPress={() => openInMaps(planPlace)}
          />
        ) : null}
        {loadingMessages ? (
          <View style={[styles.messageList, styles.skeletonList]}>
            <SkeletonChatBubble own={false} />
            <SkeletonChatBubble own={true} />
            <SkeletonChatBubble own={false} />
            <SkeletonChatBubble own={true} />
          </View>
        ) : (
          <VoicePlayerContext.Provider value={voicePlayer}>
          <FlatList
            ref={flatListRef}
            data={reversedMessages}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            inverted
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            contentContainerStyle={
              reversedMessages.length === 0 ? styles.messageListEmpty : styles.messageList
            }
            initialNumToRender={15}
            maxToRenderPerBatch={12}
            windowSize={11}
            removeClippedSubviews={Platform.OS === 'android'}
            onScroll={onListScroll}
            scrollEventThrottle={100}
            onScrollToIndexFailed={(info) => {
              flatListRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: true });
            }}
            ListEmptyComponent={
              <View style={styles.emptyChat}>
                <View style={styles.emptyChatIcon}>
                  <Ionicons name="chatbubbles-outline" size={32} color={Colors.textMuted} />
                </View>
                <Text style={styles.emptyChatText}>No messages yet</Text>
                <Text style={styles.emptyChatSub}>Be the first to say something</Text>
              </View>
            }
          />
          </VoicePlayerContext.Provider>
        )}

        {/* Scrolled up reading history → a way back down, with how many arrived. */}
        {awayFromLatest ? (
          <TouchableOpacity
            style={styles.jumpLatest}
            onPress={() => flatListRef.current?.scrollToOffset({ offset: 0, animated: true })}
            accessibilityRole="button"
            accessibilityLabel={unseenBelow ? `${unseenBelow} new messages. Jump to latest` : 'Jump to latest'}
          >
            <Ionicons name="arrow-down" size={16} color={Colors.background} />
            {unseenBelow ? <Text style={styles.jumpLatestText}>{unseenBelow > 99 ? '99+' : unseenBelow} new</Text> : null}
          </TouchableOpacity>
        ) : null}

        {/* @mention autocomplete popup */}
        {filteredMentions.length > 0 && (
          <View style={styles.mentionList}>
            {filteredMentions.map((p) => (
              <TouchableOpacity
                key={p.id}
                style={styles.mentionItem}
                onPress={() => selectMention(p)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`Mention ${p.displayName}`}
              >
                <View style={styles.mentionAvatar}>
                  <Text style={styles.mentionAvatarText}>{initialOf(p.displayName)}</Text>
                </View>
                <View>
                  <Text style={styles.mentionName}>{p.displayName}</Text>
                  {p.username && <Text style={styles.mentionHandle}>@{p.username}</Text>}
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {typingUsers.length > 0 && (
          <View style={styles.typingRow}>
            <TypingDots />
            <Text style={styles.typingText}>
              {typingUsers.length === 1
                ? `${typingNames[typingUsers[0]] || 'Someone'} is typing...`
                : `${typingUsers.length} people are typing...`}
            </Text>
          </View>
        )}

        {replyDraft ? (
          <View style={styles.replyBanner}>
            <View style={styles.replyBannerBar} />
            <View style={styles.replyBannerText}>
              <Text style={styles.replyBannerName} numberOfLines={1}>
                Replying to {replyDraft.senderName}
              </Text>
              <Text style={styles.replyBannerPreview} numberOfLines={1}>
                {replyDraft.preview}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setReplyDraft(null)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Cancel reply"
            >
              <Ionicons name="close" size={20} color={Colors.textMuted} />
            </TouchableOpacity>
          </View>
        ) : null}

        {recording ? (
          <VoiceRecorderBar onSend={sendVoice} onEnd={endRecording} />
        ) : (
        <Composer
          onVoice={chatKind === 'global' ? undefined : () => setRecording(true)}
          value={input}
          onChangeText={handleInputChange}
          onSend={sendMessage}
          canSend={!inputDisabled}
          uploading={uploading}
          placeholder="Message · @ to mention"
          onPhoto={handleImageSend}
          onGif={() => setShowGifPicker(true)}
          onSticker={() => setShowStickerPicker(true)}
          onPlace={() => setShowPlacePicker(true)}
          onLocation={() => handleShareLocation()}
        />
        )}
      </KeyboardAvoidingView>

      {/* Reaction picker modal */}
      <Modal
        visible={!!reactionPickerMsg}
        transparent
        animationType="fade"
        onRequestClose={() => setReactionPickerMsg(null)}
      >
        <TouchableWithoutFeedback onPress={handlePickerClose}>
          <View style={styles.pickerOverlay}>
            <TouchableWithoutFeedback>
              <View style={styles.pickerCard}>
                <Text style={styles.pickerHint}>Add a reaction</Text>
                <View style={styles.pickerRow}>
                  {REACTION_EMOJIS.map((emoji) => {
                    const active = reactionPickerMsg?.reactions?.[emoji]?.includes(uid);
                    return (
                      <TouchableOpacity
                        key={emoji}
                        style={[styles.pickerEmoji, active && styles.pickerEmojiActive]}
                        onPress={() => handleReactionSelect(emoji)}
                        activeOpacity={0.7}
                        accessibilityRole="button"
                        accessibilityLabel={`React with ${emoji}`}
                      >
                        <Ionicons
                          name={REACTION_ICON[emoji] ?? 'ellipse'}
                          size={22}
                          color={active ? Colors.primary : Colors.text}
                        />
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <TouchableOpacity
                  style={styles.replyBtn}
                  onPress={() => reactionPickerMsg && startReply(reactionPickerMsg)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="Reply to message"
                >
                  <Ionicons name="arrow-undo-outline" size={16} color={Colors.text} />
                  <Text style={styles.replyBtnText}>Reply</Text>
                </TouchableOpacity>
                {reactionPickerMsg?.text ? (
                  <TouchableOpacity
                    style={styles.replyBtn}
                    onPress={() => reactionPickerMsg && copyMessage(reactionPickerMsg)}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel="Copy message text"
                  >
                    <Ionicons name="copy-outline" size={16} color={Colors.text} />
                    <Text style={styles.replyBtnText}>Copy text</Text>
                  </TouchableOpacity>
                ) : null}
                {canPin && reactionPickerMsg ? (
                  <TouchableOpacity
                    style={styles.replyBtn}
                    onPress={() => pinMessage(pinned?.id === reactionPickerMsg.id ? null : reactionPickerMsg)}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel={pinned?.id === reactionPickerMsg.id ? 'Unpin message' : 'Pin message to the top of the chat'}
                  >
                    <Ionicons name="pin-outline" size={16} color={Colors.text} />
                    <Text style={styles.replyBtnText}>{pinned?.id === reactionPickerMsg.id ? 'Unpin' : 'Pin to top'}</Text>
                  </TouchableOpacity>
                ) : null}
                {reactionPickerMsg && Object.values(reactionPickerMsg.reactions ?? {}).some((u) => u.length > 0) ? (
                  <TouchableOpacity
                    style={styles.replyBtn}
                    onPress={() => reactionPickerMsg && showReactions(reactionPickerMsg, null)}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel="See who reacted"
                  >
                    <Ionicons name="people-outline" size={16} color={Colors.text} />
                    <Text style={styles.replyBtnText}>See reactions</Text>
                  </TouchableOpacity>
                ) : null}
                {isOwnPickerMsg && (
                  <TouchableOpacity
                    style={styles.deleteBtn}
                    onPress={() => reactionPickerMsg && confirmDelete(reactionPickerMsg)}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel="Delete message"
                  >
                    <Ionicons name="trash-outline" size={16} color={Colors.error} />
                    <Text style={styles.deleteBtnText}>Delete message</Text>
                  </TouchableOpacity>
                )}
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      <MuteSheet
        visible={showMute}
        mutedLabel={mutedNow}
        onPick={onPickMute}
        onClose={() => setShowMute(false)}
      />
      <ReactionsSheet
        visible={!!reactionsMsg}
        reactions={reactionsMsg?.reactions}
        initialKey={reactionsFor?.key}
        myUid={uid}
        iconFor={(k) => REACTION_ICON[k] ?? 'ellipse'}
        onRemoveMine={removeMyReaction}
        onPressPerson={(id) => {
          setReactionsFor(null);
          goToUser(id);
        }}
        onClose={() => setReactionsFor(null)}
      />

      <StickerPicker
        visible={showStickerPicker}
        onSelect={handleStickerSelected}
        onClose={() => setShowStickerPicker(false)}
      />

      <GifPicker
        visible={showGifPicker}
        onSelect={handleGifSelected}
        onClose={() => setShowGifPicker(false)}
      />

      <PlacePickerModal
        visible={showPlacePicker}
        onPick={handleSharePlace}
        onClose={() => setShowPlacePicker(false)}
      />
    </ScreenWrapper>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  flex: { flex: 1 },
  stickerWrap: { alignItems: 'flex-start' },
  stickerWrapOwn: { alignItems: 'flex-end' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.sm,
    paddingTop: Platform.OS === 'ios' ? 52 : 44,
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    backgroundColor: Colors.background,
  },
  headerEmbedded: { paddingTop: Spacing.xs },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Spacing.xs + 2,
    paddingHorizontal: Spacing.xs,
  },
  title: {
    fontFamily: Fonts.headingBold,
    fontSize: FontSize.lg,
    fontWeight: FontWeight.heavy,
    color: Colors.text,
    flexShrink: 1,
    letterSpacing: -0.3,
  },
  msgCount: {
    fontFamily: Fonts.body,
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  headerRight: { flexDirection: 'row', alignItems: 'center' },
  pinnedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    backgroundColor: Colors.backgroundAlt,
  },
  pinnedMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  pinnedText: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, color: Colors.text },
  pinnedBy: { fontSize: FontSize.xs, color: Colors.textMuted },
  participantsBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  participantsBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: Colors.primary,
    borderRadius: Radius.full,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: Colors.background,
  },
  participantsBadgeText: {
    color: Colors.background,
    fontSize: 10,
    fontWeight: FontWeight.heavy,
    fontVariant: ['tabular-nums'],
  },
  participantsList: {
    backgroundColor: Colors.surfaceRaised,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    gap: Spacing.xs + 2,
  },
  participantsLabel: {
    fontFamily: Fonts.bodyBold,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.heavy,
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1.5,
    marginBottom: Spacing.xs,
  },
  participantItem: {
    fontFamily: Fonts.bodyMedium,
    fontSize: FontSize.sm,
    color: Colors.text,
    lineHeight: 20,
  },
  messageList: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    gap: Spacing.sm,
  },
  messageListEmpty: {
    flexGrow: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
  },
  skeletonList: { flex: 1, gap: Spacing.gutter, paddingTop: Spacing.md },
  bubbleContainer: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.xs + 2 },
  ownBubbleContainer: { justifyContent: 'flex-end' },
  otherBubbleContainer: { justifyContent: 'flex-start' },
  bubbleColumn: { maxWidth: '78%', alignItems: 'flex-start' },
  bubbleColumnOwn: { alignItems: 'flex-end' },
  metaLine: {
    fontSize: 10,
    fontWeight: FontWeight.medium,
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 3,
    fontVariant: ['tabular-nums'],
  },
  senderAvatar: {
    width: 32,
    height: 32,
    borderRadius: Radius.round,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  senderAvatarText: {
    fontFamily: Fonts.bodyBold,
    color: Colors.text,
    fontWeight: FontWeight.bold,
    fontSize: FontSize.sm,
  },
  senderAvatarImg: { width: 32, height: 32, borderRadius: Radius.round },
  bubble: { paddingHorizontal: Spacing.sm + 2, paddingVertical: Spacing.xs + 6, borderRadius: Radius.md },
  otherBubble: {
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 2,
    borderColor: Colors.border,
    borderBottomLeftRadius: 0,
  },
  ownBubble: { backgroundColor: Colors.primary, borderBottomRightRadius: 0 },
  bubbleText: {
    fontFamily: Fonts.body,
    fontSize: FontSize.md,
    color: Colors.text,
    lineHeight: 23,
  },
  ownBubbleText: { color: Colors.background },
  mentionText: { color: Colors.text, fontFamily: Fonts.bodyBold, fontWeight: FontWeight.bold },
  mentionTextOwn: {
    color: Colors.background,
    fontFamily: Fonts.bodyBold,
    fontWeight: FontWeight.bold,
    textDecorationLine: 'underline',
  },
  chatImage: { width: 220, height: 220, borderRadius: Radius.md, marginVertical: 2 },
  chatImageBare: { width: 220, height: 220, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border },
  // Quoted reply strip inside a bubble
  replyStrip: {
    borderLeftWidth: 3,
    borderLeftColor: Colors.borderStrong,
    paddingLeft: Spacing.xs + 2,
    marginBottom: 4,
    opacity: 0.85,
  },
  replyStripOwn: { borderLeftColor: 'rgba(255,255,255,0.6)' },
  replyName: {
    fontFamily: Fonts.bodyBold,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.bold,
    color: Colors.textSecondary,
  },
  replyPreview: { fontFamily: Fonts.body, fontSize: FontSize.xs, color: Colors.textMuted },
  // Reply action in the long-press picker
  replyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs + 2,
    minHeight: 44,
    alignSelf: 'stretch',
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
  },
  replyBtnText: {
    fontFamily: Fonts.bodySemibold,
    color: Colors.text,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.semibold,
  },
  // Reply banner above the input bar
  replyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2,
    backgroundColor: Colors.surfaceRaised,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  replyBannerBar: { width: 3, alignSelf: 'stretch', backgroundColor: Colors.primaryBorder, borderRadius: 2 },
  replyBannerText: { flex: 1 },
  replyBannerName: {
    fontFamily: Fonts.bodyBold,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.bold,
    color: Colors.text,
  },
  replyBannerPreview: { fontFamily: Fonts.body, fontSize: FontSize.xs, color: Colors.textMuted },
  // GIF button
  reactionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
    marginTop: 5,
    marginHorizontal: Spacing.xs,
  },
  reactionsRowOwn: { justifyContent: 'flex-end' },
  footnote: { fontFamily: Fonts.body, fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 2 },
  footnoteOwn: { alignSelf: 'flex-end' },
  jumpLatest: {
    position: 'absolute', right: Spacing.md, bottom: 84, zIndex: 20,
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 12, height: 36, minWidth: 36, justifyContent: 'center',
    backgroundColor: Colors.primary, borderRadius: Radius.round,
  },
  jumpLatestText: { color: Colors.background, fontSize: FontSize.xs, fontWeight: FontWeight.heavy },
  reactionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.xs + 4,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 2,
    borderColor: Colors.border,
  },
  reactionPillActive: { backgroundColor: Colors.primaryDim, borderColor: Colors.primaryBorder },
  reactionEmoji: { fontFamily: Fonts.bodyMedium, fontSize: FontSize.xs, color: Colors.text },
  reactionCount: {
    fontFamily: Fonts.bodySemibold,
    fontSize: FontSize.xs,
    color: Colors.textSecondary,
    fontWeight: FontWeight.semibold,
    fontVariant: ['tabular-nums'],
  },
  mentionList: {
    backgroundColor: Colors.surfaceRaised,
    borderTopWidth: 1,
    borderTopColor: Colors.borderStrong,
    maxHeight: 180,
  },
  mentionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    minHeight: 56,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  mentionAvatar: {
    width: 36,
    height: 36,
    borderRadius: Radius.round,
    backgroundColor: Colors.background,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mentionAvatarText: {
    fontFamily: Fonts.bodyBold,
    color: Colors.text,
    fontWeight: FontWeight.bold,
    fontSize: FontSize.sm,
  },
  mentionName: {
    fontFamily: Fonts.bodySemibold,
    color: Colors.text,
    fontWeight: FontWeight.semibold,
    fontSize: FontSize.md,
  },
  mentionHandle: { fontFamily: Fonts.body, color: Colors.textMuted, fontSize: FontSize.sm, marginTop: 1 },
  typingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2,
    backgroundColor: Colors.background,
  },
  typingDots: { flexDirection: 'row', gap: 4, marginRight: Spacing.xs + 2, alignItems: 'center' },
  typingDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.textMuted },
  typingText: {
    fontFamily: Fonts.body,
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    fontStyle: 'italic',
  },
  emptyChat: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.xs + 2 },
  emptyChatIcon: {
    width: 72,
    height: 72,
    borderRadius: Radius.full,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 2,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.sm,
  },
  emptyChatText: {
    fontFamily: Fonts.headingSemibold,
    color: Colors.text,
    fontSize: FontSize.lg,
    fontWeight: FontWeight.bold,
  },
  emptyChatSub: { fontFamily: Fonts.body, color: Colors.textMuted, fontSize: FontSize.sm },
  // Reaction picker modal
  pickerOverlay: {
    flex: 1,
    backgroundColor: Colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerCard: {
    backgroundColor: Colors.backgroundAlt,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    borderRadius: Radius.md,
    padding: Spacing.md,
    alignItems: 'center',
    gap: Spacing.sm,
    minWidth: 280,
  },
  pickerHint: {
    fontFamily: Fonts.bodyBold,
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    fontWeight: FontWeight.heavy,
    textTransform: 'uppercase',
    letterSpacing: 1.5,
  },
  pickerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: Spacing.xs + 4,
  },
  pickerEmoji: {
    minWidth: 44,
    paddingHorizontal: Spacing.xs + 2,
    height: 44,
    borderRadius: Radius.md,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 2,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerEmojiActive: { backgroundColor: Colors.primaryDim, borderColor: Colors.primaryBorder },
  pickerEmojiText: { fontFamily: Fonts.bodyMedium, fontSize: FontSize.sm, color: Colors.text },
  pickerEmojiTextActive: { fontFamily: Fonts.bodyBold, fontWeight: FontWeight.bold },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs + 2,
    minHeight: 44,
    alignSelf: 'stretch',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 4,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.errorDim,
  },
  deleteBtnText: {
    fontFamily: Fonts.bodySemibold,
    color: Colors.error,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.semibold,
  },
});
