'use strict';
// Phase 4 decisions, pure and node:test-covered: people you may know, pick a
// place together, weather, lifts, memories, birthdays, Wrapped. Firestore,
// pushes and HTTP stay in index.js.

const DAY = 24 * 3600 * 1000;

// ── People you may know ─────────────────────────────────────────────────────

/**
 * Rank friend suggestions for `me`.
 *  plans: participants arrays of plans I was in (recent ones).
 *  friendsOfFriends: { [friendUid]: string[] } — my friends' friend lists.
 *  profiles: { [uid]: { blockedUsers, friendRequests } } for candidates; leave
 *            it out for a first pass that only picks who to look up.
 * People I share plans with score 3 a plan, mutual friends 1 each; at least one
 * shared plan or two mutual friends to show up at all.
 */
function rankSuggestions({ me, myFriends = [], myBlocked = [], myRequests = [], dismissed = [], plans = [], friendsOfFriends = {}, profiles = null }, max = 10) {
  const friends = new Set(myFriends);
  const skip = new Set([me, ...myFriends, ...myBlocked, ...dismissed, ...myRequests.map((r) => r && r.fromId).filter(Boolean)]);
  const shared = new Map();
  for (const people of plans) {
    for (const u of new Set(people || [])) if (!skip.has(u)) shared.set(u, (shared.get(u) || 0) + 1);
  }
  const mutual = new Map();
  for (const [f, theirs] of Object.entries(friendsOfFriends)) {
    if (!friends.has(f)) continue;
    for (const u of new Set(theirs || [])) if (!skip.has(u)) mutual.set(u, (mutual.get(u) || 0) + 1);
  }
  const out = [];
  for (const uid of new Set([...shared.keys(), ...mutual.keys()])) {
    const s = shared.get(uid) || 0;
    const m = mutual.get(uid) || 0;
    if (s < 1 && m < 2) continue;
    if (profiles) {
      const p = profiles[uid];
      if (!p) continue; // gone, or unreadable
      if ((p.blockedUsers || []).includes(me)) continue;
      if ((p.friendRequests || []).some((r) => r && r.fromId === me)) continue; // already asked
    }
    const reason = s
      ? `${s} ${s === 1 ? 'plan' : 'plans'} together${m ? ` · ${m} mutual` : ''}`
      : `${m} mutual friends`;
    out.push({ uid, sharedPlans: s, mutual: m, score: s * 3 + m, reason });
  }
  out.sort((a, b) => b.score - a.score || b.sharedPlans - a.sharedPlans || a.uid.localeCompare(b.uid));
  return out.slice(0, max);
}

// ── Weather (MET Norway Locationforecast) ───────────────────────────────────
const HOUR = 3600 * 1000;
const WEATHER_HORIZON_MS = 9 * DAY;
const WET = /(rain|sleet|snow|thunder)/;

/** Keep only what we read from MET's timeseries (small enough to cache). */
function trimForecast(timeseries) {
  return (timeseries || []).map((t) => {
    const d = t.data || {};
    const one = d.next_1_hours || null;
    const six = d.next_6_hours || null;
    return {
      t: t.time,
      temp: d.instant && d.instant.details ? d.instant.details.air_temperature : null,
      s1: one && one.summary ? one.summary.symbol_code : null,
      r1: one && one.details && Number.isFinite(one.details.precipitation_amount) ? one.details.precipitation_amount : null,
      s6: six && six.summary ? six.summary.symbol_code : null,
      r6: six && six.details && Number.isFinite(six.details.precipitation_amount) ? six.details.precipitation_amount : null,
    };
  });
}

const isWet = (symbol, rainMm) => WET.test(symbol || '') || (Number(rainMm) || 0) >= 0.5;

function weatherEmoji(symbol) {
  const s = symbol || '';
  if (s.includes('thunder')) return '⛈️';
  if (s.includes('snow') || s.includes('sleet')) return '🌨️';
  if (s.includes('rain')) return '🌧️';
  if (s.includes('fog')) return '🌫️';
  if (s.startsWith('cloudy')) return '☁️';
  if (s.startsWith('partlycloudy') || s.startsWith('fair')) return s.endsWith('_night') ? '🌙' : '⛅';
  if (s.startsWith('clearsky')) return s.endsWith('_night') ? '🌙' : '☀️';
  return '🌡️';
}

/** The forecast nearest the plan's start (within 3 h of a forecast point), or null. */
function pickForecast(rows, startMs) {
  let best = null;
  for (const r of rows || []) {
    const ms = Date.parse(r.t);
    if (!Number.isFinite(ms)) continue;
    const d = Math.abs(ms - startMs);
    if (!best || d < best.d) best = { d, r, ms };
  }
  if (!best || best.d > 3 * HOUR) return null;
  const { r } = best;
  const symbol = r.s1 || r.s6 || '';
  const rainMm = r.r1 != null ? r.r1 : r.r6 != null ? r.r6 / 6 : 0;
  const tempC = Number.isFinite(r.temp) ? Math.round(r.temp) : null;
  const wet = isWet(symbol, rainMm);
  const emoji = weatherEmoji(symbol);
  const what = symbol.includes('thunder') ? 'storms' : symbol.includes('snow') || symbol.includes('sleet') ? 'snow' : 'rain';
  const temp = tempC != null ? ` ${tempC}°` : '';
  return {
    atMs: best.ms, symbol, tempC, rainMm: Math.round(rainMm * 10) / 10, wet, emoji,
    line: wet ? `${emoji}${temp} · ${what} likely around the start` : `${emoji}${temp} at the start`,
  };
}

/** Plan coordinates (picked place, else the plan's own lat/lng), or null. */
function planCoords(plan) {
  const p = (plan && plan.place) || {};
  if (Number.isFinite(p.lat) && Number.isFinite(p.lng)) return { lat: p.lat, lng: p.lng };
  if (plan && Number.isFinite(plan.lat) && Number.isFinite(plan.lng)) return { lat: plan.lat, lng: plan.lng };
  return null;
}

/** Within reach of a forecast: from 3 h before now to 9 days ahead. */
const forecastable = (startMs, now = Date.now()) => startMs != null && startMs >= now - 3 * HOUR && startMs <= now + WEATHER_HORIZON_MS;

function weatherHeadsUpMessage(plan, w, time) {
  const title = plan.title || 'your plan';
  const what = w.symbol.includes('thunder') ? 'Storms' : w.symbol.includes('snow') || w.symbol.includes('sleet') ? 'Snow' : 'Rain';
  const where = plan.place && plan.place.name ? ` near ${plan.place.name}` : '';
  return { title: `${what} likely for ${title}`, body: `Around ${time}${where}. Bring a jacket, or move it?` };
}

// ── Pick a place together (group swipe) ─────────────────────────────────────
const PICK_MAX = 10;
const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

/** The host's shortlist, cleaned: 2–10 distinct places with coordinates, or null. */
function validPickOptions(raw) {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > PICK_MAX) return null;
  const out = [];
  const seen = new Set();
  for (const o of raw) {
    if (!o || typeof o !== 'object') return null;
    const placeId = str(o.placeId, 200);
    const name = str(o.name, 150);
    if (!placeId || !name || seen.has(placeId) || !Number.isFinite(o.lat) || !Number.isFinite(o.lng)) return null;
    seen.add(placeId);
    out.push({
      placeId, name, address: str(o.address, 200), lat: o.lat, lng: o.lng,
      rating: Number.isFinite(o.rating) ? o.rating : null,
      userRatingCount: Number.isInteger(o.userRatingCount) ? o.userRatingCount : null,
      photoRef: str(o.photoRef, 300) || null,
      category: str(o.category, 30),
    });
  }
  return out;
}

/** Yeses a place needs: the plan's quorum, capped at the people in it (you alone: 1). */
function pickNeeded(plan) {
  const people = new Set((plan && plan.participants) || []).size;
  if (people <= 1) return 1;
  return Math.max(2, Math.min(Number(plan.requiredVotes) || 2, people));
}

/** Yes counts per place and how many people in the plan have swiped at all. */
function pickTally(options, members, participants) {
  const inPlan = new Set(participants || []);
  const counts = Object.fromEntries((options || []).map((o) => [o.placeId, 0]));
  let swiped = 0;
  for (const m of members || []) {
    if (!inPlan.has(m.uid) || !m.swipes || typeof m.swipes !== 'object') continue;
    let any = false;
    for (const o of options || []) {
      if (m.swipes[o.placeId] === true) counts[o.placeId] += 1;
      if (Object.prototype.hasOwnProperty.call(m.swipes, o.placeId)) any = true;
    }
    if (any) swiped += 1;
  }
  return { counts, swiped };
}

/** The place that reached the yeses needed (most yeses, then the host's order), or null. */
function placeMatch(options, members, participants, needed) {
  const { counts } = pickTally(options, members, participants);
  let best = null;
  (options || []).forEach((o) => {
    const c = counts[o.placeId];
    if (c >= needed && (!best || c > best.yes)) best = { placeId: o.placeId, yes: c };
  });
  return best;
}

const pickStartMessage = (plan, n, hostName) => ({
  title: `Where should we go? ${plan.title || 'Your plan'}`,
  body: `${hostName} picked ${n} spots. Swipe yes or no.`,
});
const pickMatchMessage = (plan, option, yes) => ({
  title: `It's a match: ${option.name}`,
  body: `${yes} said yes. ${plan.title || 'The plan'} is at ${option.name}.`,
});

// ── Lift club ───────────────────────────────────────────────────────────────
// Drivers offer seats on their own member record (ride {seats, from}); seats are
// claimed through the server (rideWith = driver, rideWithAt = when), first come
// first served. Cutting seats bumps the latest claims.
const MAX_SEATS = 7;

/** A driver's offer as stored, or null. */
function rideOffer(member) {
  const r = member && member.ride;
  if (!r || typeof r !== 'object' || !Number.isInteger(r.seats) || r.seats < 1) return null;
  return { seats: Math.min(MAX_SEATS, r.seats), from: typeof r.from === 'string' ? r.from.slice(0, 60) : '' };
}

/** People riding with a driver, earliest claim first. */
function passengersOf(members, driverUid) {
  return (members || [])
    .filter((m) => m.rideWith === driverUid && m.uid !== driverUid)
    .sort((a, b) => (toMsLoose(a.rideWithAt) ?? 0) - (toMsLoose(b.rideWithAt) ?? 0));
}
function toMsLoose(v) {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v.seconds === 'number') return v.seconds * 1000;
  return null;
}

const seatsLeft = (members, driverUid) => {
  const offer = rideOffer((members || []).find((m) => m.uid === driverUid));
  return offer ? Math.max(0, offer.seats - passengersOf(members, driverUid).length) : 0;
};

/** Passengers who no longer fit (the latest claims), given the driver's seats now. */
const bumpedPassengers = (members, driverUid) => {
  const offer = rideOffer((members || []).find((m) => m.uid === driverUid));
  return passengersOf(members, driverUid).slice(offer ? offer.seats : 0).map((m) => m.uid);
};

const seatTakenMessage = (plan, name, left) => ({
  title: plan.title || 'Your plan',
  body: `${name} took a seat in your car${left ? ` (${left} left)` : ' (you’re full)'}`,
});
const seatGoneMessage = (plan, driverName, stopped) => ({
  title: plan.title || 'Your plan',
  body: stopped ? `${driverName} isn’t driving anymore. Find another lift?` : `${driverName} has fewer seats now, so you’re off their lift. Find another?`,
});

// ── "On this day" memories ──────────────────────────────────────────────────
const co = require('./coordination');
const ap = require('./afterplan');
const MEMORY_YEARS = 5;

/** Today's date in a zone, and the same day 1–5 years back as [start, end) instants. */
function memoryWindows(now, tz = co.DEFAULT_TZ, maxYears = MEMORY_YEARS) {
  const today = co.zonedParts(now, tz);
  const out = [];
  for (let years = 1; years <= maxYears; years++) {
    const y = today.y - years;
    // 29 Feb in a year without one: skip (it'll come round on a leap year).
    if (today.m === 2 && today.d === 29 && new Date(Date.UTC(y, 1, 29)).getUTCMonth() !== 1) continue;
    out.push({ years, y, m: today.m, d: today.d, start: co.zonedTimeToMs(y, today.m, today.d, 0, 0, tz), end: co.zonedTimeToMs(y, today.m, today.d, 24, 0, tz) });
  }
  return out;
}

/** True when a plan that happened started on this window's date (in the plan's own zone). */
function isMemory(plan, w) {
  if (!plan || plan.happened !== 'yes') return false;
  const start = co.toMs(plan.startAt) ?? co.toMs(plan.dateTimestamp);
  if (start == null) return false;
  const p = co.zonedParts(start, plan.timeZone);
  return p.y === w.y && p.m === w.m && p.d === w.d;
}

const memoryMessage = (plan, years) => ({
  title: `${years === 1 ? 'A year' : `${years} years`} ago today 📸`,
  body: `${plan.title || 'Your plan'}${plan.place && plan.place.name ? ` at ${plan.place.name}` : ''}. See the photos, and plan the next one?`,
});

// ── Birthdays ───────────────────────────────────────────────────────────────
const BIRTHDAY_LEAD_DAYS = 14;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The local date `lead` days from now; on 28 Feb of a non-leap year, 29 Feb birthdays come too. */
function birthdayTarget(now, tz = co.DEFAULT_TZ, lead = BIRTHDAY_LEAD_DAYS) {
  const today = co.zonedParts(now, tz);
  const target = new Date(Date.UTC(today.y, today.m - 1, today.d + lead));
  const y = target.getUTCFullYear();
  const m = target.getUTCMonth() + 1;
  const d = target.getUTCDate();
  const leap = new Date(Date.UTC(y, 1, 29)).getUTCMonth() === 1;
  return { y, m, d, alsoFeb29: m === 2 && d === 28 && !leap };
}

const birthdayLabel = (m, d) => `${d} ${MONTHS[m - 1]}`;
function birthdayMessage(name, m, d) {
  const first = String(name || 'A friend').trim().split(/\s+/)[0];
  return { title: `${first}’s birthday is on ${birthdayLabel(m, d)} 🎂`, body: 'Plan something? They won’t see it.' };
}

// ── Quorum Wrapped ("your year in plans") ──────────────────────────────────
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const top = (counts) => {
  let best = null;
  for (const [k, n] of counts) if (!best || n > best.n || (n === best.n && k < best.key)) best = { key: k, n };
  return best;
};
const tally = (items) => {
  const m = new Map();
  for (const x of items) if (x) m.set(x, (m.get(x) || 0) + 1);
  return m;
};

/** Longest run of consecutive (Monday) weeks in a list of week numbers. */
function longestRun(weeks) {
  const ws = [...new Set(weeks)].sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  for (let i = 0; i < ws.length; i++) {
    run = i > 0 && ws[i] === ws[i - 1] + 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}

/**
 * The year in plans for one person. `entries`: plans they went to that
 * happened that year — { plan, startMs, went: [uids who went], photos }.
 * Numbers only about them; other people appear as uids in `topPeople` (the
 * app shows names privately; the public share card never does).
 */
function wrapUp(entries, uid, tz = co.DEFAULT_TZ) {
  const list = (entries || []).slice().sort((a, b) => a.startMs - b.startMs);
  const where = (p) => (p.place && p.place.name) || String(p.location || '').split(',')[0].trim();
  const people = tally(list.flatMap((e) => (e.went || []).filter((u) => u !== uid)));
  const months = tally(list.map((e) => co.zonedParts(e.startMs, tz).m));
  const squads = tally(list.map((e) => e.plan.squadId));
  const cats = tally(list.map((e) => (e.plan.categories && e.plan.categories[0]) || e.plan.category));
  const busiest = top(months);
  const squad = top(squads);
  const cat = top(cats);
  return {
    happened: list.length,
    places: new Set(list.map((e) => where(e.plan).toLowerCase()).filter(Boolean)).size,
    photos: list.reduce((n, e) => n + (e.photos || 0), 0),
    people: people.size,
    topPeople: [...people.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).map(([u, n]) => ({ uid: u, plans: n })),
    topSquad: squad ? { id: squad.key, plans: squad.n } : null,
    topCategory: cat ? cat.key : null,
    busiestMonth: busiest ? { month: busiest.key, name: MONTH_NAMES[busiest.key - 1], plans: busiest.n } : null,
    longestWeekStreak: longestRun(list.map((e) => ap.weekIndex(e.startMs, tz))),
    first: list.length ? { title: list[0].plan.title || 'A plan', ms: list[0].startMs } : null,
    last: list.length ? { title: list[list.length - 1].plan.title || 'A plan', ms: list[list.length - 1].startMs } : null,
  };
}

/** The public share line: their own numbers only. */
function wrappedShareText(name, year, w) {
  const bits = [`${w.happened} ${w.happened === 1 ? 'plan' : 'plans'} that happened`];
  if (w.longestWeekStreak >= 2) bits.push(`🔥 ${w.longestWeekStreak}-week streak`);
  if (w.places) bits.push(`${w.places} ${w.places === 1 ? 'place' : 'places'}`);
  if (w.topCategory) bits.push(`favourite: ${w.topCategory}`);
  const first = String(name || '').trim().split(/\s+/)[0];
  return { title: `${first ? `${first}’s` : 'My'} ${year} in plans`, description: `${bits.join(' · ')}. Make plans that actually happen on Quorum.` };
}

module.exports = {
  DAY, HOUR, rankSuggestions,
  MONTH_NAMES, longestRun, wrapUp, wrappedShareText,
  BIRTHDAY_LEAD_DAYS, birthdayTarget, birthdayLabel, birthdayMessage,
  MEMORY_YEARS, memoryWindows, isMemory, memoryMessage,
  MAX_SEATS, rideOffer, passengersOf, seatsLeft, bumpedPassengers, seatTakenMessage, seatGoneMessage,
  PICK_MAX, validPickOptions, pickNeeded, pickTally, placeMatch, pickStartMessage, pickMatchMessage,
  WEATHER_HORIZON_MS, trimForecast, isWet, weatherEmoji, pickForecast, planCoords, forecastable, weatherHeadsUpMessage,
};
