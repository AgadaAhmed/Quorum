'use strict';
// End-to-end against the Firestore + Functions emulators: the real triggers
// and transactions in index.js, not just the pure decisions.
// Run: cd functions && npm run test:integration
const test = require('node:test');
const assert = require('node:assert/strict');
const admin = require('firebase-admin');

admin.initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-quorum' });
const db = admin.firestore();
const { FieldValue } = admin.firestore;
const DAY = 24 * 3600 * 1000;

/** Poll a doc until `pred` holds (triggers run asynchronously). */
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

const tick = (ref, uid, availability) =>
  ref.collection('members').doc(uid).set({ availability, updatedAt: FieldValue.serverTimestamp() });

// Callables, signed in as `uid`. The Functions emulator doesn't verify ID
// tokens, so an unsigned one carrying the uid is enough here.
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-quorum';
const FN_HOST = process.env.FUNCTIONS_EMULATOR_HOST || '127.0.0.1:5001';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
async function call(name, uid, data) {
  const now = Math.floor(Date.now() / 1000);
  const token = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({
    sub: uid, user_id: uid, aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`, iat: now, exp: now + 3600,
  })}.`;
  const res = await fetch(`http://${FN_HOST}/${PROJECT}/us-central1/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ data }),
  });
  const body = await res.json();
  if (body.error) return { error: body.error.status, message: body.error.message };
  return body.result;
}

test('find a time: the first option to reach the quorum locks and confirms the plan', async () => {
  const ref = db.collection('plans').doc(`it-time-${Date.now()}`);
  const start = Date.now() + 3 * DAY;
  await ref.set({
    title: 'Braai', createdBy: 'a', participants: ['a', 'b', 'c'], votes: [], requiredVotes: 2,
    status: 'pending', isPublic: false, timeZone: 'Africa/Johannesburg', date: 'Finding a time', dateTimestamp: null,
    timeOptions: [
      { id: 'o1', start: new Date(start).toISOString(), count: 0 },
      { id: 'o2', start: new Date(start + DAY).toISOString(), count: 0 },
    ],
  });

  await tick(ref, 'a', ['o1', 'o2']);
  const mid = await waitFor(ref, (p) => (p.votes || []).length === 1);
  assert.equal(mid.status, 'pending');
  assert.deepEqual(mid.timeOptions.map((o) => o.count), [1, 1]);

  await tick(ref, 'b', ['o1']);
  const done = await waitFor(ref, (p) => p.status === 'confirmed');
  assert.equal(done.lockedOptionId, 'o1');
  assert.deepEqual([...done.votes].sort(), ['a', 'b']);
  assert.equal(done.dateTimestamp, new Date(start).toISOString());
  assert.ok(done.startAt, 'startAt set for the reminders');
  assert.ok(done.confirmedAt, 'confirmedAt recorded');

  // Ticks after the lock change nothing.
  await tick(ref, 'c', ['o2']);
  await new Promise((r) => setTimeout(r, 2000));
  assert.equal((await ref.get()).data().lockedOptionId, 'o1');
});

test('waitlist: when someone leaves a full plan, the first in line moves in', async () => {
  const ref = db.collection('plans').doc(`it-wait-${Date.now()}`);
  await ref.set({
    title: '5-a-side', createdBy: 'a', participants: ['a', 'b'], votes: ['a'], requiredVotes: 3,
    status: 'pending', isPublic: true, maxParticipants: 2, waitlist: ['c', 'd'],
  });
  await ref.update({ participants: FieldValue.arrayRemove('b') });
  const p = await waitFor(ref, (x) => (x.participants || []).includes('c'));
  assert.deepEqual(p.participants, ['a', 'c']);
  assert.deepEqual(p.waitlist, ['d']);
});

test('a plan one yes short sends "1 more yes" once', async () => {
  const ref = db.collection('plans').doc(`it-omy-${Date.now()}`);
  await ref.set({
    title: 'Movie', createdBy: 'a', participants: ['a', 'b', 'c'], votes: ['a'], requiredVotes: 3,
    status: 'pending', isPublic: false,
  });
  await ref.update({ votes: ['a', 'b'] });
  await waitFor(ref, (x) => x.oneMoreYesSent === true);
});

test('lockPlanTime: only the host, and it locks the chosen time', async () => {
  const ref = db.collection('plans').doc(`it-lock-${Date.now()}`);
  const start = Date.now() + 5 * DAY;
  await ref.set({
    title: 'Dinner', createdBy: 'h', participants: ['h', 'g'], votes: [], requiredVotes: 3,
    status: 'pending', isPublic: false, timeZone: 'Africa/Johannesburg',
    timeOptions: [
      { id: 'x', start: new Date(start).toISOString(), count: 0 },
      { id: 'y', start: new Date(start + DAY).toISOString(), count: 0 },
    ],
  });
  await tick(ref, 'g', ['y']);
  const denied = await call('lockPlanTime', 'g', { planId: ref.id, optionId: 'y' });
  assert.equal(denied.error, 'PERMISSION_DENIED');
  assert.deepEqual(await call('lockPlanTime', 'h', { planId: ref.id, optionId: 'y' }), { ok: true });
  const p = (await ref.get()).data();
  assert.equal(p.status, 'confirmed');
  assert.equal(p.lockedOptionId, 'y');
  assert.deepEqual(p.votes, ['g']);
  const again = await call('lockPlanTime', 'h', { planId: ref.id, optionId: 'x' });
  assert.equal(again.error, 'FAILED_PRECONDITION');
});

test('joinWaitlist / leaveWaitlist on a full public plan', async () => {
  const ref = db.collection('plans').doc(`it-jw-${Date.now()}`);
  await ref.set({
    title: 'Padel', createdBy: 'a', participants: ['a', 'b'], votes: ['a'], requiredVotes: 3,
    status: 'pending', isPublic: true, maxParticipants: 2,
  });
  assert.deepEqual(await call('joinWaitlist', 'n', { planId: ref.id }), { planId: ref.id, waitlisted: true, position: 1 });
  assert.deepEqual(await call('joinWaitlist', 'm', { planId: ref.id }), { planId: ref.id, waitlisted: true, position: 2 });
  assert.deepEqual((await ref.get()).data().waitlist, ['n', 'm']);
  assert.deepEqual(await call('leaveWaitlist', 'n', { planId: ref.id }), { ok: true });
  assert.deepEqual((await ref.get()).data().waitlist, ['m']);
});

test('joinPlanByCode queues only callers that can show a waitlist', async () => {
  const ref = db.collection('plans').doc(`it-code-${Date.now()}`);
  const code = `W${String(Date.now()).slice(-7)}`;
  await ref.set({
    title: 'Private 5s', createdBy: 'a', participants: ['a'], votes: ['a'], requiredVotes: 2,
    status: 'pending', isPublic: false, maxParticipants: 1, inviteCode: code,
  });
  const old = await call('joinPlanByCode', 'z', { code });
  assert.equal(old.error, 'RESOURCE_EXHAUSTED');
  assert.deepEqual(await call('joinPlanByCode', 'z', { code, allowWaitlist: true }), { planId: ref.id, waitlisted: true, position: 1 });
});

test('nudgeFriend: once a day, and never someone who already answered', async () => {
  const ref = db.collection('plans').doc(`it-nudge-${Date.now()}`);
  await ref.set({
    title: 'Quiz night', createdBy: 'a', participants: ['a', 'b', 'c'], votes: ['a', 'c'], requiredVotes: 3,
    status: 'pending', isPublic: false,
  });
  assert.deepEqual(await call('nudgeFriend', 'a', { planId: ref.id, toUid: 'b' }), { ok: true });
  assert.equal((await call('nudgeFriend', 'a', { planId: ref.id, toUid: 'b' })).error, 'RESOURCE_EXHAUSTED');
  assert.equal((await call('nudgeFriend', 'a', { planId: ref.id, toUid: 'c' })).error, 'FAILED_PRECONDITION');
  assert.equal((await call('nudgeFriend', 'x', { planId: ref.id, toUid: 'b' })).error, 'PERMISSION_DENIED');
});

const feed = (uid, key) => db.collection('users').doc(uid).collection('notifications').doc(key);

test('a yes vote notifies the others in the plan (one collapsing entry each)', async () => {
  const ref = db.collection('plans').doc(`it-vote-${Date.now()}`);
  await ref.set({
    title: 'Sushi', createdBy: 'a', participants: ['a', 'b', 'c'], votes: ['a'], requiredVotes: 5,
    status: 'pending', isPublic: false,
  });
  await ref.update({ votes: ['a', 'b'] });
  const forA = await waitFor(feed('a', `votes-${ref.id}`), (n) => n.count === 1);
  assert.equal(forA.type, 'vote');
  assert.equal(forA.title, 'Sushi');
  assert.match(forA.body, /is in · 2\/5$/);
  assert.equal(forA.read, false);
  await waitFor(feed('c', `votes-${ref.id}`), (n) => n.count === 1);
  assert.equal((await feed('b', `votes-${ref.id}`).get()).exists, false, 'the voter is not told about their own vote');

  await ref.update({ votes: ['a', 'b', 'c'] });
  await waitFor(feed('a', `votes-${ref.id}`), (n) => n.count === 2);
});

test('plan chat and DMs land in the notification list', async () => {
  const planId = `it-chat-${Date.now()}`;
  await db.collection('plans').doc(planId).set({
    title: 'Hike', createdBy: 'a', participants: ['a', 'b'], votes: ['a'], requiredVotes: 2, status: 'pending', isPublic: false,
  });
  await db.collection('chats').doc(planId).collection('messages').add({ text: 'Bring water', senderId: 'a', senderName: 'Ann' });
  const chat = await waitFor(feed('b', `chat-${planId}`), (n) => n.count === 1);
  assert.equal(chat.body, 'Ann: Bring water');
  assert.equal(chat.planId, planId);

  const roomId = `dm__a__b${Date.now()}`;
  await db.collection('chats').doc(roomId).set({ participants: ['a', `b${roomId.slice(-13)}`] });
  await db.collection('chats').doc(roomId).collection('messages').add({ text: 'Hey!', senderId: 'a', senderName: 'Ann' });
  const dm = await waitFor(feed(`b${roomId.slice(-13)}`, `dm-${roomId}`), (n) => n.count === 1);
  assert.equal(dm.title, 'Ann');
  assert.equal(dm.body, 'Hey!');
  assert.equal(dm.roomId, roomId);
});

test('startAt follows the plan time, and a moved time resets the reminders', async () => {
  const ref = db.collection('plans').doc(`it-start-${Date.now()}`);
  const t1 = new Date(Date.now() + 2 * DAY).toISOString();
  const t2 = new Date(Date.now() + 4 * DAY).toISOString();
  await ref.set({
    title: 'Hike', createdBy: 'a', participants: ['a'], votes: ['a'], requiredVotes: 2,
    status: 'pending', isPublic: false, dateTimestamp: t1,
  });
  await waitFor(ref, (x) => x.startAt && x.startAt.toDate().toISOString() === t1);
  await ref.update({ reminders: { dayBefore: true } });
  await ref.update({ dateTimestamp: t2 });
  const moved = await waitFor(ref, (x) => x.startAt && x.startAt.toDate().toISOString() === t2 && !x.reminders);
  assert.equal(moved.reminders, undefined);
});
