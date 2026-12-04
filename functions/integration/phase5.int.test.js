'use strict';
// Phase 5 end-to-end against the Firestore + Functions emulators.
// Run: cd functions && npm run test:integration
// Pushes are seen through _pushLog, which pushToUids writes only on the emulator.
const test = require('node:test');
const assert = require('node:assert/strict');
// The functions, loaded here too so the tests can run a scheduler on demand
// (`fns.x.run()`); their pushes land in _pushLog like the emulator's.
process.env.FUNCTIONS_EMULATOR = 'true';
const fns = require('../index.js');
const admin = require('firebase-admin');

if (!admin.apps.length) admin.initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-quorum' });
const db = admin.firestore();
const { FieldValue, Timestamp } = require('firebase-admin/firestore');
const H = 3600 * 1000;
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-quorum';
const FN_HOST = process.env.FUNCTIONS_EMULATOR_HOST || '127.0.0.1:5001';
const fnUrl = (name, path = '') => `http://${FN_HOST}/${PROJECT}/us-central1/${name}${path}`;
const tag = () => String(Date.now()).slice(-7) + Math.floor(Math.random() * 100);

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
const pushesTo = async (uid, type) =>
  (await db.collection('_pushLog').where('uid', '==', uid).where('type', '==', type).get()).docs.map((d) => d.data());
async function waitForPush(uid, type, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const rows = await pushesTo(uid, type);
    if (rows.length) return rows;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`no ${type} push for ${uid}`);
}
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
const priv = (uid) => db.collection('users').doc(uid).collection('private').doc('info');
/** A quiet-hours window around now in SAST, so the test never sits on the edge. */
function quietAroundNow() {
  const sast = new Date(Date.now() + 2 * H);
  const hh = (h) => String((h + 24) % 24).padStart(2, '0');
  return { on: true, from: `${hh(sast.getUTCHours() - 1)}:00`, to: `${hh(sast.getUTCHours() + 2)}:00`, tz: 'Africa/Johannesburg' };
}
async function makePlan(t, extra = {}) {
  const [a, b, c] = [`a${t}`, `b${t}`, `c${t}`];
  for (const u of [a, b, c]) await db.collection('users').doc(u).set({ displayName: u.toUpperCase() });
  const planId = `p${t}`;
  await db.collection('plans').doc(planId).set({
    title: `Braai ${t}`, createdBy: a, participants: [a, b, c], votes: [a], requiredVotes: 3, status: 'pending',
    isPublic: false, timeZone: 'Africa/Johannesburg', inviteCode: `Q${t}`.slice(0, 8), ...extra,
  });
  return { a, b, c, planId };
}

test('a muted chat: no push, but the in-app list still counts it; voice notes read as voice notes', async () => {
  const t = tag();
  const { a, b, c, planId } = await makePlan(t);
  await priv(b).set({ mutedChats: { [planId]: 0 } });
  await db.collection('chats').doc(planId).collection('messages').add({
    type: 'voice', audioUrl: 'https://example.com/v.m4a', durationMs: 12000, senderId: a, senderName: 'Ayanda', timestamp: FieldValue.serverTimestamp(),
  });
  const row = await waitFor(feed(c, `chat-${planId}`), (d) => d.count >= 1);
  assert.equal(row.body, 'Ayanda: Voice note (0:12)');
  await waitFor(feed(b, `chat-${planId}`), (d) => d.count >= 1);
  await waitForPush(c, 'chat');
  assert.equal((await pushesTo(b, 'chat')).length, 0, 'muted: no push');

  // Muted for a while that has passed: pushes again.
  await priv(b).set({ mutedChats: { [planId]: Date.now() - 1000 } });
  await db.collection('chats').doc(planId).collection('messages').add({
    type: 'text', text: 'hello', senderId: a, senderName: 'Ayanda', timestamp: FieldValue.serverTimestamp(),
  });
  await waitForPush(b, 'chat');
});

test('quiet hours hold back chat pushes but let "it\'s on" for tonight through', async () => {
  const t = tag();
  const start = Date.now() + 3 * H;
  const { a, b, c, planId } = await makePlan(t, {
    dateTimestamp: new Date(start).toISOString(), startAt: Timestamp.fromMillis(start),
  });
  await priv(b).set({ quietHours: quietAroundNow() });
  await db.collection('chats').doc(planId).collection('messages').add({
    type: 'text', text: 'who is bringing ice', senderId: a, senderName: 'Ayanda', timestamp: FieldValue.serverTimestamp(),
  });
  await waitForPush(c, 'chat');
  await waitFor(feed(b, `chat-${planId}`), (d) => d.count >= 1);
  assert.equal((await pushesTo(b, 'chat')).length, 0, 'quiet hours: no chat push');

  await db.collection('plans').doc(planId).update({ votes: [a, b, c], status: 'confirmed' });
  await waitForPush(b, 'plan_confirmed');
});

/**
 * A zone where it's 18:MM right now (fixed offset), so a plan "tomorrow" there
 * has its day-before reminder due now. Returns the zone and that plan's start.
 */
function zoneAtSixPm() {
  const now = Date.now();
  let k = 18 - new Date(now).getUTCHours();
  if (k > 14) k -= 24;
  if (k < -12) k += 24;
  const tz = k >= 0 ? `Etc/GMT-${k}` : `Etc/GMT+${-k}`;
  const local = new Date(now + k * H);
  const start = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1, 14, 0) - k * H;
  return { tz, start };
}

test('the day-before reminder says what you are bringing, and tells the host the gaps', async () => {
  const t = tag();
  const { tz, start } = zoneAtSixPm();
  const { a, b, c, planId } = await makePlan(t, {
    status: 'confirmed', timeZone: tz, dateTimestamp: new Date(start).toISOString(), startAt: Timestamp.fromMillis(start),
  });
  await db.collection('plans').doc(planId).update({ votes: [a, b, c] });
  const bring = db.collection('plans').doc(planId).collection('bring');
  await bring.add({ text: 'Ice', addedBy: a, bringer: b, createdAt: FieldValue.serverTimestamp() });
  await bring.add({ text: 'Charcoal', addedBy: a, bringer: b, createdAt: FieldValue.serverTimestamp() });
  await bring.add({ text: 'Speaker', addedBy: a, bringer: null, createdAt: FieldValue.serverTimestamp() });

  await fns.sendPlanReminders.run({});
  const forB = await waitFor(feed(b, `remind-${planId}`), (d) => !!d.body);
  assert.match(forB.body, /You're bringing Ice and Charcoal\.$/);
  const forA = await waitFor(feed(a, `remind-${planId}`), (d) => !!d.body);
  assert.match(forA.body, /Nobody's bringing Speaker yet\.$/);
  const forC = await waitFor(feed(c, `remind-${planId}`), (d) => !!d.body);
  assert.doesNotMatch(forC.body, /bringing/);
  assert.ok((await pushesTo(b, 'plan_reminder_day')).length >= 1);
  // Sent once: running again changes nothing.
  await fns.sendPlanReminders.run({});
  assert.equal((await feed(b, `remind-${planId}`).get()).data().count, 1);
});

module.exports = { db, FieldValue, Timestamp, H, tag, waitFor, feed, call, pushesTo, waitForPush, priv, makePlan, fns, zoneAtSixPm };

const pngSize = (buf) => ({ w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) });

test('story cards: the invite, and after it happened the recap (tall PNGs)', async () => {
  const t = tag();
  const { a, b, planId } = await makePlan(t, { dateTimestamp: new Date(Date.now() - 26 * H).toISOString() });
  const code = (await db.collection('plans').doc(planId).get()).data().inviteCode;
  const inv = await fetch(fnUrl('ogImage', `/og/story/${code}.png`));
  assert.equal(inv.status, 200);
  assert.equal(inv.headers.get('content-type'), 'image/png');
  assert.deepEqual(pngSize(Buffer.from(await inv.arrayBuffer())), { w: 1080, h: 1920 });

  await db.collection('plans').doc(planId).update({ status: 'confirmed', happened: 'yes', votes: [a, b] });
  const recap = await fetch(fnUrl('ogImage', `/og/story/recap/${code}.png`));
  assert.equal(recap.status, 200);
  assert.deepEqual(pngSize(Buffer.from(await recap.arrayBuffer())), { w: 1080, h: 1920 });

  // A surprise plan never gets its own card.
  await db.collection('plans').doc(planId).update({ surpriseFor: 'someone' });
  const hidden = await fetch(fnUrl('ogImage', `/og/story/${code}.png`), { redirect: 'manual' });
  assert.equal(hidden.status, 302);
});

test('playlistInfo: only playlist links from the services we know', async () => {
  const t = tag();
  assert.equal((await call('playlistInfo', `u${t}`, { url: 'https://evil.example/playlist' })).error, 'INVALID_ARGUMENT');
  assert.equal((await call('playlistInfo', `u${t}`, { url: 'http://open.spotify.com/playlist/1' })).error, 'INVALID_ARGUMENT');
  const apple = await call('playlistInfo', `u${t}`, { url: 'https://music.apple.com/za/playlist/braai/pl.u-123' });
  assert.deepEqual(apple, { service: 'apple', title: null, image: null });
});

test('moment drop: picked during the plan, sent once to everyone going, and drop photos stay quiet', async () => {
  const t = tag();
  const start = Date.now() - 30 * 60 * 1000;
  const { a, b, c, planId } = await makePlan(t, {
    status: 'confirmed', dateTimestamp: new Date(start).toISOString(), startAt: Timestamp.fromMillis(start),
  });
  const ref = db.collection('plans').doc(planId);
  await ref.update({ votes: [a, b, c] });

  await fns.momentDrops.run({});
  const picked = (await ref.get()).data();
  const at = picked.dropAt.toMillis();
  assert.ok(at >= start + 20 * 60 * 1000 && at < start + 150 * 60 * 1000, 'a moment 20-150 min in');
  assert.equal(picked.dropSentAt, undefined, 'not yet');

  // Its moment comes.
  await ref.update({ dropAt: Timestamp.fromMillis(Date.now() - 60 * 1000) });
  await fns.momentDrops.run({});
  const sent = (await ref.get()).data();
  assert.ok(sent.dropSentAt, 'sent');
  assert.match(sent.dropId, /^d\d+$/);
  for (const u of [a, b, c]) assert.equal((await pushesTo(u, 'moment_drop')).length, 1);
  const row = await waitFor(feed(b, `drop-${planId}`), (d) => !!d.title);
  assert.equal(row.title, 'Moment drop!');

  // Once only.
  await fns.momentDrops.run({});
  assert.equal((await pushesTo(a, 'moment_drop')).length, 1);

  // Drop photos don't set off "added a photo" for everyone.
  await ref.collection('moments').add({ url: 'https://example.com/d.jpg', uploadedBy: a, createdAt: FieldValue.serverTimestamp(), drop: sent.dropId });
  await ref.collection('moments').add({ url: 'https://example.com/n.jpg', uploadedBy: c, createdAt: FieldValue.serverTimestamp() });
  await waitForPush(a, 'album');
  assert.equal((await pushesTo(c, 'album')).length, 0, 'the drop photo told nobody');
});

test('moment drop: the host can turn it off', async () => {
  const t = tag();
  const start = Date.now() - 30 * 60 * 1000;
  const { a, b, planId } = await makePlan(t, {
    status: 'confirmed', noDrop: true, dateTimestamp: new Date(start).toISOString(), startAt: Timestamp.fromMillis(start),
  });
  await db.collection('plans').doc(planId).update({ votes: [a, b] });
  await fns.momentDrops.run({});
  assert.equal((await db.collection('plans').doc(planId).get()).data().dropAt, undefined);
});

test('tickets: about an hour before, each ticket holder hears it (once)', async () => {
  const t = tag();
  const start = Date.now() + 70 * 60 * 1000;
  const { a, b, c, planId } = await makePlan(t, {
    status: 'confirmed', dateTimestamp: new Date(start).toISOString(), startAt: Timestamp.fromMillis(start),
  });
  const tickets = db.collection('plans').doc(planId).collection('tickets');
  for (const [forUid, n] of [[b, 1], [b, 2], [c, 1]]) {
    await tickets.add({ forUid, uploadedBy: a, name: `T${n}.pdf`, path: `tickets/${planId}/${forUid}/t${n}.pdf`, contentType: 'application/pdf', createdAt: FieldValue.serverTimestamp() });
  }
  await fns.sendPlanReminders.run({});
  const rowB = await waitFor(feed(b, `ticket-${planId}`), (d) => !!d.title);
  assert.match(rowB.title, /^Your tickets for /);
  const rowC = await waitFor(feed(c, `ticket-${planId}`), (d) => !!d.title);
  assert.match(rowC.title, /^Your ticket for /);
  assert.equal((await pushesTo(a, 'ticket')).length, 0, 'no ticket, no push');
  await fns.sendPlanReminders.run({});
  assert.equal((await pushesTo(b, 'ticket')).length, 1, 'once');
});

test('multi-stop nights: when the host moves on, everyone going hears where', async () => {
  const t = tag();
  const { a, b, c, planId } = await makePlan(t, { status: 'confirmed' });
  const ref = db.collection('plans').doc(planId);
  await ref.update({
    votes: [a, b, c],
    stops: [{ name: 'Marble', lat: -26.1, lng: 28.0 }, { name: 'Kitchen Bar', lat: -26.2, lng: 28.1 }],
    currentStop: 0,
  });
  await ref.update({ currentStop: 1 });
  const row = await waitFor(feed(b, `stop-${planId}`), (d) => !!d.title);
  assert.equal(row.title, 'Moving on: Kitchen Bar');
  await waitForPush(c, 'stop_moved');
  assert.equal((await pushesTo(a, 'stop_moved')).length, 0, 'the host moved it; no push to them');
});

test('myBalances: what you owe and are owed, netted per person', async () => {
  const t = tag();
  const [a, b, c] = [`a${t}`, `b${t}`, `c${t}`];
  for (const [u, n] of [[a, 'Ayanda'], [b, 'Bongi'], [c, 'Chris']]) await db.collection('users').doc(u).set({ displayName: n });
  const p1 = db.collection('plans').doc(`bal1${t}`);
  await p1.set({ title: 'Braai', createdBy: a, participants: [a, b, c], votes: [a, b, c], requiredVotes: 3, status: 'confirmed',
    chipIn: { amount: 300, mode: 'split', payTo: 'PayShap 082 000 0000' } });
  await p1.collection('members').doc(b).set({ paid: true });
  const p2 = db.collection('plans').doc(`bal2${t}`);
  await p2.set({ title: 'Sushi', createdBy: b, participants: [a, b], votes: [a, b], requiredVotes: 2, status: 'confirmed',
    chipIn: { amount: 50, mode: 'each', payTo: 'FNB 62000000000' } });
  const res = await call('myBalances', a, {});
  assert.deepEqual(res.people.map((p) => [p.name, p.net]), [['Chris', 100], ['Bongi', -50]]);
  assert.equal(res.people[1].plans[0].payTo, 'FNB 62000000000');
});
