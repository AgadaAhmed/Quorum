// One-off: give every plan that has a time a `startAt` Timestamp. The reminder
// scheduler (sendPlanReminders) queries startAt; onPlanCreate / onPlanUpdate
// keep it in step from now on, this catches plans nobody has touched since.
// Idempotent. Dry run by default.
// Needs Application Default Credentials (`gcloud auth application-default login`).
// Usage: node scripts/backfill-plan-startAt.mjs [--apply]
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
// firebase-admin and the date helper come from the Cloud Functions package.
const require = createRequire(join(here, '..', 'functions', 'package.json'));
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const { toMs } = require(join(here, '..', 'functions', 'coordination.js'));

initializeApp({ credential: applicationDefault(), projectId: 'quorum-323e1' });
const db = getFirestore();
const apply = process.argv.includes('--apply');

const plans = await db.collection('plans').get();
let changed = 0;
let writer = db.batch();
let pending = 0;
for (const snap of plans.docs) {
  const data = snap.data();
  const start = toMs(data.dateTimestamp);
  if (start == null || toMs(data.startAt) === start) continue;
  changed++;
  console.log(`${snap.id}: startAt ${new Date(start).toISOString()} (${data.status})`);
  if (!apply) continue;
  writer.update(snap.ref, { startAt: Timestamp.fromMillis(start) });
  if (++pending === 400) {
    await writer.commit();
    writer = db.batch();
    pending = 0;
  }
}
if (apply && pending) await writer.commit();
console.log(`${changed} of ${plans.size} plans ${apply ? 'updated' : 'would change (dry run; pass --apply)'}.`);
