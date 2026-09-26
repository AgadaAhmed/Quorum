// Key out the background, loop, and export transparent animated WebP + still.
// Input:  scripts/decorations/raw/<id>.mp4  (from Higgsfield)
// Output: scripts/decorations/out/<decorations|stickers>/<id>.webp and <id>-still.webp
// Usage:  node scripts/decorations/process.mjs [id ...]   (no ids = everything in raw/)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(readFileSync(join(here, 'manifest.json'), 'utf8'));
const items = [
  ...manifest.decorations.map((d) => ({ ...d, kind: 'decorations', size: 512 })),
  ...manifest.stickers.map((s) => ({ ...s, kind: 'stickers', size: 320 })),
];
const wanted = new Set(process.argv.slice(2));

// Green: chroma key + despill. Black: key the black (emissive art glows on black).
const KEY = {
  green: 'colorkey=0x00FF00:0.30:0.12,despill=type=green',
  black: 'colorkey=0x000000:0.10:0.20',
};

const MAX_KB = 600;

for (const it of items) {
  if (wanted.size && !wanted.has(it.id)) continue;
  const src = join(here, 'raw', `${it.id}.mp4`);
  if (!existsSync(src)) {
    if (wanted.size) console.log(`skip ${it.id} (no raw/${it.id}.mp4)`);
    continue;
  }
  const outDir = join(here, 'out', it.kind);
  mkdirSync(outDir, { recursive: true });
  const anim = join(outDir, `${it.id}.webp`);
  const still = join(outDir, `${it.id}-still.webp`);
  const vf = [
    KEY[it.bg] ?? KEY.green,
    'fps=20',
    `scale=${it.size}:${it.size}:force_original_aspect_ratio=decrease`,
    `pad=${it.size}:${it.size}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`,
    'format=yuva420p',
  ].join(',');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-t', '4', '-vf', vf,
    '-c:v', 'libwebp_anim', '-lossless', '0', '-q:v', '70', '-loop', '0', '-an', anim]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-vf', vf, '-frames:v', '1',
    '-c:v', 'libwebp', '-q:v', '80', still]);
  const kb = Math.round(statSync(anim).size / 1024);
  console.log(`${it.kind}/${it.id}: ${kb} KB${kb > MAX_KB ? `  (over ${MAX_KB} KB — lower -q:v or fps)` : ''}`);
}
