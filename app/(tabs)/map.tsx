import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Switch, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../../lib/firebase';
import ScreenWrapper from '../../components/ScreenWrapper';
import CategoryPillRow from '../../components/CategoryPill';
import TitlePopup from '../../components/places/TitlePopup';
import VenueReviewsSheet from '../../components/places/VenueReviewsSheet';
import VenueStatsLine from '../../components/places/VenueStatsLine';
import ProfileAvatarButton from '../../components/ProfileAvatarButton';
import InboxButton from '../../components/InboxButton';
import SkeletonCard from '../../components/SkeletonLoader';
import QuorumMap, { type MapFriend, type MapSos } from '../../components/map/QuorumMap';
import VenueCard from '../../components/map/VenueCard';
import LivePanel from '../../components/map/LivePanel';
import FriendCard from '../../components/map/FriendCard';
import PlaceSearch from '../../components/map/PlaceSearch';
import SosSheet from '../../components/sos/SosSheet';
import { SOS_RED } from '../../components/sos/HoldButton';
import { useLiveLocation, subscribeFriendLocations, areaName } from '../../lib/liveLocation';
import type { FriendLocation } from '../../lib/liveLocationCore';
import { subscribeAlertsForMe, type SosAlert } from '../../lib/sos';
import { useUsers } from '../../hooks/useUsers';
import { useMapPlans } from '../../hooks/useMapPlans';
import { dmRoomId } from '../../lib/dm';
import { openDirections, openInMaps } from '../../lib/openInMaps';
import { distanceKm, searchPlaces, type LatLng, type Place } from '../../lib/places';
import { midpoint as middleOf, planPinLabel, travelLabel, whenLabel, worstTripKm, type MapPlan } from '../../lib/mapCore';
import { regionFor } from '../../lib/region';
import { PLACE_FILTERS } from '../../lib/placeFilters';
import VenueFilterRow from '../../components/places/VenueFilterRow';
import { NO_FILTERS, filtersOn, passesFilters, type VenueFilters } from '../../lib/venueCore';
import { FontSize, FontWeight, Spacing, blockShadow, type ThemePalette } from '../../lib/theme';
import { useTheme, useThemedStyles } from '../../lib/ThemeContext';

// Johannesburg — the fallback when GPS is denied or unavailable (ZA-only for now).
const DEFAULT_CENTER: LatLng = { lat: -26.2041, lng: 28.0473 };

// Place filters (cinemas, arcades, escape rooms…); '' = All.
const CATEGORY_PILLS = PLACE_FILTERS;

type Layers = { places: boolean; plans: boolean; friends: boolean };
type Middle = { point: LatLng; who: string[]; worstKm: number };

/**
 * The Map tab: search, categories, and a map with venue pins, plan pins
 * (vote progress), friends sharing their live location and SOS alerts you're
 * watching. Tools on the map: layers, satellite, full screen, "meet in the
 * middle" and SOS; long-press anywhere to start a quorum there. Then the venue
 * list.
 */
export default function MapScreen() {
  const router = useRouter();
  const Colors = useTheme();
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
  // Budget / open now / kids / dogs / wheelchair, applied to what's loaded.
  const [venueFilters, setVenueFilters] = useState<VenueFilters>(NO_FILTERS);
  const [loading, setLoading] = useState(true);
  const [picked, setPicked] = useState<Place | null>(null); // from search; may be outside the list
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [focus, setFocus] = useState<LatLng | null>(null);
  const [recenterKey, setRecenterKey] = useState(0);
  const [startAt, setStartAt] = useState<Place | null>(null); // "start a quorum" popup
  const [reviewsFor, setReviewsFor] = useState<Place | null>(null);
  const [friendLocs, setFriendLocs] = useState<FriendLocation[]>([]);
  const [openFriend, setOpenFriend] = useState<string | null>(null);
  const [myFriendIds, setMyFriendIds] = useState<string[]>([]);
  const [layers, setLayers] = useState<Layers>({ places: true, plans: true, friends: true });
  const [layersOpen, setLayersOpen] = useState(false);
  const [satellite, setSatellite] = useState(false);
  const [full, setFull] = useState(false);
  const [sosOpen, setSosOpen] = useState(false);
  const [watching, setWatching] = useState<SosAlert[]>([]);
  const [meetOpen, setMeetOpen] = useState(false);
  const [middle, setMiddle] = useState<Middle | null>(null);
  const [dropped, setDropped] = useState<{ point: LatLng; label: string } | null>(null);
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

  // Venues around the search point: you, or the middle of your group.
  const searchAt = middle?.point ?? center;
  useEffect(() => {
    if (!searchAt || !uid) return;
    let cancelled = false;
    setLoading(true);
    searchPlaces(searchAt, category).then((res) => {
      if (!cancelled) { setPlaces(res); setLoading(false); }
    });
    return () => { cancelled = true; };
  }, [searchAt?.lat, searchAt?.lng, category, uid]); // eslint-disable-line react-hooks/exhaustive-deps

  // Friends sharing with me, and my own friend list (for "who can see me").
  useEffect(() => (uid && !anon ? subscribeFriendLocations(uid, setFriendLocs) : undefined), [uid, anon]);
  useEffect(() => {
    if (!uid || anon) return;
    return onSnapshot(doc(db, 'users', uid), (s) => setMyFriendIds((s.data()?.friends as string[]) ?? []), () => {});
  }, [uid, anon]);
  // SOS alerts I'm a contact for.
  useEffect(() => (uid && !anon ? subscribeAlertsForMe(uid, setWatching) : undefined), [uid, anon]);

  const users = useUsers(friendLocs.map((f) => f.uid));
  const friends: MapFriend[] = useMemo(
    () => friendLocs.map((f) => ({ ...f, name: users[f.uid]?.displayName })),
    [friendLocs, users],
  );
  // Keep the open card live as the friend moves; it closes if they stop sharing.
  const opened = friends.find((f) => f.uid === openFriend) ?? null;

  const base = center ?? DEFAULT_CENTER;
  const plans = useMapPlans(anon ? '' : uid, base);
  const openPlan = plans.find((p) => p.id === selectedPlanId) ?? null;
  const sosPins: MapSos[] = useMemo(
    () => watching
      .filter((a) => a.lat !== null && a.lng !== null)
      .map((a) => ({ id: a.id, lat: a.lat as number, lng: a.lng as number, name: a.ownerName })),
    [watching],
  );

  const shown = useMemo(() => {
    const kept = filtersOn(venueFilters) ? places.filter((p) => passesFilters(p, venueFilters)) : places;
    return picked && !kept.some((p) => p.placeId === picked.placeId) ? [picked, ...kept] : kept;
  }, [places, picked, venueFilters]);
  const selected = shown.find((p) => p.placeId === selectedId) ?? null;

  const flyTo = useCallback((p: LatLng) => { setFocus(p); setRecenterKey((k) => k + 1); }, []);
  const clearCards = useCallback(() => {
    setSelectedId(null);
    setSelectedPlanId(null);
    setOpenFriend(null);
    setDropped(null);
  }, []);
  const select = useCallback((p: Place) => {
    clearCards();
    setSelectedId(p.placeId);
  }, [clearCards]);
  const showFriend = useCallback((f: MapFriend) => {
    clearCards();
    setOpenFriend(f.uid);
    flyTo(f);
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, [flyTo, clearCards]);
  const showPlan = useCallback((p: MapPlan) => {
    clearCards();
    setSelectedPlanId(p.id);
  }, [clearCards]);

  const onLongPress = useCallback((p: LatLng) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    clearCards();
    setDropped({ point: p, label: 'Dropped pin' });
    areaName(p).then((a) => setDropped((d) => (d && d.point === p ? { point: p, label: a || 'Dropped pin' } : d)));
  }, [clearCards]);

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

  const startAtDropped = useCallback(() => {
    if (!dropped) return;
    const label = dropped.label === 'Dropped pin' ? 'Meet-up spot' : dropped.label;
    router.push({
      pathname: '/create-plan',
      params: {
        title: '',
        placeJson: JSON.stringify({
          placeId: '', name: label, address: label, lat: dropped.point.lat, lng: dropped.point.lng,
          photoRef: '', category: '', source: 'pin', featured: false,
        }),
      },
    } as any);
    setDropped(null);
  }, [dropped, router]);

  const meetInMiddle = useCallback((uids: string[]) => {
    setMeetOpen(false);
    const me = live.me ?? center;
    const pts: LatLng[] = [
      ...(me ? [me] : []),
      ...friends.filter((f) => uids.includes(f.uid)).map((f) => ({ lat: f.lat, lng: f.lng })),
    ];
    const point = middleOf(pts);
    if (!point || pts.length < 2) return;
    clearCards();
    setPicked(null);
    setMiddle({ point, who: uids, worstKm: worstTripKm(point, pts) });
    flyTo(point);
  }, [live.me, center, friends, flyTo, clearCards]);

  const normalH = Math.round(Math.min(Math.max(screenH * 0.5, 320), 520));
  const mapHeight = full ? Math.round(screenH * 0.82) : normalH;

  const toolbar = (
    <>
      <ToolButton icon="layers-outline" label="Layers" onPress={() => setLayersOpen(true)} styles={styles} color={Colors.text} />
      <ToolButton icon={satellite ? 'map-outline' : 'earth-outline'} label={satellite ? 'Map view' : 'Satellite view'}
        onPress={() => setSatellite((s) => !s)} styles={styles} color={Colors.text} active={satellite} />
      <ToolButton icon={full ? 'contract-outline' : 'expand-outline'} label={full ? 'Smaller map' : 'Full-screen map'}
        onPress={() => { setFull((f) => !f); listRef.current?.scrollToOffset({ offset: 0, animated: true }); }} styles={styles} color={Colors.text} />
      {uid && !anon ? (
        <ToolButton icon="git-merge-outline" label="Meet in the middle" onPress={() => setMeetOpen(true)}
          styles={styles} color={Colors.text} active={!!middle} />
      ) : null}
      {uid && !anon ? (
        <TouchableOpacity style={styles.sosTool} onPress={() => setSosOpen(true)} accessibilityRole="button" accessibilityLabel="Emergency SOS">
          <Text style={styles.sosToolText}>SOS</Text>
        </TouchableOpacity>
      ) : null}
    </>
  );

  const card = opened && uid ? (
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
  ) : openPlan ? (
    <PlanCard plan={openPlan} center={base} onOpen={() => router.push({ pathname: '/plan-detail', params: { id: openPlan.id } })}
      onClose={() => setSelectedPlanId(null)} />
  ) : dropped ? (
    <DropCard label={dropped.label} km={distanceKm(live.me ?? base, dropped.point)} onStart={startAtDropped}
      onDirections={() => openDirections({ name: dropped.label, lat: dropped.point.lat, lng: dropped.point.lng })}
      onClose={() => setDropped(null)} />
  ) : selected ? (
    <VenuePreview
      place={selected}
      n={shown.indexOf(selected) + 1}
      center={live.me ?? base}
      onStart={() => setStartAt(selected)}
      onReviews={() => setReviewsFor(selected)}
      onDirections={() => openDirections({ name: selected.name, address: selected.address, placeId: selected.placeId, lat: selected.lat, lng: selected.lng })}
      onClose={() => setSelectedId(null)}
    />
  ) : null;

  const header = (
    <View>
      <View style={styles.header}>
        <View style={styles.titleCol}>
          <Text style={styles.title}>Map</Text>
          <Text style={styles.subtitle}>
            {usingDefault ? 'Showing Johannesburg — allow location for places near you' : 'Near you · hold the map to drop a pin'}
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
      <VenueFilterRow value={venueFilters} onChange={(f) => { setVenueFilters(f); setSelectedId(null); }} />
      <View style={styles.pad}>
        {middle ? (
          <View style={styles.middleBar}>
            <Text style={styles.middleText} numberOfLines={2}>
              Meeting in the middle of you and {middle.who.length === 1 ? (users[middle.who[0]]?.displayName?.split(' ')[0] || '1 friend') : `${middle.who.length} friends`}
              {' · '}furthest trip {middle.worstKm < 1 ? `${Math.round(middle.worstKm * 1000)} m` : `${middle.worstKm.toFixed(1)} km`}
            </Text>
            <TouchableOpacity onPress={() => { setMiddle(null); flyTo(live.me ?? base); }} hitSlop={10} accessibilityRole="button" accessibilityLabel="Stop meeting in the middle">
              <Ionicons name="close" size={18} color={Colors.background} />
            </TouchableOpacity>
          </View>
        ) : null}
        <QuorumMap
          height={mapHeight}
          center={focus ?? base}
          recenterKey={recenterKey}
          places={layers.places ? shown : EMPTY}
          selectedId={selectedId}
          onSelect={select}
          friends={layers.friends ? friends : EMPTY_FRIENDS}
          onFriend={showFriend}
          onRecenter={() => flyTo(live.me ?? base)}
          plans={layers.plans ? plans : EMPTY_PLANS}
          selectedPlanId={selectedPlanId}
          onPlan={showPlan}
          sos={sosPins}
          onSos={(s) => router.push({ pathname: '/sos-watch', params: { alert: s.id } } as any)}
          midpoint={middle?.point ?? null}
          dropped={dropped?.point ?? null}
          onLongPress={onLongPress}
          satellite={satellite}
          toolbar={toolbar}
        >
          {card}
        </QuorumMap>
        {uid && !anon ? (
          <LivePanel friends={friends} users={users} myFriendIds={myFriendIds} onFriend={showFriend} />
        ) : null}
        <Text style={styles.listLabel}>
          {loading ? 'Finding places…' : middle ? `${shown.length} places near the middle` : `${shown.length} places`}
        </Text>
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
          <Text style={[styles.pad, styles.empty]}>
            {filtersOn(venueFilters) && places.length ? 'Nothing here matches those filters. Try fewer.' : 'No places found here. Try another category.'}
          </Text>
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
      <LayersSheet visible={layersOpen} layers={layers} onChange={setLayers} onClose={() => setLayersOpen(false)} />
      <MeetSheet
        visible={meetOpen}
        friends={friends}
        initial={middle?.who ?? []}
        canLocateMe={!!(live.me ?? center)}
        onGo={meetInMiddle}
        onClose={() => setMeetOpen(false)}
      />
      <SosSheet visible={sosOpen} onClose={() => setSosOpen(false)} />
    </ScreenWrapper>
  );
}

function ToolButton({ icon, label, onPress, styles, color, active }: {
  icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void;
  styles: ReturnType<typeof makeStyles>; color: string; active?: boolean;
}) {
  return (
    <TouchableOpacity style={[styles.tool, active && styles.toolActive]} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!active }}>
      <Ionicons name={icon} size={18} color={active ? styles.toolActiveIcon.color : color} />
    </TouchableOpacity>
  );
}

/** The selected pin's card over the map: number, name, rating, area, distance + travel time, actions. */
function VenuePreview({ place: p, n, center, onStart, onReviews, onDirections, onClose }: {
  place: Place; n: number; center: LatLng; onStart: () => void; onReviews: () => void; onDirections: () => void; onClose: () => void;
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
          <Text style={styles.previewMeta} numberOfLines={1}>{travelLabel(km)}</Text>
        </View>
        <TouchableOpacity onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close venue preview">
          <Text style={styles.previewClose}>✕</Text>
        </TouchableOpacity>
      </View>
      <VenueStatsLine placeId={p.placeId} />
      <View style={styles.previewActions}>
        <TouchableOpacity style={styles.previewStart} onPress={onStart} accessibilityRole="button" accessibilityLabel={`Start a quorum at ${p.name}`}>
          <Text style={styles.previewStartText}>Start a quorum</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.previewAlt} onPress={onDirections} accessibilityRole="button" accessibilityLabel={`Directions to ${p.name}`}>
          <Text style={styles.previewAltText}>Go</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.previewAlt} onPress={onReviews} accessibilityRole="button" accessibilityLabel={`Reviews for ${p.name}`}>
          <Text style={styles.previewAltText}>Reviews</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

/** A plan pin's card: title, when, vote progress, open. */
function PlanCard({ plan: p, center, onOpen, onClose }: { plan: MapPlan; center: LatLng; onOpen: () => void; onClose: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const km = distanceKm(center, p);
  const when = whenLabel(p.startMs);
  const pct = Math.min(1, p.votes / Math.max(1, p.required));
  return (
    <View style={styles.preview}>
      <View style={styles.previewTop}>
        <View style={[styles.previewNum, styles.planBadge]}><Text style={styles.previewNumText}>{planPinLabel(p)}</Text></View>
        <View style={styles.previewInfo}>
          <Text style={styles.previewName} numberOfLines={1}>{p.title}</Text>
          <Text style={styles.previewMeta} numberOfLines={1}>
            {[p.mine ? 'Your plan' : 'Public', when, km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <TouchableOpacity onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close plan preview">
          <Text style={styles.previewClose}>✕</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.track}><View style={[styles.trackFill, { width: `${Math.round(pct * 100)}%` }]} /></View>
      <Text style={styles.previewMeta}>
        {p.confirmed || p.votes >= p.required ? 'Quorum reached — it’s on' : `${p.required - p.votes} more “I’m in” to make it happen`}
      </Text>
      <View style={styles.previewActions}>
        <TouchableOpacity style={styles.previewStart} onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Open ${p.title}`}>
          <Text style={styles.previewStartText}>Open plan</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

/** A long-press pin: where it is, how far, start a quorum there or get directions. */
function DropCard({ label, km, onStart, onDirections, onClose }: {
  label: string; km: number; onStart: () => void; onDirections: () => void; onClose: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.preview}>
      <View style={styles.previewTop}>
        <View style={styles.previewInfo}>
          <Text style={styles.previewName} numberOfLines={1}>{label}</Text>
          <Text style={styles.previewMeta} numberOfLines={1}>
            {km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`} away · {travelLabel(km)}
          </Text>
        </View>
        <TouchableOpacity onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Remove the pin">
          <Text style={styles.previewClose}>✕</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.previewActions}>
        <TouchableOpacity style={styles.previewStart} onPress={onStart} accessibilityRole="button" accessibilityLabel="Start a quorum here">
          <Text style={styles.previewStartText}>Start a quorum here</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.previewAlt} onPress={onDirections} accessibilityRole="button" accessibilityLabel="Directions to the pin">
          <Text style={styles.previewAltText}>Go</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function LayersSheet({ visible, layers, onChange, onClose }: {
  visible: boolean; layers: Layers; onChange: (l: Layers) => void; onClose: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const Colors = useTheme();
  const rows: { key: keyof Layers; label: string; hint: string }[] = [
    { key: 'places', label: 'Places', hint: 'Numbered venues for the category you picked' },
    { key: 'plans', label: 'Plans', hint: 'Your plans and public ones nearby, with their votes' },
    { key: 'friends', label: 'Friends', hint: 'Friends sharing their live location with you' },
  ];
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.sheetBackdrop} onPress={onClose} />
      <View style={styles.sheet}>
        <Text style={styles.sheetTitle}>Show on the map</Text>
        {rows.map((r) => (
          <View key={r.key} style={styles.sheetRow}>
            <View style={styles.previewInfo}>
              <Text style={styles.sheetRowLabel}>{r.label}</Text>
              <Text style={styles.sheetRowHint}>{r.hint}</Text>
            </View>
            <Switch
              value={layers[r.key]}
              onValueChange={(v) => onChange({ ...layers, [r.key]: v })}
              trackColor={{ true: Colors.primary, false: Colors.surfaceBright }}
              accessibilityLabel={`Show ${r.label}`}
            />
          </View>
        ))}
      </View>
    </Modal>
  );
}

/** Pick friends who share their location; the map finds the fair middle. */
function MeetSheet({ visible, friends, initial, canLocateMe, onGo, onClose }: {
  visible: boolean; friends: MapFriend[]; initial: string[]; canLocateMe: boolean;
  onGo: (uids: string[]) => void; onClose: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const Colors = useTheme();
  const [chosen, setChosen] = useState<string[]>(initial);
  useEffect(() => { if (visible) setChosen(initial); }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.sheetBackdrop} onPress={onClose} />
      <View style={styles.sheet}>
        <Text style={styles.sheetTitle}>Meet in the middle</Text>
        <Text style={styles.sheetRowHint}>
          Pick friends who share their live location with you. Quorum finds the point fairest for everyone and shows places
          there.
        </Text>
        {!canLocateMe ? <Text style={styles.sheetRowHint}>Allow location for Quorum so you count too.</Text> : null}
        {friends.length === 0 ? (
          <Text style={[styles.sheetRowHint, styles.sheetEmpty]}>No friends are sharing their location right now.</Text>
        ) : friends.map((f) => {
          const on = chosen.includes(f.uid);
          return (
            <TouchableOpacity key={f.uid} style={styles.sheetRow} onPress={() => toggle(f.uid)} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
              <Text style={[styles.sheetRowLabel, styles.previewInfo]}>{f.name || 'Friend'}</Text>
              <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={Colors.text} />
            </TouchableOpacity>
          );
        })}
        <TouchableOpacity
          style={[styles.previewStart, styles.sheetGo, (!chosen.length || !canLocateMe) && styles.dim]}
          disabled={!chosen.length || !canLocateMe}
          onPress={() => onGo(chosen)}
          accessibilityRole="button"
        >
          <Text style={styles.previewStartText}>Find the middle</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

const EMPTY: Place[] = [];
const EMPTY_FRIENDS: MapFriend[] = [];
const EMPTY_PLANS: MapPlan[] = [];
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
    tool: {
      width: 36, height: 36, alignItems: 'center', justifyContent: 'center',
      backgroundColor: Colors.background, borderWidth: 2, borderColor: Colors.border, ...blockShadow(Colors, 2),
    },
    toolActive: { backgroundColor: Colors.text },
    toolActiveIcon: { color: Colors.background },
    sosTool: {
      width: 36, height: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: SOS_RED,
      borderWidth: 2, borderColor: '#ffffff',
    },
    sosToolText: { color: '#ffffff', fontSize: 10, fontWeight: FontWeight.black, letterSpacing: 0.5 },
    middleBar: {
      flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, backgroundColor: Colors.text,
      paddingHorizontal: Spacing.sm, paddingVertical: 8, marginBottom: Spacing.xs,
    },
    middleText: { ...mono, flex: 1, color: Colors.background },
    preview: { backgroundColor: Colors.background, borderWidth: 2, borderColor: Colors.border, padding: Spacing.sm, gap: 4, ...blockShadow(Colors, 4) },
    previewTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
    previewNum: { width: 28, height: 28, backgroundColor: Colors.text, alignItems: 'center', justifyContent: 'center' },
    planBadge: { width: undefined, minWidth: 36, paddingHorizontal: 4, backgroundColor: Colors.primary },
    previewNumText: { color: Colors.background, fontSize: FontSize.xs, fontWeight: FontWeight.heavy },
    previewInfo: { flex: 1 },
    previewName: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.black, textTransform: 'uppercase' },
    previewMeta: { ...mono, color: Colors.textSecondary, marginTop: 2 },
    previewClose: { color: Colors.text, fontSize: FontSize.md, fontWeight: FontWeight.heavy },
    previewActions: { flexDirection: 'row', gap: Spacing.xs, marginTop: Spacing.xs },
    previewStart: { flex: 1, backgroundColor: Colors.text, paddingVertical: 9, alignItems: 'center', borderWidth: 2, borderColor: Colors.border },
    previewStartText: { ...mono, color: Colors.background },
    previewAlt: { paddingHorizontal: Spacing.md, paddingVertical: 9, alignItems: 'center', borderWidth: 2, borderColor: Colors.border },
    previewAltText: { ...mono, color: Colors.text },
    track: { height: 6, backgroundColor: Colors.surfaceBright, marginTop: 6 },
    trackFill: { height: 6, backgroundColor: Colors.primary },
    sheetBackdrop: { flex: 1, backgroundColor: Colors.overlay },
    sheet: {
      position: 'absolute', left: Spacing.md, right: Spacing.md, top: '22%',
      backgroundColor: Colors.background, borderWidth: 2, borderColor: Colors.border, padding: Spacing.md, gap: Spacing.sm,
      ...blockShadow(Colors, 4),
    },
    sheetTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.black, color: Colors.text, textTransform: 'uppercase' },
    sheetRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 6 },
    sheetRowLabel: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.text },
    sheetRowHint: { fontSize: FontSize.xs, color: Colors.textMuted },
    sheetEmpty: { paddingVertical: Spacing.sm },
    sheetGo: { flex: 0, marginTop: Spacing.xs },
    dim: { opacity: 0.45 },
  });
