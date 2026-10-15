// A plan's playlist (Phase 5): which service a link is from (same hosts as the
// server's playlistService and the Firestore rules), and how to name it.

export type PlaylistService = 'spotify' | 'youtube' | 'apple' | 'deezer';
export type Playlist = { url: string; service: PlaylistService; title?: string | null; image?: string | null; addedBy: string };

const HOSTS: [PlaylistService, RegExp][] = [
  ['spotify', /^(open\.spotify\.com|spotify\.link)$/],
  ['youtube', /^(www\.|m\.|music\.)?youtube\.com$|^youtu\.be$/],
  ['apple', /^music\.apple\.com$/],
  ['deezer', /^(www\.|link\.)?deezer\.com$|^deezer\.page\.link$/],
];

export const SERVICE_LABEL: Record<PlaylistService, string> = {
  spotify: 'Spotify', youtube: 'YouTube', apple: 'Apple Music', deezer: 'Deezer',
};

/** The service a pasted link is from, or null when it isn't one we take. */
export function playlistServiceOf(raw: string): PlaylistService | null {
  const url = raw.trim();
  if (!url || url.length > 300) return null;
  const m = /^https:\/\/([^/?#]+)/i.exec(url);
  if (!m) return null;
  const host = m[1].toLowerCase();
  return HOSTS.find(([, re]) => re.test(host))?.[0] ?? null;
}

/** "Braai bangers" or, without a title, "Spotify playlist". */
export const playlistName = (p: Pick<Playlist, 'title' | 'service'>) => p.title || `${SERVICE_LABEL[p.service] ?? 'Music'} playlist`;
