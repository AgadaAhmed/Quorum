'use strict';
// Phase 4 end-to-end against the Firestore + Functions emulators.
// Run: cd functions && npm run test:integration
const test = require('node:test');
const assert = require('node:assert/strict');
const admin = require('firebase-admin');

if (!admin.apps.length) admin.initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-quorum' });
const db = admin.firestore();
const { FieldValue, Timestamp } = require('firebase-admin/firestore');
const H = 3600 * 1000;
const D = 24 * H;
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-quorum';
const FN_HOST = process.env.FUNCTIONS_EMULATOR_HOST || '127.0.0.1:5001';
const fnUrl = (name, path = '') => `http://${FN_HOST}/${PROJECT}/us-central1/${name}${path}`;
const tag = () => String(Date.now()).slice(-7);

async function waitFor(ref, pred, ms = 30000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = (await ref.get()).data();
    if (last && pred(last)) return last;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`timed out; last = ${JSON.stringify(last)}`);
}
const feed = (uid, key) => db.collection('users').doc(uid).collection('notifications').doc(key);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
async function call(name, uid, data) {
  const now = Math.floor(Date.now() / 1000);
  const token = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: uid, user_id: uid, aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`, iat: now, exp: now + 3600 })}.`;
  const res = await fetch(fnUrl(name), {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ data }),
  });
  const body = await res.json();
  return body.error ? { error: body.error.status, message: body.error.message } : body.result;
}

test('a shared invite link gets this plan\'s preview, and its card is a PNG', async () => {
  const t = tag();
  const code = `OG${t}`;
  await db.collection('plans').doc(`og${t}`).set({
    title: 'Braai at Zoo Lake', inviteCode: code, createdBy: `a${t}`, participants: [`a${t}`, `b${t}`], votes: [`a${t}`],
    requiredVotes: 4, status: 'pending', isPublic: false, timeZone: 'Africa/Johannesburg',
    dateTimestamp: '2026-10-17T16:00:00.000Z', place: { name: 'Zoo Lake', address: '1 Prince of Wales Dr' },
  });
  const html = await (await fetch(fnUrl('sharePage', `/join/${code}`))).text();
  assert.match(html, /<meta property="og:title" content="Braai at Zoo Lake" \/>/);
  assert.match(html, /1 of 4 in/);
  assert.ok(html.includes(`/og/join/${code}.png?v=1-4-0`));
  assert.ok(html.includes('id="root"'), 'still the app shell');
  assert.ok(!html.includes('Prince of Wales'));

  const png = await fetch(fnUrl('ogImage', `/og/join/${code}.png`));
  assert.equal(png.status, 200);
  assert.equal(png.headers.get('content-type'), 'image/png');
  const bytes = Buffer.from(await png.arrayBuffer());
  assert.deepEqual([...bytes.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);

  // Unknown codes still get the app, with the generic preview.
  const generic = await (await fetch(fnUrl('sharePage', '/join/NOPE1234'))).text();
  assert.match(generic, /<meta property="og:title" content="Quorum — plans that actually happen" \/>/);
  const fallback = await fetch(fnUrl('ogImage', '/og/join/NOPE1234.png'), { redirect: 'manual' });
  assert.equal(fallback.status, 302);
});

test('people you may know: shared plans, friends of friends, minus the rest', async () => {
  const t = tag();
  const u = (n) => `${n}${t}`;
  const users = db.collection('users');
  await Promise.all([
    users.doc(u('me')).set({ displayName: 'Me', friends: [u('f1'), u('f2')], blockedUsers: [u('blk')] }),
    users.doc(u('f1')).set({ displayName: 'F1', friends: [u('me'), u('zed'), u('kea')] }),
    users.doc(u('f2')).set({ displayName: 'F2', friends: [u('me'), u('zed')] }),
    users.doc(u('kea')).set({ displayName: 'Kea Molefe', username: 'kea' }),
    users.doc(u('zed')).set({ displayName: 'Zed' }),
    users.doc(u('blk')).set({ displayName: 'Blocked' }),
    users.doc(u('asked')).set({ displayName: 'Asked', friendRequests: [{ fromId: u('me'), fromName: 'Me' }] }),
  ]);
  await db.collection('plans').doc(`pk${t}`).set({
    title: 'Braai', participants: [u('me'), u('kea'), u('blk'), u('asked')], createdBy: u('me'), votes: [], requiredVotes: 2,
    status: 'confirmed', isPublic: false, startAt: Timestamp.fromMillis(Date.now() - 5 * D),
  });
  const res = await call('suggestFriends', u('me'), {});
  assert.deepEqual(res.suggestions.map((s) => s.uid), [u('kea'), u('zed')]);
  assert.equal(res.suggestions[0].reason, '1 plan together · 1 mutual');
  assert.equal(res.suggestions[0].displayName, 'Kea Molefe');
  assert.equal(res.suggestions[1].reason, '2 mutual friends');
});

test('weather for a plan with a place, only for people who can see it', async () => {
  const t = tag();
  const start = Date.now() + D;
  await db.collection('plans').doc(`w${t}`).set({
    title: 'Braai', createdBy: `a${t}`, participants: [`a${t}`], votes: [`a${t}`], requiredVotes: 2, status: 'pending', isPublic: false,
    dateTimestamp: new Date(start).toISOString(), startAt: Timestamp.fromMillis(start), place: { name: 'Zoo Lake', lat: -26.155, lng: 28.03 },
  });
  const res = await call('planWeather', `a${t}`, { planId: `w${t}` });
  assert.equal(res.source, 'MET Norway');
  assert.ok(res.forecast && typeof res.forecast.line === 'string', JSON.stringify(res));
  assert.ok(Math.abs(res.forecast.atMs - start) <= 3 * H);
  assert.equal((await call('planWeather', `stranger${t}`, { planId: `w${t}` })).error, 'PERMISSION_DENIED');
  // No coordinates → no forecast (not an error).
  await db.collection('plans').doc(`w2${t}`).set({ title: 'x', participants: [`a${t}`], dateTimestamp: new Date(start).toISOString(), location: 'Somewhere' });
  assert.deepEqual(await call('planWeather', `a${t}`, { planId: `w2${t}` }), { forecast: null });
});

test('pick a place together: host shortlists, swipes match, the plan gets the place', async () => {
  const t = tag();
  const [h, b, c] = [`h${t}`, `b${t}`, `c${t}`];
  const ref = db.collection('plans').doc(`pp${t}`);
  await ref.set({ title: 'Friday', createdBy: h, participants: [h, b, c], votes: [h], requiredVotes: 2, status: 'pending', isPublic: false });
  const opt = (id) => ({ placeId: id, name: `Place ${id.toUpperCase()}`, address: `${id} Street`, lat: -26.1, lng: 28.05, rating: 4.4, userRatingCount: 300 });
  assert.equal((await call('startPlacePick', b, { planId: ref.id, options: [opt('x'), opt('y')] })).error, 'PERMISSION_DENIED');
  assert.equal((await call('startPlacePick', h, { planId: ref.id, options: [opt('x')] })).error, 'INVALID_ARGUMENT');
  assert.deepEqual(await call('startPlacePick', h, { planId: ref.id, options: [opt('x'), opt('y'), opt('z')] }), { ok: true, options: 3 });
  assert.equal((await ref.get()).data().pickPlace.options.length, 3);
  assert.equal((await waitFor(feed(b, `pick-${ref.id}`), (n) => n.count >= 1)).type, 'place_pick');

  await ref.collection('members').doc(b).set({ swipes: { x: true, y: false }, updatedAt: FieldValue.serverTimestamp() });
  await new Promise((r) => setTimeout(r, 2500));
  assert.equal((await ref.get()).data().pickPlaceMatch, undefined, 'one yes is not enough');
  await ref.collection('members').doc(h).set({ swipes: { x: true }, updatedAt: FieldValue.serverTimestamp() });
  const plan = await waitFor(ref, (p) => !!p.pickPlaceMatch);
  assert.equal(plan.pickPlaceMatch.placeId, 'x');
  assert.equal(plan.place.name, 'Place X');
  assert.equal(plan.location, 'Place X, x Street');
  assert.equal(plan.lat, -26.1);
  assert.equal((await waitFor(feed(c, `pick-${ref.id}`), (n) => n.type === 'place_match')).title, "It's a match: Place X");

  // A new shortlist starts over.
  await call('startPlacePick', h, { planId: ref.id, options: [opt('y'), opt('z')] });
  const fresh = await waitFor(ref, (p) => !p.pickPlaceMatch && p.pickPlace.options[0].placeId === 'y');
  assert.equal(fresh.pickPlace.options.length, 2);
  assert.equal((await ref.collection('members').doc(b).get()).data().swipes, undefined);
});

test('lift club: seats are first come first served; cutting seats lets the latest go', async () => {
  const t = tag();
  const [d, p1, p2, p3] = [`d${t}`, `p1${t}`, `p2${t}`, `p3${t}`];
  const ref = db.collection('plans').doc(`lc${t}`);
  await ref.set({ title: 'Braai', createdBy: d, participants: [d, p1, p2, p3], votes: [d], requiredVotes: 2, status: 'confirmed', isPublic: false });
  await ref.collection('members').doc(d).set({ ride: { seats: 2, from: 'Rosebank' }, updatedAt: FieldValue.serverTimestamp() });
  assert.deepEqual(await call('claimSeat', p1, { planId: ref.id, driverUid: d }), { left: 1 });
  await waitFor(feed(d, `lift-${ref.id}`), (n) => n.type === 'lift_seat');
  assert.deepEqual(await call('claimSeat', p2, { planId: ref.id, driverUid: d }), { left: 0 });
  assert.equal((await call('claimSeat', p3, { planId: ref.id, driverUid: d })).error, 'RESOURCE_EXHAUSTED');
  assert.equal((await call('claimSeat', d, { planId: ref.id, driverUid: d })).error, 'INVALID_ARGUMENT');
  assert.equal((await call('claimSeat', `x${t}`, { planId: ref.id, driverUid: d })).error, 'PERMISSION_DENIED');

  // One seat now: the latest claim (p2) is let go and told.
  await ref.collection('members').doc(d).set({ ride: { seats: 1, from: 'Rosebank' }, updatedAt: FieldValue.serverTimestamp() });
  await waitFor(ref.collection('members').doc(p2), (m) => m.rideWith === undefined);
  assert.equal((await ref.collection('members').doc(p1).get()).data().rideWith, d);
  assert.match((await waitFor(feed(p2, `lift-${ref.id}`), (n) => n.type === 'lift_gone')).body, /has fewer seats now/);

  // p1 leaves; the driver hears.
  assert.deepEqual(await call('leaveSeat', p1, { planId: ref.id }), { ok: true });
  assert.equal((await ref.collection('members').doc(p1).get()).data().rideWith, undefined);
  await waitFor(feed(d, `lift-${ref.id}`), (n) => n.count >= 2);
});

test("the birthday person can't join their own surprise (it looks like a wrong code)", async () => {
  const t = tag();
  const code = `SP${t}`.slice(0, 8).padEnd(8, 'X');
  await db.collection('plans').doc(`sp${t}`).set({
    title: "Kea's birthday", inviteCode: code, createdBy: `h${t}`, participants: [`h${t}`], votes: [`h${t}`], requiredVotes: 2,
    status: 'pending', isPublic: false, surpriseFor: `k${t}`,
  });
  assert.equal((await call('joinPlanByCode', `k${t}`, { code })).error, 'NOT_FOUND');
  const ok = await call('joinPlanByCode', `x${t}`, { code });
  assert.equal(ok.planId, `sp${t}`);
  const html = await (await fetch(fnUrl('sharePage', `/join/${code}`))).text();
  assert.match(html, /<meta property="og:title" content="A plan on Quorum" \/>/);
  assert.ok(!html.includes('birthday'));
});

test('wrapped: your year in plans, and a public card with only your numbers', async () => {
  const t = tag();
  const [me, kea] = [`me${t}`, `kea${t}`];
  await db.collection('users').doc(me).set({ displayName: 'Thabo Nkosi' });
  await db.collection('users').doc(kea).set({ displayName: 'Kea Molefe' });
  const year = new Date().getUTCFullYear();
  const mk = async (id, iso, extra = {}) => {
    const ref = db.collection('plans').doc(`${id}${t}`);
    await ref.set({
      title: id, createdBy: me, participants: [me, kea], votes: [me, kea], requiredVotes: 2, status: 'confirmed', isPublic: false,
      happened: 'yes', timeZone: 'Africa/Johannesburg', dateTimestamp: iso, startAt: Timestamp.fromMillis(Date.parse(iso)),
      place: { name: 'Zoo Lake' }, categories: ['Food'], ...extra,
    });
    return ref;
  };
  const a = await mk('braai', `${year}-01-10T16:00:00Z`);
  await a.collection('moments').add({ url: 'https://example.com/1.jpg', uploadedBy: me, createdAt: FieldValue.serverTimestamp() });
  await mk('sushi', `${year}-01-17T16:00:00Z`, { place: { name: 'Marble' } });
  await mk('nope', `${year}-01-24T16:00:00Z`, { happened: 'no' });
  await mk('last-year', `${year - 1}-06-01T16:00:00Z`);

  const w = await call('myWrapped', me, { year });
  assert.equal(w.happened, 2);
  assert.equal(w.places, 2);
  assert.equal(w.photos, 1);
  assert.equal(w.longestWeekStreak, 2);
  assert.deepEqual(w.topPeople.map((p) => [p.name, p.plans]), [['Kea Molefe', 2]]);
  assert.equal(w.topCategory, 'Food');
  assert.match(w.shareUrl, /\/wrapped\/[A-Za-z0-9]{10,24}$/);
  const shareId = w.shareUrl.split('/').pop();
  // Same share link next time.
  assert.equal((await call('myWrapped', me, { year })).shareUrl, w.shareUrl);

  const html = await (await fetch(fnUrl('sharePage', `/wrapped/${shareId}`))).text();
  assert.match(html, /<meta property="og:title" content="Thabo’s \d{4} in plans" \/>/);
  assert.ok(html.includes(`/og/wrapped/${shareId}.png`));
  assert.ok(!html.includes('Kea'), 'no other people on the public card');
  const png = await fetch(fnUrl('ogImage', `/og/wrapped/${shareId}.png`));
  assert.equal(png.headers.get('content-type'), 'image/png');
});

module.exports = { db, FieldValue, Timestamp, H, D, tag, waitFor, feed, call };
