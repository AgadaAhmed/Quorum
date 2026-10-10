// One-off: move private fields (email, phone, pushToken, emergencyContact) off
// every public users/{uid} doc into users/{uid}/private/info. Same move the
// onUserWritten Cloud Function does on each new write; this catches the docs
// nobody has touched since it shipped. Idempotent. Dry run by default.
// Needs Application Default Credentials (`gcloud auth application-default login`).
// Usage: node scripts/migrate-private-fields.mjs [--apply]
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
// firebase-admin is already a dependency of the Cloud Functions package.
const require = createRequire(join(here, '..', 'functions', 'package.json'));
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

initializeApp({ credential: applicationDefault(), projectId: 'quorum-323e1' });
const db = getFirestore();
const apply = process.argv.includes('--apply');

// Keep in sync with PRIVATE_USER_FIELDS in functions/index.js.
const FIELDS = ['email', 'phone', 'pushToken', 'fcmToken', 'emergencyContact'];

const users = await db.collection('users').get();
let moved = 0;
let writer = db.batch();
let pending = 0;
for (const snap of users.docs) {
  const data = snap.data();
  const found = FIELDS.filter((f) => data[f] !== undefined);
  if (!found.length) continue;
  moved++;
  const priv = {};
  const strip = {};
  for (const f of found) {
    if (data[f] !== null && data[f] !== '') priv[f] = data[f];
    strip[f] = FieldValue.delete();
  }
  console.log(`${snap.id}: ${found.join(', ')}`);
  if (!apply) continue;
  // Never overwrite a newer private value with the stale public one.
  const privRef = snap.ref.collection('private').doc('info');
  const existing = (await privRef.get()).data() || {};
  for (const f of Object.keys(priv)) if (existing[f] !== undefined) delete priv[f];
  if (Object.keys(priv).length) writer.set(privRef, priv, { merge: true });
  writer.update(snap.ref, strip);
  pending += 2;
  if (pending >= 400) {
    await writer.commit();
    writer = db.batch();
    pending = 0;
  }
}
if (apply && pending) await writer.commit();
console.log(`\n${users.size} users, ${moved} with private fields on the public doc${apply ? ' — moved.' : ' (dry run; pass --apply to move).'}`);
