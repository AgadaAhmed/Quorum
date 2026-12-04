// Social interests on your profile: the ones you pick (users/{uid}.interests),
// or, until you do, a guess from the kinds of plans you make.

export const MAX_INTERESTS = 8;

export const INTEREST_OPTIONS = [
  'Music', 'Live music', 'Food', 'Braai', 'Coffee', 'Wine', 'Nightlife', 'Dancing',
  'Karaoke', 'Movies', 'Comedy', 'Gaming', 'Board games', 'Sports', 'Fitness', 'Hiking',
  'Outdoors', 'Travel', 'Markets', 'Art', 'Books', 'Photography', 'Fashion', 'Tech',
] as const;

/** A tidy interest: one line, 24 characters, capitalised. */
export function cleanInterest(raw: string): string {
  const t = raw.replace(/\s+/g, ' ').trim().slice(0, 24);
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}

/** Saved interests, cleaned (no duplicates, at most 8), or null when none were picked. */
export function savedInterests(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of raw) {
    if (typeof x !== 'string') continue;
    const c = cleanInterest(x);
    if (c && !seen.has(c.toLowerCase())) {
      seen.add(c.toLowerCase());
      out.push(c);
    }
  }
  return out.length ? out.slice(0, MAX_INTERESTS) : null;
}

/** Tap to add or remove (case-insensitive); never more than 8. */
export function toggleInterest(list: string[], interest: string): string[] {
  const c = cleanInterest(interest);
  if (!c) return list;
  const has = list.some((x) => x.toLowerCase() === c.toLowerCase());
  if (has) return list.filter((x) => x.toLowerCase() !== c.toLowerCase());
  return list.length >= MAX_INTERESTS ? list : [...list, c];
}
