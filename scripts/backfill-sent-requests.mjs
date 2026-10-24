// One-off (friend-accept fix, 2026-10-24): acceptFriendRequest only accepts
// when the requester's own doc lists the accepter in `sentRequests`. Requests
// sent before that field existed only live on the recipient's friendRequests,
// so copy each pending one back onto its sender. Run BEFORE deploying the new
// rules/function so nothing pending breaks. Running it twice changes nothing.
// Needs Application Default Credentials (`gcloud auth application-default login`).
// Usage: node scripts/backfill-sent-requests.mjs [--apply]
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, '..', 'functions', 'package.json'));
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

initializeApp({ credential: applicationDefault(), projectId: 'quorum-323e1' });
const db = getFirestore();
const apply = process.argv.includes('--apply');

const users = await db.collection('users').select('friendRequests').get();
const exists = new Set(users.docs.map((d) => d.id));
const sent = new Map(); // sender uid -> recipients
for (const snap of users.docs) {
  for (const r of snap.get('friendRequests') || []) {
    if (!r || typeof r.fromId !== 'string' || !exists.has(r.fromId) || r.fromId === snap.id) continue;
    if (!sent.has(r.fromId)) sent.set(r.fromId, new Set());
    sent.get(r.fromId).add(snap.id);
  }
}
let n = 0;
for (const [from, to] of sent) {
  n += to.size;
  console.log(`${from} -> ${[...to].join(', ')}`);
  if (apply) await db.collection('users').doc(from).update({ sentRequests: FieldValue.arrayUnion(...to) });
}
console.log(`${n} pending request(s) from ${sent.size} sender(s)${apply ? ' backfilled' : ' (dry run — pass --apply)'}`);
