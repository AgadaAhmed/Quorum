import type { Place } from './places';

/** A venue shared into a chat (type:'place' message). A Firestore-safe subset of
 *  Place — no `undefined` fields (Firestore rejects them; we use null instead). */
export type SharedPlace = {
  placeId: string;
  name: string;
  address?: string;
  lat: number;
  lng: number;
  photoRef?: string | null;
  category?: string;
  rating?: number | null;
  userRatingCount?: number | null;
};

/** A raw GPS point shared into a chat (type:'location' message). */
export type SharedLocation = { lat: number; lng: number; label?: string };

/** Build a Firestore-safe SharedPlace from a full Place (drops `undefined`). */
export function sharedFromPlace(p: Place): SharedPlace {
  return {
    placeId: p.placeId,
    name: p.name,
    address: p.address || '',
    lat: p.lat,
    lng: p.lng,
    photoRef: p.photoRef ?? null,
    category: p.category || '',
    rating: typeof p.rating === 'number' ? p.rating : null,
    userRatingCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : null,
  };
}

/** The `placeJson` param create-plan expects, built from a shared place so a
 *  chat place card can seed a new quorum at that venue. */
export function placeSeedParam(place: SharedPlace): string {
  return JSON.stringify({
    placeId: place.placeId,
    name: place.name,
    address: place.address || '',
    lat: place.lat,
    lng: place.lng,
    photoRef: place.photoRef ?? '',
    category: place.category || '',
    source: 'google',
    featured: false,
  });
}
