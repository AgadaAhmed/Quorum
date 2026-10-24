'use strict';
// acceptFriendRequest against the Firestore + Functions emulators.
// Run: cd functions && npm run test:integration
const test = require('node:test');
const assert = require('node:assert/strict');
const admin = require('firebase-admin');

admin.initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-quorum' });
const db = admin.firestore();

// Callables, signed in as `uid` (the Functions emulator doesn't verify ID tokens).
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

const ids = () => {
  const n = Date.now() + Math.random().toString(36).slice(2, 6);
  return { a: `fa-${n}`, b: `fb-${n}` };
};

test('accepting a real request makes both people friends and clears the request', async () => {
  const { a, b } = ids();
  await db.doc(`users/${a}`).set({ displayName: 'A', friends: [], sentRequests: [b] });
  await db.doc(`users/${b}`).set({ displayName: 'B', friends: [], friendRequests: [{ fromId: a, fromName: 'A' }] });
  const res = await call('acceptFriendRequest', b, { fromId: a });
  assert.deepEqual(res, { ok: true });
  const [ua, ub] = await Promise.all([db.doc(`users/${a}`).get(), db.doc(`users/${b}`).get()]);
  assert.deepEqual(ua.data().friends, [b]);
  assert.deepEqual(ua.data().sentRequests, []);
  assert.deepEqual(ub.data().friends, [a]);
  assert.deepEqual(ub.data().friendRequests, []);
});

test('a request you forged into your own doc is refused, and the victim is untouched', async () => {
  const { a: victim, b: attacker } = ids();
  await db.doc(`users/${victim}`).set({ displayName: 'V', friends: [] });
  await db.doc(`users/${attacker}`).set({ displayName: 'X', friends: [], friendRequests: [{ fromId: victim, fromName: 'V' }] });
  const res = await call('acceptFriendRequest', attacker, { fromId: victim });
  assert.equal(res.error, 'FAILED_PRECONDITION');
  assert.deepEqual((await db.doc(`users/${victim}`).get()).data().friends, []);
});

test('blocked people cannot be accepted, and you must be signed in', async () => {
  const { a, b } = ids();
  await db.doc(`users/${a}`).set({ displayName: 'A', friends: [], sentRequests: [b], blockedUsers: [b] });
  await db.doc(`users/${b}`).set({ displayName: 'B', friends: [], friendRequests: [{ fromId: a, fromName: 'A' }] });
  assert.equal((await call('acceptFriendRequest', b, { fromId: a })).error, 'PERMISSION_DENIED');
  assert.deepEqual((await db.doc(`users/${a}`).get()).data().friends, []);
  assert.equal((await call('acceptFriendRequest', b, { fromId: '' })).error, 'INVALID_ARGUMENT');
});
