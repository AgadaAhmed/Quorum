/**
 * Storage rules tests for Quorum.
 * Run via:  npm run test:storage
 * (firebase emulators:exec --only firestore,storage "node rules-test/storage.test.js")
 *
 * SCOPE NOTE: storage.rules gates plan-photos / moments / chat-media
 * on Firestore participant data via cross-service firestore.get()/exists(). Those
 * branches CANNOT be exercised in the local emulator harness: the Storage emulator's
 * firestore.get() does not see documents seeded by the test harness — a known,
 * still-open bug: https://github.com/firebase/firebase-js-sdk/issues/6803
 * (verified here against rules-unit-testing seeding, firebase-admin seeding, and a
 * demo- project id — all three leave firestore.exists() returning false inside the
 * Storage emulator). The cross-service syntax used is the official documented pattern
 * (https://firebase.blog/posts/2022/09/announcing-cross-service-security-rules/) and
 * works in DEPLOYED rules; those branches are listed below as skipped + must be
 * confirmed in staging post-deploy (see DEPLOY-VERIFY block at the end).
 */
const fs = require('fs');
const path = require('path');
const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require('@firebase/rules-unit-testing');
const { ref, uploadBytes, getBytes, listAll } = require('firebase/storage');

const DATA = new Uint8Array([1, 2, 3, 4]);

let passed = 0;
let failed = 0;
let skipped = 0;
async function check(name, promise) {
  try {
    await promise;
    console.log('  PASS  ' + name);
    passed++;
  } catch (e) {
    console.log('  FAIL  ' + name + '  -> ' + (e && e.message ? e.message : e));
    failed++;
  }
}
function skip(name) {
  console.log('  SKIP  ' + name + '  (cross-service; firebase-js-sdk#6803 — verify on deploy)');
  skipped++;
}

(async () => {
  const testEnv = await initializeTestEnvironment({
    projectId: 'demo-quorum',
    storage: { rules: fs.readFileSync(path.join(__dirname, '..', 'storage.rules'), 'utf8') },
  });

  const alice = testEnv.authenticatedContext('alice').storage();
  const bob = testEnv.authenticatedContext('bob').storage();

  // ── Verifiable locally: avatar rules (no Firestore dependency) ──
  console.log('\nStorage — avatars (locally verifiable):');
  await check('owner can write own avatar',
    assertSucceeds(uploadBytes(ref(alice, 'avatars/alice'), DATA)));
  await check('cannot write someone else\'s avatar',
    assertFails(uploadBytes(ref(bob, 'avatars/alice'), DATA)));

  // ── Verifiable locally: plan covers (no Firestore lookup — the cover is uploaded
  //    at create time, before the plan doc exists, so any signed-in user may upload
  //    one, up to 10 MB; covers came back 2026-09-20 with custom GIF/photo covers). ──
  const anon = testEnv.unauthenticatedContext().storage();
  await check('signed-in user can upload a plan cover',
    assertSucceeds(uploadBytes(ref(alice, 'plan-covers/plan1.jpg'), DATA)));
  await check('signed-out user cannot upload a plan cover',
    assertFails(uploadBytes(ref(anon, 'plan-covers/plan2.jpg'), DATA)));
  await check('plan covers over 10 MB are refused',
    assertFails(uploadBytes(ref(alice, 'plan-covers/plan3.jpg'), new Uint8Array(10 * 1024 * 1024 + 1))));

  // ── Verifiable locally: who can open a ticket (the upload rule is cross-service) ──
  console.log('\nStorage — tickets (reading is locally verifiable):');
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await uploadBytes(ref(ctx.storage(), 'tickets/plan1/bob/t1.pdf'), DATA, { contentType: 'application/pdf', customMetadata: { uploadedBy: 'alice' } });
  });
  const carol = testEnv.authenticatedContext('carol').storage();
  await check('the person a ticket is for can open it', assertSucceeds(getBytes(ref(bob, 'tickets/plan1/bob/t1.pdf'))));
  await check('whoever uploaded it can open it', assertSucceeds(getBytes(ref(alice, 'tickets/plan1/bob/t1.pdf'))));
  await check('nobody else can open it', assertFails(getBytes(ref(carol, 'tickets/plan1/bob/t1.pdf'))));
  await check('signed out, nobody can', assertFails(getBytes(ref(testEnv.unauthenticatedContext().storage(), 'tickets/plan1/bob/t1.pdf'))));

  // ── Private media: outsiders can't list or open it. The deny side is locally
  //    verifiable — exists() is false here, exactly as it is for an outsider. ──
  console.log('\nStorage — private media (deny side locally verifiable):');
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const s = ctx.storage();
    await uploadBytes(ref(s, 'chat-media/dm__alice__bob/v1.m4a'), DATA);
    await uploadBytes(ref(s, 'moments/plan1/m1.jpg'), DATA);
    await uploadBytes(ref(s, 'plan-photos/plan1/p1.jpg'), DATA);
    await uploadBytes(ref(s, 'chat-media/global/g1.jpg'), DATA);
  });
  await check("outsider CANNOT list a DM's media", assertFails(listAll(ref(carol, 'chat-media/dm__alice__bob'))));
  await check('outsider CANNOT open a DM voice note', assertFails(getBytes(ref(carol, 'chat-media/dm__alice__bob/v1.m4a'))));
  await check("outsider CANNOT list a plan's album", assertFails(listAll(ref(carol, 'moments/plan1'))));
  await check('outsider CANNOT open a plan photo', assertFails(getBytes(ref(carol, 'plan-photos/plan1/p1.jpg'))));
  await check('signed-in users CAN open global chat media', assertSucceeds(getBytes(ref(carol, 'chat-media/global/g1.jpg'))));
  await check('signed out, nobody can open global chat media', assertFails(getBytes(ref(anon, 'chat-media/global/g1.jpg'))));

  // ── Cross-service branches: cannot be exercised here (see SCOPE NOTE) ──
  console.log('\nStorage — cross-service participant rules (deploy-verified, see #6803):');
  skip('participant can upload plan-photos/{planId}/{photoId}');
  skip('outsider cannot upload to plan-photos of a plan they are not in');
  skip('participant can upload moments/{planId}/...');
  skip('outsider cannot upload moments to a plan they are not in');
  skip('participant can upload chat-media/{roomId}/{file}');
  skip('outsider cannot upload chat-media to a plan they are not in');
  skip('participant can upload a ticket for someone in the plan (tickets/{planId}/{forUid}/…)');
  skip('nobody can upload a ticket for someone outside the plan');

  await testEnv.cleanup();
  console.log(`\n${passed} passed, ${failed} failed, ${skipped} skipped (cross-service)`);
  console.log(
    '\nDEPLOY-VERIFY (run once in staging after `firebase deploy --only storage`):\n' +
    '  As a participant of a plan: uploading to plan-photos/<planId>/x, moments/<planId>/x,\n' +
    '  chat-media/<planId>/x should SUCCEED. As a non-participant: each should be DENIED.'
  );
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
