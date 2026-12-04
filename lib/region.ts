// Ported from quorum-web (src/lib/region.ts) — keep the two in step.
// Short "Suburb · City" tags. Places carry area/city from Google's address
// components; plans only have a free-text location, so those are parsed from a
// formatted address ("12 Keyes Ave, Rosebank, Johannesburg, 2196, South Africa").

const COUNTRY = /^(south africa|za|rsa)$/i;
const POSTCODE = /^\d{4,5}$/;
const STREETISH = /\d|\b(shop|unit|suite|floor|cnr|corner|road|rd|street|st|ave|avenue|drive|dr|lane|ln|blvd)\b/i;

/** Best-effort region from a formatted address, or '' when it can't tell. */
export function regionOf(address?: string | null): string {
  if (!address) return '';
  const parts = address
    .split(',')
    .map((s) => s.trim().replace(/\s+\d{4,5}$/, '')) // "Johannesburg 2196"
    .filter((s) => s && !COUNTRY.test(s) && !POSTCODE.test(s));
  // Provinces add noise when a city is present.
  const noProvince = parts.filter((s) => !/^(gauteng|western cape|kwazulu-natal|eastern cape|free state|limpopo|mpumalanga|north west|northern cape|gp|wc|kzn|ec)$/i.test(s));
  const named = noProvince.filter((s) => !STREETISH.test(s));
  const tail = named.slice(-2);
  // A single part that is the whole address ("Zoo Lake") is a place name, not a region.
  if (parts.length < 2 || !tail.length) return '';
  return [...new Set(tail)].join(' · ');
}

/** Region for anything with optional area/city fields and/or an address. */
export function regionFor(x: { region?: string; area?: string; city?: string; address?: string; location?: string }): string {
  if (x.region) return x.region;
  const fromParts = [x.area, x.city].filter((v, i, a) => v && a.indexOf(v) === i).join(' · ');
  return fromParts || regionOf(x.address ?? x.location);
}

/** First part of a free-text location ("Marble, 19 Jellicoe Ave, …" → "Marble"). */
export function shortPlace(location?: string | null): string {
  return (location ?? '').split(',')[0].trim();
}
