// Upload processed art to Storage and upsert the Firestore catalog. Idempotent.
// Needs Application Default Credentials: `gcloud auth application-default login`,
// or GOOGLE_APPLICATION_CREDENTIALS=<service-account.json> (never commit it).
// Usage: node scripts/decorations/upload.mjs [id ...]   (no ids = everything processed)
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
// firebase-admin is already a dependency of the Cloud Functions package.
const require = createRequire(join(here, '..', '..', 'functions', 'package.json'));
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getStorage, getDownloadURL } = require('firebase-admin/storage');

initializeApp({
  credential: applicationDefault(),
  projectId: 'quorum-323e1',
  storageBucket: 'quorum-323e1.firebasestorage.app',
});
const db = getFirestore();
const bucket = getStorage().bucket();

const manifest = JSON.parse(readFileSync(join(here, 'manifest.json'), 'utf8'));
const wanted = new Set(process.argv.slice(2).filter((a) => !a.startsWith('--')));
const all = [
  ...manifest.decorations.map((d) => ({ ...d, kind: 'decorations' })),
  // Stickers are retired (user decision 2026-10-10); only with --stickers.
  ...(process.argv.includes('--stickers') ? manifest.stickers.map((s) => ({ ...s, kind: 'stickers' })) : []),
  ...(manifest.banners ?? []).map((b) => ({ ...b, kind: 'banners' })),
];

async function put(localPath, remotePath) {
  await bucket.upload(localPath, {
    destination: remotePath,
    metadata: { contentType: 'image/webp', cacheControl: 'public, max-age=31536000' },
  });
  return getDownloadURL(bucket.file(remotePath));
}

let published = 0;
for (const it of all) {
  if (wanted.size && !wanted.has(it.id)) continue;
  const anim = join(here, 'out', it.kind, `${it.id}.webp`);
  const still = join(here, 'out', it.kind, `${it.id}-still.webp`);
  if (!existsSync(anim) || !existsSync(still)) {
    if (wanted.size) console.log(`skip ${it.id} (not processed)`);
    continue;
  }
  // Files are cached for a year by URL, so re-rendered art (manifest `rev`)
  // goes to a new path — otherwise phones keep showing the old version.
  const base = `${it.kind}/${it.id}${it.rev ? `-v${it.rev}` : ''}`;
  const url = await put(anim, `${base}.webp`);
  const stillUrl = await put(still, `${base}-still.webp`);
  await db.collection(it.kind).doc(it.id).set(
    { name: it.name, pack: it.pack, order: it.order, active: true, url, stillUrl },
    { merge: true },
  );
  published++;
  console.log(`published ${it.kind}/${it.id}`);
}
console.log(`${published} item(s) published`);
