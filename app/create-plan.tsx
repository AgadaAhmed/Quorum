import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import VenueTimeCheck from '../components/create-plan/VenueTimeCheck';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { onAuthStateChanged } from 'firebase/auth';
import { addDoc, collection, doc, getDoc, setDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { auth, db, storage } from '../lib/firebase';
import GifPicker from '../components/GifPicker';
import type { GifResult } from '../lib/gifProvider';
import { moderatePlanText } from '../lib/scamDetection';
import { titleForTime } from '../lib/places';
import { mutualFriends, surpriseTitle } from '../lib/birthdaysCore';
import { useCelebration } from '../hooks/useCelebration';
import ScreenWrapper from '../components/ScreenWrapper';
import AnimatedButton from '../components/AnimatedButton';
import PlanCover from '../components/PlanCover';
import ConfettiParticles, { ConfettiRef } from '../components/ConfettiParticles';
import { FontSize, FontWeight, Radius, Spacing, type ThemePalette } from '../lib/theme';
import { useTheme, useThemedStyles } from '../lib/ThemeContext';
import { Ionicons } from '@expo/vector-icons';
import { Label, SectionHeading, PickerModal } from '../components/create-plan/FormBits';
import TemplatesModal from '../components/create-plan/TemplatesModal';
import TimeOptionsEditor, { startingTimes } from '../components/create-plan/TimeOptionsEditor';
import { parseInvite } from '../lib/hangoutsCore';
import {
  FINDING_A_TIME,
  buildTimeOptions,
  deviceTimeZone,
  setAvailability,
  validateTimeOptions,
} from '../lib/coordination';
import {
  CATEGORIES,
  VOTE_OPTIONS,
  MAX_PARTICIPANT_OPTIONS,
  MAX_POLL_OPTIONS,
  MIN_POLL_OPTIONS,
  COOLDOWN_DAYS,
  HIT_SLOP,
  Template,
  formatDate,
  makeInviteCode,
} from '../components/create-plan/shared';

type Friend = { id: string; displayName: string; username?: string };

export default function CreatePlanScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    title?: string;
    placeJson?: string;
    fromRoomId?: string;
    // Pre-fills from the planner, ideas board and squads (lib/hangoutsCore planPrefill).
    when?: string;
    invite?: string;
    inviteLabel?: string;
    squadId?: string;
    fromIdeaId?: string;
    // A friend's birthday: a surprise plan they can't see (birthday nudges).
    surpriseFor?: string;
  }>();
  const surpriseFor = typeof params.surpriseFor === 'string' ? params.surpriseFor : '';
  const [surpriseName, setSurpriseName] = useState('');
  const fromRoomId = params.fromRoomId;
  const prefillInvite = useMemo(() => parseInvite(params.invite), [params.invite]);
  const confettiRef = useRef<ConfettiRef>(null);
  const { celebrate, glowStyle } = useCelebration();
  const Colors = useTheme();
  const styles = useThemedStyles(makeStyles);

  // Places tab / Discover navigate here with { title, placeJson } to pre-seed
  // a plan from a venue. Both params are absent for a normal "New Plan" flow.
  const seededPlace = useMemo(() => {
    try {
      return params.placeJson ? JSON.parse(params.placeJson as string) : null;
    } catch {
      return null;
    }
  }, [params.placeJson]);
  const seededRef = useRef(false);
  const titleEditedRef = useRef(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [date, setDate] = useState<Date | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [time, setTime] = useState<Date>(() => new Date());
  const [showTimePicker, setShowTimePicker] = useState(false);
  // "Find a time": the host offers 2–5 times and friends tick the ones they can make.
  const [findTime, setFindTime] = useState(false);
  const [timeChoices, setTimeChoices] = useState<(Date | null)[]>([]);
  const [requiredVotes, setRequiredVotes] = useState('3');
  const [isPaid, setIsPaid] = useState(false);
  const [price, setPrice] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [category, setCategory] = useState('');
  const [showPoll, setShowPoll] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [usingCustomCategory, setUsingCustomCategory] = useState(false);
  const [voteDeadline, setVoteDeadline] = useState<Date | null>(null);
  const [showVoteDeadlinePicker, setShowVoteDeadlinePicker] = useState(false);
  const [maxParticipants, setMaxParticipants] = useState<number | null>(null);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [showTemplates, setShowTemplates] = useState(false);
  const [pollSubmitted, setPollSubmitted] = useState(false);
  const [accountAgeDays, setAccountAgeDays] = useState<number | null>(null);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [selectedFriends, setSelectedFriends] = useState<string[]>([]);
  const [showInviteModal, setShowInviteModal] = useState(false);
  // Optional custom title card: a picked GIF or an uploaded photo (uploaded at
  // create time). Overrides the auto venue photo / generated banner.
  const [coverGif, setCoverGif] = useState<{ gifUrl: string; stillUrl: string } | null>(null);
  const [coverImageUri, setCoverImageUri] = useState<string | null>(null);
  const [showCoverGifPicker, setShowCoverGifPicker] = useState(false);

  // A GIF and an uploaded photo are mutually exclusive — picking one clears the other.
  const handleCoverGif = useCallback((gif: GifResult) => {
    setShowCoverGifPicker(false);
    setCoverGif({ gifUrl: gif.gifUrl, stillUrl: gif.stillUrl });
    setCoverImageUri(null);
  }, []);

  const handleCoverPhoto = useCallback(async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
      allowsEditing: true,
      aspect: [16, 9],
    });
    if (result.canceled || !result.assets[0]) return;
    setCoverImageUri(result.assets[0].uri);
    setCoverGif(null);
  }, []);

  const clearCover = useCallback(() => {
    setCoverGif(null);
    setCoverImageUri(null);
  }, []);

  const [uid, setUid] = useState(auth.currentUser?.uid || '');

  useEffect(() => onAuthStateChanged(auth, (u) => setUid(u?.uid || '')), []);

  // Single user-doc read covers both templates and account age (was two reads).
  useEffect(() => {
    if (!uid) return;
    let active = true;
    getDoc(doc(db, 'users', uid))
      .then((snap) => {
        if (!active) return;
        const data = snap.data();
        setTemplates(Array.isArray(data?.templates) ? data.templates : []);
        const createdAt = data?.createdAt?.toDate?.();
        if (createdAt instanceof Date) {
          const days = Math.floor((Date.now() - createdAt.getTime()) / (1000 * 60 * 60 * 24));
          setAccountAgeDays(days);
        }
        // Resolve the user's friends (uid list) to names for the invite picker.
        const friendIds: string[] = Array.isArray(data?.friends) ? data.friends : [];
        if (friendIds.length) {
          Promise.all(
            friendIds.map((fid) =>
              getDoc(doc(db, 'users', fid))
                .then((s): Friend | null =>
                  s.exists()
                    ? {
                        id: fid,
                        displayName: (s.data().displayName as string) || 'Friend',
                        username: s.data().username as string | undefined,
                      }
                    : null
                )
                .catch(() => null)
            )
          ).then((list) => {
            if (active) setFriends(list.filter((f): f is Friend => !!f));
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [uid]);

  useEffect(() => {
    if (!auth.currentUser) router.replace('/(auth)/login');
  }, [router]);

  // Pre-fills (planner / ideas / squads): title, time and who to invite, once.
  const prefilledRef = useRef(false);
  const [prefillOn, setPrefillOn] = useState(prefillInvite.length > 0);
  useEffect(() => {
    if (prefilledRef.current) return;
    prefilledRef.current = true;
    if (params.title && !seededPlace) {
      titleEditedRef.current = true;
      setTitle(String(params.title).slice(0, 80));
    }
    const when = params.when ? new Date(String(params.when)) : null;
    if (when && !Number.isNaN(when.getTime()) && when.getTime() > Date.now()) {
      setDate(when);
      setTime(when);
    }
    if (prefillInvite.length) setSelectedFriends((prev) => [...new Set([...prev, ...prefillInvite])]);
    // Seed once, from the params the screen opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Surprise: title from their name, invite the friends we share, keep it private.
  useEffect(() => {
    if (!surpriseFor || !uid) return;
    let live = true;
    (async () => {
      const [them, me] = await Promise.all([getDoc(doc(db, 'users', surpriseFor)), getDoc(doc(db, 'users', uid))]);
      if (!live) return;
      const name = String(them.data()?.displayName || them.data()?.username || '');
      setSurpriseName(name);
      if (!titleEditedRef.current) {
        titleEditedRef.current = true;
        setTitle(surpriseTitle(name));
      }
      const mutual = mutualFriends((me.data()?.friends as string[]) || [], (them.data()?.friends as string[]) || [], surpriseFor);
      setSelectedFriends((prev) => [...new Set([...prev, ...mutual])].filter((id) => id !== surpriseFor));
      setIsPublic(false);
    })().catch(() => {});
    return () => { live = false; };
  }, [surpriseFor, uid]);

  const dropPrefillInvite = useCallback(() => {
    setPrefillOn(false);
    setSelectedFriends((prev) => prev.filter((id) => !prefillInvite.includes(id)));
  }, [prefillInvite]);

  const toggleFriend = useCallback((id: string) => {
    setSelectedFriends((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }, []);

  // Seed the form once from the incoming venue. Title is intentionally left to
  // the title-sync effect below (it owns the title while the user hasn't
  // hand-edited it) so the two effects don't fight over an initial value.
  useEffect(() => {
    if (!seededPlace || seededRef.current) return;
    seededRef.current = true;
    setLocation(`${seededPlace.name}${seededPlace.address ? ', ' + seededPlace.address : ''}`.slice(0, 150));
    if (seededPlace.category) {
      setCategory(seededPlace.category);
      setUsingCustomCategory(!(CATEGORIES as readonly string[]).includes(seededPlace.category));
    }
  }, [seededPlace]);

  // Keep the title in sync with the chosen event time for a seeded plan, until
  // the user types their own title (titleEditedRef flips on first manual edit).
  useEffect(() => {
    if (!seededPlace || titleEditedRef.current) return;
    const base = date ?? new Date();
    const when = new Date(base.getFullYear(), base.getMonth(), base.getDate(), time.getHours(), time.getMinutes());
    setTitle(titleForTime(seededPlace.name, when));
  }, [date, time, seededPlace]);

  const applyTemplate = useCallback((t: Template) => {
    setTitle(t.name || '');
    setDescription(t.description || '');
    setLocation(t.location || '');
    if (t.category) {
      setCategory(t.category);
      setUsingCustomCategory(!(CATEGORIES as readonly string[]).includes(t.category));
    } else {
      setCategory('');
      setUsingCustomCategory(false);
    }
    setRequiredVotes(String(t.requiredVotes || 3));
    setIsPublic(t.isPublic ?? false);
    setMaxParticipants(t.maxParticipants ?? null);
    setShowTemplates(false);
  }, []);

  const deleteTemplate = useCallback(
    async (templateId: string) => {
      if (!uid) return;
      const userRef = doc(db, 'users', uid);
      try {
        const snap = await getDoc(userRef);
        const current: Template[] = Array.isArray(snap.data()?.templates) ? snap.data()!.templates : [];
        await updateDoc(userRef, { templates: current.filter((t) => t.id !== templateId) });
        setTemplates((prev) => prev.filter((t) => t.id !== templateId));
      } catch (e: any) {
        setError(e?.message || 'Failed to delete template');
      }
    },
    [uid]
  );

  const handleCreate = useCallback(async () => {
    if (loading) return;
    setError('');

    if (!uid) {
      setError('You must be signed in to create a plan');
      return;
    }

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Title is required');
      return;
    }
    // Moderate user-generated text (hate speech / explicit content) before it can
    // be posted — public plans especially are UGC surfaces. Human reporting
    // (ReportModal) remains the primary safety net; this is a floor.
    const moderation = moderatePlanText(trimmedTitle, description, location, pollQuestion);
    if (!moderation.ok) {
      setError(moderation.reason);
      return;
    }
    if (showPoll) {
      setPollSubmitted(true);
      if (!pollQuestion.trim()) {
        setError('Poll question is required');
        return;
      }
      if (pollOptions.filter((o) => o.trim()).length < MIN_POLL_OPTIONS) {
        setError(`Add at least ${MIN_POLL_OPTIONS} poll options`);
        return;
      }
    }
    if (findTime) {
      const timeError = validateTimeOptions(timeChoices);
      if (timeError) {
        setError(timeError);
        return;
      }
    }

    setLoading(true);
    try {
      const planRef = doc(collection(db, 'plans'));

      // Upload a custom cover photo (if one was chosen) to Storage under the new
      // plan's id. Non-fatal: a failed upload still creates the plan (no cover).
      let coverImageUrl: string | null = null;
      if (coverImageUri) {
        try {
          const resp = await fetch(coverImageUri);
          const blob = await resp.blob();
          const coverRef = ref(storage, `plan-covers/${planRef.id}.jpg`);
          await uploadBytes(coverRef, blob);
          coverImageUrl = await getDownloadURL(coverRef);
        } catch {
          coverImageUrl = null;
        }
      }

      // Geocode location to lat/lng so Discover can show distance. A seeded
      // venue already has coordinates from Places, so skip the geocode call.
      let lat: number | null = null;
      let lng: number | null = null;
      const trimmedLocation = location.trim();
      if (seededPlace) {
        lat = seededPlace.lat ?? null;
        lng = seededPlace.lng ?? null;
      } else if (trimmedLocation) {
        try {
          const results = await Location.geocodeAsync(trimmedLocation);
          if (results.length > 0) {
            lat = results[0].latitude;
            lng = results[0].longitude;
          }
        } catch {}
      }

      const poll =
        showPoll && pollQuestion.trim()
          ? {
              question: pollQuestion.trim(),
              options: pollOptions.filter((o) => o.trim()),
              votes: {},
            }
          : null;

      const dateTimestamp = date
        ? new Date(
            date.getFullYear(),
            date.getMonth(),
            date.getDate(),
            time.getHours(),
            time.getMinutes()
          ).toISOString()
        : null;
      // Find a time: no date yet — the server locks one when an option reaches
      // the quorum, and keeps `votes` as the people who can make the leading one.
      const timeOptions = findTime ? buildTimeOptions(timeChoices.filter((d): d is Date => !!d)) : null;

      const inviteCode = makeInviteCode();
      await setDoc(planRef, {
        title: trimmedTitle.slice(0, 80),
        description: description.trim().slice(0, 500),
        location: trimmedLocation.slice(0, 150),
        date: timeOptions ? FINDING_A_TIME : formatDate(date) || '',
        dateTimestamp: timeOptions ? null : dateTimestamp,
        ...(timeOptions ? { timeOptions } : {}),
        // Reminders go out at 18:00 the day before in the plan's own zone.
        timeZone: deviceTimeZone(),
        // Made with a squad / from an idea on the ideas board (the server marks
        // the idea as planned).
        ...(params.squadId ? { squadId: String(params.squadId) } : {}),
        ...(params.fromIdeaId ? { fromIdeaId: String(params.fromIdeaId) } : {}),
        category: category.trim() || null,
        requiredVotes: parseInt(requiredVotes, 10) || 3,
        isPaid,
        price: isPaid ? parseFloat(price) || 0 : 0,
        votes: timeOptions ? [] : [uid],
        // Seed the plan with the creator plus any friends they picked to invite.
        // They can read it (participants can read private plans) and leave anytime;
        // the onPlanCreate function pings them. Dedupe in case of overlap.
        participants: [...new Set([uid, ...selectedFriends])].filter((id) => id !== surpriseFor),
        ...(surpriseFor ? { surpriseFor } : {}),
        createdBy: uid,
        isPublic: surpriseFor ? false : isPublic,
        status: 'pending',
        createdAt: serverTimestamp(),
        poll,
        voteDeadline: voteDeadline ? voteDeadline.toISOString() : null,
        maxParticipants: maxParticipants ?? null,
        inviteCode,
        lat,
        lng,
        place: seededPlace
          ? {
              placeId: seededPlace.placeId,
              name: seededPlace.name,
              address: seededPlace.address || '',
              lat: seededPlace.lat,
              lng: seededPlace.lng,
              photoRef: seededPlace.photoRef || null,
              // 'pin' = dropped on the map (no Google place behind it).
              source: seededPlace.source === 'pin' ? 'pin' : 'google',
              featured: false,
            }
          : null,
        coverGifUrl: coverGif?.gifUrl ?? null,
        coverStillUrl: coverGif?.stillUrl ?? null,
        coverImageUrl,
      });
      if (timeOptions) {
        // The host can make every time they offered (they can untick on the plan).
        await setAvailability(planRef.id, uid, timeOptions.map((o) => o.id)).catch(() => {});
      }
      if (fromRoomId) {
        // Drop a plan link into the DM this quorum was started from.
        try {
          await addDoc(collection(db, 'chats', fromRoomId, 'messages'), {
            text: `Started a plan: "${trimmedTitle.slice(0, 80)}" — join code ${inviteCode}`,
            type: 'text',
            senderId: uid,
            senderName: auth.currentUser?.displayName || 'Someone',
            timestamp: serverTimestamp(),
          });
          await setDoc(
            doc(db, 'chats', fromRoomId),
            { lastMessage: 'Started a plan', lastSenderId: uid, lastTimestamp: serverTimestamp() },
            { merge: true }
          );
        } catch {
          // non-fatal — the plan was created regardless
        }
      }
      celebrate(confettiRef);
      setTimeout(() => {
        router.push({ pathname: '/plan-detail', params: { id: planRef.id } });
      }, 750);
    } catch (e: any) {
      setError(e?.message || 'Failed to create plan');
      // Only re-enable on failure. On success we keep `loading` true through the
      // 750ms celebration + navigation so the Create button can't be tapped again
      // (the `if (loading) return` guard above would otherwise let a second tap
      // create a duplicate plan during the delay).
      setLoading(false);
    }
  }, [
    loading,
    uid,
    title,
    description,
    showPoll,
    pollQuestion,
    pollOptions,
    location,
    date,
    time,
    category,
    requiredVotes,
    isPaid,
    price,
    isPublic,
    voteDeadline,
    maxParticipants,
    router,
    seededPlace,
    fromRoomId,
    selectedFriends,
    findTime,
    timeChoices,
    params.squadId,
    params.fromIdeaId,
  ]);

  const togglePoll = useCallback(() => {
    setShowPoll((prev) => {
      if (prev) setPollSubmitted(false);
      return !prev;
    });
    Haptics.selectionAsync().catch(() => {});
  }, []);

  const setPollOption = useCallback((index: number, value: string) => {
    setPollOptions((prev) => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
  }, []);

  const removePollOption = useCallback((index: number) => {
    setPollOptions((prev) => prev.filter((_, j) => j !== index));
  }, []);

  const addPollOption = useCallback(() => {
    setPollOptions((prev) => (prev.length < MAX_POLL_OPTIONS ? [...prev, ''] : prev));
  }, []);

  const formattedDate = useMemo(() => formatDate(date), [date]);
  const formattedVoteDeadline = useMemo(() => formatDate(voteDeadline), [voteDeadline]);
  const formattedTime = useMemo(
    () => time.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
    [time]
  );

  const inCooldown = accountAgeDays !== null && accountAgeDays < COOLDOWN_DAYS;
  const cooldownDaysLeft = accountAgeDays !== null ? COOLDOWN_DAYS - accountAgeDays : 0;

  const submitLabel = loading ? 'Creating...' : 'Create Plan';

  return (
    <ScreenWrapper>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backBtn}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={HIT_SLOP}
        >
          <Ionicons name="arrow-back" size={22} color={Colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>NEW PLAN</Text>
        <View style={styles.headerSpacer} />
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          contentContainerStyle={styles.form}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Venue banner — when this plan was started from a place, show its
              photo right here so you can see where you're planning. */}
          {seededPlace ? (
            <View style={styles.venueBanner}>
              <PlanCover
                category={seededPlace.category}
                seed={seededPlace.placeId || 'venue'}
                photoRef={seededPlace.photoRef}
                variant="hero"
                style={styles.venueBannerImage}
              />
              <View style={styles.venueBannerOverlay}>
                <Text style={styles.venueBannerName} numberOfLines={1}>
                  {seededPlace.name}
                </Text>
                {seededPlace.address ? (
                  <Text style={styles.venueBannerAddress} numberOfLines={1}>
                    {seededPlace.address}
                  </Text>
                ) : null}
              </View>
            </View>
          ) : null}

          {/* Title card — pick a GIF or upload a photo. Venue plans already use
              the venue photo, so this is offered for non-venue plans. */}
          {!seededPlace && (
            <View style={styles.coverSection}>
              <Text style={styles.coverLabel}>Title card (optional)</Text>
              {coverGif || coverImageUri ? (
                <PlanCover
                  category={category}
                  seed="cover"
                  coverGifUrl={coverGif?.gifUrl}
                  coverStillUrl={coverGif?.stillUrl}
                  coverImageUrl={coverImageUri}
                  variant="hero"
                  style={styles.coverPreview}
                />
              ) : (
                <View style={[styles.coverPreview, styles.coverPlaceholder]}>
                  <Ionicons name="image-outline" size={26} color={Colors.textMuted} />
                  <Text style={styles.coverPlaceholderText}>Add a GIF or photo</Text>
                </View>
              )}
              <View style={styles.coverBtnRow}>
                <TouchableOpacity
                  style={styles.coverBtn}
                  onPress={() => setShowCoverGifPicker(true)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="Pick a GIF title card"
                >
                  <Ionicons name="sparkles-outline" size={15} color={Colors.text} />
                  <Text style={styles.coverBtnText}>GIF</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.coverBtn}
                  onPress={handleCoverPhoto}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="Upload a photo title card"
                >
                  <Ionicons name="image-outline" size={15} color={Colors.text} />
                  <Text style={styles.coverBtnText}>Photo</Text>
                </TouchableOpacity>
                {coverGif || coverImageUri ? (
                  <TouchableOpacity
                    style={styles.coverBtn}
                    onPress={clearCover}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel="Remove title card"
                  >
                    <Ionicons name="close" size={15} color={Colors.text} />
                    <Text style={styles.coverBtnText}>Remove</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          )}

          {templates.length > 0 && (
            <TouchableOpacity
              style={styles.templateBtn}
              onPress={() => setShowTemplates(true)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`Use a template, ${templates.length} available`}
            >
              <Ionicons name="bookmark-outline" size={16} color={Colors.primary} style={styles.mr6} />
              <Text style={styles.templateBtnText}>Use a Template ({templates.length})</Text>
              <Ionicons name="chevron-forward" size={14} color={Colors.textMuted} style={styles.mlAuto} />
            </TouchableOpacity>
          )}

          <SectionHeading text="Basics" first />

          <Label text="Plan Title *" first />
          <TextInput
            style={styles.input}
            placeholder="e.g. Weekend Getaway"
            placeholderTextColor={Colors.textMuted}
            value={title}
            onChangeText={(t) => {
              titleEditedRef.current = true;
              setTitle(t);
            }}
            maxLength={80}
            returnKeyType="next"
          />
          <View style={styles.fieldFooterRow}>
            <Text style={styles.helperText}>Keep it short and memorable.</Text>
            <Text style={styles.charCount}>{title.length}/80</Text>
          </View>

          <Label text="Description" />
          <TextInput
            style={[styles.input, styles.multiline]}
            placeholder="What's the plan about?"
            placeholderTextColor={Colors.textMuted}
            value={description}
            onChangeText={setDescription}
            multiline
            numberOfLines={3}
            maxLength={500}
          />
          <View style={styles.fieldFooterRow}>
            <View style={styles.flex} />
            <Text style={styles.charCount}>{description.length}/500</Text>
          </View>

          <Label text="Location" />
          <View style={styles.input}>
            <View style={styles.timeRow}>
              <Ionicons name="location-outline" size={16} color={Colors.textMuted} style={styles.mr8} />
              <TextInput
                style={[styles.flex, styles.embeddedInput]}
                placeholder="Where is it happening?"
                placeholderTextColor={Colors.textMuted}
                value={location}
                onChangeText={setLocation}
                maxLength={150}
              />
            </View>
          </View>
          <Text style={styles.helperText}>Used to show distance in Discover.</Text>

          <SectionHeading text="When" />

          <View style={[styles.toggleRow, styles.whenModeRow]}>
            {([false, true] as const).map((mode) => {
              const active = findTime === mode;
              return (
                <TouchableOpacity
                  key={String(mode)}
                  style={[styles.toggleBtn, active && styles.toggleBtnActive]}
                  activeOpacity={0.7}
                  onPress={() => {
                    if (mode && timeChoices.length === 0) {
                      const picked = date
                        ? new Date(date.getFullYear(), date.getMonth(), date.getDate(), time.getHours(), time.getMinutes())
                        : null;
                      setTimeChoices(startingTimes(picked));
                    }
                    setFindTime(mode);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Ionicons
                    name={mode ? 'calendar-number-outline' : 'time-outline'}
                    size={16}
                    color={active ? Colors.primary : Colors.textSecondary}
                    style={styles.mr8}
                  />
                  <Text style={[styles.toggleText, active && styles.toggleTextActive]}>
                    {mode ? 'Find a time' : 'One time'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {findTime ? (
            <>
              <Label text="Times to choose from" />
              <TimeOptionsEditor value={timeChoices} onChange={setTimeChoices} />
              <Text style={styles.helperText}>
                Friends tick every time they can make. The first time that reaches the quorum locks in.
              </Text>
            </>
          ) : (
          <>
          <Label text="Date" />
          <TouchableOpacity
            style={[styles.input, styles.timeRow]}
            onPress={() => setShowDatePicker(true)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={formattedDate ? `Date: ${formattedDate}` : 'Pick a date'}
          >
            <Ionicons name="calendar-outline" size={16} color={Colors.textMuted} style={styles.mr8} />
            <Text style={formattedDate ? styles.valueText : styles.placeholderText}>
              {formattedDate || 'Pick a date'}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} style={styles.mlAuto} />
          </TouchableOpacity>
          {date && (
            <TouchableOpacity onPress={() => setDate(null)} hitSlop={HIT_SLOP} activeOpacity={0.7} style={styles.inlineAction}>
              <Ionicons name="close" size={14} color={Colors.textMuted} style={styles.mr4} />
              <Text style={styles.inlineActionText}>Clear date</Text>
            </TouchableOpacity>
          )}

          {Platform.OS === 'android' && showDatePicker && (
            <DateTimePicker
              value={date || new Date()}
              mode="date"
              minimumDate={new Date()}
              onChange={(_, selected) => {
                setShowDatePicker(false);
                if (selected) setDate(selected);
              }}
            />
          )}
          {Platform.OS === 'ios' && showDatePicker && (
            <PickerModal visible onCancel={() => setShowDatePicker(false)} onDone={() => setShowDatePicker(false)}>
              <DateTimePicker
                value={date || new Date()}
                mode="date"
                minimumDate={new Date()}
                display="spinner"
                onChange={(_, selected) => {
                  if (selected) setDate(selected);
                }}
                style={styles.pickerSpinner}
              />
            </PickerModal>
          )}

          <Label text="Time" />
          <TouchableOpacity
            style={[styles.input, styles.timeRow]}
            onPress={() => setShowTimePicker(true)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`Time: ${formattedTime}`}
          >
            <Ionicons name="time-outline" size={16} color={Colors.textMuted} style={styles.mr8} />
            <Text style={styles.valueText}>{formattedTime}</Text>
            <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} style={styles.mlAuto} />
          </TouchableOpacity>

          {Platform.OS === 'android' && showTimePicker && (
            <DateTimePicker
              value={time}
              mode="time"
              is24Hour={false}
              onChange={(_, selected) => {
                setShowTimePicker(false);
                if (selected) setTime(selected);
              }}
            />
          )}
          {Platform.OS === 'ios' && showTimePicker && (
            <PickerModal visible onCancel={() => setShowTimePicker(false)} onDone={() => setShowTimePicker(false)}>
              <DateTimePicker
                value={time}
                mode="time"
                display="spinner"
                onChange={(_, selected) => {
                  if (selected) setTime(selected);
                }}
                style={styles.pickerSpinner}
              />
            </PickerModal>
          )}
          <VenueTimeCheck
            placeId={seededPlace && seededPlace.source !== 'pin' ? seededPlace.placeId : null}
            startMs={date ? new Date(date.getFullYear(), date.getMonth(), date.getDate(), time.getHours(), time.getMinutes()).getTime() : null}
          />
          </>
          )}

          <Label text="Vote Deadline (optional)" />
          <TouchableOpacity
            style={[styles.input, styles.timeRow]}
            onPress={() => setShowVoteDeadlinePicker(true)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={formattedVoteDeadline ? `Vote deadline: ${formattedVoteDeadline}` : 'Pick a vote deadline'}
          >
            <Ionicons name="hourglass-outline" size={16} color={Colors.textMuted} style={styles.mr8} />
            <Text style={formattedVoteDeadline ? styles.valueText : styles.placeholderText}>
              {formattedVoteDeadline || 'Pick a deadline'}
            </Text>
            <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} style={styles.mlAuto} />
          </TouchableOpacity>
          <Text style={styles.helperText}>The vote closes automatically at this date.</Text>
          {voteDeadline && (
            <TouchableOpacity onPress={() => setVoteDeadline(null)} hitSlop={HIT_SLOP} activeOpacity={0.7} style={styles.inlineAction}>
              <Ionicons name="close" size={14} color={Colors.textMuted} style={styles.mr4} />
              <Text style={styles.inlineActionText}>Clear deadline</Text>
            </TouchableOpacity>
          )}

          {Platform.OS === 'android' && showVoteDeadlinePicker && (
            <DateTimePicker
              value={voteDeadline || new Date()}
              mode="date"
              minimumDate={new Date()}
              onChange={(_, selected) => {
                setShowVoteDeadlinePicker(false);
                if (selected) setVoteDeadline(selected);
              }}
            />
          )}
          {Platform.OS === 'ios' && showVoteDeadlinePicker && (
            <PickerModal
              visible
              onCancel={() => setShowVoteDeadlinePicker(false)}
              onDone={() => setShowVoteDeadlinePicker(false)}
            >
              <DateTimePicker
                value={voteDeadline || new Date()}
                mode="date"
                minimumDate={new Date()}
                display="spinner"
                onChange={(_, selected) => {
                  if (selected) setVoteDeadline(selected);
                }}
                style={styles.pickerSpinner}
              />
            </PickerModal>
          )}

          <SectionHeading text="Details" />

          <Label text="Category" />
          <View style={styles.categoryRow}>
            {CATEGORIES.map((c) => {
              const active = category === c && !usingCustomCategory;
              return (
                <TouchableOpacity
                  key={c}
                  style={[styles.categoryChip, active && styles.categoryChipActive]}
                  activeOpacity={0.7}
                  onPress={() => {
                    setUsingCustomCategory(false);
                    setCategory(category === c ? '' : c);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  {active && <Ionicons name="checkmark" size={14} color={Colors.background} style={styles.mr4} />}
                  <Text style={[styles.categoryChipText, active && styles.categoryChipTextActive]}>{c}</Text>
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity
              style={[styles.categoryChip, usingCustomCategory && styles.categoryChipActive]}
              activeOpacity={0.7}
              onPress={() => {
                setUsingCustomCategory(true);
                setCategory('');
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: usingCustomCategory }}
            >
              {usingCustomCategory && <Ionicons name="checkmark" size={14} color={Colors.background} style={styles.mr4} />}
              <Text style={[styles.categoryChipText, usingCustomCategory && styles.categoryChipTextActive]}>
                Custom
              </Text>
            </TouchableOpacity>
          </View>
          {usingCustomCategory && (
            <TextInput
              style={styles.input}
              placeholder="e.g. Hiking, Coding, Book Club..."
              placeholderTextColor={Colors.textMuted}
              value={category}
              onChangeText={setCategory}
              autoFocus
              maxLength={30}
            />
          )}

          <SectionHeading text="Quorum & Access" />

          <Label text="Required Votes (Quorum)" />
          <View style={styles.voteRow}>
            {VOTE_OPTIONS.map((n) => {
              const active = requiredVotes === n;
              return (
                <TouchableOpacity
                  key={n}
                  style={[styles.voteChip, active && styles.voteChipActive]}
                  activeOpacity={0.7}
                  onPress={() => setRequiredVotes(n)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.voteChipText, active && styles.voteChipTextActive]}>{n}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={styles.helperText}>The plan confirms once this many people vote yes.</Text>

          <Label text="Max Participants (optional)" />
          <View style={styles.voteRowWrap}>
            {MAX_PARTICIPANT_OPTIONS.map((opt) => {
              const active = maxParticipants === opt.value;
              return (
                <TouchableOpacity
                  key={String(opt.value)}
                  style={[styles.voteChip, active && styles.voteChipActive]}
                  activeOpacity={0.7}
                  onPress={() => setMaxParticipants(opt.value)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.voteChipText, active && styles.voteChipTextActive]}>{opt.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Label text="Cost" />
          <View style={styles.toggleRow}>
            <TouchableOpacity
              style={[styles.toggleBtn, !isPaid && styles.toggleBtnActive]}
              onPress={() => setIsPaid(false)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityState={{ selected: !isPaid }}
            >
              <Ionicons
                name="pricetag-outline"
                size={16}
                color={!isPaid ? Colors.primary : Colors.textMuted}
                style={styles.mr6}
              />
              <Text style={[styles.toggleText, !isPaid && styles.toggleTextActive]}>Free</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.toggleBtn, isPaid && styles.toggleBtnActive]}
              onPress={() => setIsPaid(true)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityState={{ selected: isPaid }}
            >
              <Ionicons
                name="card-outline"
                size={16}
                color={isPaid ? Colors.primary : Colors.textMuted}
                style={styles.mr6}
              />
              <Text style={[styles.toggleText, isPaid && styles.toggleTextActive]}>Paid</Text>
            </TouchableOpacity>
          </View>
          {isPaid ? (
            <View style={styles.priceRow}>
              <Text style={styles.pricePrefix}>R</Text>
              <TextInput
                style={styles.priceInput}
                value={price}
                onChangeText={(t) => setPrice(t.replace(/[^0-9.]/g, ''))}
                placeholder="0.00"
                placeholderTextColor={Colors.textMuted}
                keyboardType="decimal-pad"
                accessibilityLabel="Ticket price in rand"
              />
            </View>
          ) : null}

          <Label text="Visibility" />
          {inCooldown ? (
            <View style={styles.cooldownBanner}>
              <Ionicons name="time-outline" size={18} color={Colors.gold} style={styles.mr8} />
              <View style={styles.flex}>
                <Text style={styles.cooldownTitle}>New Account Cooldown</Text>
                <Text style={styles.cooldownText}>
                  Public events unlock in {cooldownDaysLeft} day{cooldownDaysLeft !== 1 ? 's' : ''}. This helps keep
                  the community safe.
                </Text>
              </View>
            </View>
          ) : (
            <View style={styles.toggleRow}>
              <TouchableOpacity
                style={[styles.toggleBtn, !isPublic && styles.toggleBtnActive]}
                onPress={() => setIsPublic(false)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityState={{ selected: !isPublic }}
              >
                <Ionicons
                  name="lock-closed-outline"
                  size={16}
                  color={!isPublic ? Colors.primary : Colors.textMuted}
                  style={styles.mr6}
                />
                <Text style={[styles.toggleText, !isPublic && styles.toggleTextActive]}>Private</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.toggleBtn, isPublic && styles.toggleBtnActive]}
                onPress={() => setIsPublic(true)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityState={{ selected: isPublic }}
              >
                <Ionicons
                  name="globe-outline"
                  size={16}
                  color={isPublic ? Colors.primary : Colors.textMuted}
                  style={styles.mr6}
                />
                <Text style={[styles.toggleText, isPublic && styles.toggleTextActive]}>Public</Text>
              </TouchableOpacity>
            </View>
          )}
          {!inCooldown && (
            <Text style={styles.helperText}>
              {isPublic ? 'Anyone can discover and join this plan.' : 'Only people with the invite link can join.'}
            </Text>
          )}

          <SectionHeading text="Invite friends (optional)" />
          {surpriseFor ? (
            <View style={styles.prefillChip}>
              <Text style={styles.prefillText} numberOfLines={2}>
                🤫 A surprise for {surpriseName.split(' ')[0] || 'them'}. They won’t see this plan, and it stays private.
              </Text>
            </View>
          ) : null}
          {prefillOn && prefillInvite.length > 0 && (
            <View style={styles.prefillChip}>
              <Ionicons name="people" size={16} color={Colors.primary} />
              <Text style={styles.prefillText} numberOfLines={1}>
                Inviting {params.inviteLabel ? `${params.inviteLabel} ` : ''}({prefillInvite.length})
              </Text>
              <TouchableOpacity onPress={dropPrefillInvite} hitSlop={HIT_SLOP} accessibilityRole="button" accessibilityLabel="Don't invite them">
                <Ionicons name="close" size={16} color={Colors.textMuted} />
              </TouchableOpacity>
            </View>
          )}
          {friends.length === 0 ? (
            <Text style={styles.helperText}>
              Add friends to invite them straight into a plan. You can also share the
              invite code after creating.
            </Text>
          ) : (
            <TouchableOpacity
              style={styles.inviteRow}
              onPress={() => setShowInviteModal(true)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Choose friends to invite"
            >
              <Ionicons name="people-outline" size={18} color={Colors.primary} />
              <Text style={styles.inviteRowText}>
                {selectedFriends.length
                  ? `${selectedFriends.length} friend${selectedFriends.length > 1 ? 's' : ''} invited`
                  : 'Choose friends to invite'}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
            </TouchableOpacity>
          )}

          <SectionHeading text="Poll (optional)" />

          <TouchableOpacity
            style={styles.pollToggleBtn}
            onPress={togglePoll}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={showPoll ? 'Remove poll' : 'Add a poll'}
          >
            <View style={styles.pollToggleInner}>
              <Ionicons
                name={showPoll ? 'remove-circle-outline' : 'add-circle-outline'}
                size={18}
                color={Colors.primary}
              />
              <Text style={styles.pollToggleText}>{showPoll ? 'Remove Poll' : 'Add a Poll'}</Text>
            </View>
          </TouchableOpacity>

          {showPoll && (
            <View style={styles.pollSection}>
              <Text style={styles.pollSectionLabel}>Poll Question</Text>
              <TextInput
                style={[styles.input, pollSubmitted && !pollQuestion.trim() && styles.inputError]}
                placeholder="e.g. Which restaurant should we go to?"
                placeholderTextColor={Colors.textMuted}
                value={pollQuestion}
                onChangeText={setPollQuestion}
                maxLength={200}
              />
              {pollSubmitted && !pollQuestion.trim() && (
                <Text style={styles.fieldError}>A question is required.</Text>
              )}

              <Text style={styles.pollSectionLabel}>Options</Text>
              {pollOptions.map((opt, i) => {
                const invalid = pollSubmitted && !opt.trim();
                return (
                  <View key={i} style={styles.pollOptionRow}>
                    <View style={styles.optionIndex}>
                      <Text style={styles.optionIndexText}>{i + 1}</Text>
                    </View>
                    <TextInput
                      style={[styles.input, styles.flex, invalid && styles.inputError]}
                      placeholder={`Option ${i + 1}`}
                      placeholderTextColor={Colors.textMuted}
                      value={opt}
                      onChangeText={(t) => setPollOption(i, t)}
                      maxLength={100}
                    />
                    {pollOptions.length > MIN_POLL_OPTIONS && (
                      <TouchableOpacity
                        style={styles.removeOptionBtn}
                        onPress={() => removePollOption(i)}
                        activeOpacity={0.7}
                        accessibilityRole="button"
                        accessibilityLabel={`Remove option ${i + 1}`}
                      >
                        <Ionicons name="close-circle" size={22} color={Colors.textMuted} />
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })}
              {pollSubmitted && pollOptions.filter((o) => o.trim()).length < MIN_POLL_OPTIONS && (
                <Text style={styles.fieldError}>Add at least {MIN_POLL_OPTIONS} options.</Text>
              )}
              {pollOptions.length < MAX_POLL_OPTIONS && (
                <TouchableOpacity
                  style={styles.addOptionBtn}
                  onPress={addPollOption}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="Add poll option"
                >
                  <Ionicons name="add-circle-outline" size={16} color={Colors.primary} style={styles.mr6} />
                  <Text style={styles.addOptionText}>Add option</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {error ? (
            <View style={styles.errorBanner}>
              <Ionicons name="alert-circle-outline" size={16} color={Colors.error} style={styles.mr8} />
              <Text style={styles.error}>{error}</Text>
            </View>
          ) : null}

          <Animated.View style={glowStyle}>
            <AnimatedButton
              label={submitLabel}
              onPress={handleCreate}
              variant="primary"
              disabled={loading}
              loading={loading}
              style={styles.submitBtn}
              textStyle={styles.submitText}
            />
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>

      <TemplatesModal
        visible={showTemplates}
        templates={templates}
        onClose={() => setShowTemplates(false)}
        onApply={applyTemplate}
        onDelete={deleteTemplate}
      />

      {showInviteModal && (
        <PickerModal
          visible
          onCancel={() => setShowInviteModal(false)}
          onDone={() => setShowInviteModal(false)}
        >
          <ScrollView style={styles.inviteList} keyboardShouldPersistTaps="handled">
            {friends.filter((f) => f.id !== surpriseFor).map((f) => {
              const sel = selectedFriends.includes(f.id);
              return (
                <TouchableOpacity
                  key={f.id}
                  style={styles.inviteFriendRow}
                  onPress={() => toggleFriend(f.id)}
                  activeOpacity={0.7}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: sel }}
                  accessibilityLabel={`Invite ${f.displayName}`}
                >
                  <View style={styles.flex}>
                    <Text style={styles.inviteFriendName}>{f.displayName}</Text>
                    {f.username ? (
                      <Text style={styles.inviteFriendHandle}>@{f.username}</Text>
                    ) : null}
                  </View>
                  <Ionicons
                    name={sel ? 'checkmark-circle' : 'ellipse-outline'}
                    size={22}
                    color={sel ? Colors.primary : Colors.textMuted}
                  />
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </PickerModal>
      )}

      <GifPicker
        visible={showCoverGifPicker}
        onSelect={handleCoverGif}
        onClose={() => setShowCoverGifPicker(false)}
      />

      <ConfettiParticles ref={confettiRef} />
    </ScreenWrapper>
  );
}

const makeStyles = (Colors: ThemePalette) => StyleSheet.create({
  flex: { flex: 1 },
  mr4: { marginRight: 4 },
  mr6: { marginRight: 6 },
  mr8: { marginRight: 8 },
  mlAuto: { marginLeft: 'auto' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -8 },
  headerSpacer: { width: 44 },
  title: { flex: 1, textAlign: 'center', fontSize: FontSize.md, fontWeight: FontWeight.black, color: Colors.text, letterSpacing: 3 },
  form: { paddingHorizontal: Spacing.container, paddingTop: Spacing.sm, gap: Spacing.xs, paddingBottom: Spacing.xxl },
  input: {
    backgroundColor: Colors.backgroundAlt,
    borderWidth: 2,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.gutter,
    paddingVertical: 14,
    minHeight: 50,
    color: Colors.text,
    fontSize: FontSize.md,
    justifyContent: 'center',
  },
  embeddedInput: { paddingVertical: 0, color: Colors.text, fontSize: FontSize.md },
  valueText: { color: Colors.text, fontSize: FontSize.md },
  placeholderText: { color: Colors.textMuted, fontSize: FontSize.md },
  multiline: { minHeight: 96, paddingVertical: 12, textAlignVertical: 'top' },
  timeRow: { flexDirection: 'row', alignItems: 'center' },
  fieldFooterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: Spacing.xs },
  helperText: { fontSize: FontSize.xs, color: Colors.textMuted, lineHeight: 16, marginTop: Spacing.xs },
  inviteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    borderRadius: Radius.md,
    backgroundColor: Colors.surfaceRaised,
  },
  inviteRowText: { flex: 1, fontSize: FontSize.md, color: Colors.text, fontWeight: FontWeight.medium },
  inviteList: { maxHeight: 320, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm },
  inviteFriendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  inviteFriendName: { fontSize: FontSize.md, color: Colors.text, fontWeight: FontWeight.semibold },
  inviteFriendHandle: { fontSize: FontSize.sm, color: Colors.textMuted, marginTop: 2 },
  fieldError: { fontSize: FontSize.xs, color: Colors.error, fontWeight: FontWeight.semibold, marginTop: Spacing.xs },
  inlineAction: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', paddingVertical: 6, marginTop: 2 },
  inlineActionText: { color: Colors.textMuted, fontSize: FontSize.sm, fontWeight: FontWeight.medium },
  charCount: { fontSize: FontSize.xs, color: Colors.textMuted, textAlign: 'right', fontVariant: ['tabular-nums'] },
  pickerSpinner: { backgroundColor: Colors.surfaceRaised },
  categoryRow: { flexDirection: 'row', gap: Spacing.xs * 2, flexWrap: 'wrap' },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: Spacing.gutter,
    paddingVertical: 10,
    borderRadius: Radius.md,
    backgroundColor: Colors.backgroundAlt,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
  },
  categoryChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  categoryChipText: { color: Colors.textSecondary, fontWeight: FontWeight.semibold, fontSize: FontSize.sm },
  categoryChipTextActive: { color: Colors.background },
  voteRow: { flexDirection: 'row', gap: Spacing.xs * 2 },
  voteRowWrap: { flexDirection: 'row', gap: Spacing.xs * 2, flexWrap: 'wrap' },
  voteChip: {
    minWidth: 48,
    minHeight: 44,
    paddingHorizontal: Spacing.gutter,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.full,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
  },
  voteChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  voteChipText: { color: Colors.textSecondary, fontWeight: FontWeight.bold, fontSize: FontSize.md },
  voteChipTextActive: { color: Colors.background },
  toggleRow: { flexDirection: 'row', gap: Spacing.sm },
  prefillChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.full,
    borderWidth: 2,
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryDim,
    marginBottom: Spacing.sm,
  },
  prefillText: { color: Colors.primary, fontSize: FontSize.sm, fontWeight: FontWeight.bold, flexShrink: 1 },
  whenModeRow: { marginBottom: Spacing.sm },
  venueBanner: {
    height: 160,
    borderRadius: Radius.md,
    overflow: 'hidden',
    marginBottom: Spacing.sm,
    backgroundColor: Colors.surfaceRaised,
    justifyContent: 'flex-end',
  },
  venueBannerImage: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  venueBannerOverlay: {
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs + 2,
  },
  venueBannerName: { color: '#ffffff', fontSize: FontSize.md, fontWeight: FontWeight.heavy },
  venueBannerAddress: { color: 'rgba(255,255,255,0.8)', fontSize: FontSize.xs, marginTop: 1 },
  coverSection: { marginBottom: Spacing.sm },
  coverLabel: {
    color: Colors.textSecondary,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.bold,
    marginBottom: Spacing.xs,
  },
  coverPreview: {
    width: '100%',
    height: 160,
    borderRadius: Radius.md,
  },
  coverPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 2,
    borderColor: Colors.border,
    borderStyle: 'dashed',
  },
  coverPlaceholderText: { color: Colors.textMuted, fontSize: FontSize.sm },
  coverBtnRow: { flexDirection: 'row', gap: Spacing.xs, marginTop: Spacing.xs },
  coverBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceRaised,
  },
  coverBtnText: { color: Colors.text, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: Spacing.sm,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm,
    backgroundColor: Colors.surfaceRaised,
  },
  pricePrefix: { fontSize: FontSize.md, fontWeight: FontWeight.heavy, color: Colors.text, marginRight: Spacing.xs },
  priceInput: { flex: 1, minHeight: 48, color: Colors.text, fontSize: FontSize.md },
  toggleBtn: {
    flex: 1,
    flexDirection: 'row',
    minHeight: 48,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.md,
    backgroundColor: Colors.surfaceRaised,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
  },
  toggleBtnActive: { backgroundColor: Colors.primaryDim, borderColor: Colors.primary },
  toggleText: { color: Colors.textSecondary, fontWeight: FontWeight.semibold, fontSize: FontSize.md },
  toggleTextActive: { color: Colors.primary, fontWeight: FontWeight.bold },
  pollToggleBtn: {
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: Spacing.md,
    backgroundColor: Colors.backgroundAlt,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pollToggleInner: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs + 2 },
  pollToggleText: { color: Colors.primary, fontWeight: FontWeight.bold, fontSize: FontSize.md },
  pollSection: {
    gap: Spacing.xs,
    backgroundColor: Colors.surfaceRaised,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 2,
    borderColor: Colors.border,
  },
  pollSectionLabel: {
    fontSize: FontSize.xs,
    color: Colors.textSecondary,
    fontWeight: FontWeight.heavy,
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    marginTop: Spacing.xs,
    marginBottom: Spacing.xs,
  },
  pollOptionRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs * 2 },
  optionIndex: {
    width: 24,
    height: 24,
    borderRadius: Radius.full,
    backgroundColor: Colors.surfaceBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionIndexText: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.textSecondary },
  removeOptionBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  addOptionBtn: { minHeight: 44, paddingVertical: 8, alignItems: 'center', flexDirection: 'row', justifyContent: 'center' },
  addOptionText: { color: Colors.primary, fontWeight: FontWeight.bold, fontSize: FontSize.sm },
  cooldownBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: Colors.goldDim,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.goldBorder,
    padding: Spacing.md,
  },
  cooldownTitle: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.gold, marginBottom: 2 },
  cooldownText: { fontSize: FontSize.sm, color: Colors.textSecondary, lineHeight: 18 },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.errorDim,
    borderWidth: 2,
    borderColor: Colors.borderStrong,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 10,
    marginTop: Spacing.sm,
  },
  error: { flex: 1, color: Colors.error, fontSize: FontSize.sm, fontWeight: FontWeight.semibold, lineHeight: 18 },
  inputError: { borderColor: Colors.borderStrong, borderWidth: 2 },
  submitBtn: { marginTop: Spacing.md, paddingVertical: 16 },
  submitText: { fontWeight: FontWeight.heavy, letterSpacing: 1 },
  templateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.primaryDim,
    borderWidth: 1,
    borderColor: Colors.primaryBorder,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
  },
  templateBtnText: { color: Colors.primary, fontWeight: FontWeight.bold, fontSize: FontSize.sm },
});
