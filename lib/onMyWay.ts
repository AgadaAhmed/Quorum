// "On my way": share your position and a free ETA with the people in a plan
// until you arrive (100 m), stop, or it's 3 hours past the start. Like SOS
// (lib/sos.ts), Android keeps it going with the screen off through a location
// foreground service; elsewhere it's a foreground watch.
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { doc, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore';
import { db } from './firebase';
import { distanceKm, type LatLng } from './geo';
import { tripFix, tripOver, type TravelMode } from './coordinationCore';

export const ON_MY_WAY_TASK = 'quorum-onmyway-location';
const ACTIVE_KEY = '@quorum/onMyWayTrip';
/** Write at most every 20 s, unless you've moved 75 m or arrived. */
const WRITE_EVERY_MS = 20_000;
const WRITE_AFTER_M = 75;

export type ActiveTrip = {
  planId: string;
  uid: string;
  mode: TravelMode;
  venue: LatLng;
  planTitle: string;
  planStartMs: number | null;
  startedAtMs: number;
};

let active: ActiveTrip | null = null;
let lastWrite: { at: number; lat: number; lng: number } | null = null;
let foregroundWatch: Location.LocationSubscription | null = null;

export async function activeTrip(): Promise<ActiveTrip | null> {
  if (active) return active;
  try {
    const raw = await AsyncStorage.getItem(ACTIVE_KEY);
    active = raw ? (JSON.parse(raw) as ActiveTrip) : null;
  } catch {
    active = null;
  }
  return active;
}

const memberRef = (t: ActiveTrip) => doc(db, 'plans', t.planId, 'members', t.uid);

async function onFix(c: { latitude: number; longitude: number }) {
  const trip = await activeTrip();
  if (!trip) return;
  if (tripOver(trip.planStartMs)) {
    await stopTrip();
    return;
  }
  const here = { lat: c.latitude, lng: c.longitude };
  const fix = tripFix(here, trip.venue, trip.mode);
  const now = Date.now();
  const movedM = lastWrite ? distanceKm(lastWrite, here) * 1000 : Infinity;
  if (!fix.arrived && lastWrite && now - lastWrite.at < WRITE_EVERY_MS && movedM < WRITE_AFTER_M) return;
  lastWrite = { at: now, ...here };
  await setDoc(memberRef(trip), {
    onMyWay: {
      mode: trip.mode,
      lat: here.lat,
      lng: here.lng,
      etaMinutes: fix.etaMinutes,
      arrived: fix.arrived,
      startedAt: Timestamp.fromMillis(trip.startedAtMs),
      updatedAt: serverTimestamp(),
    },
    updatedAt: serverTimestamp(),
  }, { merge: true }).catch(() => {});
  // Arrived: keep "arrived" showing for the others, stop tracking.
  if (fix.arrived) await stopTracking();
}

// Defined at module load (imported from app/_layout) so the OS can deliver
// locations while the screen is off. Not available on web / Expo Go.
if (Platform.OS !== 'web') {
  try {
    TaskManager.defineTask(ON_MY_WAY_TASK, async ({ data, error }) => {
      if (error) return;
      const locations = (data as { locations?: Location.LocationObject[] } | undefined)?.locations;
      const last = locations?.[locations.length - 1];
      if (last) await onFix(last.coords);
    });
  } catch {
    // Task manager unavailable — the foreground watch covers it.
  }
}

/** Start sharing. Returns how it's running ('none' = no location permission). */
export async function startTrip(t: Omit<ActiveTrip, 'startedAtMs'>): Promise<'background' | 'foreground' | 'none'> {
  const { status } = await Location.requestForegroundPermissionsAsync().catch(() => ({ status: 'denied' }));
  if (status !== 'granted') return 'none';
  await stopTracking();
  active = { ...t, startedAtMs: Date.now() };
  lastWrite = null;
  await AsyncStorage.setItem(ACTIVE_KEY, JSON.stringify(active)).catch(() => {});
  // A first position straight away so people see you at once.
  Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })
    .then((p) => onFix(p.coords))
    .catch(() => {});
  if (Platform.OS === 'android') {
    try {
      await Location.startLocationUpdatesAsync(ON_MY_WAY_TASK, {
        accuracy: Location.Accuracy.High,
        timeInterval: 10_000,
        distanceInterval: 25,
        pausesUpdatesAutomatically: false,
        foregroundService: {
          notificationTitle: `On the way to ${t.planTitle}`,
          notificationBody: 'Sharing your ETA with the people in this plan. Open Quorum to stop.',
          notificationColor: '#111111',
          killServiceOnDestroy: false,
        },
      });
      return 'background';
    } catch {
      // fall through to a foreground watch
    }
  }
  foregroundWatch = await Location.watchPositionAsync(
    { accuracy: Location.Accuracy.High, timeInterval: 10_000, distanceInterval: 25 },
    (p) => { onFix(p.coords).catch(() => {}); },
  );
  return 'foreground';
}

async function stopTracking() {
  foregroundWatch?.remove();
  foregroundWatch = null;
  if (Platform.OS !== 'web') {
    try {
      if (await Location.hasStartedLocationUpdatesAsync(ON_MY_WAY_TASK)) {
        await Location.stopLocationUpdatesAsync(ON_MY_WAY_TASK);
      }
    } catch {
      // not running
    }
  }
}

/** Stop sharing and take your position off the plan. */
export async function stopTrip() {
  const trip = await activeTrip();
  await stopTracking();
  active = null;
  lastWrite = null;
  await AsyncStorage.removeItem(ACTIVE_KEY).catch(() => {});
  if (trip) {
    await setDoc(memberRef(trip), { onMyWay: null, updatedAt: serverTimestamp() }, { merge: true }).catch(() => {});
  }
}
