import React, { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import * as Location from 'expo-location';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import type { LatLng } from './geo';
import {
  isStale, shouldPublish, trackFix, viewersFor, type FriendLocation, type Fix, type TrackState,
} from './liveLocationCore';

// Opt-in live location, the same as the website: "my friends can see where I am,
// and whether I'm moving". Off by default. The switch lives on the user doc
// (`shareLocation`) so it is remembered; while it is on and Quorum is open (in the
// foreground), the phone's position is written to liveLocations/{uid}. `viewers`
// = my friends, or only the ones picked in `locationViewers`, minus anyone
// blocked. Turning it off deletes the doc, so nothing is left behind.

export type { FriendLocation } from './liveLocationCore';

type UserBits = {
  shareLocation?: boolean;
  locationViewers?: string[] | null;
  friends?: string[];
  blockedUsers?: string[];
};

type Ctx = {
  sharing: boolean;
  me: LatLng | null;
  meAccuracy: number | null;
  moving: boolean;
  error: string | null;
  /** null = all friends; otherwise the uids picked. */
  audience: string[] | null;
  setSharing: (on: boolean) => Promise<void>;
  setAudience: (uids: string[] | null) => Promise<void>;
};

const LiveCtx = createContext<Ctx>({
  sharing: false, me: null, meAccuracy: null, moving: false, error: null, audience: null,
  setSharing: async () => {}, setAudience: async () => {},
});
export const useLiveLocation = () => useContext(LiveCtx);

/** Friends sharing with me, newest data live. Stale pins (>12 h) are dropped. */
export function subscribeFriendLocations(me: string, cb: (rows: FriendLocation[]) => void) {
  const q = query(collection(db, 'liveLocations'), where('viewers', 'array-contains', me));
  return onSnapshot(q, (snap) => {
    const now = Date.now();
    cb(
      snap.docs
        .map((d) => {
          const x = d.data();
          return {
            uid: d.id,
            lat: x.lat,
            lng: x.lng,
            accuracy: x.accuracy ?? null,
            speed: x.speed ?? null,
            heading: x.heading ?? null,
            moving: !!x.moving,
            updatedAtMs: x.updatedAt?.toMillis?.() ?? now,
          } as FriendLocation;
        })
        .filter((r) => !isStale(r.updatedAtMs, now)),
    );
  }, () => cb([]));
}

/** "Suburb · City" for a point (device geocoder), cached per ~300 m. '' if unknown. */
const areaCache = new Map<string, Promise<string>>();
export function areaName(p: LatLng): Promise<string> {
  const r = (n: number) => (Math.round(n * 330) / 330).toFixed(4);
  const key = `${r(p.lat)},${r(p.lng)}`;
  const hit = areaCache.get(key);
  if (hit) return hit;
  const pending = Location.reverseGeocodeAsync({ latitude: p.lat, longitude: p.lng })
    .then((rows) => {
      const a = rows[0];
      if (!a) return '';
      const parts = [a.district || a.subregion || '', a.city || ''];
      return parts.filter((v, i) => v && parts.indexOf(v) === i).join(' · ');
    })
    .catch(() => '');
  areaCache.set(key, pending);
  return pending;
}

/** Runs the sharing loop app-wide while the switch is on. */
export function LiveLocationProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  useEffect(() => onAuthStateChanged(auth, setUser), []);
  const uid = user && !user.isAnonymous ? user.uid : null;

  const [profile, setProfile] = useState<UserBits | null>(null);
  const [me, setMe] = useState<LatLng | null>(null);
  const [meAccuracy, setMeAccuracy] = useState<number | null>(null);
  const [moving, setMoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sharing = !!profile?.shareLocation;
  const audience = Array.isArray(profile?.locationViewers) ? profile!.locationViewers! : null;

  useEffect(() => {
    if (!uid) { setProfile(null); return; }
    return onSnapshot(doc(db, 'users', uid), (snap) => setProfile((snap.data() as UserBits) ?? null), () => {});
  }, [uid]);

  // Latest viewers without restarting the GPS watch every time friends change.
  const viewersRef = useRef<string[]>([]);
  const viewersKey = useRef('');
  // Last thing written, so a viewers change can be re-published straight away.
  const lastSent = useRef<{ fix: Fix; speed: number | null; heading: number | null; moving: boolean } | null>(null);

  const publish = useCallback((fix: Fix, speed: number | null, heading: number | null, isMoving: boolean) => {
    if (!uid) return;
    lastSent.current = { fix, speed, heading, moving: isMoving };
    setDoc(doc(db, 'liveLocations', uid), {
      lat: fix.lat,
      lng: fix.lng,
      accuracy: Math.round(fix.acc),
      speed: speed == null ? null : Math.round(speed * 10) / 10,
      heading: heading == null ? null : Math.round(heading),
      moving: isMoving,
      updatedAt: serverTimestamp(),
      viewers: viewersRef.current,
    }).catch(() => setError('Couldn’t update your location.'));
  }, [uid]);

  useEffect(() => {
    if (!uid) return;
    viewersRef.current = viewersFor(uid, profile?.friends ?? [], profile?.blockedUsers ?? [], audience);
    const key = viewersRef.current.join(',');
    if (key !== viewersKey.current) {
      viewersKey.current = key;
      // Unfriended / unpicked people lose access now, not on the next move.
      const l = lastSent.current;
      if (sharing && l) publish({ ...l.fix, at: Date.now() }, l.speed, l.heading, l.moving);
    }
  }, [profile, uid, audience, sharing, publish]);

  useEffect(() => {
    if (!uid || !sharing) { lastSent.current = null; return; }
    let sub: Location.LocationSubscription | null = null;
    let cancelled = false;
    let track: TrackState = { recent: [], prev: null, movingStreak: 0 };
    setError(null);
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (cancelled) return;
      if (status !== 'granted') {
        setError('Location is off for Quorum. Allow it in your phone’s settings to share.');
        return;
      }
      sub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, timeInterval: 4000, distanceInterval: 5 },
        (pos) => {
          const now = Date.now();
          const raw: Fix = { at: now, lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy ?? 999 };
          const gpsSpeed = pos.coords.speed != null && pos.coords.speed >= 0 ? pos.coords.speed : null;
          const t = trackFix(track, raw, gpsSpeed);
          track = t.state;
          setMe({ lat: t.fix.lat, lng: t.fix.lng });
          setMeAccuracy(Math.round(t.fix.acc));
          setMoving(t.moving);
          if (!shouldPublish(lastSent.current, t.fix, t.moving, now)) return;
          const h = pos.coords.heading;
          publish(t.fix, t.speed, h == null || h < 0 || Number.isNaN(h) ? null : h, t.moving);
        },
      );
      if (cancelled) sub.remove();
    })().catch(() => setError('Couldn’t get your location.'));
    return () => { cancelled = true; sub?.remove(); };
  }, [uid, sharing, publish]);

  const setSharing = useCallback(async (on: boolean) => {
    if (!uid) return;
    await updateDoc(doc(db, 'users', uid), { shareLocation: on });
    if (!on) {
      setMoving(false);
      lastSent.current = null;
      await deleteDoc(doc(db, 'liveLocations', uid)).catch(() => {});
    }
  }, [uid]);

  const setAudience = useCallback(async (uids: string[] | null) => {
    if (!uid) return;
    await updateDoc(doc(db, 'users', uid), { locationViewers: uids });
  }, [uid]);

  return (
    <LiveCtx.Provider value={{ sharing, me, meAccuracy, moving, error, audience, setSharing, setAudience }}>
      {children}
    </LiveCtx.Provider>
  );
}
