import { Linking, Platform } from 'react-native';

/** Anything we can point a maps app at: a venue, a typed address, or a GPS point. */
export type MapsTarget = {
  name?: string;
  address?: string;
  placeId?: string;
  lat?: number;
  lng?: number;
};

const enc = encodeURIComponent;
const hasCoords = (t: MapsTarget) => Number.isFinite(t.lat) && Number.isFinite(t.lng);
/** Dropped pins carry made-up ids; only real Google place ids go to Google. */
const googlePlaceId = (t: MapsTarget) => (t.placeId && !/^pin/i.test(t.placeId) ? t.placeId : null);

/**
 * Build the URL that opens the phone's maps app on a target.
 * Android: a Google Maps place link when we know the Google placeId (opens the
 * exact venue), else the exact coordinates (with the name as the pin's label),
 * else a text search. iOS: Apple Maps.
 * A known point always wins over its name: "Kea's location" searched as text
 * lands somewhere else entirely.
 */
export function mapsUrl(t: MapsTarget): string | null {
  const text = (t.name || t.address || '').trim();
  const coords = hasCoords(t) ? `${t.lat},${t.lng}` : null;
  if (!text && !coords) return null;

  if (Platform.OS === 'ios') {
    if (text) return `http://maps.apple.com/?q=${enc(text)}${coords ? `&ll=${coords}` : ''}`;
    return `http://maps.apple.com/?ll=${coords}&q=${coords}`;
  }
  const pid = googlePlaceId(t);
  if (pid && text) {
    return `https://www.google.com/maps/search/?api=1&query=${enc(text)}&query_place_id=${enc(pid)}`;
  }
  if (coords) return `geo:${coords}?q=${coords}${text ? `(${enc(text)})` : ''}`;
  return `geo:0,0?q=${enc(text)}`;
}

/** Directions to a target: to its exact point when known (and the Google place, for venues). */
export function directionsUrl(t: MapsTarget): string | null {
  const text = (t.name || t.address || '').trim();
  const coords = hasCoords(t) ? `${t.lat},${t.lng}` : null;
  if (!text && !coords) return null;
  if (Platform.OS === 'ios') return `http://maps.apple.com/?daddr=${coords ?? enc(text)}`;
  const pid = googlePlaceId(t);
  return `https://www.google.com/maps/dir/?api=1&destination=${coords ?? enc(text)}${pid ? `&destination_place_id=${enc(pid)}` : ''}`;
}

async function open(url: string | null): Promise<boolean> {
  if (!url) return false;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}

/** Open a target in the maps app. Resolves false if there was nothing to open or it failed. */
export const openInMaps = (t: MapsTarget) => open(mapsUrl(t));

/** Start directions to a target in the maps app. */
export const openDirections = (t: MapsTarget) => open(directionsUrl(t));
