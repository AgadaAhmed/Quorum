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

/**
 * Build the URL that opens the phone's maps app on a target.
 * Android: a Google Maps place link when we know the Google placeId (opens the
 * exact venue in Google Maps), else a geo: query. iOS: Apple Maps.
 */
export function mapsUrl(t: MapsTarget): string | null {
  const text = (t.name || t.address || '').trim();
  const coords = hasCoords(t) ? `${t.lat},${t.lng}` : null;
  if (!text && !coords) return null;

  if (Platform.OS === 'ios') {
    if (text) return `http://maps.apple.com/?q=${enc(text)}${coords ? `&ll=${coords}` : ''}`;
    return `http://maps.apple.com/?ll=${coords}&q=${coords}`;
  }
  if (t.placeId && text) {
    return `https://www.google.com/maps/search/?api=1&query=${enc(text)}&query_place_id=${enc(t.placeId)}`;
  }
  if (text) return `geo:0,0?q=${enc(text)}`;
  return `geo:${coords}?q=${coords}`;
}

/** Open a target in the maps app. Resolves false if there was nothing to open or it failed. */
export async function openInMaps(t: MapsTarget): Promise<boolean> {
  const url = mapsUrl(t);
  if (!url) return false;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
