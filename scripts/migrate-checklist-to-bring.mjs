// One-off (Phase 5): copy each plan's old `checklist` map into the new bring
// list (plans/{id}/bring/{itemId}). Whoever ticked an item becomes the person
// bringing it. Same item ids, so running it twice changes nothing; the old map
// stays where it is (older app versions still show it).
// Needs Application Default Credentials (`gcloud auth application-default login`).
// Usage: node scripts/migrate-checklist-to-bring.mjs [--apply]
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

const plans = await db.collection('plans').select('checklist', 'participants', 'createdBy').get();
let items = 0;
let planCount = 0;
for (const snap of plans.docs) {
  const map = snap.get('checklist');
  if (!map || typeof map !== 'object') continue;
  const entries = Object.entries(map).filter(([, v]) => v && typeof v.text === 'string' && v.text.trim());
  if (!entries.length) continue;
  planCount++;
  const inPlan = new Set([...(snap.get('participants') || []), snap.get('createdBy')]);
  const batch = db.batch();
  for (const [id, v] of entries) {
    const ref = snap.ref.collection('bring').doc(id.replace(/\//g, '_').slice(0, 200));
    if ((await ref.get()).exists) continue;
    items++;
    const bringer = typeof v.completedBy === 'string' && inPlan.has(v.completedBy) ? v.completedBy : null;
    console.log(`${snap.id}/${id}: "${v.text.trim().slice(0, 80)}"${bringer ? ` — ${bringer}` : ''}`);
    batch.set(ref, {
      text: v.text.replace(/\s+/g, ' ').trim().slice(0, 80),
      addedBy: typeof v.addedBy === 'string' ? v.addedBy : snap.get('createdBy'),
      bringer,
      createdAt: FieldValue.serverTimestamp(),
      ...(bringer ? { claimedAt: FieldValue.serverTimestamp() } : {}),
    });
  }
  if (apply) await batch.commit();
}
console.log(`${items} items in ${planCount} plans ${apply ? 'copied' : 'would be copied (dry run; pass --apply)'}.`);
