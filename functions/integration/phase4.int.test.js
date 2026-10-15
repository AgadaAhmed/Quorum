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

module.exports = { db, FieldValue, Timestamp, H, D, tag, waitFor, feed, call };
