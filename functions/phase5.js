'use strict';
// Phase 5 decisions (pure, unit-tested): quiet hours, muted chats, live plan pushes,
// voice-note previews. See docs/superpowers/specs/2026-10-16-phase5-design.md.
const co = require('./coordination');

const MIN = 60 * 1000;
const HOUR = 60 * MIN;

/** 'HH:MM' → minutes after midnight, or null. */
function hhmm(s) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(s || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** True when `nowMs` is inside someone's quiet hours, in their own zone (overnight windows wrap). */
function inQuietHours(q, nowMs) {
  if (!q || q.on !== true) return false;
  const from = hhmm(q.from);
  const to = hhmm(q.to);
  if (from == null || to == null || from === to) return false;
  const p = co.zonedParts(nowMs, q.tz);
  const now = p.h * 60 + p.min;
  return from < to ? now >= from && now < to : now >= from || now < to;
}

/** True when a chat is muted for someone right now (`0` = always). */
function isMuted(mutedChats, key, nowMs) {
  if (!key || !mutedChats || typeof mutedChats !== 'object') return false;
  const until = mutedChats[key];
  if (until === 0) return true;
  return typeof until === 'number' && until > nowMs;
}

/** A plan push that gets through quiet hours: the plan starts within 12 h, or started up to 6 h ago. */
function isLive(plan, nowMs) {
  const start = co.toMs(plan && plan.startAt) ?? co.toMs(plan && plan.dateTimestamp);
  return start != null && start - nowMs <= 12 * HOUR && nowMs - start <= 6 * HOUR;
}

/** "Voice note (0:12)". */
function voicePreview(durationMs) {
  const s = Math.max(0, Math.round((Number(durationMs) || 0) / 1000));
  return `Voice note (${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')})`;
}

// ── Bring list ─────────────────────────────────────────────────────────────

/** "ice, charcoal and meat" (at most `max` named, then "+2 more"). */
function listText(items, max = 4) {
  const shown = items.slice(0, max);
  const more = items.length - shown.length;
  if (more > 0) return `${shown.join(', ')} +${more} more`;
  return shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}` : shown.join('');
}

/**
 * The day-before reminder, per person: what they're bringing, and for the host
 * what nobody is. Grouped so people with the same words share one push.
 * items: [{ text, bringer }]. Returns [{ body, uids }].
 */
function bringReminderBodies(baseBody, items, recipients, hostUid) {
  const list = (items || []).filter((i) => i && typeof i.text === 'string' && i.text.trim());
  const groups = new Map();
  for (const uid of recipients || []) {
    const mine = list.filter((i) => i.bringer === uid).map((i) => i.text.trim());
    const open = uid === hostUid ? list.filter((i) => !i.bringer).map((i) => i.text.trim()) : [];
    let body = baseBody;
    if (mine.length) body += ` You're bringing ${listText(mine)}.`;
    if (open.length) body += ` Nobody's bringing ${listText(open)} yet.`;
    if (!groups.has(body)) groups.set(body, []);
    groups.get(body).push(uid);
  }
  return [...groups].map(([body, uids]) => ({ body, uids }));
}

// ── Playlists ───────────────────────────────────────────────────────────────
// Spotify, YouTube / YouTube Music, Apple Music and Deezer links only (the
// Firestore rules allow the same hosts).
const PLAYLIST_HOSTS = [
  ['spotify', /^(open\.spotify\.com|spotify\.link)$/],
  ['youtube', /^(www\.|m\.|music\.)?youtube\.com$|^youtu\.be$/],
  ['apple', /^music\.apple\.com$/],
  ['deezer', /^(www\.|link\.)?deezer\.com$|^deezer\.page\.link$/],
];

/** Which service a playlist link is from, or null when it isn't one we allow. */
function playlistService(url) {
  let u;
  try {
    u = new URL(String(url || ''));
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || String(url).length > 300) return null;
  const hit = PLAYLIST_HOSTS.find(([, re]) => re.test(u.hostname.toLowerCase()));
  return hit ? hit[0] : null;
}

/** The oEmbed endpoint that names the playlist and gives its cover (Spotify, YouTube, Deezer). */
function oembedUrl(url, service) {
  const q = encodeURIComponent(url);
  if (service === 'spotify') return `https://open.spotify.com/oembed?url=${q}`;
  if (service === 'youtube') return `https://www.youtube.com/oembed?format=json&url=${q}`;
  if (service === 'deezer') return `https://api.deezer.com/oembed?format=json&url=${q}`;
  return null;
}

/** A title and an https cover from an oEmbed answer (anything else dropped). */
function playlistMeta(o) {
  const title = o && typeof o.title === 'string' ? o.title.replace(/\s+/g, ' ').trim().slice(0, 120) : null;
  const image = o && typeof o.thumbnail_url === 'string' && /^https:\/\//.test(o.thumbnail_url) && o.thumbnail_url.length <= 500
    ? o.thumbnail_url : null;
  return { title: title || null, image };
}

module.exports = {
  MIN, HOUR, hhmm, inQuietHours, isMuted, isLive, voicePreview, listText, bringReminderBodies,
  playlistService, oembedUrl, playlistMeta,
};
