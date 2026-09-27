import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import * as Location from 'expo-location';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../../lib/firebase';
import ScreenWrapper from '../../components/ScreenWrapper';
import CategoryPillRow from '../../components/CategoryPill';
import TitlePopup from '../../components/places/TitlePopup';
import VenueReviewsSheet from '../../components/places/VenueReviewsSheet';
import ProfileAvatarButton from '../../components/ProfileAvatarButton';
import InboxButton from '../../components/InboxButton';
import SkeletonCard from '../../components/SkeletonLoader';
import QuorumMap, { type MapFriend } from '../../components/map/QuorumMap';
import VenueCard from '../../components/map/VenueCard';
import LivePanel from '../../components/map/LivePanel';
import FriendCard from '../../components/map/FriendCard';
import PlaceSearch from '../../components/map/PlaceSearch';
import { useLiveLocation, subscribeFriendLocations } from '../../lib/liveLocation';
import type { FriendLocation } from '../../lib/liveLocationCore';
import { useUsers } from '../../hooks/useUsers';
import { dmRoomId } from '../../lib/dm';
import { distanceKm, searchPlaces, type LatLng, type Place } from '../../lib/places';
import { regionFor } from '../../lib/region';
import { CATEGORIES as PLAN_CATEGORIES } from '../../components/create-plan/shared';
import { FontSize, FontWeight, Spacing, blockShadow, type ThemePalette } from '../../lib/theme';
import { useThemedStyles } from '../../lib/ThemeContext';

// Johannesburg — the fallback when GPS is denied or unavailable (ZA-only for now).
const DEFAULT_CENTER: LatLng = { lat: -26.2041, lng: 28.0473 };

const CATEGORY_PILLS = [
  { label: 'All', value: '' },
  ...PLAN_CATEGORIES.map((c) => ({ label: c, value: c })),
  // Dietary filters route to a keyword search server-side (DIETARY_QUERY).
  { label: 'Halal', value: 'Halal' },
  { label: 'Vegan', value: 'Vegan' },
  { label: 'Vegetarian', value: 'Vegetarian' },
];

/**
 * The Map tab — the website's Places page on the phone: search, category chips,
 * a map with numbered venue pins and friends sharing their live location, the
 * share-my-location panel, then the numbered venue list.
 */
export default function MapScreen() {
  const router = useRouter();
  const styles = useThemedStyles(makeStyles);
  const { height: screenH } = useWindowDimensions();
  const live = useLiveLocation();

  const [uid, setUid] = useState(auth.currentUser?.uid || '');
  const [anon, setAnon] = useState(!!auth.currentUser?.isAnonymous);
  useEffect(() => onAuthStateChanged(auth, (u) => { setUid(u?.uid || ''); setAnon(!!u?.isAnonymous); }), []);

  const [center, setCenter] = useState<LatLng | null>(null);
  const [usingDefault, setUsingDefault] = useState(false);
  const [category, setCategory] = useState('');
  const [places, setPlaces] = useState<Place[]>([]);
  const [loading, setLoading] = useState(true);
  const [picked, setPicked] = useState<Place | null>(null); // from search; may be outside the list
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focus, setFocus] = useState<LatLng | null>(null);
  const [recenterKey, setRecenterKey] = useState(0);
  const [startAt, setStartAt] = useState<Place | null>(null); // "start a quorum" popup
  const [reviewsFor, setReviewsFor] = useState<Place | null>(null);
  const [friendLocs, setFriendLocs] = useState<FriendLocation[]>([]);
  const [openFriend, setOpenFriend] = useState<string | null>(null);
  const [myFriendIds, setMyFriendIds] = useState<string[]>([]);
  const listRef = useRef<FlatList<Place>>(null);

  // Location: ask once; fall back to Johannesburg so the screen never blocks on GPS.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') throw new Error('denied');
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (!cancelled) setCenter({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      } catch {
        if (!cancelled) { setUsingDefault(true); setCenter(DEFAULT_CENTER); }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Venues (the Places proxy needs auth — wait for both).
  useEffect(() => {
    if (!center || !uid) return;
    let cancelled = false;
    setLoading(true);
    searchPlaces(center, category).then((res) => {
      if (!cancelled) { setPlaces(res); setLoading(false); }
    });
    return () => { cancelled = true; };
  }, [center, category, uid]);

  // Friends sharing with me, and my own friend list (for "who can see me").
  useEffect(() => (uid && !anon ? subscribeFriendLocations(uid, setFriendLocs) : undefined), [uid, anon]);
  useEffect(() => {
    if (!uid || anon) return;
    return onSnapshot(doc(db, 'users', uid), (s) => setMyFriendIds((s.data()?.friends as string[]) ?? []), () => {});
  }, [uid, anon]);
  const users = useUsers(friendLocs.map((f) => f.uid));
  const friends: MapFriend[] = useMemo(
    () => friendLocs.map((f) => ({ ...f, name: users[f.uid]?.displayName })),
    [friendLocs, users],
  );
  // Keep the open card live as the friend moves; it closes if they stop sharing.
  const opened = friends.find((f) => f.uid === openFriend) ?? null;

  const shown = useMemo(
    () => (picked && !places.some((p) => p.placeId === picked.placeId) ? [picked, ...places] : places),
    [places, picked],
  );
  const selected = shown.find((p) => p.placeId === selectedId) ?? null;
  const base = center ?? DEFAULT_CENTER;

  const flyTo = useCallback((p: LatLng) => { setFocus(p); setRecenterKey((k) => k + 1); }, []);
  const select = useCallback((p: Place) => {
    setSelectedId(p.placeId);
    setOpenFriend(null);
  }, []);
  const showFriend = useCallback((f: MapFriend) => {
    setOpenFriend(f.uid);
    setSelectedId(null);
    flyTo(f);
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, [flyTo]);

  const goToCreatePlan = useCallback((place: Place, title: string) => {
    setStartAt(null);
    router.push({
      pathname: '/create-plan',
      params: {
        title,
        placeJson: JSON.stringify({
          placeId: place.placeId, name: place.name, address: place.address, lat: place.lat, lng: place.lng,
          photoRef: place.photoRef ?? '', category: place.category, source: 'google', featured: false,
        }),
      },
    } as any);
  }, [router]);

  const mapHeight = Math.round(Math.min(Math.max(screenH * 0.5, 320), 520));

  const header = (
    <View>
      <View style={styles.header}>
        <View style={styles.titleCol}>
          <Text style={styles.title}>Map</Text>
          <Text style={styles.subtitle}>
            {usingDefault ? 'Showing Johannesburg — allow location for places near you' : 'Near you'}
          </Text>
        </View>
        <View style={styles.headerIcons}>
          <InboxButton />
          <ProfileAvatarButton />
        </View>
      </View>
      <View style={styles.pad}>
        <PlaceSearch center={base} onPick={(p) => { setPicked(p); select(p); flyTo(p); }} />
      </View>
      <CategoryPillRow pills={CATEGORY_PILLS} selected={category} onSelect={(c) => { setCategory(c); setSelectedId(null); }} />
      <View style={styles.pad}>
        <QuorumMap
          height={mapHeight}
          center={focus ?? base}
          recenterKey={recenterKey}
          places={shown}
          selectedId={selectedId}
          onSelect={select}
          friends={friends}
          onFriend={showFriend}
          onRecenter={() => flyTo(live.me ?? base)}
        >
          {opened && uid ? (
            <FriendCard
              f={opened}
              user={users[opened.uid]}
              me={live.sharing ? live.me : null}
              meAccuracy={live.meAccuracy}
              onClose={() => setOpenFriend(null)}
              onMessage={() => router.push({
                pathname: '/chat',
                params: { roomId: dmRoomId(uid, opened.uid), kind: 'dm', title: users[opened.uid]?.displayName || 'Chat' },
              } as any)}
            />
          ) : selected ? (
            <VenuePreview
              place={selected}
              n={shown.indexOf(selected) + 1}
              center={base}
              onStart={() => setStartAt(selected)}
              onReviews={() => setReviewsFor(selected)}
              onClose={() => setSelectedId(null)}
            />
          ) : null}
        </QuorumMap>
        {uid && !anon ? (
          <LivePanel friends={friends} users={users} myFriendIds={myFriendIds} onFriend={showFriend} />
        ) : null}
        <Text style={styles.listLabel}>{loading ? 'Finding places…' : `${shown.length} places`}</Text>
        {loading ? <View style={styles.skeletons}><SkeletonCard /><SkeletonCard /></View> : null}
      </View>
    </View>
  );

  return (
    <ScreenWrapper>
      <FlatList
        ref={listRef}
        data={loading ? EMPTY : shown}
        keyExtractor={(p) => p.placeId}
        ListHeaderComponent={header}
        ListEmptyComponent={loading ? null : (
          <Text style={[styles.pad, styles.empty]}>No places found here. Try another category.</Text>
        )}
        renderItem={({ item, index }) => (
          <View style={styles.pad}>
            <VenueCard
              place={item}
              n={index + 1}
              center={base}
              selected={item.placeId === selectedId}
              onPress={(p) => { select(p); flyTo(p); listRef.current?.scrollToOffset({ offset: 0, animated: true }); }}
              onStart={setStartAt}
            />
          </View>
        )}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      />
      <TitlePopup
        visible={!!startAt}
        venueName={startAt?.name || ''}
        rating={startAt?.rating}
        reviewCount={startAt?.userRatingCount}
        reviews={startAt?.reviews}
        place={startAt}
        when={new Date()}
        onConfirm={(title) => startAt && goToCreatePlan(startAt, title)}
        onClose={() => setStartAt(null)}
      />
      <VenueReviewsSheet place={reviewsFor} visible={!!reviewsFor} onClose={() => setReviewsFor(null)} />
    </ScreenWrapper>
  );
}

/** The selected pin's card over the map: number, name, rating, area, distance, actions. */
function VenuePreview({ place: p, n, center, onStart, onReviews, onClose }: {
  place: Place; n: number; center: LatLng; onStart: () => void; onReviews: () => void; onClose: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const km = distanceKm(center, p);
  const region = regionFor(p);
  return (
    <View style={styles.preview}>
      <View style={styles.previewTop}>
        <View style={styles.previewNum}><Text style={styles.previewNumText}>{n}</Text></View>
        <View style={styles.previewInfo}>
          <Text style={styles.previewName} numberOfLines={1}>{p.name}</Text>
          <Text style={styles.previewMeta} numberOfLines={1}>
            {typeof p.rating === 'number' ? `★ ${p.rating.toFixed(1)} · ` : ''}{region ? `${region} · ` : ''}{km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`}
          </Text>
        </View>
        <TouchableOpacity onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close venue preview">
          <Text style={styles.previewClose}>✕</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.previewActions}>
        <TouchableOpacity style={styles.previewStart} onPress={onStart} accessibilityRole="button" accessibilityLabel={`Start a quorum at ${p.name}`}>
          <Text style={styles.previewStartText}>Start a quorum</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.previewAlt} onPress={onReviews} accessibilityRole="button" accessibilityLabel={`Reviews for ${p.name}`}>
          <Text style={styles.previewAltText}>Reviews</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const EMPTY: Place[] = [];
const mono = { fontSize: 10, fontWeight: FontWeight.heavy, letterSpacing: 1.4, textTransform: 'uppercase' as const };

const makeStyles = (Colors: ThemePalette) =>
  StyleSheet.create({
    header: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
      paddingHorizontal: Spacing.container, paddingTop: Spacing.xs, paddingBottom: Spacing.sm,
    },
    titleCol: { gap: Spacing.xs, flex: 1 },
    headerIcons: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
    title: { fontSize: FontSize.xxl, fontWeight: FontWeight.black, color: Colors.text, letterSpacing: -0.6, textTransform: 'uppercase' },
    subtitle: { ...mono, color: Colors.textSecondary },
    pad: { paddingHorizontal: Spacing.container },
    list: { paddingBottom: Spacing.xl * 2, flexGrow: 1 },
    listLabel: { ...mono, color: Colors.textSecondary, marginTop: Spacing.lg, marginBottom: Spacing.sm },
    skeletons: { gap: Spacing.sm },
    empty: { ...mono, color: Colors.textMuted },
    preview: { backgroundColor: Colors.background, borderWidth: 2, borderColor: Colors.border, padding: Spacing.sm, ...blockShadow(Colors, 4) },
    previewTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
    previewNum: { width: 28, height: 28, backgroundColor: Colors.text, alignItems: 'center', justifyContent: 'center' },
    previewNumText: { color: Colors.background, fontSize: FontSize.xs, fontWeight: FontWeight.heavy },
    previewInfo: { flex: 1 },
    previewName: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.black, textTransform: 'uppercase' },
    previewMeta: { ...mono, color: Colors.textSecondary, marginTop: 2 },
    previewClose: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.heavy },
    previewActions: { flexDirection: 'row', gap: Spacing.xs, marginTop: Spacing.sm },
    previewStart: { flex: 1, backgroundColor: Colors.text, paddingVertical: 9, alignItems: 'center', borderWidth: 2, borderColor: Colors.border },
    previewStartText: { ...mono, color: Colors.background },
    previewAlt: { paddingHorizontal: Spacing.md, paddingVertical: 9, alignItems: 'center', borderWidth: 2, borderColor: Colors.border },
    previewAltText: { ...mono, color: Colors.text },
  });
