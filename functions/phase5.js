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

// ── Moment drop ─────────────────────────────────────────────────────────────
// Once during a plan, at a random moment, everyone going gets "2 minutes to
// snap it"; the photos land together at the top of the album.
const DROP_EARLIEST = 20 * MIN; // after the start
const DROP_LATEST = 150 * MIN;
const DROP_WINDOW = 2 * MIN; // on time
const DROP_LATE_FOR = 30 * MIN; // late photos still count this long after

const startOf = (plan) => co.toMs(plan && plan.startAt) ?? co.toMs(plan && plan.dateTimestamp);

/** People who said yes and are still in the plan (a drop needs at least two). */
function dropRecipients(plan) {
  const inPlan = new Set((plan && plan.participants) || []);
  const going = ((plan && plan.votes) || []).filter((u) => inPlan.has(u));
  return going.length >= 2 ? going : [];
}

/** A confirmed plan that's under way, hasn't had its drop, and the host didn't turn it off. */
function dropEligible(plan, nowMs) {
  if (!plan || plan.status !== 'confirmed' || plan.noDrop === true || plan.dropSentAt) return false;
  const start = startOf(plan);
  if (start == null || nowMs < start || nowMs > start + DROP_LATEST) return false;
  return dropRecipients(plan).length >= 2;
}

/** A random moment 20–150 min after the start, never in the past; null once that's gone. r in [0, 1). */
function pickDropAt(startMs, nowMs, r) {
  const from = Math.max(startMs + DROP_EARLIEST, nowMs);
  const to = startMs + DROP_LATEST;
  if (from >= to) return null;
  return Math.round(from + (to - from) * Math.min(Math.max(Number(r) || 0, 0), 0.999));
}

const dropMessage = (plan) => ({
  title: 'Moment drop!',
  body: `2 minutes to snap ${String((plan && plan.title) || 'the moment').slice(0, 60)}. Everyone's doing it now.`,
});

/** A photo in the drop: 'onTime' (2 min), 'late' (30 min), or null. */
function dropTiming(createdAtMs, dropSentAtMs) {
  if (createdAtMs == null || dropSentAtMs == null) return null;
  const d = createdAtMs - dropSentAtMs;
  if (d < -MIN) return null;
  if (d <= DROP_WINDOW) return 'onTime';
  return d <= DROP_LATE_FOR ? 'late' : null;
}

// ── Tickets ─────────────────────────────────────────────────────────────────
// About an hour before a confirmed plan, everyone with a ticket on it hears so.
const TICKET_LEAD = 75 * MIN; // the scheduler runs every 15 min: lands 60-75 min before

function ticketReminderDue(plan, nowMs) {
  if (!plan || plan.status !== 'confirmed' || plan.ticketsRemindedAt) return false;
  const start = startOf(plan);
  return start != null && start > nowMs && start - nowMs <= TICKET_LEAD;
}

function ticketMessage(plan, count) {
  const title = String((plan && plan.title) || 'your plan').slice(0, 60);
  const time = co.formatTime(startOf(plan), plan && plan.timeZone);
  return {
    title: count > 1 ? `Your tickets for ${title}` : `Your ticket for ${title}`,
    body: `Starts at ${time}. Tap to open ${count > 1 ? 'them' : 'it'}.`,
  };
}

// ── Multi-stop nights ───────────────────────────────────────────────────────

/** The stop the host just moved everyone to (index), or null (no move, first set, or nonsense). */
function stopMoved(before, after) {
  const stops = Array.isArray(after && after.stops) ? after.stops : [];
  const now = after && after.currentStop;
  if (!Number.isInteger(now) || now <= 0 || now >= stops.length) return null;
  return now !== (before && before.currentStop) ? now : null;
}

function stopMovedMessage(plan, index) {
  const stops = plan.stops || [];
  const stop = stops[index] || {};
  const name = String(stop.name || 'the next stop').slice(0, 60);
  const at = typeof stop.at === 'string' && Number.isFinite(Date.parse(stop.at))
    ? ` · ${co.formatTime(Date.parse(stop.at), plan.timeZone)}` : '';
  return {
    title: `Moving on: ${name}`,
    body: `Stop ${index + 1} of ${stops.length}${at}. ${String(plan.title || 'The plan').slice(0, 50)}`,
  };
}

// ── Running balances ────────────────────────────────────────────────────────
const cents = (n) => Math.round(n * 100) / 100;

/**
 * Money between you and each person across your plans with chip in.
 * entries: [{ planId, title, host, payTo, share, unpaid: [uid] }] (afterplan's
 * chipInShare / chipInUnpaid). Net > 0: they owe you. Square pairs drop out;
 * the biggest amounts come first.
 */
function balances(entries, me) {
  const by = new Map();
  const add = (uid, row) => {
    if (!by.has(uid)) by.set(uid, { uid, net: 0, plans: [] });
    const b = by.get(uid);
    b.net = cents(b.net + (row.theyOweMe ? row.amount : -row.amount));
    b.plans.push(row);
  };
  for (const e of entries || []) {
    if (!(e.share > 0) || !e.host) continue;
    const row = { planId: e.planId, title: e.title, amount: e.share, payTo: e.payTo || '' };
    if (e.host === me) for (const u of e.unpaid || []) { if (u !== me) add(u, { ...row, theyOweMe: true }); }
    else if ((e.unpaid || []).includes(me)) add(e.host, { ...row, theyOweMe: false });
  }
  return [...by.values()].filter((b) => b.net !== 0).sort((a, b) => Math.abs(b.net) - Math.abs(a.net));
}

module.exports = {
  MIN, HOUR, hhmm, inQuietHours, isMuted, isLive, voicePreview, listText, bringReminderBodies,
  playlistService, oembedUrl, playlistMeta,
  DROP_EARLIEST, DROP_LATEST, DROP_WINDOW, DROP_LATE_FOR, dropRecipients, dropEligible, pickDropAt, dropMessage, dropTiming,
  TICKET_LEAD, ticketReminderDue, ticketMessage,
  stopMoved, stopMovedMessage,
  balances,
};
