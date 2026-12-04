/**
 * Quorum Cloud Functions — RevenueCat entitlement webhook.
 *
 * This is the ONLY writer of the `subscriptionTier` / `subscriptionExpiresAt`
 * fields on `users/{uid}`. It runs with the Admin SDK, which bypasses Firestore
 * security rules, so clients can be (and are) blocked from writing those fields.
 *
 * Deploy requirements:
 *   1. The Firebase project must be on the Blaze (pay-as-you-go) plan.
 *   2. Set the shared secret RevenueCat will send in its Authorization header:
 *        firebase functions:secrets:set REVENUECAT_WEBHOOK_AUTH
 *   3. Deploy:  firebase deploy --only functions
 *      (runtime is pinned to nodejs22 via firebase.json "runtime")
 *   4. In the RevenueCat dashboard → Integrations → Webhooks, point the webhook
 *      at the deployed URL and set the Authorization header to the same secret.
 *
 * App requirement: the app must identify the user to RevenueCat with their
 * Firebase UID, i.e. call `Purchases.logIn(firebaseUid)` after auth, so that
 * `event.app_user_id` here equals the Firestore document id.
 */

// Deploy marker (bump to force redeploy past the CLI's source-hash cache):
// 2026-09-20 venueStats counters on onPlanCreate / onPlanUpdate.
const { onRequest, onCall, HttpsError } = require('firebase-functions/v2/https');
const { onDocumentCreated, onDocumentUpdated, onDocumentWritten } = require('firebase-functions/v2/firestore');
const { defineSecret } = require('firebase-functions/params');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const logger = require('firebase-functions/logger');
const admin = require('firebase-admin');
const crypto = require('crypto');
const { Expo } = require('expo-server-sdk');
// Find a time, waitlist, nudges, "1 more yes", reminders: the decisions.
const co = require('./coordination');
// Free now, the Thursday prompt, ideas, squads' weekly plans: the decisions.
const hg = require('./hangouts');
// Did it happen, the recap, chip in, streaks: the decisions.
const ap = require('./afterplan');
// Quiet hours, muted chats, bring lists, venue checks, moment drops, balances… (Phase 5).
const p5 = require('./phase5');

const { FieldValue, Timestamp } = require('firebase-admin/firestore');

admin.initializeApp();
const db = admin.firestore();

const expo = new Expo();

// Emulator only: record who each push would reach (after mutes, quiet hours and
// settings), so the end-to-end tests can see pushes that are held back.
const LOG_PUSHES = process.env.FUNCTIONS_EMULATOR === 'true';

// Browsers that turned on notifications on the website (newest last).
const WEB_TOKEN_LIMIT = 5;
const webTokensOf = (p) =>
  (Array.isArray(p.webPushTokens) ? p.webPushTokens.filter((t) => typeof t === 'string' && t) : []).slice(-WEB_TOKEN_LIMIT);

/** Where a tapped browser notification opens on the website. */
function webLinkFor(payload) {
  if (payload.type === 'free_match' || payload.type === 'weekly') return '/app/planner';
  if (payload.type === 'idea_ready') return payload.ideaId ? `/app/ideas#${payload.ideaId}` : '/app/ideas';
  if (payload.type === 'streak' && payload.squadId) return `/app/squads/${payload.squadId}`;
  if (payload.planId) return `/app/event/${payload.planId}`;
  if (payload.type === 'dm' && payload.roomId) return `/app/chat/${payload.roomId}`;
  if (payload.type === 'friend_request' || payload.type === 'friend_accepted') return '/app/friends';
  return '/app';
}

function webPushMessage(token, { title, body, payload, collapseId, urgent }) {
  return {
    token,
    // Data only: the site's service worker (quorum-web public/firebase-messaging-sw.js) shows it.
    data: { ...payload, title: String(title || 'Quorum'), body: String(body || ''), link: webLinkFor(payload), tag: collapseId || '' },
    webpush: { headers: { Urgency: urgent ? 'high' : 'normal', TTL: String(urgent ? 3600 : 86400) } },
  };
}

/**
 * Send a push to a set of user UIDs: their phone (FCM token, else Expo token)
 * and every browser they turned notifications on in (website). Skips anyone
 * who muted notifications, or this `category` of them (users/{uid}
 * .notificationPrefs, absent = on); de-dupes, chunks, never throws into the
 * trigger. Website guests (signed in anonymously) have no profile doc, only
 * their browser tokens in private/info.
 *
 * `urgent` (SOS only): high priority on the loud `sos` Android channel, and it
 * still reaches people who muted Quorum's notifications — they agreed to be
 * someone's SOS contact.
 *
 * Quiet hours (private/info.quietHours) hold back everything except `urgent`
 * and `live` pushes (a plan happening now or tonight). `muteKey` (a chat's
 * room id) skips people who muted that chat. The in-app list still updates.
 */
async function pushToUids(uids, { title, body, data, collapseId, urgent = false, category = null, feedKey = null, live = false, muteKey = null }) {
  const unique = [...new Set(uids)].filter(Boolean);
  if (unique.length === 0) return;
  if (feedKey) await addToFeed(unique, { key: feedKey, title, body, data });
  const snaps = await db.getAll(...unique.map((u) => db.collection('users').doc(u)));
  const privSnaps = await db.getAll(...unique.map((u) => privateRef(u)));
  const messages = [];
  const fcm = []; // { uid, token, web, message } — sent straight to Firebase Cloud Messaging
  const payload = Object.fromEntries(Object.entries(data || {}).map(([k, v]) => [k, String(v)]));
  const now = Date.now();
  for (let i = 0; i < snaps.length; i++) {
    const snap = snaps[i];
    const uid = unique[i];
    const d = (snap.exists && snap.data()) || {};
    if (d.notificationsEnabled === false && !urgent) continue; // absent = enabled
    if (category && !urgent && d.notificationPrefs && d.notificationPrefs[category] === false) continue;
    const p = (privSnaps[i].exists && privSnaps[i].data()) || {};
    if (muteKey && !urgent && p5.isMuted(p.mutedChats, muteKey, now)) continue;
    if (!urgent && !live && p5.inQuietHours(p.quietHours, now)) continue;
    if (LOG_PUSHES) {
      await db.collection('_pushLog').add({ uid, title: String(title || ''), type: payload.type || '', at: FieldValue.serverTimestamp() }).catch(() => {});
    }
    for (const token of webTokensOf(p)) {
      fcm.push({ uid, token, web: true, message: webPushMessage(token, { title, body, payload, collapseId, urgent }) });
    }
    if (!snap.exists) continue;
    // Android device token first: delivered by FCM with the Admin SDK, so it
    // doesn't depend on Expo-side credentials.
    if (p.fcmToken) {
      fcm.push({
        uid,
        token: p.fcmToken,
        web: false,
        message: {
          token: p.fcmToken,
          notification: { title, body },
          data: payload,
          android: {
            priority: 'high',
            ...(urgent ? { ttl: 3600 * 1000 } : {}),
            ...(collapseId ? { collapseKey: collapseId } : {}),
            notification: {
              channelId: urgent ? 'sos' : 'default',
              sound: 'default',
              ...(collapseId ? { tag: collapseId } : {}),
              ...(urgent
                ? { priority: 'max', visibility: 'public', defaultVibrateTimings: false,
                    vibrateTimingsMillis: [0, 1000, 500, 1000, 500, 1000, 500, 1000] }
                : {}),
            },
          },
        },
      });
      continue;
    }
    const token = p.pushToken || d.pushToken;
    if (!token || !Expo.isExpoPushToken(token)) continue;
    messages.push({
      to: token,
      sound: 'default',
      title,
      body,
      data: data || {},
      channelId: urgent ? 'sos' : 'default',
      ...(urgent ? { priority: 'high', ttl: 3600 } : {}),
      ...(collapseId ? { collapseId } : {}),
    });
  }
  if (fcm.length) {
    try {
      const res = await admin.messaging().sendEach(fcm.map((f) => f.message));
      // Forget tokens FCM says are gone (app uninstalled / data cleared /
      // browser notifications turned off).
      await Promise.all(res.responses.map((r, i) => {
        const code = r.error && r.error.code;
        if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') {
          const update = fcm[i].web
            ? { webPushTokens: FieldValue.arrayRemove(fcm[i].token) }
            : { fcmToken: FieldValue.delete() };
          return privateRef(fcm[i].uid).update(update).catch(() => {});
        }
        if (r.error) logger.warn('FCM send failed', fcm[i].uid, code);
        return null;
      }));
    } catch (err) {
      logger.error('FCM send failed', err && err.message ? err.message : err);
    }
  }
  if (messages.length === 0) return;
  for (const chunk of expo.chunkPushNotifications(messages)) {
    try {
      await expo.sendPushNotificationsAsync(chunk);
    } catch (err) {
      logger.error('Expo push send failed', err);
    }
  }
}

/**
 * The in-app notification list (users/{uid}/notifications, shown on the
 * Activity screens of the app and website). One doc per conversation or plan
 * event (`key`), updated in place with a running unread count, so a busy chat
 * is one row rather than a hundred. Written for everyone named, whatever their
 * push settings. Never throws.
 */
async function addToFeed(uids, { key, title, body, data }) {
  const d = data || {};
  for (let i = 0; i < uids.length; i += 400) {
    const batch = db.batch();
    for (const uid of uids.slice(i, i + 400)) {
      batch.set(db.collection('users').doc(uid).collection('notifications').doc(key), {
        type: d.type || 'other',
        title: String(title || ''),
        body: String(body || ''),
        planId: d.planId || null,
        roomId: d.roomId || null,
        ideaId: d.ideaId || null,
        squadId: d.squadId || null,
        // Birthday nudges: whose birthday (opens a surprise plan for them).
        birthdayUid: d.birthdayUid || null,
        read: false,
        count: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
    }
    await batch.commit().catch((err) => logger.error('feed write failed', key, err && err.message ? err.message : err));
  }
}

// Fields only the owner may see. Every signed-in user can read users/{uid}, so
// these live in users/{uid}/private/info (owner-only in the rules).
const PRIVATE_USER_FIELDS = ['email', 'phone', 'pushToken', 'fcmToken', 'emergencyContact'];

function privateRef(uid) {
  return db.collection('users').doc(uid).collection('private').doc('info');
}

/**
 * Move private fields off a public user doc into users/{uid}/private/info.
 * Current clients write there directly; this catches older app versions (and
 * the web signup) that still put them on the public doc. Returns true if it
 * moved anything.
 */
async function movePrivateFields(uid, data) {
  const found = PRIVATE_USER_FIELDS.filter((f) => data && data[f] !== undefined);
  if (found.length === 0) return false;
  const priv = {};
  const strip = {};
  for (const f of found) {
    if (data[f] !== null && data[f] !== '') priv[f] = data[f];
    strip[f] = admin.firestore.FieldValue.delete();
  }
  const batch = db.batch();
  if (Object.keys(priv).length) batch.set(privateRef(uid), priv, { merge: true });
  batch.update(db.collection('users').doc(uid), strip);
  await batch.commit();
  return true;
}

exports.onUserWritten = onDocumentWritten('users/{uid}', async (event) => {
  const after = event.data.after && event.data.after.exists ? event.data.after.data() : null;
  if (!after) {
    // Account deleted — take the private doc with it.
    await privateRef(event.params.uid).delete().catch(() => {});
    return;
  }
  try {
    await movePrivateFields(event.params.uid, after);
  } catch (err) {
    logger.error('movePrivateFields failed', err && err.message ? err.message : err);
  }
});

async function displayNameOf(uid) {
  try {
    const s = await db.collection('users').doc(uid).get();
    return (s.exists && s.data().displayName) || 'Someone';
  } catch {
    return 'Someone';
  }
}

/**
 * Maintain per-venue aggregate counts in `venueStats/{placeId}` so the map popup
 * can show how many quorums have been held at a place and how many people have
 * gone. Clients cannot compute this themselves — security rules block reading
 * other users' plans — so these counters are the source of truth. `peopleCount`
 * is a cumulative tally of participants (approximate: people can repeat and
 * leaving does not decrement). Best-effort; never throws into the trigger.
 */
async function bumpVenueStats(place, { plans = 0, people = 0 }) {
  const placeId = place && place.placeId;
  if (!placeId || (!plans && !people)) return;
  try {
    await db.doc(`venueStats/${placeId}`).set(
      {
        name: place.name || null,
        plansCount: admin.firestore.FieldValue.increment(plans),
        peopleCount: admin.firestore.FieldValue.increment(people),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    logger.error('bumpVenueStats failed', err && err.message ? err.message : err);
  }
}

const REVENUECAT_WEBHOOK_AUTH = defineSecret('REVENUECAT_WEBHOOK_AUTH');
const PLACES_API_KEY = defineSecret('PLACES_API_KEY');

const INVITE_CODE_LENGTH = 8;

/**
 * Join a plan by its invite code.
 *
 * Required because the tightened security rules only allow self-join to PUBLIC
 * plans, and a non-participant cannot even read a PRIVATE plan to find it by
 * code. This callable runs with the Admin SDK: it validates the code, enforces
 * capacity, and adds the caller to participants server-side.
 *
 * Full plan: callers that pass `allowWaitlist` (current app + website) join
 * the waitlist and get `{ waitlisted: true, position }`; older apps still get
 * "This plan is full."
 */
exports.joinPlanByCode = onCall(async (request) => {
  const uid = request.auth && request.auth.uid;
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Sign in to join a plan.');
  }
  const code = String((request.data && request.data.code) || '').trim().toUpperCase();
  if (code.length !== INVITE_CODE_LENGTH) {
    throw new HttpsError('invalid-argument', 'Enter a valid invite code.');
  }
  const allowWaitlist = !!(request.data && request.data.allowWaitlist);

  const snap = await db.collection('plans').where('inviteCode', '==', code).limit(1).get();
  if (snap.empty) {
    throw new HttpsError('not-found', 'Invalid code — plan not found.');
  }
  const planRef = snap.docs[0].ref;

  // Capacity check and join must be atomic: two users redeeming the last slot
  // concurrently would otherwise both pass the check and overfill the plan.
  const result = await db.runTransaction(async (tx) => {
    const planSnap = await tx.get(planRef);
    if (!planSnap.exists) {
      throw new HttpsError('not-found', 'Invalid code — plan not found.');
    }
    return applyJoin(tx, planRef, planSnap.data(), uid, allowWaitlist);
  });

  if (result.joined) {
    logger.info(`joinPlanByCode: ${uid} joined ${result.planId}`);
  }
  return result;
});

/**
 * One join decision inside a transaction: join, queue on the waitlist, or
 * refuse when full (callers that can't show a waitlist). Shared by the
 * invite-code join and joinWaitlist.
 */
function applyJoin(tx, planRef, plan, uid, allowWaitlist) {
  // A surprise for this person: behave exactly like a wrong code.
  if (plan.surpriseFor && plan.surpriseFor === uid) throw new HttpsError('not-found', 'Invalid code — plan not found.');
  const d = co.joinDecision(plan, uid, { allowWaitlist });
  const planId = planRef.id;
  switch (d.action) {
    case 'already-in':
      return { planId, alreadyJoined: true };
    case 'already-waitlisted':
      return { planId, waitlisted: true, position: d.position };
    case 'join':
      tx.update(planRef, { participants: FieldValue.arrayUnion(uid) });
      return { planId, joined: true };
    case 'waitlist':
      tx.update(planRef, { waitlist: FieldValue.arrayUnion(uid) });
      return { planId, waitlisted: true, position: d.position };
    default:
      throw new HttpsError('resource-exhausted', 'This plan is full.');
  }
}

/**
 * Check whether a username is available (case-insensitive).
 *
 * Called during sign-up BEFORE the account exists, i.e. by an UNAUTHENTICATED
 * client. The registration screen can't query `users` directly for this: the
 * Firestore rules (correctly) block unauthenticated reads of user docs, which
 * hold emails and other private fields. This callable runs with the Admin SDK,
 * so it can check the whole `users` collection without exposing any of it — it
 * returns only a boolean. (Profile username edits happen while authenticated and
 * still query Firestore directly.)
 */
exports.checkUsername = onCall(async (request) => {
  const raw = String((request.data && request.data.username) || '').trim();
  // Same rule as lib/username.ts: 3–20 chars, starts with a letter.
  if (!raw || !/^[a-zA-Z][a-zA-Z0-9_]{2,19}$/.test(raw)) {
    throw new HttpsError('invalid-argument', 'Invalid username.');
  }
  const snap = await db
    .collection('users')
    .where('usernameLower', '==', raw.toLowerCase())
    .limit(1)
    .get();
  return { available: snap.empty };
});

// ── Places proxy ─────────────────────────────────────────────────────────────
// Proxies Google Places API (New) so the key stays server-side, caches results
// in Firestore (per rounded location + category), and enforces a per-user daily
// call ceiling to cap cost. Photos are resolved separately via placePhoto.

const PLACES_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days (Google allows <=30)
const PLACES_DAILY_CAP = 300;                        // per-user Google calls/day

// Place filters (how to ask Google for each), the "All" blend and the hangout
// filter live in ./places (pure, unit-tested).
const pl = require('./places');
const { NOT_A_HANGOUT } = pl;
// Search radius, widened once when a niche filter comes back thin.
const RADIUS_M = 5000;
const WIDE_RADIUS_M = 15000;
const THIN_RESULTS = 6;

const PLACE_FIELD_MASK =
  'places.id,places.displayName,places.formattedAddress,places.addressComponents,places.location,places.types,places.primaryType,places.rating,places.userRatingCount,places.reviews,places.photos,'
  + pl.DETAIL_FIELDS.map((f) => `places.${f}`).join(',');

/** "Rosebank · Johannesburg" from Google's address components. */
function regionFromComponents(components) {
  const find = (...types) => {
    for (const t of types) {
      const c = (components || []).find((x) => (x.types || []).includes(t));
      if (c) return c.longText || c.shortText || '';
    }
    return '';
  };
  const area = find('sublocality_level_1', 'sublocality', 'neighborhood');
  const city = find('locality', 'administrative_area_level_2');
  return { area, city, region: [area, city].filter((v, i, a) => v && a.indexOf(v) === i).join(' · ') };
}

/** Google place (API New) -> the app's venue shape (shared by search + query). */
function toPlace(p, lat, lng) {
  const { area, city, region } = regionFromComponents(p.addressComponents);
  return {
    placeId: p.id,
    name: (p.displayName && p.displayName.text) || 'Unknown place',
    address: p.formattedAddress || '',
    area,
    city,
    region,
    lat: p.location ? p.location.latitude : lat,
    lng: p.location ? p.location.longitude : lng,
    types: p.types || [],
    primaryType: p.primaryType || null,
    rating: typeof p.rating === 'number' ? p.rating : null,
    userRatingCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : null,
    // Google's API returns at most 5 reviews per place — keep all of them
    // (text capped so the cache doc stays well under Firestore's 1MB limit).
    reviews: (p.reviews || []).slice(0, 5).map((r) => ({
      author: (r.authorAttribution && r.authorAttribution.displayName) || 'Guest',
      rating: typeof r.rating === 'number' ? r.rating : null,
      text: ((r.text && r.text.text) || (r.originalText && r.originalText.text) || '').slice(0, 1200),
      relativeTime: r.relativePublishTimeDescription || '',
    })),
    // Feature B (sponsored venues) will later set featured:true for paid places here.
    photoRef: p.photos && p.photos[0] ? p.photos[0].name : null, // "places/XX/photos/YY"
    source: 'google',
    featured: false,
    // Price, weekly hours, kids/dogs/wheelchair, booking (Phase 5 filters + checks).
    ...pl.placeExtras(p),
  };
}

/** POST to Places API (New) with the shared field mask; returns places[]. */
async function googlePlaces(endpoint, body) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10000);
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': PLACES_API_KEY.value(),
        'X-Goog-FieldMask': PLACE_FIELD_MASK,
      },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      throw new Error(`google ${resp.status}: ${text.slice(0, 300)}`);
    }
    return (await resp.json()).places || [];
  } finally {
    clearTimeout(t);
  }
}

/** Resolve a photo ref to a short-lived googleusercontent URL (cached 7 days). */
async function resolvePhoto(photoRef, maxWidthPx) {
  const photoCacheRef = db.doc(`venuePhotoCache/${photoRef.replace(/\//g, '_')}`);
  const hit = await photoCacheRef.get();
  if (hit.exists) {
    const d = hit.data();
    if (d.fetchedAt && Date.now() - d.fetchedAt.toMillis() < PLACES_CACHE_TTL_MS) return d.url || null;
  }
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const resp = await fetch(
      `https://places.googleapis.com/v1/${photoRef}/media?maxWidthPx=${maxWidthPx}&skipHttpRedirect=true&key=${PLACES_API_KEY.value()}`,
      { signal: ctrl.signal });
    if (!resp.ok) return null;
    const url = (await resp.json()).photoUri || null;
    await photoCacheRef.set({ url, fetchedAt: admin.firestore.FieldValue.serverTimestamp() }).catch(() => {});
    return url;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

function placesCacheKey(lat, lng, category) {
  const r = (n) => Math.round(n * 1000) / 1000; // ~110m granularity
  // v2: bumped when the query (includedTypes) changed, so stale unfiltered
  // "all" results from v1 are ignored instead of served until TTL.
  // v3: cache entries now carry all (up to 5) Google reviews at fuller length.
  // v4: curated primary-type queries + hangout filter (no supermarkets).
  // v5: + area/city/region tags.
  // v6: new filters (Movies, Arcades…) and "All" = eat & drink blended with things to do.
  // v7: All's eat & drink half keeps food/drink places only; arcades first.
  // v8: + price, opening hours, kids/dogs/wheelchair, booking details.
  return `v8_${r(lat)}_${r(lng)}_${category || 'all'}`;
}

/**
 * One place's details for its plan (Phase 5 venue checks): opening hours (so
 * the app can warn "closed at that time"), booking, website, phone, closed
 * down. Cached a week in server-only placeInfo/{placeId}; on a Google hiccup
 * an older copy is better than nothing.
 */
const DETAIL_MASK = ['id', ...pl.DETAIL_FIELDS].join(',');
exports.venueInfo = onCall({ secrets: [PLACES_API_KEY] }, async (req) => {
  if (!(req.auth && req.auth.uid)) throw new HttpsError('unauthenticated', 'Sign in first.');
  const placeId = String((req.data && req.data.placeId) || '');
  if (!/^[A-Za-z0-9_-]{8,300}$/.test(placeId)) throw new HttpsError('invalid-argument', 'Which place?');
  const ref = db.collection('placeInfo').doc(placeId);
  const hit = await ref.get();
  if (hit.exists && Date.now() - (co.toMs(hit.data().fetchedAt) || 0) < PLACES_CACHE_TTL_MS) return hit.data().info;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const resp = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
      headers: { 'X-Goog-Api-Key': PLACES_API_KEY.value(), 'X-Goog-FieldMask': DETAIL_MASK },
      signal: ctrl.signal,
    });
    if (!resp.ok) throw new Error(`google ${resp.status}`);
    const info = pl.placeExtras(await resp.json());
    await ref.set({ info, fetchedAt: FieldValue.serverTimestamp() });
    return info;
  } catch (err) {
    logger.warn('venueInfo', placeId, err && err.message ? err.message : err);
    if (hit.exists) return hit.data().info;
    throw new HttpsError('unavailable', 'Couldn’t check that place right now.');
  } finally {
    clearTimeout(timer);
  }
});

/**
 * Nearby venue search, backed by Google Places API (New) and cached in
 * Firestore. Called by the app's venue picker when creating/editing a plan.
 */
exports.placesSearch = onCall({ secrets: [PLACES_API_KEY] }, async (req) => {
  const uid = req.auth && req.auth.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in required.');

  const lat = Number(req.data && req.data.lat);
  const lng = Number(req.data && req.data.lng);
  let category = typeof req.data?.category === 'string' ? req.data.category : '';
  if (!isFinite(lat) || !isFinite(lng)) {
    throw new HttpsError('invalid-argument', 'lat and lng are required numbers.');
  }
  // Clamp to a known filter (or '' = All) BEFORE it reaches the cache key: it
  // flows into the Firestore doc path, where a stray '/' would corrupt the path.
  category = pl.normaliseCategory(category);

  const cacheRef = db.doc(`venuesCache/${placesCacheKey(lat, lng, category)}`);
  const cached = await cacheRef.get();
  if (cached.exists) {
    const data = cached.data();
    if (data.fetchedAt && Date.now() - data.fetchedAt.toMillis() < PLACES_CACHE_TTL_MS) {
      return { places: data.places || [], cached: true };
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const usageRef = db.doc(`venuesUsage/${uid}_${today}`);
  const usageSnap = await usageRef.get();
  const used = (usageSnap.exists && usageSnap.data().count) || 0;
  if (used >= PLACES_DAILY_CAP) {
    if (cached.exists) {
      return { places: cached.data().places || [], cached: true, capped: true, stale: true };
    }
    return { places: [], cached: false, capped: true };
  }

  // Type filters use Nearby Search; text filters (escape rooms, Halal…) use Text
  // Search. "All" runs eat & drink and things to do together and blends them.
  let calls = 0;
  const run = async (spec) => {
    const endpoint = spec.text
      ? 'https://places.googleapis.com/v1/places:searchText'
      : 'https://places.googleapis.com/v1/places:searchNearby';
    calls += 1;
    let rows = (await googlePlaces(endpoint, pl.searchBody(spec, lat, lng, spec.text ? WIDE_RADIUS_M : RADIUS_M)))
      .filter((p) => pl.isHangout(p, spec));
    // Niche filters (bowling, comedy) can be sparse nearby: widen once.
    if (rows.length < THIN_RESULTS && !spec.text) {
      calls += 1;
      const seen = new Set(rows.map((p) => p.id));
      const wide = (await googlePlaces(endpoint, pl.searchBody(spec, lat, lng, WIDE_RADIUS_M)))
        .filter((p) => pl.isHangout(p, spec) && !seen.has(p.id));
      rows = rows.concat(wide);
    }
    return rows;
  };

  // Any failure talking to Google — thrown fetch (timeout/DNS/reset), a non-OK
  // status, or a JSON parse error — routes through the same stale-cache fallback.
  let raw;
  try {
    if (category) {
      raw = pl.preferFirst(await run(pl.CATEGORY_QUERY[category]), pl.CATEGORY_QUERY[category]);
    } else {
      const [eatDrink, thingsToDo] = await Promise.all([run(pl.ALL_EAT_DRINK), run(pl.ALL_THINGS_TO_DO)]);
      raw = pl.blendAll(eatDrink, thingsToDo);
    }
  } catch (err) {
    logger.error('placesSearch google error', err && err.message ? err.message : err);
    if (cached.exists) return { places: cached.data().places || [], cached: true, stale: true };
    throw new HttpsError('unavailable', 'Places lookup failed.');
  }
  const json = { places: raw };

  const places = (json.places || []).map((p) => toPlace(p, lat, lng));

  await cacheRef.set({ places, fetchedAt: admin.firestore.FieldValue.serverTimestamp() });
  // Best-effort: a failed usage-counter write must not fail a request that
  // already has valid places.
  try {
    await usageRef.set(
      { count: admin.firestore.FieldValue.increment(calls), day: today },
      { merge: true }
    );
  } catch (err) {
    logger.error('placesSearch usage write failed', err && err.message ? err.message : err);
  }

  return { places, cached: false };
});

/**
 * Search places by name as the user types ("sushi", "zoo lake"). Results carry
 * a small thumbnail URL and region tag so the dropdown needs no extra calls.
 * Every query is indexed in `venueQueryCache` (per ~1km area + normalised
 * text) so repeats, and everyone else typing the same thing nearby, are free.
 */
const QUERY_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
exports.placesQuery = onCall({ secrets: [PLACES_API_KEY] }, async (req) => {
  const uid = req.auth && req.auth.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in required.');
  const lat = Number(req.data && req.data.lat);
  const lng = Number(req.data && req.data.lng);
  const q = String((req.data && req.data.q) || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!isFinite(lat) || !isFinite(lng)) throw new HttpsError('invalid-argument', 'lat and lng are required numbers.');
  if (q.length < 2) return { places: [] };

  const r = (n) => Math.round(n * 100) / 100; // ~1km
  const slug = q.replace(/[^a-z0-9 ]/g, '').replace(/ /g, '-').slice(0, 60) || 'x';
  const cacheRef = db.doc(`venueQueryCache/v1_${r(lat)}_${r(lng)}_${slug}`);
  const cached = await cacheRef.get();
  if (cached.exists) {
    const d = cached.data();
    if (d.fetchedAt && Date.now() - d.fetchedAt.toMillis() < QUERY_CACHE_TTL_MS) {
      cacheRef.update({ hits: admin.firestore.FieldValue.increment(1) }).catch(() => {});
      return { places: d.places || [], cached: true };
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const usageRef = db.doc(`venuesUsage/${uid}_${today}`);
  const usageSnap = await usageRef.get();
  if (((usageSnap.exists && usageSnap.data().count) || 0) >= PLACES_DAILY_CAP) {
    return { places: cached.exists ? cached.data().places || [] : [], capped: true };
  }

  let raw;
  try {
    raw = await googlePlaces('https://places.googleapis.com/v1/places:searchText', {
      textQuery: q,
      maxResultCount: 10,
      locationBias: { circle: { center: { latitude: lat, longitude: lng }, radius: 30000 } },
    });
  } catch (err) {
    logger.error('placesQuery google error', err && err.message ? err.message : err);
    if (cached.exists) return { places: cached.data().places || [], cached: true, stale: true };
    throw new HttpsError('unavailable', 'Places lookup failed.');
  }

  // Searching by name may find a small spot, so no review minimum here — but
  // still never a supermarket, shop or petrol station.
  const kept = raw.filter((p) => !NOT_A_HANGOUT.includes(p.primaryType || '')
    && !(p.types || []).some((t) => t === 'supermarket' || t === 'grocery_store' || t === 'gas_station'));
  const places = await Promise.all(kept.slice(0, 8).map(async (p) => {
    const place = toPlace(p, lat, lng);
    place.thumbUrl = place.photoRef ? await resolvePhoto(place.photoRef, 160) : null;
    return place;
  }));

  await cacheRef.set({ q, lat: r(lat), lng: r(lng), places, hits: 1, fetchedAt: admin.firestore.FieldValue.serverTimestamp() });
  usageRef.set({ count: admin.firestore.FieldValue.increment(1), day: today }, { merge: true }).catch(() => {});
  return { places, cached: false };
});

/**
 * Resolve a Google Places photo reference (from placesSearch's `photoRef`) to
 * a fetchable image URL. Kept separate from placesSearch so the client only
 * pays the photo-media call for venues actually rendered/selected.
 */
exports.placePhoto = onCall({ secrets: [PLACES_API_KEY] }, async (req) => {
  if (!(req.auth && req.auth.uid)) throw new HttpsError('unauthenticated', 'Sign in required.');
  const photoRef = req.data && req.data.photoRef; // "places/XX/photos/YY"
  const maxWidthPx = Math.min(Number(req.data?.maxWidthPx) || 600, 1600);
  if (typeof photoRef !== 'string' || !photoRef.startsWith('places/')) {
    throw new HttpsError('invalid-argument', 'photoRef required.');
  }

  // Cache resolved photo URLs so repeats are free. photoRefs come only from
  // finite search results, so no separate daily cap is needed. '/' is replaced
  // so the ref becomes a single Firestore doc-path segment.
  const photoId = photoRef.replace(/\//g, '_');
  const photoCacheRef = db.doc(`venuePhotoCache/${photoId}`);
  const photoCached = await photoCacheRef.get();
  if (photoCached.exists) {
    const d = photoCached.data();
    if (d.fetchedAt && Date.now() - d.fetchedAt.toMillis() < PLACES_CACHE_TTL_MS) {
      return { url: d.url || null };
    }
  }

  const url =
    `https://places.googleapis.com/v1/${photoRef}/media` +
    `?maxWidthPx=${maxWidthPx}&skipHttpRedirect=true&key=${PLACES_API_KEY.value()}`;
  let json;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10000);
  try {
    let resp;
    try {
      resp = await fetch(url, { signal: ctrl.signal });
    } finally {
      clearTimeout(t);
    }
    if (!resp.ok) throw new Error(`google ${resp.status}`);
    json = await resp.json();
  } catch (err) {
    logger.error('placePhoto error', err && err.message ? err.message : err);
    throw new HttpsError('unavailable', 'Photo fetch failed.');
  }

  const photoUri = json.photoUri || null;
  // Best-effort cache write; a failure here must not fail the request.
  try {
    await photoCacheRef.set({
      url: photoUri,
      fetchedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  } catch (err) {
    logger.error('placePhoto cache write failed', err && err.message ? err.message : err);
  }

  return { url: photoUri };
});

/**
 * The website's "Find the spot" showcase: live rating, photo and the best and
 * worst Google review for a FIXED list of real venues. Public (the landing page
 * is signed out), so it takes no input — the place ids live here, nothing a
 * caller sends reaches Google — and the whole answer is cached a day, so cost
 * is at most one refresh (5 details + 5 photos) per day however busy the site.
 */
const LANDING_VENUE_IDS = [
  'ChIJLyxCKJIMlR4RzTlmSOyw4h4', // Marble, Rosebank
  'ChIJH_lWwPIMlR4RHRWAsGsw8tU', // The Fun Company, The Zone @ Rosebank
  'ChIJh8YajIcMlR4Rnf0mYhQwk-Y', // Zoo Lake
  'ChIJ3fNs4CkLlR4RaWT2a4BDVxk', // Karaoke Kong, Melville
  'ChIJY1QyYBkMlR4RfpCr877CmoQ', // Untitled Basement, Braamfontein
];
const LANDING_TTL_MS = 24 * 60 * 60 * 1000;
const LANDING_MASK = 'id,displayName,rating,userRatingCount,reviews,photos,googleMapsUri';

exports.landingVenues = onCall({ secrets: [PLACES_API_KEY] }, async () => {
  const ref = db.doc('siteCache/landingVenues_v1');
  const hit = await ref.get();
  if (hit.exists && Date.now() - (co.toMs(hit.data().fetchedAt) || 0) < LANDING_TTL_MS) {
    return { venues: hit.data().venues };
  }
  try {
    const venues = await Promise.all(LANDING_VENUE_IDS.map(async (id) => {
      const resp = await fetch(`https://places.googleapis.com/v1/places/${id}`, {
        headers: { 'X-Goog-Api-Key': PLACES_API_KEY.value(), 'X-Goog-FieldMask': LANDING_MASK },
      });
      if (!resp.ok) throw new Error(`google ${resp.status}`);
      const p = await resp.json();
      const reviews = (p.reviews || [])
        .map((r) => ({
          author: (r.authorAttribution && r.authorAttribution.displayName) || 'Google user',
          rating: typeof r.rating === 'number' ? r.rating : null,
          text: ((r.text && r.text.text) || '').slice(0, 600),
        }))
        .filter((r) => r.text && r.rating != null)
        .sort((a, b) => b.rating - a.rating);
      const best = reviews[0] || null;
      const low = reviews[reviews.length - 1];
      const photo = p.photos && p.photos[0];
      const attr = photo && photo.authorAttributions && photo.authorAttributions[0];
      return {
        placeId: p.id,
        rating: typeof p.rating === 'number' ? p.rating : null,
        count: typeof p.userRatingCount === 'number' ? p.userRatingCount : null,
        best,
        // Only a "worst" when it actually scored lower than the best.
        worst: low && best && low.rating < best.rating ? low : null,
        photoUrl: photo ? await resolvePhoto(photo.name, 800) : null,
        photoBy: attr ? { name: attr.displayName || '', uri: attr.uri || '' } : null,
        mapsUrl: p.googleMapsUri || null,
      };
    }));
    await ref.set({ venues, fetchedAt: FieldValue.serverTimestamp() });
    return { venues };
  } catch (err) {
    logger.error('landingVenues', err && err.message ? err.message : err);
    if (hit.exists) return { venues: hit.data().venues, stale: true };
    throw new HttpsError('unavailable', 'Venues unavailable.');
  }
});

// Event types that grant / keep an active entitlement.
const ACTIVE_EVENTS = new Set([
  'INITIAL_PURCHASE',
  'RENEWAL',
  'PRODUCT_CHANGE',
  'UNCANCELLATION',
  'SUBSCRIPTION_EXTENDED',
  'TRANSFER',
  'NON_RENEWING_PURCHASE',
]);

// Event types that revoke access immediately.
const INACTIVE_EVENTS = new Set([
  'EXPIRATION',
  'BILLING_ISSUE',
  'SUBSCRIPTION_PAUSED',
  'REFUND',
]);

exports.revenuecatWebhook = onRequest(
  { secrets: [REVENUECAT_WEBHOOK_AUTH], cors: false },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).send('Method Not Allowed');
      return;
    }

    // RevenueCat sends the value you configure in the dashboard as the
    // Authorization header. Reject anything that doesn't match, using a
    // constant-time comparison so the check can't be timed byte-by-byte.
    const authHeader = Buffer.from(req.get('Authorization') || '');
    const expected = Buffer.from(REVENUECAT_WEBHOOK_AUTH.value());
    const authOk =
      authHeader.length === expected.length && crypto.timingSafeEqual(authHeader, expected);
    if (!authOk) {
      logger.warn('Rejected RevenueCat webhook: bad Authorization header');
      res.status(401).send('Unauthorized');
      return;
    }

    const event = req.body && req.body.event;
    if (!event || typeof event !== 'object') {
      res.status(400).send('Missing event');
      return;
    }

    const uid = event.app_user_id;
    if (!uid || typeof uid !== 'string') {
      logger.warn('RevenueCat webhook missing app_user_id', { type: event.type });
      res.status(400).send('Missing app_user_id');
      return;
    }

    const type = event.type;
    const expMs = typeof event.expiration_at_ms === 'number' ? event.expiration_at_ms : null;
    const now = Date.now();

    let isPro;
    if (ACTIVE_EVENTS.has(type)) {
      isPro = expMs ? expMs > now : true;
    } else if (INACTIVE_EVENTS.has(type)) {
      isPro = false;
    } else {
      // e.g. CANCELLATION (auto-renew off) — keep access until expiry.
      isPro = expMs ? expMs > now : false;
    }

    try {
      await db.collection('users').doc(uid).set(
        {
          subscriptionTier: isPro ? 'pro' : 'free',
          subscriptionExpiresAt:
            isPro && expMs ? admin.firestore.Timestamp.fromMillis(expMs) : null,
          subscriptionUpdatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      logger.info(`RevenueCat: ${uid} -> ${isPro ? 'pro' : 'free'} (event ${type})`);
      res.status(200).send('ok');
    } catch (e) {
      logger.error('Failed to update user tier', e);
      res.status(500).send('error');
    }
  }
);

// ── Push notifications ──────────────────────────────────────────────────────
// Firestore-triggered senders (Admin SDK) that push to recipients' Expo tokens.
// Client stores the token at users/{uid}/private/info.pushToken (older builds:
// users/{uid}.pushToken, moved there by onUserWritten) and a notificationsEnabled
// preference on the public doc; pushToUids() honors both. Tap-routing payloads carry `type` and,
// where relevant, `planId` (see the response listener in app/_layout.tsx).

// users/{uid} update → friend request received / accepted.
exports.onUserUpdate = onDocumentUpdated('users/{uid}', async (event) => {
  const before = (event.data.before && event.data.before.data()) || {};
  const after = (event.data.after && event.data.after.data()) || {};
  const uid = event.params.uid;

  // A new friend request lands in the RECIPIENT's friendRequests array.
  const beforeReqIds = new Set((before.friendRequests || []).map((r) => r && r.fromId));
  const newReqs = (after.friendRequests || []).filter((r) => r && !beforeReqIds.has(r.fromId));
  for (const r of newReqs) {
    await pushToUids([uid], {
      title: 'New friend request',
      body: `${r.fromName || 'Someone'} sent you a friend request`,
      data: { type: 'friend_request' },
    });
  }

  // Friends gained WITHOUT a request being removed in the same write means this
  // doc's owner is the original sender and the other side just accepted. (The
  // accepter's own write removes a request, so they're correctly skipped.)
  const beforeFriends = new Set(before.friends || []);
  const addedFriends = (after.friends || []).filter((f) => !beforeFriends.has(f));
  const removedARequest =
    (after.friendRequests || []).length < (before.friendRequests || []).length;
  if (addedFriends.length > 0 && !removedARequest) {
    for (const f of addedFriends) {
      const name = await displayNameOf(f);
      await pushToUids([uid], {
        title: 'Friend request accepted',
        body: `${name} accepted your friend request`,
        data: { type: 'friend_accepted' },
      });
    }
  }
});

// plans/{planId} update → quorum reached (all participants) / someone joined
// (creator) / waitlist moves up / reminder bookkeeping / "1 more yes".
exports.onPlanUpdate = onDocumentUpdated('plans/{planId}', async (event) => {
  const before = (event.data.before && event.data.before.data()) || {};
  const after = (event.data.after && event.data.after.data()) || {};
  const planId = event.params.planId;
  const planRef = event.data.after.ref;
  const title = after.title || 'Your plan';

  if (before.status !== 'confirmed' && after.status === 'confirmed') {
    const msg = co.confirmedMessage(after);
    await pushToUids(after.participants || [], {
      title: msg.title,
      body: msg.body,
      data: { type: 'plan_confirmed', planId },
      collapseId: `plan-${planId}`,
      feedKey: `confirmed-${planId}`,
      // "It's on" for tonight gets through quiet hours.
      live: p5.isLive(after, Date.now()),
    });
  }

  // Night out with stops: the host moved everyone on → the people going hear where.
  const moved = p5.stopMoved(before, after);
  if (moved != null) {
    const msg = p5.stopMovedMessage(after, moved);
    await pushToUids(co.reminderRecipients(after).filter((u) => u !== after.createdBy), {
      title: msg.title,
      body: msg.body,
      data: { type: 'stop_moved', planId },
      collapseId: `stop-${planId}`,
      feedKey: `stop-${planId}`,
      live: true,
    });
  }

  // Someone said yes → the others in the plan hear about it (one collapsing
  // notification per plan). Not when that vote reached the quorum ("Quorum
  // reached!" follows), and not on an open find-a-time plan, whose votes the
  // server sets from the ticked times.
  const newVoters = (after.votes || []).filter((v) => !(before.votes || []).includes(v));
  if (newVoters.length && before.status === after.status && !co.isTimeUnlocked(after)) {
    const required = co.quorumOf(after);
    const yes = (after.votes || []).length;
    if (after.status === 'confirmed' || yes < required) {
      try {
        const names = await Promise.all(newVoters.map(displayNameOf));
        const who = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
        // Joining and voting in one go (Discover's Join): the host already gets
        // "Someone joined your plan", so they skip this one.
        const joinedNow = newVoters.every((v) => !(before.participants || []).includes(v));
        const recipients = (after.participants || [])
          .filter((u) => !newVoters.includes(u) && !(joinedNow && u === after.createdBy));
        await pushToUids(recipients, {
          title,
          body: after.status === 'confirmed'
            ? `${who} ${newVoters.length === 1 ? 'is' : 'are'} in too`
            : `${who} ${newVoters.length === 1 ? 'is' : 'are'} in · ${yes}/${required}`,
          data: { type: 'vote', planId },
          collapseId: `votes-${planId}`,
          category: 'votes',
          feedKey: `votes-${planId}`,
        });
      } catch (err) {
        logger.error('vote push failed', planId, err && err.message ? err.message : err);
      }
    }
  }

  // Spots opened (someone left or was removed, or the cap went up) → move the
  // waitlist up, first come first served. The promoted people join through
  // `participants`, so the "someone joined" push below tells the host.
  if ((after.waitlist || []).length > 0 && co.spotsLeft(after) > 0) {
    try {
      const promoted = await db.runTransaction(async (tx) => {
        const snap = await tx.get(planRef);
        if (!snap.exists) return [];
        const { promote, waitlist } = co.promotions(snap.data());
        if (promote.length === 0) return [];
        tx.update(planRef, { participants: FieldValue.arrayUnion(...promote), waitlist });
        return promote;
      });
      if (promoted.length) {
        logger.info(`waitlist: promoted ${promoted.join(',')} into ${planId}`);
        await pushToUids(promoted, {
          title: 'A spot opened up',
          body: `You're in for "${title}"!`,
          data: { type: 'waitlist_promoted', planId },
          collapseId: `plan-${planId}`,
          category: 'waitlist',
          feedKey: `waitlist-${planId}`,
        });
      }
    } catch (err) {
      logger.error('waitlist promotion failed', planId, err && err.message ? err.message : err);
    }
  }

  // Reminder bookkeeping: startAt mirrors the plan's time, a moved time resets
  // the reminders, the confirm moment is recorded.
  const sched = co.scheduleChanges(before, after);
  const patch = {};
  if ('startAtMs' in sched) {
    patch.startAt = sched.startAtMs == null ? FieldValue.delete() : Timestamp.fromMillis(sched.startAtMs);
  }
  if (sched.resetReminders) patch.reminders = FieldValue.delete();
  if (sched.confirmedNow) patch.confirmedAt = FieldValue.serverTimestamp();
  if (Object.keys(patch).length) {
    await planRef.update(patch).catch((err) => logger.error('schedule fields failed', planId, err && err.message));
  }

  // The host set up (or changed) chip in → the people going hear their share.
  const ci = after.chipIn;
  const ciBefore = before.chipIn;
  if (ci && ci.amount && (!ciBefore || ciBefore.amount !== ci.amount || ciBefore.mode !== ci.mode)) {
    try {
      const going = ap.chipInGoing(after);
      const hostName = await displayNameOf(after.createdBy);
      const msg = ap.chipInSetMessage(after, hostName, ap.chipInShare(ci, going.length));
      await pushToUids(going.filter((u) => u !== after.createdBy), {
        title: msg.title,
        body: msg.body,
        data: { type: 'chip_in', planId },
        collapseId: `chipin-${planId}`,
        category: 'chipIn',
        feedKey: `chipin-${planId}`,
      });
    } catch (err) {
      logger.error('chip-in notice failed', planId, err && err.message ? err.message : err);
    }
  }

  // Find a time: only people still in the plan count, so a roster change
  // (someone removed, or moved up from the waitlist) means a recount.
  if (co.isTimeUnlocked(after) && JSON.stringify(before.participants || []) !== JSON.stringify(after.participants || [])) {
    await retallyTimes(planId);
  }

  // One yes short → "1 more yes!" to the people who haven't said yes (normal
  // plans; find-a-time plans do this in onPlanMemberWritten).
  const votesMoved = JSON.stringify(before.votes || []) !== JSON.stringify(after.votes || []);
  if (votesMoved && !co.isFindATime(after) && !after.oneMoreYesSent && after.status === 'pending') {
    try {
      const recipients = await db.runTransaction(async (tx) => {
        const snap = await tx.get(planRef);
        if (!snap.exists) return [];
        const r = co.oneMoreYesRecipients(snap.data(), [], Date.now());
        if (r.length) tx.update(planRef, { oneMoreYesSent: true });
        return r;
      });
      if (recipients.length) await sendOneMoreYes(planId, after, recipients);
    } catch (err) {
      logger.error('one-more-yes failed', planId, err && err.message ? err.message : err);
    }
  }

  const beforeP = new Set(before.participants || []);
  const addedP = (after.participants || []).filter((p) => !beforeP.has(p));
  const creator = after.createdBy;
  if (creator) {
    for (const p of addedP) {
      if (p === creator) continue;
      const name = await displayNameOf(p);
      await pushToUids([creator], {
        title: 'Someone joined your plan',
        body: `${name} joined "${title}"`,
        data: { type: 'plan_join', planId },
        feedKey: `join-${planId}`,
      });
    }
  }

  // People who joined a plan at a venue add to that venue's cumulative tally.
  if (after.place && after.place.placeId && addedP.length > 0) {
    await bumpVenueStats(after.place, { people: addedP.length });
  }

  // New host ratings (plans.hostRatings.{raterUid} = 1..5) roll up into the
  // host's averageRating/totalRatings. Done here with the Admin SDK because a
  // client may not write another user's profile (rules), which is why the old
  // client-side update always failed after the rating itself was saved.
  const beforeR = before.hostRatings || {};
  const afterR = after.hostRatings || {};
  const fresh = Object.keys(afterR).filter(
    (rater) => beforeR[rater] === undefined && rater !== creator && Number.isFinite(afterR[rater]),
  );
  if (creator && fresh.length > 0) {
    const hostRef = db.collection('users').doc(creator);
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(hostRef);
      const data = snap.exists ? snap.data() : {};
      const count = Number(data.totalRatings) || 0;
      const avg = Number(data.averageRating) || 0;
      let sum = avg * count;
      for (const r of fresh) sum += Math.min(5, Math.max(1, Number(afterR[r])));
      const newCount = count + fresh.length;
      tx.set(hostRef, {
        averageRating: Math.round((sum / newCount) * 10) / 10,
        totalRatings: newCount,
      }, { merge: true });
    });
  }
});

// plans/{planId} created with participants beyond the creator → those friends
// were invited straight from the create-plan screen. Ping each invitee (the
// creator seeds participants, so onPlanUpdate's join-notify never fires for them).
exports.onPlanCreate = onDocumentCreated('plans/{planId}', async (event) => {
  const plan = (event.data && event.data.data()) || {};
  const planId = event.params.planId;
  const creator = plan.createdBy;

  // A quorum was created at this venue — count it (and its initial participants).
  if (plan.place && plan.place.placeId) {
    const peopleAtCreate = Array.isArray(plan.participants) ? plan.participants.length : 0;
    await bumpVenueStats(plan.place, { plans: 1, people: peopleAtCreate });
  }

  // The reminder query reads startAt (one Timestamp type for app + website plans).
  const startMs = co.toMs(plan.dateTimestamp);
  if (startMs != null) {
    await event.data.ref.update({ startAt: Timestamp.fromMillis(startMs) })
      .catch((err) => logger.error('startAt on create failed', planId, err && err.message));
  }

  // Made from an idea on the ideas board → the idea is now a plan (only when
  // the plan's creator could see the idea).
  if (plan.fromIdeaId) await markIdeaPlanned(plan.fromIdeaId, planId, creator);

  // A squad's weekly plan proposing itself → everyone in the squad hears
  // "… is on again" (the host too — nobody made this one by hand).
  if (plan.fromRecurringId) {
    const msg = hg.recurringMessage(plan);
    await pushToUids(plan.participants || [], {
      title: msg.title,
      body: msg.body,
      data: { type: 'plan_invite', planId },
      collapseId: `plan-invite-${planId}`,
      feedKey: `invite-${planId}`,
    });
    return;
  }

  const invited = (plan.participants || []).filter((p) => p && p !== creator);
  if (!invited.length) return;
  const title = plan.title || 'a plan';
  const inviterName = creator ? await displayNameOf(creator) : 'Someone';
  await pushToUids(invited, {
    title: 'You were invited to a plan',
    body: `${inviterName} invited you to "${title}"`,
    data: { type: 'plan_invite', planId },
    collapseId: `plan-invite-${planId}`,
    feedKey: `invite-${planId}`,
  });
});

async function markIdeaPlanned(ideaId, planId, creator) {
  const ref = db.collection('ideas').doc(String(ideaId));
  try {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return;
      const idea = snap.data();
      if (!(idea.audience || []).includes(creator) || idea.status === 'planned') return;
      tx.update(ref, { status: 'planned', planId });
    });
  } catch (err) {
    logger.error('idea → planned failed', ideaId, err && err.message ? err.message : err);
  }
}

// ── Plan coordination (Phase 1) ─────────────────────────────────────────────
// Find a time, waitlist, nudges, "1 more yes", reminders. The decisions live in
// coordination.js (pure, unit-tested); these do the reads, the transactional
// writes and the pushes. Each person writes only their own
// plans/{planId}/members/{uid}; everything shared is decided here.
// Design: docs/superpowers/specs/2026-10-14-plan-coordination-phase1-design.md

const planIsAdmin = (plan, uid) =>
  plan.createdBy === uid || (Array.isArray(plan.admins) && plan.admins.includes(uid));

async function readMembers(tx, planRef) {
  const snap = await tx.get(planRef.collection('members'));
  return snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
}

/** A lock's fields plus the schedule fields the reminders run on. */
function lockWrite(fields, nowMs) {
  return {
    ...fields,
    startAt: Timestamp.fromMillis(co.toMs(fields.dateTimestamp)),
    confirmedAt: Timestamp.fromMillis(nowMs),
  };
}

async function sendOneMoreYes(planId, plan, uids) {
  const title = plan.title || 'Your plan';
  await pushToUids(uids, {
    title: `${title} needs 1 more yes!`,
    body: 'One more and it\'s on. Are you in?',
    data: { type: 'one_more_yes', planId },
    collapseId: `plan-${planId}`,
    category: 'oneMoreYes',
    feedKey: `omy-${planId}`,
  });
}

const sameList = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);

// Someone ticked or unticked times → recount, and lock the first time that
// reaches the quorum (the plan confirms; onPlanUpdate sends "Quorum reached!").
exports.onPlanMemberWritten = onDocumentWritten('plans/{planId}/members/{memberId}', async (event) => {
  const before = event.data.before && event.data.before.exists ? event.data.before.data() : null;
  const after = event.data.after && event.data.after.exists ? event.data.after.data() : null;
  const planId = event.params.planId;
  // "Did it happen?" answers → the plan's outcome (and streaks).
  const wasHappened = before ? before.happened : undefined;
  const nowHappened = after ? after.happened : undefined;
  if (wasHappened !== nowHappened) await retallyHappened(planId, event.params.memberId);
  // Swipes on the shortlist → maybe a match (pick a place together).
  if (JSON.stringify((before && before.swipes) || {}) !== JSON.stringify((after && after.swipes) || {})) await retallyPick(planId);
  // A driver's offer changed (or they left): passengers past the seats are let go.
  if (JSON.stringify((before && before.ride) || null) !== JSON.stringify((after && after.ride) || null)) {
    await reconcileRides(planId, event.params.memberId);
  }
  // +1s and "on my way" (every few seconds while travelling) don't move the tally.
  if (sameList(before && before.availability, after && after.availability)) return;
  await retallyTimes(planId);
  // Someone answered for the first time → the others hear (the "vote" of a
  // find-a-time plan). Not the host's own ticks when they create it.
  const answered = !(before && Array.isArray(before.availability) && before.availability.length)
    && after && Array.isArray(after.availability) && after.availability.length > 0;
  if (answered) await notifyTimesPicked(planId, event.params.memberId);
});

async function notifyTimesPicked(planId, uid) {
  try {
    const snap = await db.collection('plans').doc(planId).get();
    if (!snap.exists) return;
    const plan = snap.data();
    if (plan.createdBy === uid || !co.isFindATime(plan)) return;
    const name = await displayNameOf(uid);
    await pushToUids((plan.participants || []).filter((u) => u !== uid), {
      title: plan.title || 'Your plan',
      body: `${name} picked the times they can make`,
      data: { type: 'vote', planId },
      collapseId: `votes-${planId}`,
      category: 'votes',
      feedKey: `votes-${planId}`,
    });
  } catch (err) {
    logger.error('times-picked push failed', planId, err && err.message ? err.message : err);
  }
}

/** Recount a find-a-time plan's options; lock one that reached the quorum. */
async function retallyTimes(planId) {
  const planRef = db.collection('plans').doc(planId);
  try {
    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(planRef);
      if (!snap.exists) return null;
      const plan = snap.data();
      if (!co.isTimeUnlocked(plan)) return null;
      const members = await readMembers(tx, planRef);
      const now = Date.now();
      const out = co.timeTallyUpdate(plan, members, now);
      if (!out) return null;
      if (out.lock) {
        tx.update(planRef, lockWrite(out.fields, now));
        return { locked: out.lock.id, plan, oneMoreYes: [] };
      }
      const oneMoreYes = co.oneMoreYesRecipients({ ...plan, ...out.fields }, members, now);
      tx.update(planRef, oneMoreYes.length ? { ...out.fields, oneMoreYesSent: true } : out.fields);
      return { locked: null, plan, oneMoreYes };
    });
    if (!result) return;
    if (result.locked) logger.info(`find a time: ${planId} locked ${result.locked}`);
    if (result.oneMoreYes.length) await sendOneMoreYes(planId, result.plan, result.oneMoreYes);
  } catch (err) {
    logger.error('time tally failed', planId, err && err.message ? err.message : err);
  }
}

// The host picks a time by hand, before any option reaches the quorum.
exports.lockPlanTime = onCall(async (request) => {
  const uid = request.auth && request.auth.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  const planId = String((request.data && request.data.planId) || '');
  const optionId = String((request.data && request.data.optionId) || '');
  if (!planId || !optionId) throw new HttpsError('invalid-argument', 'Pick a time to lock.');
  const planRef = db.collection('plans').doc(planId);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(planRef);
    if (!snap.exists) throw new HttpsError('not-found', 'Plan not found.');
    const plan = snap.data();
    if (!planIsAdmin(plan, uid)) throw new HttpsError('permission-denied', 'Only the host can lock a time.');
    if (!co.isFindATime(plan)) throw new HttpsError('failed-precondition', 'This plan has no time options.');
    if (plan.lockedOptionId) throw new HttpsError('failed-precondition', 'A time is already locked.');
    const members = await readMembers(tx, planRef);
    const now = Date.now();
    const participants = plan.participants || [];
    const tallied = co.tallyOptions(plan.timeOptions, members, participants);
    const option = tallied.find((o) => o.id === optionId);
    if (!option) throw new HttpsError('not-found', 'That time option is gone.');
    if (co.toMs(option.start) <= now) throw new HttpsError('failed-precondition', 'That time has passed.');
    const voters = co.whoCanMake(option.id, members, participants);
    tx.update(planRef, lockWrite({ timeOptions: tallied, ...co.lockFields(plan, option, voters) }, now));
  });
  logger.info(`find a time: host ${uid} locked ${optionId} on ${planId}`);
  return { ok: true };
});

// Join a public plan, or its waitlist when it's full (or people are already
// waiting). Private plans go through the invite code.
exports.joinWaitlist = onCall(async (request) => {
  const uid = request.auth && request.auth.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in to join a plan.');
  const planId = String((request.data && request.data.planId) || '');
  if (!planId) throw new HttpsError('invalid-argument', 'Which plan?');
  const planRef = db.collection('plans').doc(planId);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(planRef);
    if (!snap.exists) throw new HttpsError('not-found', 'Plan not found.');
    const plan = snap.data();
    if (plan.isPublic !== true && !(plan.participants || []).includes(uid)) {
      throw new HttpsError('permission-denied', 'Use the invite link to join this plan.');
    }
    return applyJoin(tx, planRef, plan, uid, true);
  });
});

exports.leaveWaitlist = onCall(async (request) => {
  const uid = request.auth && request.auth.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  const planId = String((request.data && request.data.planId) || '');
  if (!planId) throw new HttpsError('invalid-argument', 'Which plan?');
  await db.collection('plans').doc(planId).update({ waitlist: FieldValue.arrayRemove(uid) })
    .catch((err) => {
      if (err && err.code === 5) throw new HttpsError('not-found', 'Plan not found.'); // NOT_FOUND
      throw err;
    });
  return { ok: true };
});

const NUDGE_REFUSALS = {
  'not-found': ['not-found', 'Plan not found.'],
  invalid: ['invalid-argument', 'Pick someone to nudge.'],
  'not-member': ['permission-denied', 'You can only nudge people in this plan.'],
  'not-pending': ['failed-precondition', 'This plan is already decided.'],
  'already-voted': ['failed-precondition', 'They\'ve already answered.'],
  'too-soon': ['resource-exhausted', 'You already nudged them today.'],
};

// Poke someone in the plan who hasn't answered — at most once a day each.
exports.nudgeFriend = onCall(async (request) => {
  const uid = request.auth && request.auth.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  const planId = String((request.data && request.data.planId) || '');
  const toUid = String((request.data && request.data.toUid) || '');
  if (!planId || !toUid) throw new HttpsError('invalid-argument', 'Pick someone to nudge.');
  const planRef = db.collection('plans').doc(planId);
  const nudgeRef = db.collection('nudges').doc(`${planId}__${uid}__${toUid}`);
  const now = Date.now();
  const plan = await db.runTransaction(async (tx) => {
    const [snap, last] = await Promise.all([tx.get(planRef), tx.get(nudgeRef)]);
    const p = snap.exists ? snap.data() : null;
    const members = p && co.isTimeUnlocked(p) ? await readMembers(tx, planRef) : [];
    const refusal = co.nudgeRefusal({
      plan: p, members, from: uid, to: toUid,
      lastNudgeMs: last.exists ? co.toMs(last.data().at) : null, nowMs: now,
    });
    if (refusal) {
      const [code, text] = NUDGE_REFUSALS[refusal];
      throw new HttpsError(code, text);
    }
    tx.set(nudgeRef, { planId, from: uid, to: toUid, at: Timestamp.fromMillis(now) });
    return p;
  });
  const name = await displayNameOf(uid);
  await pushToUids([toUid], {
    title: `${name} is waiting on you`,
    body: `Are you in for "${plan.title || 'the plan'}"?`,
    data: { type: 'nudge', planId },
    collapseId: `nudge-${planId}`,
    category: 'nudges',
    feedKey: `nudge-${planId}`,
  });
  return { ok: true };
});

// Accept a friend request. Clients can no longer add themselves to someone
// else's `friends` (that list decides who sees your live location), so the
// two-sided write happens here — only when the requester really asked: their
// own doc's `sentRequests` (which only they can write) names the accepter.
// A `friendRequests` entry alone proves nothing; anyone can forge one in
// their own doc.
exports.acceptFriendRequest = onCall(async (request) => {
  const uid = request.auth && request.auth.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  const fromId = String((request.data && request.data.fromId) || '');
  if (!fromId || fromId === uid) throw new HttpsError('invalid-argument', 'Pick a request to accept.');
  const meRef = db.collection('users').doc(uid);
  const themRef = db.collection('users').doc(fromId);
  await db.runTransaction(async (tx) => {
    const [me, them] = await Promise.all([tx.get(meRef), tx.get(themRef)]);
    if (!me.exists || !them.exists) throw new HttpsError('not-found', 'That account no longer exists.');
    const m = me.data();
    const t = them.data();
    if ((m.blockedUsers || []).includes(fromId) || (t.blockedUsers || []).includes(uid)) {
      throw new HttpsError('permission-denied', 'You can’t add this person.');
    }
    const requests = (m.friendRequests || []).filter((r) => r && r.fromId !== fromId);
    if (!(t.sentRequests || []).includes(uid)) {
      throw new HttpsError('failed-precondition', 'This request has expired. Ask them to send it again.');
    }
    tx.update(meRef, { friends: FieldValue.arrayUnion(fromId), friendRequests: requests });
    tx.update(themRef, { friends: FieldValue.arrayUnion(uid), sentRequests: FieldValue.arrayRemove(uid) });
  });
  return { ok: true };
});

// Every 15 minutes: "Tomorrow: …" at 18:00 the day before, and "2 hours to
// go" — to the people who said yes, in the plan's own time zone. Each reminder
// is claimed in a transaction first, so overlapping runs can't double-send.
exports.sendPlanReminders = onSchedule('every 15 minutes', async () => {
  const now = Date.now();
  const snap = await db.collection('plans')
    .where('status', '==', 'confirmed')
    .where('startAt', '>', Timestamp.fromMillis(now))
    .where('startAt', '<=', Timestamp.fromMillis(now + 31 * co.HOUR))
    .get();
  for (const doc of snap.docs) {
    try {
      for (const kind of co.dueReminders(doc.data(), now)) {
        const plan = await db.runTransaction(async (tx) => {
          const fresh = await tx.get(doc.ref);
          if (!fresh.exists || !co.dueReminders(fresh.data(), Date.now()).includes(kind)) return null;
          tx.update(doc.ref, { [`reminders.${kind}`]: true });
          return fresh.data();
        });
        if (!plan) continue;
        const msg = co.reminderMessage(kind, plan);
        // The day before also says what each person is bringing (and tells the
        // host what nobody is yet), one push per wording.
        const items = kind === 'dayBefore'
          ? (await doc.ref.collection('bring').orderBy('createdAt').get()).docs.map((d) => d.data())
          : [];
        for (const group of p5.bringReminderBodies(msg.body, items, co.reminderRecipients(plan), plan.createdBy)) {
          await pushToUids(group.uids, {
            title: msg.title,
            body: group.body,
            data: { type: msg.type, planId: doc.id },
            collapseId: `remind-${doc.id}`,
            category: 'reminders',
            feedKey: `remind-${doc.id}`,
            live: p5.isLive(plan, Date.now()),
          });
        }
      }
      // Tickets: about an hour before, each ticket holder hears it's in the plan (once).
      if (p5.ticketReminderDue(doc.data(), Date.now())) {
        const tickets = (await doc.ref.collection('tickets').get()).docs.map((d) => d.data());
        const go = await db.runTransaction(async (tx) => {
          const fresh = await tx.get(doc.ref);
          if (!fresh.exists || !p5.ticketReminderDue(fresh.data(), Date.now())) return false;
          tx.update(doc.ref, { ticketsRemindedAt: FieldValue.serverTimestamp() });
          return true;
        });
        if (go) {
          const holders = new Map();
          for (const t of tickets) if (t.forUid) holders.set(t.forUid, (holders.get(t.forUid) || 0) + 1);
          for (const [uid, count] of holders) {
            const msg = p5.ticketMessage(doc.data(), count);
            await pushToUids([uid], {
              title: msg.title, body: msg.body, data: { type: 'ticket', planId: doc.id },
              collapseId: `ticket-${doc.id}`, category: 'reminders', feedKey: `ticket-${doc.id}`, live: true,
            });
          }
        }
      }
    } catch (err) {
      logger.error('reminder failed', doc.id, err && err.message ? err.message : err);
    }
  }
});

// ── Between plans (Phase 2) ─────────────────────────────────────────────────
// Free now, the Thursday prompt, the ideas board, squads' weekly plans. The
// decisions live in hangouts.js (pure, unit-tested).
// Design: docs/superpowers/specs/2026-10-14-plan-coordination-phase2-design.md

const JHB = 'Africa/Johannesburg';
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const makeInviteCode = () =>
  Array.from({ length: INVITE_CODE_LENGTH }, () => INVITE_ALPHABET[crypto.randomInt(INVITE_ALPHABET.length)]).join('');

/**
 * Tell `recipient` about friends who are free when they are — within their
 * daily allowance (2 a day, never the same friend twice), claimed in a
 * transaction so overlapping triggers can't double-send.
 */
async function notifyFreeMatch(recipient, aboutUids, word, day) {
  const logRef = db.collection('freeMatches').doc(recipient);
  const mention = await db.runTransaction(async (tx) => {
    const snap = await tx.get(logRef);
    const log = snap.exists ? snap.data() : null;
    const allowed = hg.freePushAllowance(log, aboutUids, day);
    if (allowed.length) tx.set(logRef, hg.freeLogAfter(log, allowed, day));
    return allowed;
  });
  if (!mention.length) return;
  const names = await Promise.all(mention.map(displayNameOf));
  const msg = hg.freeMatchMessage(names, word);
  await pushToUids([recipient], {
    title: msg.title,
    body: msg.body,
    data: { type: 'free_match' },
    collapseId: 'free-match',
    category: 'free',
    feedKey: `free-${day}`,
  });
}

// "I'm free tonight / this weekend" → friends free at the same time hear about
// each other: the setter about all of them, each of them about the setter.
exports.onFreeNowWritten = onDocumentWritten('freeNow/{uid}', async (event) => {
  const before = event.data.before && event.data.before.exists ? event.data.before.data() : null;
  const after = event.data.after && event.data.after.exists ? event.data.after.data() : null;
  if (!after) return; // cleared
  // Only a new or changed window (not a note edit or a viewers refresh).
  if (before && before.window === after.window && co.toMs(before.until) === co.toMs(after.until)) return;
  const uid = event.params.uid;
  const now = Date.now();
  try {
    const snap = await db.collection('freeNow').where('viewers', 'array-contains', uid).get();
    const others = snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
    const matched = hg.freeMatches({ uid, ...after }, others, now);
    if (!matched.length) return;
    const myDay = hg.dateKey(now, co.zoneOf(after.timeZone));
    await notifyFreeMatch(uid, matched, after.window === 'weekend' ? 'this weekend' : 'tonight', myDay);
    for (const other of others.filter((o) => matched.includes(o.uid))) {
      await notifyFreeMatch(other.uid, [uid], hg.overlapWord(after, other), hg.dateKey(now, co.zoneOf(other.timeZone)));
    }
  } catch (err) {
    logger.error('free match failed', uid, err && err.message ? err.message : err);
  }
});

// Thursdays 18:00: "What's the weekend plan?" to everyone without a plan this
// weekend (recorded per day, so a retry doesn't double-send).
exports.weeklyPlanPrompt = onSchedule({ schedule: '0 18 * * 4', timeZone: JHB }, async () => {
  const now = Date.now();
  const weekend = hg.weekendWindow(now, JHB);
  const day = hg.dateKey(now, JHB);
  const [plansSnap, freeSnap, usersSnap, sentSnap] = await Promise.all([
    db.collection('plans')
      .where('startAt', '>=', Timestamp.fromMillis(weekend.startMs))
      .where('startAt', '<', Timestamp.fromMillis(weekend.endMs))
      .get(),
    db.collection('freeNow').where('until', '>', Timestamp.fromMillis(now)).get(),
    db.collection('users').get(),
    db.collection('weeklyPrompts').doc(day).get(),
  ]);
  const busy = new Set();
  for (const d of plansSnap.docs) {
    const p = d.data();
    if (p.status !== 'cancelled') (p.participants || []).forEach((u) => busy.add(u));
  }
  const free = freeSnap.docs.map((d) => ({ uid: d.id, ...d.data() }));
  const sent = new Set((sentSnap.exists && sentSnap.data().uids) || []);
  const users = usersSnap.docs.map((d) => ({ uid: d.id, ...d.data() }));
  const logRef = db.collection('weeklyPrompts').doc(day);
  let count = 0;
  for (const u of hg.weeklyRecipients(users, busy, sent)) {
    try {
      const msg = hg.weeklyMessage(hg.freeFriendCount(u, free, weekend, now));
      await pushToUids([u.uid], {
        title: msg.title,
        body: msg.body,
        data: { type: 'weekly' },
        collapseId: 'weekly',
        category: 'weekly',
        feedKey: `weekly-${day}`,
      });
      await logRef.set({ uids: FieldValue.arrayUnion(u.uid) }, { merge: true });
      count++;
    } catch (err) {
      logger.error('weekly prompt failed', u.uid, err && err.message ? err.message : err);
    }
  }
  logger.info(`weekly prompt: ${count} sent, ${busy.size} already have weekend plans`);
});

// Enough people tapped "I'd go" → ask them to make it a plan (once per idea).
exports.onIdeaWritten = onDocumentWritten('ideas/{ideaId}', async (event) => {
  const after = event.data.after && event.data.after.exists ? event.data.after.data() : null;
  if (!hg.ideaPromptDue(after)) return;
  const ref = event.data.after.ref;
  const ideaId = event.params.ideaId;
  try {
    const idea = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists || !hg.ideaPromptDue(snap.data())) return null;
      tx.update(ref, { promptedAt: FieldValue.serverTimestamp() });
      return snap.data();
    });
    if (!idea) return;
    const msg = hg.ideaPromptMessage(idea);
    await pushToUids(idea.keen, {
      title: msg.title,
      body: msg.body,
      data: { type: 'idea_ready', ideaId },
      collapseId: `idea-${ideaId}`,
      category: 'ideas',
      feedKey: `idea-${ideaId}`,
    });
  } catch (err) {
    logger.error('idea prompt failed', ideaId, err && err.message ? err.message : err);
  }
});

/**
 * Make a squad's weekly plan for its next occurrence when that's within the
 * lead time and not made yet — the plan doc and `lastCreatedFor` in one
 * transaction, so the daily run and the trigger can't both make it.
 */
async function evaluateRecurring(recRef) {
  const now = Date.now();
  const planId = await db.runTransaction(async (tx) => {
    const snap = await tx.get(recRef);
    if (!snap.exists) return null;
    const rec = { id: snap.id, ...snap.data() };
    const due = hg.dueOccurrence(rec, now);
    if (!due) return null;
    const squadSnap = await tx.get(db.collection('squads').doc(String(rec.squadId)));
    if (!squadSnap.exists) return null;
    const planRef = db.collection('plans').doc();
    tx.set(planRef, {
      ...hg.recurringPlanFields(rec, squadSnap.data(), due.startMs),
      inviteCode: makeInviteCode(),
      createdAt: FieldValue.serverTimestamp(),
    });
    tx.update(recRef, { lastCreatedFor: due.dateKey, lastPlanId: planRef.id });
    return planRef.id;
  });
  if (planId) logger.info(`weekly plan ${recRef.id}: made ${planId}`);
  return planId;
}

// A weekly plan added or changed → its next one appears straight away if due.
exports.onRecurringPlanWritten = onDocumentWritten('recurringPlans/{recId}', async (event) => {
  if (!event.data.after || !event.data.after.exists) return;
  await evaluateRecurring(event.data.after.ref)
    .catch((err) => logger.error('weekly plan failed', event.params.recId, err && err.message ? err.message : err));
});

// Every morning: make any squad weekly plans that are now within their lead time.
exports.runRecurringPlans = onSchedule({ schedule: '0 7 * * *', timeZone: JHB }, async () => {
  const snap = await db.collection('recurringPlans').where('active', '==', true).get();
  for (const d of snap.docs) {
    await evaluateRecurring(d.ref)
      .catch((err) => logger.error('weekly plan failed', d.id, err && err.message ? err.message : err));
  }
});

// Nightly: clear "free" statuses that ended over an hour ago.
exports.cleanupFreeNow = onSchedule({ schedule: '0 4 * * *', timeZone: JHB }, async () => {
  const snap = await db.collection('freeNow').where('until', '<', Timestamp.fromMillis(Date.now() - co.HOUR)).get();
  for (let i = 0; i < snap.docs.length; i += 400) {
    const batch = db.batch();
    snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  if (snap.size) logger.info(`free now: cleared ${snap.size} ended statuses`);
});

// ── After the plan (Phase 3) ────────────────────────────────────────────────
// Did it happen, the recap, the album, chip in, streaks. The decisions live in
// afterplan.js (pure, unit-tested).
// Design: docs/superpowers/specs/2026-10-14-plan-coordination-phase3-design.md

// Every hour: "Did Sunday 5-a-side happen?" to the people who said yes, 2–24
// hours after a confirmed plan started (claimed once per plan).
exports.askDidItHappen = onSchedule('every 60 minutes', async () => {
  const now = Date.now();
  const snap = await db.collection('plans')
    .where('status', '==', 'confirmed')
    .where('startAt', '>=', Timestamp.fromMillis(now - 24 * co.HOUR))
    .where('startAt', '<=', Timestamp.fromMillis(now - ap.ASK_AFTER_MS))
    .get();
  for (const d of snap.docs) {
    try {
      if (!ap.recapAskDue(d.data(), now)) continue;
      const plan = await db.runTransaction(async (tx) => {
        const fresh = await tx.get(d.ref);
        if (!fresh.exists || !ap.recapAskDue(fresh.data(), Date.now())) return null;
        tx.update(d.ref, { happenedAskedAt: FieldValue.serverTimestamp() });
        return fresh.data();
      });
      if (!plan) continue;
      const msg = ap.didItHappenMessage(plan);
      await pushToUids(co.reminderRecipients(plan), {
        title: msg.title,
        body: msg.body,
        data: { type: 'did_it_happen', planId: d.id },
        collapseId: `recap-${d.id}`,
        category: 'recap',
        feedKey: `recap-${d.id}`,
      });
    } catch (err) {
      logger.error('did-it-happen ask failed', d.id, err && err.message ? err.message : err);
    }
  }
});

/**
 * Re-count a confirmed plan's "did it happen?" answers. The first time it
 * comes out as happened, the others hear about it (add your photos); any
 * change in the outcome recomputes the squad's and everyone's streaks.
 */
async function retallyHappened(planId, answeredBy) {
  const planRef = db.collection('plans').doc(planId);
  try {
    const res = await db.runTransaction(async (tx) => {
      const snap = await tx.get(planRef);
      if (!snap.exists) return null;
      const plan = snap.data();
      if (plan.status !== 'confirmed') return null;
      const members = await readMembers(tx, planRef);
      const { outcome, yes, no } = ap.happenedOutcome(members, plan.participants || []);
      const was = plan.happened || null;
      if (outcome === was && yes === plan.happenedYes && no === plan.happenedNo) return null;
      const firstYes = outcome === 'yes' && !plan.happenedAt;
      tx.update(planRef, {
        happened: outcome,
        happenedYes: yes,
        happenedNo: no,
        ...(firstYes ? { happenedAt: FieldValue.serverTimestamp() } : {}),
      });
      const answered = members.filter((m) => m.happened === true || m.happened === false).map((m) => m.uid);
      return { plan: { ...plan, happened: outcome }, changed: outcome !== was, firstYes, answered };
    });
    if (!res) return;
    if (res.firstYes) {
      const name = await displayNameOf(answeredBy);
      const msg = ap.happenedMessage(res.plan, name);
      await pushToUids((res.plan.participants || []).filter((u) => !res.answered.includes(u)), {
        title: msg.title,
        body: msg.body,
        data: { type: 'happened', planId },
        collapseId: `recap-${planId}`,
        category: 'recap',
        feedKey: `recap-${planId}`,
      });
    }
    if (res.changed) await recomputeStats(res.plan);
  } catch (err) {
    logger.error('did-it-happen tally failed', planId, err && err.message ? err.message : err);
  }
}

/** Streaks after a plan's outcome changed: its squad's, and each person's in it. */
async function recomputeStats(plan) {
  if (plan.squadId) await recomputeSquadStats(String(plan.squadId));
  for (const uid of plan.participants || []) await recomputeUserStats(uid);
}

async function recomputeSquadStats(squadId) {
  try {
    const squadRef = db.collection('squads').doc(squadId);
    const squadSnap = await squadRef.get();
    if (!squadSnap.exists) return;
    const squad = squadSnap.data();
    const now = Date.now();
    const snap = await db.collection('plans').where('squadId', '==', squadId).get();
    const plans = snap.docs.map((d) => d.data())
      .filter((p) => p.status === 'confirmed')
      .map((p) => ({ startMs: co.toMs(p.startAt) ?? co.toMs(p.dateTimestamp), happened: p.happened || null }))
      .filter((p) => p.startMs != null && p.startMs <= now)
      .sort((a, b) => a.startMs - b.startMs);
    const stats = ap.squadStreak(plans);
    const prev = (squad.stats && squad.stats.streak) || 0;
    await squadRef.update({
      stats: {
        happened: stats.happened,
        streak: stats.streak,
        bestStreak: stats.bestStreak,
        lastHappenedAt: stats.lastHappenedMs ? Timestamp.fromMillis(stats.lastHappenedMs) : null,
      },
    });
    const milestone = ap.streakMilestone(prev, stats.streak);
    if (milestone) {
      const msg = ap.streakMessage(squad.name || 'your squad', milestone);
      await pushToUids(squad.members || [], {
        title: msg.title,
        body: msg.body,
        data: { type: 'streak', squadId },
        collapseId: `streak-${squadId}`,
        category: 'recap',
        feedKey: `streak-${squadId}`,
      });
    }
  } catch (err) {
    logger.error('squad stats failed', squadId, err && err.message ? err.message : err);
  }
}

async function recomputeUserStats(uid) {
  try {
    const now = Date.now();
    const snap = await db.collection('plans').where('participants', 'array-contains', uid).get();
    const happened = snap.docs.filter((d) => d.data().happened === 'yes');
    const memberSnaps = happened.length
      ? await db.getAll(...happened.map((d) => d.ref.collection('members').doc(uid)))
      : [];
    const thisYear = co.zonedParts(now, JHB).y;
    const weeks = [];
    let count = 0;
    let yearCount = 0;
    happened.forEach((d, i) => {
      const p = d.data();
      const member = memberSnaps[i] && memberSnaps[i].exists ? memberSnaps[i].data() : null;
      if (!ap.attended(p, member, uid)) return;
      const start = co.toMs(p.startAt) ?? co.toMs(p.dateTimestamp);
      if (start == null) return;
      const tz = co.zoneOf(p.timeZone);
      count++;
      if (co.zonedParts(start, tz).y === thisYear) yearCount++;
      weeks.push(ap.weekIndex(start, tz));
    });
    const streak = ap.weekStreak(weeks, now, JHB);
    await db.collection('userStats').doc(uid).set({
      happened: count,
      thisYear: yearCount,
      weekStreak: streak.streak,
      bestWeekStreak: streak.best,
      updatedAt: FieldValue.serverTimestamp(),
    });
  } catch (err) {
    logger.error('user stats failed', uid, err && err.message ? err.message : err);
  }
}

// Someone added a photo to a plan's album → the others hear (one row per plan).
exports.onMomentCreated = onDocumentCreated('plans/{planId}/moments/{momentId}', async (event) => {
  const m = (event.data && event.data.data()) || {};
  const planId = event.params.planId;
  // Photos picked together arrive as one batch: the first one speaks for all of them.
  if (Number(m.batchIndex) > 0) return;
  // Moment-drop photos: everyone was told about the drop already; no "added a photo" storm.
  if (m.drop) return;
  try {
    const snap = await db.collection('plans').doc(planId).get();
    if (!snap.exists) return;
    const plan = snap.data();
    const name = await displayNameOf(m.uploadedBy);
    const msg = ap.albumMessage(plan, name, Math.max(1, Math.min(20, Number(m.batchSize) || 1)));
    await pushToUids((plan.participants || []).filter((u) => u !== m.uploadedBy), {
      title: msg.title,
      body: msg.body,
      data: { type: 'album', planId },
      collapseId: `album-${planId}`,
      category: 'recap',
      feedKey: `album-${planId}`,
    });
  } catch (err) {
    logger.error('album push failed', planId, err && err.message ? err.message : err);
  }
});

// ── Moment drop (Phase 5) ───────────────────────────────────────────────────
// Every 5 minutes: confirmed plans under way get a random drop time (20–150
// min in); once it passes, everyone going hears "2 minutes to snap it". Picked
// and sent in transactions, so overlapping runs never double up.
exports.momentDrops = onSchedule('every 5 minutes', async () => {
  const now = Date.now();
  const snap = await db.collection('plans')
    .where('status', '==', 'confirmed')
    .where('startAt', '>=', Timestamp.fromMillis(now - p5.DROP_LATEST))
    .where('startAt', '<=', Timestamp.fromMillis(now))
    .get();
  for (const doc of snap.docs) {
    try {
      const fire = await db.runTransaction(async (tx) => {
        const fresh = await tx.get(doc.ref);
        const plan = fresh.exists ? fresh.data() : null;
        const t = Date.now();
        if (!p5.dropEligible(plan, t)) return null;
        let dropAt = co.toMs(plan.dropAt);
        if (dropAt == null) {
          dropAt = p5.pickDropAt(co.toMs(plan.startAt) ?? co.toMs(plan.dateTimestamp), t, Math.random());
          if (dropAt == null) return null;
          if (dropAt > t) {
            tx.update(doc.ref, { dropAt: Timestamp.fromMillis(dropAt) });
            return null;
          }
        }
        if (dropAt > t) return null;
        const dropId = `d${dropAt}`;
        tx.update(doc.ref, { dropAt: Timestamp.fromMillis(dropAt), dropSentAt: FieldValue.serverTimestamp(), dropId });
        return { plan, dropId };
      });
      if (!fire) continue;
      const msg = p5.dropMessage(fire.plan);
      await pushToUids(p5.dropRecipients(fire.plan), {
        title: msg.title,
        body: msg.body,
        data: { type: 'moment_drop', planId: doc.id, dropId: fire.dropId },
        collapseId: `drop-${doc.id}`,
        category: 'drops',
        feedKey: `drop-${doc.id}`,
        live: true,
      });
    } catch (err) {
      logger.error('moment drop failed', doc.id, err && err.message ? err.message : err);
    }
  }
});

// The host nudges whoever hasn't chipped in yet — once a day per plan.
exports.remindChipIn = onCall(async (request) => {
  const uid = request.auth && request.auth.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  const planId = String((request.data && request.data.planId) || '');
  if (!planId) throw new HttpsError('invalid-argument', 'Which plan?');
  const planRef = db.collection('plans').doc(planId);
  const remRef = db.collection('chipInReminders').doc(planId);
  const now = Date.now();
  const res = await db.runTransaction(async (tx) => {
    const [snap, rem] = await Promise.all([tx.get(planRef), tx.get(remRef)]);
    if (!snap.exists) throw new HttpsError('not-found', 'Plan not found.');
    const plan = snap.data();
    if (plan.createdBy !== uid) throw new HttpsError('permission-denied', 'Only the host can send reminders.');
    if (!plan.chipIn || !plan.chipIn.amount) throw new HttpsError('failed-precondition', 'Set up chip in first.');
    const last = rem.exists ? co.toMs(rem.data().at) : null;
    if (last != null && now - last < 24 * co.HOUR) throw new HttpsError('resource-exhausted', 'You already reminded everyone today.');
    const members = await readMembers(tx, planRef);
    const unpaid = ap.chipInUnpaid(plan, members);
    if (unpaid.length) tx.set(remRef, { at: Timestamp.fromMillis(now) });
    return { plan, unpaid };
  });
  if (!res.unpaid.length) return { reminded: 0 };
  const hostName = await displayNameOf(uid);
  const msg = ap.chipInReminderMessage(res.plan, hostName, ap.chipInShare(res.plan.chipIn, ap.chipInGoing(res.plan).length));
  await pushToUids(res.unpaid, {
    title: msg.title,
    body: msg.body,
    data: { type: 'chip_in', planId },
    collapseId: `chipin-${planId}`,
    category: 'chipIn',
    feedKey: `chipin-${planId}`,
  });
  return { reminded: res.unpaid.length };
});

// ── SOS ─────────────────────────────────────────────────────────────────────
// Design: docs/superpowers/specs/2026-10-11-sos-contacts-design.md

// Someone asked you to be their SOS contact / you accepted theirs.
exports.onSosLinkWritten = onDocumentWritten('sosLinks/{linkId}', async (event) => {
  const before = event.data.before && event.data.before.exists ? event.data.before.data() : null;
  const after = event.data.after && event.data.after.exists ? event.data.after.data() : null;
  if (!after) return;
  if (!before && after.status === 'pending') {
    await pushToUids([after.contactId], {
      title: 'SOS contact request',
      body: `${after.ownerName || 'A friend'} asked you to be one of their SOS contacts. If they're ever in trouble, you'll see where they are.`,
      data: { type: 'sos_request' },
    });
  } else if (before && before.status !== 'accepted' && after.status === 'accepted') {
    await pushToUids([after.ownerId], {
      title: 'SOS contact added',
      body: `${after.contactName || 'Your friend'} is now one of your SOS contacts.`,
      data: { type: 'sos_contacts' },
    });
  }
});

// An SOS was raised → the loudest push we can send, to every listed contact.
exports.onSosAlertCreated = onDocumentCreated('sosAlerts/{alertId}', async (event) => {
  const a = (event.data && event.data.data()) || {};
  const alertId = event.params.alertId;
  logger.warn(`SOS raised ${alertId} by ${a.ownerId} to ${(a.contacts || []).length} contact(s)`);
  await pushToUids(a.contacts || [], {
    title: `SOS from ${a.ownerName || 'your friend'}`,
    body: `${a.ownerName || 'They'} needs help. Tap to see their live location.`,
    data: { type: 'sos', alertId },
    collapseId: `sos-${alertId}`,
    urgent: true,
  });
});

// Someone's coming → tell the person in trouble. Ended → tell the contacts.
exports.onSosAlertUpdated = onDocumentUpdated('sosAlerts/{alertId}', async (event) => {
  const before = (event.data.before && event.data.before.data()) || {};
  const after = (event.data.after && event.data.after.data()) || {};
  const alertId = event.params.alertId;
  if (before.status === 'active' && after.status === 'resolved') {
    await pushToUids(after.contacts || [], {
      title: `${after.ownerName || 'Your friend'} is safe`,
      body: 'They ended their SOS.',
      data: { type: 'sos_resolved', alertId },
      collapseId: `sos-${alertId}`,
      live: true, // they got the alarm; the all-clear gets through quiet hours too
    });
    return;
  }
  const was = before.acks || {};
  const now = after.acks || {};
  const coming = Object.keys(now).filter((u) => now[u] === 'coming' && was[u] !== 'coming');
  for (const uid of coming) {
    const name = await displayNameOf(uid);
    await pushToUids([after.ownerId], {
      title: `${name} is on the way`,
      body: 'Stay where you are if it’s safe.',
      data: { type: 'sos_ack', alertId },
      urgent: true,
    });
  }
});

// chats/{roomId}/messages/{id} created → notify plan participants except sender.
// roomId is the planId (chat.tsx: ROOM_ID = planId || 'global'). collapseId keeps
// a busy chat from stacking one notification per message.
exports.onChatMessage = onDocumentCreated(
  'chats/{roomId}/messages/{messageId}',
  async (event) => {
    const roomId = event.params.roomId;
    if (!roomId || roomId === 'global') return; // never notify the whole world
    const msg = event.data && event.data.data();
    if (!msg) return;
    const senderId = msg.senderId;
    const preview = String(
      msg.text || (msg.type === 'gif' ? 'GIF' : msg.type === 'image' ? 'Photo'
        : msg.type === 'voice' ? p5.voicePreview(msg.durationMs) : '')
    ).slice(0, 140);

    // Direct message → notify the other participant only.
    if (roomId.startsWith('dm__')) {
      const roomSnap = await db.collection('chats').doc(roomId).get();
      const participants = (roomSnap.exists && roomSnap.data().participants) || [];
      const recipients = participants.filter((u) => u !== senderId);
      if (recipients.length === 0) return;
      await pushToUids(recipients, {
        title: msg.senderName || 'New message',
        body: preview,
        data: { type: 'dm', roomId },
        collapseId: `dm-${roomId}`,
        category: 'messages',
        feedKey: `dm-${roomId}`,
        muteKey: roomId,
      });
      return;
    }

    // Plan chat → notify plan participants except the sender.
    const planSnap = await db.collection('plans').doc(roomId).get();
    if (!planSnap.exists) return;
    const plan = planSnap.data() || {};
    const recipients = (plan.participants || []).filter((u) => u !== senderId);
    if (recipients.length === 0) return;
    await pushToUids(recipients, {
      title: plan.title || 'New message',
      body: `${msg.senderName || 'Someone'}: ${preview}`,
      data: { type: 'chat', planId: roomId },
      collapseId: `chat-${roomId}`,
      category: 'messages',
      feedKey: `chat-${roomId}`,
      muteKey: roomId,
    });
  }
);

// ── Link previews (Phase 4) ─────────────────────────────────────────────────
// quorums.co.za/join/<code> goes through sharePage (Hosting rewrite): the site's
// own HTML shell with this plan's Open Graph tags, so WhatsApp & co. show a card
// ("Braai at Zoo Lake · Sat 18 Oct · 4 of 6 in") instead of a bare link. The
// image is ogImage: a 1200×630 PNG drawn with the site's fonts. Text + layout
// live in ./og (pure); Hosting's CDN serves repeats.
const og = require('./og');

// Fetched fresh each time (Hosting serves it from its CDN): a cached shell could
// point at the previous deploy's script files and load a blank page.
async function siteShell() {
  const resp = await fetch(`${og.SITE}/spa`, { headers: { 'User-Agent': 'quorum-share-preview' } });
  if (!resp.ok) throw new Error(`shell ${resp.status}`);
  const html = await resp.text();
  if (!html.includes('id="root"')) throw new Error('shell without root');
  return html;
}

async function planByInviteCode(code) {
  if (!code) return null;
  const snap = await db.collection('plans').where('inviteCode', '==', code).limit(1).get();
  return snap.empty ? null : { id: snap.docs[0].id, ...snap.docs[0].data() };
}

exports.sharePage = onRequest({ memory: '256MiB', maxInstances: 10 }, async (req, res) => {
  const parts = String(req.path || '').split('/').filter(Boolean);
  let meta = {};
  try {
    if (parts[0] === 'wrapped') {
      const shareId = og.cleanShareId(parts[1]);
      const w = await wrappedByShareId(shareId);
      if (w) {
        const t = p4.wrappedShareText(w.name, w.year, w);
        meta = { title: t.title, description: t.description, url: `${og.SITE}/wrapped/${shareId}`, image: `${og.SITE}/og/wrapped/${shareId}.png?v=${w.happened}` };
      }
    }
    if (parts[0] === 'join') {
      const code = og.cleanCode(parts[1]);
      const plan = await planByInviteCode(code);
      if (plan) {
        const p = og.planPreview(plan);
        const v = p.card ? `${p.card.yes}-${p.card.needed}-${p.card.on ? 1 : 0}` : '';
        meta = { title: p.title, description: p.description, url: `${og.SITE}/join/${code}`, ...(p.card ? { image: `${og.SITE}/og/join/${code}.png?v=${v}` } : {}) };
      }
    }
  } catch (err) {
    logger.warn('sharePage meta', err && err.message ? err.message : err);
  }
  let shell;
  try {
    shell = await siteShell();
  } catch (err) {
    logger.error('sharePage shell', err && err.message ? err.message : err);
    res.redirect(302, `${og.SITE}/`);
    return;
  }
  // CDN only (cleared on every deploy); browsers always re-check.
  res.set('Cache-Control', 'public, max-age=0, s-maxage=3600');
  res.status(200).type('html').send(og.injectMeta(shell, meta));
});

exports.ogImage = onRequest({ memory: '512MiB', maxInstances: 10 }, async (req, res) => {
  const m = String(req.path || '').match(/^\/og\/join\/([A-Za-z0-9]{4,16})\.png$/);
  const wm = String(req.path || '').match(/^\/og\/wrapped\/([A-Za-z0-9]{10,24})\.png$/);
  // Tall cards for WhatsApp Status / Instagram stories: the invite, or the recap once it happened.
  const sm = String(req.path || '').match(/^\/og\/story\/(recap\/)?([A-Za-z0-9]{4,16})\.png$/);
  if (sm) {
    try {
      const code = og.cleanCode(sm[2]);
      const plan = code ? await planByInviteCode(code) : null;
      if (!plan || plan.surpriseFor) { res.redirect(302, og.GENERIC.image); return; }
      const { renderPng } = require('./ogRender');
      let tree;
      if (sm[1] && plan.happened === 'yes' && plan.id) {
        const ref = db.collection('plans').doc(plan.id);
        const members = (await ref.collection('members').get()).docs.map((d) => ({ uid: d.id, ...d.data() }));
        const went = (plan.participants || []).filter((u) => ap.attended(plan, members.find((x) => x.uid === u), u)).length;
        const photos = (await ref.collection('moments').count().get()).data().count || 0;
        tree = og.recapStoryCard(og.recapOf(plan, went, photos));
      } else {
        tree = og.storyCard(og.planPreview(plan).card, code);
      }
      const png = await renderPng(tree, 1080, 1920);
      res.set('Cache-Control', 'public, max-age=600, s-maxage=3600');
      res.status(200).type('png').send(png);
    } catch (err) {
      logger.error('ogImage story', err && err.message ? err.message : err);
      res.redirect(302, og.GENERIC.image);
    }
    return;
  }
  if (wm) {
    try {
      const w = await wrappedByShareId(og.cleanShareId(wm[1]));
      if (!w) { res.redirect(302, og.GENERIC.image); return; }
      const { renderPng } = require('./ogRender');
      const png = await renderPng(og.wrappedCard(w));
      res.set('Cache-Control', 'public, max-age=600, s-maxage=3600');
      res.status(200).type('png').send(png);
    } catch (err) {
      logger.error('ogImage wrapped', err && err.message ? err.message : err);
      res.redirect(302, og.GENERIC.image);
    }
    return;
  }
  try {
    const plan = m ? await planByInviteCode(og.cleanCode(m[1])) : null;
    if (!plan || plan.surpriseFor) {
      res.redirect(302, og.GENERIC.image);
      return;
    }
    const { renderPng } = require('./ogRender');
    const png = await renderPng(og.planCard(og.planPreview(plan).card));
    res.set('Cache-Control', 'public, max-age=600, s-maxage=3600');
    res.status(200).type('png').send(png);
  } catch (err) {
    logger.error('ogImage', err && err.message ? err.message : err);
    res.redirect(302, og.GENERIC.image);
  }
});

// ── Running balances (Phase 5) ──────────────────────────────────────────────
// What you owe and are owed across your plans with chip in, per person.
exports.myBalances = onCall(async (req) => {
  const uid = req.auth && req.auth.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  const snap = await db.collection('plans').where('participants', 'array-contains', uid).get();
  const entries = [];
  for (const d of snap.docs) {
    const plan = d.data();
    if (!plan.chipIn || !(Number(plan.chipIn.amount) > 0) || plan.status === 'cancelled') continue;
    const members = (await d.ref.collection('members').get()).docs.map((m) => ({ uid: m.id, ...m.data() }));
    const going = ap.chipInGoing(plan);
    entries.push({
      planId: d.id, title: String(plan.title || 'A plan').slice(0, 80), host: plan.createdBy,
      payTo: String(plan.chipIn.payTo || '').slice(0, 200), share: ap.chipInShare(plan.chipIn, going.length),
      unpaid: ap.chipInUnpaid(plan, members),
    });
  }
  const people = p5.balances(entries, uid);
  const names = await Promise.all(people.map((p) => displayNameOf(p.uid)));
  return { people: people.map((p, i) => ({ ...p, name: names[i] })) };
});

// ── Playlist for a plan (Phase 5) ───────────────────────────────────────────
// Names a Spotify / YouTube / Deezer playlist and finds its cover (oEmbed), so
// the plan's card shows more than a bare link. Apple Music links work without.
exports.playlistInfo = onCall(async (req) => {
  if (!(req.auth && req.auth.uid)) throw new HttpsError('unauthenticated', 'Sign in first.');
  const url = String((req.data && req.data.url) || '').trim();
  const service = p5.playlistService(url);
  if (!service) throw new HttpsError('invalid-argument', 'That isn’t a Spotify, YouTube, Apple Music or Deezer link.');
  const endpoint = p5.oembedUrl(url, service);
  if (!endpoint) return { service, title: null, image: null };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const resp = await fetch(endpoint, { signal: ctrl.signal, headers: { 'User-Agent': 'QuorumApp/1.0 (+https://quorums.co.za)' } });
    if (!resp.ok) return { service, title: null, image: null };
    return { service, ...p5.playlistMeta(await resp.json()) };
  } catch {
    return { service, title: null, image: null };
  } finally {
    clearTimeout(timer);
  }
});

// ── People you may know (Phase 4) ───────────────────────────────────────────
// People you've been at plans with this past year, and friends of your friends,
// minus friends, blocks, pending requests and the ones you dismissed. Ranking
// lives in ./phase4 (pure).
const p4 = require('./phase4');

exports.suggestFriends = onCall(async (req) => {
  const uid = req.auth && req.auth.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  const users = db.collection('users');
  const [meSnap, privSnap, plansSnap] = await Promise.all([
    users.doc(uid).get(),
    users.doc(uid).collection('private').doc('info').get(),
    db.collection('plans').where('participants', 'array-contains', uid).get(),
  ]);
  const me = meSnap.data() || {};
  const since = Date.now() - 365 * p4.DAY;
  const plans = plansSnap.docs
    .map((d) => d.data())
    .filter((p) => (co.toMs(p.startAt) ?? co.toMs(p.dateTimestamp) ?? co.toMs(p.createdAt) ?? 0) >= since)
    .map((p) => p.participants || []);
  const myFriends = (me.friends || []).slice(0, 150);
  const friendDocs = myFriends.length ? await db.getAll(...myFriends.map((f) => users.doc(f))) : [];
  const input = {
    me: uid,
    myFriends,
    myBlocked: me.blockedUsers || [],
    myRequests: me.friendRequests || [],
    dismissed: (privSnap.data() || {}).dismissedSuggestions || [],
    plans,
    friendsOfFriends: Object.fromEntries(friendDocs.filter((d) => d.exists).map((d) => [d.id, (d.data().friends || []).slice(0, 500)])),
  };
  // First pass picks who to look up; the second checks their side (blocks, requests).
  const pool = p4.rankSuggestions(input, 40);
  if (!pool.length) return { suggestions: [] };
  const docs = await db.getAll(...pool.map((s) => users.doc(s.uid)));
  const profiles = Object.fromEntries(docs.filter((d) => d.exists).map((d) => [d.id, d.data()]));
  const ranked = p4.rankSuggestions({ ...input, profiles }, 10);
  return {
    suggestions: ranked.map((s) => {
      const p = profiles[s.uid] || {};
      return {
        uid: s.uid, reason: s.reason, sharedPlans: s.sharedPlans, mutual: s.mutual,
        displayName: p.displayName || '', username: p.username || '',
        avatarUrl: p.avatarUrl || null, avatarGifUrl: p.avatarGifUrl || null, avatarStillUrl: p.avatarStillUrl || null,
        decorationId: p.decorationId || null,
      };
    }),
  };
});

// ── Weather (Phase 4) ───────────────────────────────────────────────────────
// MET Norway Locationforecast (free; commercial use allowed with credit —
// "Weather: MET Norway" shows next to it). Forecasts are cached per ~1 km in
// weatherCache until MET's Expires time. Choosing + wording live in ./phase4.
const MET_UA = 'QuorumApp/1.0 (+https://quorums.co.za)';

async function forecastFor(lat, lng) {
  const la = Math.round(lat * 100) / 100;
  const lo = Math.round(lng * 100) / 100;
  const ref = db.collection('weatherCache').doc(`${la}_${lo}`);
  const hit = await ref.get();
  if (hit.exists && (hit.data().expiresMs || 0) > Date.now()) return hit.data().rows || [];
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const resp = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${la}&lon=${lo}`, {
      headers: { 'User-Agent': MET_UA }, signal: ctrl.signal,
    }).finally(() => clearTimeout(timer));
    if (!resp.ok) throw new Error(`met ${resp.status}`);
    const rows = p4.trimForecast(((await resp.json()).properties || {}).timeseries);
    const expires = Date.parse(resp.headers.get('expires') || '');
    const expiresMs = Math.max(Date.now() + 30 * 60 * 1000, Number.isFinite(expires) ? expires : 0);
    await ref.set({ rows, expiresMs, fetchedAt: FieldValue.serverTimestamp() });
    return rows;
  } catch (err) {
    logger.warn('weather fetch failed', la, lo, err && err.message ? err.message : err);
    return hit.exists ? hit.data().rows || [] : [];
  }
}

/** The forecast for a plan's start, for people who can see the plan. */
exports.planWeather = onCall(async (req) => {
  const uid = req.auth && req.auth.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  const planId = String((req.data && req.data.planId) || '');
  if (!planId) throw new HttpsError('invalid-argument', 'Which plan?');
  const snap = await db.collection('plans').doc(planId).get();
  if (!snap.exists) throw new HttpsError('not-found', 'Plan not found.');
  const plan = snap.data();
  if (!plan.isPublic && !(plan.participants || []).includes(uid)) throw new HttpsError('permission-denied', 'Not your plan.');
  const where = p4.planCoords(plan);
  const start = co.toMs(plan.startAt) ?? co.toMs(plan.dateTimestamp);
  if (!where || !p4.forecastable(start)) return { forecast: null };
  const forecast = p4.pickForecast(await forecastFor(where.lat, where.lng), start);
  return { forecast, source: 'MET Norway' };
});

/** Once, the afternoon before: rain (or storms, snow) at the start → tell everyone in it. */
exports.weatherHeadsUp = onSchedule({ schedule: '0 16 * * *', timeZone: 'Africa/Johannesburg' }, async () => {
  const now = Date.now();
  const snap = await db.collection('plans')
    .where('startAt', '>=', Timestamp.fromMillis(now + 18 * co.HOUR))
    .where('startAt', '<=', Timestamp.fromMillis(now + 42 * co.HOUR))
    .get();
  for (const d of snap.docs) {
    const plan = d.data();
    try {
      if (plan.weatherWarnedAt || !['pending', 'confirmed'].includes(plan.status)) continue;
      const where = p4.planCoords(plan);
      const start = co.toMs(plan.startAt);
      if (!where || start == null) continue;
      const w = p4.pickForecast(await forecastFor(where.lat, where.lng), start);
      if (!w || !w.wet) continue;
      await d.ref.update({ weatherWarnedAt: FieldValue.serverTimestamp() });
      const msg = p4.weatherHeadsUpMessage(plan, w, co.formatTime(start, plan.timeZone));
      // Everyone in it, deciders included: rain may change their answer.
      await pushToUids([...new Set(plan.participants || [])], {
        title: msg.title,
        body: msg.body,
        data: { type: 'weather', planId: d.id },
        collapseId: `weather-${d.id}`,
        category: 'weather',
        feedKey: `weather-${d.id}`,
      });
    } catch (err) {
      logger.error('weather heads-up failed', d.id, err && err.message ? err.message : err);
    }
  }
});

// ── Pick a place together (Phase 4) ─────────────────────────────────────────
// The host shortlists 2–10 places; everyone in the plan swipes yes/no (their own
// member record: swipes {placeId: bool}); the first place to reach the yeses
// needed becomes the plan's place. Rules in ./phase4 (pure).
const placeOnPlan = (o) => ({
  location: `${o.name}${o.address ? `, ${o.address}` : ''}`.slice(0, 150),
  lat: o.lat,
  lng: o.lng,
  place: { placeId: o.placeId, name: o.name, address: o.address || '', lat: o.lat, lng: o.lng, photoRef: o.photoRef || null, source: 'google', featured: false },
});

exports.startPlacePick = onCall(async (req) => {
  const uid = req.auth && req.auth.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  const planId = String((req.data && req.data.planId) || '');
  if (!planId) throw new HttpsError('invalid-argument', 'Which plan?');
  const cancel = !!(req.data && req.data.cancel);
  const options = cancel ? [] : p4.validPickOptions(req.data && req.data.options);
  if (!cancel && !options) throw new HttpsError('invalid-argument', 'Pick 2 to 10 places.');
  const planRef = db.collection('plans').doc(planId);
  const plan = await db.runTransaction(async (tx) => {
    const snap = await tx.get(planRef);
    if (!snap.exists) throw new HttpsError('not-found', 'Plan not found.');
    const p = snap.data();
    if (p.createdBy !== uid && !(p.admins || []).includes(uid)) throw new HttpsError('permission-denied', 'Only the host can do that.');
    const members = await tx.get(planRef.collection('members'));
    // A fresh shortlist starts everyone's swipes from scratch.
    for (const m of members.docs) if (m.data().swipes) tx.update(m.ref, { swipes: FieldValue.delete() });
    tx.update(planRef, cancel
      ? { pickPlace: FieldValue.delete(), pickPlaceMatch: FieldValue.delete() }
      : { pickPlace: { options, startedBy: uid, startedAt: FieldValue.serverTimestamp() }, pickPlaceMatch: FieldValue.delete() });
    return p;
  });
  if (cancel) return { ok: true };
  if (new Set(plan.participants || []).size <= 1) await retallyPick(planId);
  const msg = p4.pickStartMessage(plan, options.length, await displayNameOf(uid));
  await pushToUids((plan.participants || []).filter((u) => u !== uid), {
    title: msg.title,
    body: msg.body,
    data: { type: 'place_pick', planId },
    collapseId: `pick-${planId}`,
    category: 'votes',
    feedKey: `pick-${planId}`,
  });
  return { ok: true, options: options.length };
});

async function retallyPick(planId) {
  const planRef = db.collection('plans').doc(planId);
  try {
    const res = await db.runTransaction(async (tx) => {
      const snap = await tx.get(planRef);
      if (!snap.exists) return null;
      const plan = snap.data();
      const pick = plan.pickPlace;
      if (!pick || !Array.isArray(pick.options) || plan.pickPlaceMatch) return null;
      const members = await readMembers(tx, planRef);
      const m = p4.placeMatch(pick.options, members, plan.participants, p4.pickNeeded(plan));
      if (!m) return null;
      const option = pick.options.find((o) => o.placeId === m.placeId);
      tx.update(planRef, { ...placeOnPlan(option), pickPlaceMatch: { placeId: m.placeId, yes: m.yes, at: FieldValue.serverTimestamp() } });
      return { plan, option, yes: m.yes };
    });
    if (!res) return;
    const msg = p4.pickMatchMessage(res.plan, res.option, res.yes);
    await pushToUids([...new Set(res.plan.participants || [])], {
      title: msg.title,
      body: msg.body,
      data: { type: 'place_match', planId },
      collapseId: `pick-${planId}`,
      category: 'votes',
      feedKey: `pick-${planId}`,
    });
  } catch (err) {
    logger.error('pick retally failed', planId, err && err.message ? err.message : err);
  }
}

// ── Lift club (Phase 4) ─────────────────────────────────────────────────────
// Drivers offer seats on their own member record; seats are claimed here so a
// car never overfills (first come, first served). Rules in ./phase4 (pure).
exports.claimSeat = onCall(async (req) => {
  const uid = req.auth && req.auth.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  const planId = String((req.data && req.data.planId) || '');
  const driverUid = String((req.data && req.data.driverUid) || '');
  if (!planId || !driverUid) throw new HttpsError('invalid-argument', 'Which lift?');
  const planRef = db.collection('plans').doc(planId);
  const res = await db.runTransaction(async (tx) => {
    const snap = await tx.get(planRef);
    if (!snap.exists) throw new HttpsError('not-found', 'Plan not found.');
    const plan = snap.data();
    const people = plan.participants || [];
    if (!people.includes(uid)) throw new HttpsError('permission-denied', 'Join the plan first.');
    if (driverUid === uid || !people.includes(driverUid)) throw new HttpsError('invalid-argument', 'That lift isn\u2019t in this plan.');
    const members = await readMembers(tx, planRef);
    const me = members.find((m) => m.uid === uid);
    if (p4.rideOffer(me)) throw new HttpsError('failed-precondition', 'You\u2019re driving.');
    if (me && me.rideWith === driverUid) return { plan, left: p4.seatsLeft(members, driverUid), already: true };
    if (!p4.rideOffer(members.find((m) => m.uid === driverUid))) throw new HttpsError('failed-precondition', 'They\u2019re not driving.');
    const left = p4.seatsLeft(members, driverUid);
    if (left < 1) throw new HttpsError('resource-exhausted', 'That car is full.');
    tx.set(planRef.collection('members').doc(uid), {
      rideWith: driverUid, rideWithAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    return { plan, left: left - 1 };
  });
  if (!res.already) {
    const msg = p4.seatTakenMessage(res.plan, await displayNameOf(uid), res.left);
    await pushToUids([driverUid], {
      title: msg.title, body: msg.body, data: { type: 'lift_seat', planId },
      collapseId: `lift-${planId}`, category: 'lifts', feedKey: `lift-${planId}`,
    });
  }
  return { left: res.left };
});

exports.leaveSeat = onCall(async (req) => {
  const uid = req.auth && req.auth.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  const planId = String((req.data && req.data.planId) || '');
  if (!planId) throw new HttpsError('invalid-argument', 'Which plan?');
  const planRef = db.collection('plans').doc(planId);
  const myRef = planRef.collection('members').doc(uid);
  const res = await db.runTransaction(async (tx) => {
    const [snap, mine] = await Promise.all([tx.get(planRef), tx.get(myRef)]);
    const driver = mine.exists ? mine.data().rideWith : null;
    if (!driver) return null;
    tx.update(myRef, { rideWith: FieldValue.delete(), rideWithAt: FieldValue.delete() });
    return { plan: snap.exists ? snap.data() : {}, driver };
  });
  if (res) {
    await pushToUids([res.driver], {
      title: res.plan.title || 'Your plan', body: `${await displayNameOf(uid)} doesn\u2019t need your lift anymore`,
      data: { type: 'lift_seat', planId }, collapseId: `lift-${planId}`, category: 'lifts', feedKey: `lift-${planId}`,
    });
  }
  return { ok: true };
});

/** After a driver's offer changes: whoever no longer fits is let go and told. */
async function reconcileRides(planId, driverUid) {
  const planRef = db.collection('plans').doc(planId);
  try {
    const res = await db.runTransaction(async (tx) => {
      const snap = await tx.get(planRef);
      if (!snap.exists) return null;
      const members = await readMembers(tx, planRef);
      const driver = members.find((m) => m.uid === driverUid);
      const bumped = p4.bumpedPassengers(members, driverUid);
      for (const u of bumped) tx.update(planRef.collection('members').doc(u), { rideWith: FieldValue.delete(), rideWithAt: FieldValue.delete() });
      // Driving now: not anyone's passenger any more.
      if (p4.rideOffer(driver) && driver.rideWith) {
        tx.update(planRef.collection('members').doc(driverUid), { rideWith: FieldValue.delete(), rideWithAt: FieldValue.delete() });
      }
      return { plan: snap.data(), bumped, stopped: !p4.rideOffer(driver) };
    });
    if (!res || !res.bumped.length) return;
    const msg = p4.seatGoneMessage(res.plan, await displayNameOf(driverUid), res.stopped);
    await pushToUids(res.bumped, {
      title: msg.title, body: msg.body, data: { type: 'lift_gone', planId },
      collapseId: `lift-${planId}`, category: 'lifts', feedKey: `lift-${planId}`,
      live: p5.isLive(res.plan, Date.now()),
    });
  } catch (err) {
    logger.error('ride reconcile failed', planId, err && err.message ? err.message : err);
  }
}

// ── "On this day" memories (Phase 4) ────────────────────────────────────────
// 09:00 SAST: plans that happened 1–5 years ago today and have photos → the
// people who went get "A year ago today 📸", opening the album.
exports.sendMemories = onSchedule({ schedule: '0 9 * * *', timeZone: 'Africa/Johannesburg' }, async () => {
  const now = Date.now();
  for (const w of p4.memoryWindows(now, co.DEFAULT_TZ)) {
    // A day either side, then each plan's own zone decides.
    const snap = await db.collection('plans')
      .where('startAt', '>=', Timestamp.fromMillis(w.start - 14 * co.HOUR))
      .where('startAt', '<', Timestamp.fromMillis(w.end + 14 * co.HOUR))
      .get();
    for (const d of snap.docs) {
      const plan = d.data();
      try {
        if (!p4.isMemory(plan, w)) continue;
        const photos = await d.ref.collection('moments').limit(1).get();
        if (photos.empty) continue;
        const members = (await d.ref.collection('members').get()).docs.map((m) => ({ uid: m.id, ...m.data() }));
        const went = (plan.participants || []).filter((u) => ap.attended(plan, members.find((m) => m.uid === u), u));
        if (!went.length) continue;
        const msg = p4.memoryMessage(plan, w.years);
        await pushToUids(went, {
          title: msg.title, body: msg.body, data: { type: 'memory', planId: d.id },
          collapseId: `memory-${d.id}`, category: 'recap', feedKey: `memory-${d.id}-${w.years}`,
        });
      } catch (err) {
        logger.error('memory failed', d.id, err && err.message ? err.message : err);
      }
    }
  }
});

// ── Birthday nudges (Phase 4) ───────────────────────────────────────────────
// 08:00 SAST: two weeks before someone's birthday (if they let friends know),
// each friend hears "Kea's birthday is on 28 Oct 🎂 — plan something?". The
// birthday itself stays private (birthdays/{uid} is owner-only).
exports.birthdayNudges = onSchedule({ schedule: '0 8 * * *', timeZone: 'Africa/Johannesburg' }, async () => {
  const t = p4.birthdayTarget(Date.now(), co.DEFAULT_TZ, p4.BIRTHDAY_LEAD_DAYS);
  const days = t.alsoFeb29 ? [t.d, 29] : [t.d];
  for (const day of days) {
    const snap = await db.collection('birthdays').where('month', '==', t.m).where('day', '==', day).get();
    for (const b of snap.docs) {
      if (b.data().tellFriends === false) continue;
      try {
        const me = (await db.collection('users').doc(b.id).get()).data() || {};
        const blocked = new Set(me.blockedUsers || []);
        const friends = (me.friends || []).filter((f) => !blocked.has(f)).slice(0, 300);
        if (!friends.length) continue;
        const friendDocs = await db.getAll(...friends.map((f) => db.collection('users').doc(f)));
        const tell = friendDocs.filter((d) => d.exists && !(d.data().blockedUsers || []).includes(b.id)).map((d) => d.id);
        const msg = p4.birthdayMessage(me.displayName || me.username || 'A friend', t.m, t.d);
        await pushToUids(tell, {
          title: msg.title, body: msg.body, data: { type: 'birthday', birthdayUid: b.id },
          collapseId: `bday-${b.id}`, category: 'birthdays', feedKey: `bday-${b.id}-${t.y}`,
        });
      } catch (err) {
        logger.error('birthday nudge failed', b.id, err && err.message ? err.message : err);
      }
    }
  }
});

// ── Quorum Wrapped (Phase 4) ────────────────────────────────────────────────
// "Your year in plans": counted from plans you went to that happened that year.
// Cached in wrapped/{uid}_{year} (server-only) with a random shareId for the
// public card at quorums.co.za/wrapped/<shareId> (your own numbers only).
async function wrappedByShareId(shareId) {
  if (!shareId) return null;
  const snap = await db.collection('wrapped').where('shareId', '==', shareId).limit(1).get();
  return snap.empty ? null : snap.docs[0].data();
}

const newShareId = () => require('crypto').randomBytes(12).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 14).padEnd(10, 'q');

exports.myWrapped = onCall({ memory: '512MiB', timeoutSeconds: 120 }, async (req) => {
  const uid = req.auth && req.auth.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in first.');
  const thisYear = co.zonedParts(Date.now(), co.DEFAULT_TZ).y;
  const year = Math.min(thisYear, Math.max(2024, Number(req.data && req.data.year) || thisYear));
  const ref = db.collection('wrapped').doc(`${uid}_${year}`);
  const cached = await ref.get();
  const fresh = cached.exists && Date.now() - (co.toMs(cached.data().updatedAt) || 0) < 6 * co.HOUR;
  let data = cached.exists ? cached.data() : null;
  if (!fresh) {
    const snap = await db.collection('plans').where('participants', 'array-contains', uid).get();
    const entries = [];
    for (const d of snap.docs) {
      const plan = d.data();
      if (plan.happened !== 'yes') continue;
      const startMs = co.toMs(plan.startAt) ?? co.toMs(plan.dateTimestamp);
      if (startMs == null || co.zonedParts(startMs, plan.timeZone).y !== year) continue;
      const members = (await d.ref.collection('members').get()).docs.map((m) => ({ uid: m.id, ...m.data() }));
      if (!ap.attended(plan, members.find((m) => m.uid === uid), uid)) continue;
      const went = (plan.participants || []).filter((u) => ap.attended(plan, members.find((m) => m.uid === u), u));
      const photos = (await d.ref.collection('moments').count().get()).data().count || 0;
      entries.push({ plan, startMs, went, photos });
    }
    const w = p4.wrapUp(entries, uid, co.DEFAULT_TZ);
    const me = (await db.collection('users').doc(uid).get()).data() || {};
    data = { ...w, uid, year, name: me.displayName || me.username || '', shareId: (data && data.shareId) || newShareId(), updatedAt: FieldValue.serverTimestamp() };
    await ref.set(data);
  }
  // Names for the private view (never stored on the public card).
  const ids = [...(data.topPeople || []).map((p) => p.uid)];
  const docs = ids.length ? await db.getAll(...ids.map((u) => db.collection('users').doc(u))) : [];
  const names = Object.fromEntries(docs.filter((d) => d.exists).map((d) => [d.id, d.data().displayName || d.data().username || 'Someone']));
  let squadName = '';
  if (data.topSquad && data.topSquad.id) {
    const sq = await db.collection('squads').doc(data.topSquad.id).get();
    squadName = sq.exists ? sq.data().name || '' : '';
  }
  const { updatedAt, uid: _u, ...rest } = data;
  return {
    ...rest,
    topPeople: (data.topPeople || []).map((p) => ({ ...p, name: names[p.uid] || 'Someone' })),
    topSquad: data.topSquad ? { ...data.topSquad, name: squadName } : null,
    shareUrl: `${og.SITE}/wrapped/${data.shareId}`,
  };
});

/** 1 December: everyone with plans that happened this year hears their year is ready. */
exports.wrappedReady = onSchedule({ schedule: '0 10 1 12 *', timeZone: 'Africa/Johannesburg' }, async () => {
  const year = co.zonedParts(Date.now(), co.DEFAULT_TZ).y;
  const snap = await db.collection('userStats').where('thisYear', '>', 0).get();
  const uids = snap.docs.map((d) => d.id);
  for (let i = 0; i < uids.length; i += 200) {
    await pushToUids(uids.slice(i, i + 200), {
      title: `Your ${year} in plans is ready 🎉`,
      body: 'See what happened this year, and share it.',
      data: { type: 'wrapped' },
      collapseId: `wrapped-${year}`,
      category: 'recap',
      feedKey: `wrapped-${year}`,
    }).catch((err) => logger.error('wrapped push failed', err && err.message ? err.message : err));
  }
});
