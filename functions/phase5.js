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

module.exports = { MIN, HOUR, hhmm, inQuietHours, isMuted, isLive, voicePreview };
