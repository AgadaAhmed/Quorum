'use strict';
// Phase 2 end-to-end against the Firestore + Functions emulators: free
// matches, idea prompts, squads' weekly plans, plans made from ideas.
// Run: cd functions && npm run test:integration
const test = require('node:test');
const assert = require('node:assert/strict');
const admin = require('firebase-admin');
const hg = require('../hangouts');

if (!admin.apps.length) admin.initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-quorum' });
const db = admin.firestore();
const { FieldValue, Timestamp } = require('firebase-admin/firestore');
const H = 3600 * 1000;
const JHB = 'Africa/Johannesburg';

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

test('friends free at the same time hear about each other', async () => {
  const t = tag();
  const a = `fa${t}`;
  const b = `fb${t}`;
  const now = Date.now();
  const status = (viewers) => ({
    window: 'tonight', note: '', from: Timestamp.fromMillis(now), until: Timestamp.fromMillis(now + 4 * H),
    timeZone: JHB, viewers, updatedAt: FieldValue.serverTimestamp(),
  });
  await db.collection('freeNow').doc(a).set(status([b]));
  await db.collection('freeNow').doc(b).set(status([a]));
  const day = hg.dateKey(now, JHB);
  const forB = await waitFor(feed(b, `free-${day}`), (n) => n.count >= 1);
  assert.equal(forB.type, 'free_match');
  assert.match(forB.title, /is free tonight too$/);
  await waitFor(feed(a, `free-${day}`), (n) => n.count >= 1);
});

test('an idea that enough people would go to asks them to make it a plan', async () => {
  const t = tag();
  const ref = db.collection('ideas').doc(`idea${t}`);
  await ref.set({
    text: 'Sushi at Kampai', createdBy: `x${t}`, createdByName: 'X', audience: [`x${t}`, `y${t}`, `z${t}`],
    keen: [`x${t}`], threshold: 2, status: 'open', createdAt: FieldValue.serverTimestamp(),
  });
  await ref.update({ keen: FieldValue.arrayUnion(`y${t}`) });
  await waitFor(ref, (i) => !!i.promptedAt);
  const row = await waitFor(feed(`y${t}`, `idea-${ref.id}`), (n) => n.count === 1);
  assert.equal(row.type, 'idea_ready');
  assert.equal(row.ideaId, ref.id);
  assert.equal(row.title, '2 of you would go');
  assert.equal((await feed(`z${t}`, `idea-${ref.id}`).get()).exists, false, 'only the keen people are asked');
});

test("a squad's weekly plan proposes itself when it's within the lead time", async () => {
  const t = tag();
  const squadRef = db.collection('squads').doc(`sq${t}`);
  await squadRef.set({ name: '5-a-side', emoji: '⚽', members: [`h${t}`, `m${t}`], createdBy: `h${t}`, createdAt: FieldValue.serverTimestamp() });
  // Tomorrow (local), 19:00 — inside a 3-day lead time.
  const p = hg.dateKey(Date.now() + 24 * H, JHB);
  const weekday = new Date(`${p}T12:00:00Z`).getUTCDay();
  const recRef = db.collection('recurringPlans').doc(`rec${t}`);
  await recRef.set({
    squadId: squadRef.id, title: 'Sunday 5-a-side', location: 'Zoo Lake', requiredVotes: 2, weekday, time: '19:00',
    timeZone: JHB, leadDays: 3, active: true, createdBy: `h${t}`, createdAt: FieldValue.serverTimestamp(),
  });
  const rec = await waitFor(recRef, (r) => !!r.lastPlanId);
  assert.equal(rec.lastCreatedFor, p);
  const plan = (await db.collection('plans').doc(rec.lastPlanId).get()).data();
  assert.deepEqual(plan.participants, [`h${t}`, `m${t}`]);
  assert.equal(plan.fromRecurringId, recRef.id);
  assert.equal(plan.squadId, squadRef.id);
  assert.equal(plan.status, 'pending');
  assert.match(plan.inviteCode, /^[A-Z2-9]{8}$/);
  const row = await waitFor(feed(`m${t}`, `invite-${rec.lastPlanId}`), (n) => n.count === 1);
  assert.equal(row.title, 'Sunday 5-a-side is on again');
  await waitFor(feed(`h${t}`, `invite-${rec.lastPlanId}`), (n) => n.count === 1);

  // Running it again makes nothing new for the same date.
  await recRef.update({ location: 'Zoo Lake, field 2' });
  await new Promise((r) => setTimeout(r, 2000));
  assert.equal((await recRef.get()).data().lastPlanId, rec.lastPlanId);
});

test('a plan made from an idea marks the idea planned', async () => {
  const t = tag();
  const ideaRef = db.collection('ideas').doc(`ip${t}`);
  await ideaRef.set({
    text: 'Hike Kloofendal', createdBy: `p${t}`, createdByName: 'P', audience: [`p${t}`, `q${t}`],
    keen: [`p${t}`], threshold: 5, status: 'open', createdAt: FieldValue.serverTimestamp(),
  });
  const planRef = db.collection('plans').doc(`pl${t}`);
  await planRef.set({
    title: 'Hike Kloofendal', createdBy: `q${t}`, participants: [`q${t}`, `p${t}`], votes: [`q${t}`], requiredVotes: 2,
    status: 'pending', isPublic: false, fromIdeaId: ideaRef.id,
  });
  const idea = await waitFor(ideaRef, (i) => i.status === 'planned');
  assert.equal(idea.planId, planRef.id);
});
