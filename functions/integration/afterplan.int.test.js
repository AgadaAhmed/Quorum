'use strict';
// Phase 3 end-to-end against the Firestore + Functions emulators: "did it
// happen?" answers → outcome + streaks, album pushes, chip in.
// Run: cd functions && npm run test:integration
const test = require('node:test');
const assert = require('node:assert/strict');
const admin = require('firebase-admin');

if (!admin.apps.length) admin.initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-quorum' });
const db = admin.firestore();
const { FieldValue, Timestamp } = require('firebase-admin/firestore');
const H = 3600 * 1000;
const D = 24 * H;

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
const tag = () => String(Date.now()).slice(-7);
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-quorum';
const FN_HOST = process.env.FUNCTIONS_EMULATOR_HOST || '127.0.0.1:5001';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
async function call(name, uid, data) {
  const now = Math.floor(Date.now() / 1000);
  const token = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: uid, user_id: uid, aud: PROJECT, iss: `https://securetoken.google.com/${PROJECT}`, iat: now, exp: now + 3600 })}.`;
  const res = await fetch(`http://${FN_HOST}/${PROJECT}/us-central1/${name}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ data }),
  });
  const body = await res.json();
  return body.error ? { error: body.error.status } : body.result;
}

const pastPlan = (t, squadId, daysAgo, extra = {}) => {
  const start = Date.now() - daysAgo * D;
  return {
    title: '5-a-side', createdBy: `a${t}`, participants: [`a${t}`, `b${t}`], votes: [`a${t}`, `b${t}`], requiredVotes: 2,
    status: 'confirmed', isPublic: false, squadId, timeZone: 'Africa/Johannesburg',
    dateTimestamp: new Date(start).toISOString(), startAt: Timestamp.fromMillis(start), ...extra,
  };
};

test('answers settle "did it happen?", update streaks, and a squad milestone pushes the squad', async () => {
  const t = tag();
  const squadId = `sq${t}`;
  await db.collection('squads').doc(squadId).set({ name: '5-a-side', emoji: '⚽', members: [`a${t}`, `b${t}`], createdBy: `a${t}` });
  // Two earlier squad plans that happened, then this week's.
  await db.collection('plans').doc(`p1${t}`).set(pastPlan(t, squadId, 15, { happened: 'yes' }));
  await db.collection('plans').doc(`p2${t}`).set(pastPlan(t, squadId, 8, { happened: 'yes' }));
  const ref = db.collection('plans').doc(`p3${t}`);
  await ref.set(pastPlan(t, squadId, 1));

  await ref.collection('members').doc(`a${t}`).set({ happened: true, updatedAt: FieldValue.serverTimestamp() });
  const plan = await waitFor(ref, (p) => p.happened === 'yes');
  assert.equal(plan.happenedYes, 1);
  assert.ok(plan.happenedAt);

  // b didn't answer → hears "a says it happened".
  const row = await waitFor(feed(`b${t}`, `recap-${ref.id}`), (n) => n.count >= 1);
  assert.equal(row.type, 'happened');

  const squad = await waitFor(db.collection('squads').doc(squadId), (s) => s.stats && s.stats.streak === 3);
  assert.equal(squad.stats.happened, 3);
  await waitFor(feed(`b${t}`, `streak-${squadId}`), (n) => n.count === 1 && n.squadId === squadId);

  const stats = await waitFor(db.collection('userStats').doc(`b${t}`), (s) => s.happened === 3);
  assert.ok(stats.weekStreak >= 1);

  // b says it didn't happen → tie (1–1) still counts as happened.
  await ref.collection('members').doc(`b${t}`).set({ happened: false, updatedAt: FieldValue.serverTimestamp() });
  const tied = await waitFor(ref, (p) => p.happenedNo === 1);
  assert.equal(tied.happened, 'yes');
});

test('a new photo tells the others in the plan', async () => {
  const t = tag();
  const ref = db.collection('plans').doc(`ph${t}`);
  await ref.set(pastPlan(t, null, 1));
  await ref.collection('moments').add({ url: 'https://example.com/x.jpg', uploadedBy: `a${t}`, createdAt: FieldValue.serverTimestamp() });
  const row = await waitFor(feed(`b${t}`, `album-${ref.id}`), (n) => n.count === 1);
  assert.equal(row.type, 'album');
  assert.equal((await feed(`a${t}`, `album-${ref.id}`).get()).exists, false);
});

test('photos picked together make one push: "added 3 photos"', async () => {
  const t = tag();
  const ref = db.collection('plans').doc(`pb${t}`);
  await ref.set(pastPlan(t, null, 1));
  for (let i = 0; i < 3; i++) {
    await ref.collection('moments').add({
      url: `https://example.com/${i}.jpg`, uploadedBy: `a${t}`, createdAt: FieldValue.serverTimestamp(),
      batchId: `bt${t}`, batchSize: 3, batchIndex: i,
    });
  }
  const row = await waitFor(feed(`b${t}`, `album-${ref.id}`), (n) => n.count >= 1);
  assert.equal(row.body, 'Someone added 3 photos');
  await new Promise((r) => setTimeout(r, 3000));
  assert.equal((await feed(`b${t}`, `album-${ref.id}`).get()).data().count, 1, 'one push for the batch');
});

test('chip in: the people going hear their share; reminders are host-only, once a day', async () => {
  const t = tag();
  const ref = db.collection('plans').doc(`ci${t}`);
  await ref.set({
    title: 'Braai', createdBy: `h${t}`, participants: [`h${t}`, `x${t}`, `y${t}`], votes: [`h${t}`, `x${t}`, `y${t}`],
    requiredVotes: 2, status: 'confirmed', isPublic: false,
  });
  await ref.update({ chipIn: { amount: 900, mode: 'split', payTo: 'PayShap 082 000 0000' } });
  const row = await waitFor(feed(`x${t}`, `chipin-${ref.id}`), (n) => n.count === 1);
  assert.equal(row.title, 'Chip in for Braai');
  assert.equal(row.body, 'R300 each. Pay Someone directly.');

  await ref.collection('members').doc(`y${t}`).set({ paid: true, updatedAt: FieldValue.serverTimestamp() });
  assert.equal((await call('remindChipIn', `x${t}`, { planId: ref.id })).error, 'PERMISSION_DENIED');
  assert.deepEqual(await call('remindChipIn', `h${t}`, { planId: ref.id }), { reminded: 1 });
  assert.equal((await call('remindChipIn', `h${t}`, { planId: ref.id })).error, 'RESOURCE_EXHAUSTED');
  await waitFor(feed(`x${t}`, `chipin-${ref.id}`), (n) => n.count === 2);
  assert.equal((await feed(`y${t}`, `chipin-${ref.id}`).get()).data().count, 1, 'paid people are not reminded');
});
