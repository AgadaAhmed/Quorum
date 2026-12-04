import { httpsCallable } from 'firebase/functions';
import { functions } from './firebase';
import type { VenueDetails } from './venueCore';

// One place's details (hours, booking, website…) for a plan's venue checks.
// The server caches them a week; this remembers them for the session.
const cache = new Map<string, Promise<VenueDetails | null>>();

export function getVenueInfo(placeId: string | null | undefined): Promise<VenueDetails | null> {
  if (!placeId) return Promise.resolve(null);
  const hit = cache.get(placeId);
  if (hit) return hit;
  const pending = httpsCallable(functions, 'venueInfo')({ placeId })
    .then((r) => (r.data as VenueDetails) || null)
    .catch(() => {
      cache.delete(placeId);
      return null;
    });
  cache.set(placeId, pending);
  return pending;
}
