// Key out the background, fit, loop, and export transparent animated WebP + still.
// Input:  scripts/decorations/raw/<id>.mp4  (Higgsfield clip), or raw/<id>.png plus a
//         manifest `motion` (spin | sway | bob | pulse) for items without a clip.
// Output: scripts/decorations/out/<decorations|stickers>/<id>.webp and <id>-still.webp
// Usage:  node scripts/decorations/process.mjs [id ...]   (no ids = everything in raw/)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(readFileSync(join(here, 'manifest.json'), 'utf8'));
const items = [
  ...manifest.decorations.map((d) => ({ ...d, kind: 'decorations', size: 384 })),
  ...manifest.stickers.map((s) => ({ ...s, kind: 'stickers', size: 320 })),
];
const wanted = new Set(process.argv.slice(2));

const FPS = 15;
const MOTION_FPS = 12; // local motions are gentle; fewer frames keeps detailed art near budget
const LOOP_S = 3;
const MAX_KB = 600;

// Green: chroma key (no despill — it shifted gold to orange and mint to grey). Black: key the black (emissive art glows on black).
// Models rarely hit pure #00FF00 (seen: #5ED466), so key on the colour actually
// sampled from the source's top-left corner — a fixed key left the bg ~25% opaque.
const KEY = {
  green: (hex) => `colorkey=0x${hex}:0.20:0.10`,
  black: () => 'colorkey=0x000000:0.10:0.20',
};

function cornerColour(src) {
  const px = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', src, '-frames:v', '1',
    '-vf', 'crop=8:8:4:4,scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  return [...px.subarray(0, 3)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

// Decorations: scale + shift so the art's centre hole (measured, `fit` in the manifest)
// lands on the avatar photo, which Avatar.tsx draws at 1/1.3 of the decoration box.
// Stickers: fit the whole frame.
function frame(it) {
  const S = it.size;
  if (!it.fit) {
    return [`scale=${S}:${S}:force_original_aspect_ratio=decrease`,
      `pad=${S}:${S}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`];
  }
  const W = Math.round(S * it.fit.zoom);
  const x = Math.round(S + it.fit.cx * W - S / 2);
  const y = Math.round(S + it.fit.cy * W - S / 2);
  return [`scale=${W}:${W}`, `pad=${W + 2 * S}:${W + 2 * S}:${S}:${S}:color=0x00000000`,
    `crop=${S}:${S}:${x}:${y}`];
}

// Seamless LOOP_S-second motions for items without a clip (all periodic in LOOP_S).
function motion(kind, S) {
  const wave = `sin(2*PI*t/${LOOP_S})`;
  switch (kind) {
    case 'spin': // 45° per loop — only for 8-fold symmetric art
      return [`rotate=PI/4*t/${LOOP_S}:c=none`];
    case 'sway':
      return [`rotate=0.07*${wave}:c=none`];
    case 'bob': {
      const m = Math.round(S * 0.05);
      return [`pad=${S}:${S + 2 * m}:0:${m}:color=0x00000000`,
        `crop=${S}:${S}:0:${m}+${m * 0.7}*${wave}`];
    }
    case 'pulse':
      return [`scale=w='trunc(${S}*(0.95+0.05*${wave})/2)*2':h=-2:eval=frame`,
        `pad=${S}:${S}:(ow-iw)/2:(oh-ih)/2:color=0x00000000:eval=frame`];
    default:
      return [];
  }
}

for (const it of items) {
  if (wanted.size && !wanted.has(it.id)) continue;
  const clip = join(here, 'raw', `${it.id}.mp4`);
  const png = join(here, 'raw', `${it.id}.png`);
  const hasClip = existsSync(clip);
  if (!hasClip && !existsSync(png)) {
    if (wanted.size) console.log(`skip ${it.id} (no raw/${it.id}.mp4 or .png)`);
    continue;
  }
  const src = hasClip ? clip : png;
  const input = hasClip ? ['-i', src] : ['-loop', '1', '-framerate', String(MOTION_FPS), '-i', src];
  const outDir = join(here, 'out', it.kind);
  mkdirSync(outDir, { recursive: true });
  const anim = join(outDir, `${it.id}.webp`);
  const still = join(outDir, `${it.id}-still.webp`);
  const base = [
    (KEY[it.bg] ?? KEY.green)(it.bg === 'black' ? '000000' : cornerColour(src)),
    'format=rgba',
    // colorkey leaves still images at alpha 1, not 0: invisible, but it defeats compression.
    "lutrgb=a='if(lt(val,8),0,val)'",
    ...frame(it),
  ];
  const tail = [`fps=${hasClip ? FPS : MOTION_FPS}`, 'format=yuva420p'];
  const animVf = [...base, ...(hasClip ? [] : motion(it.motion ?? 'bob', it.size)), ...tail].join(',');
  // Detailed art that moves every pixel (sway/pulse) can't reuse frames, so step the
  // quality down until it fits the budget.
  let kb = 0;
  let q = 0;
  for (q of [65, 50]) {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...input, '-t', String(LOOP_S), '-vf', animVf,
      '-c:v', 'libwebp_anim', '-lossless', '0', '-q:v', String(q), '-compression_level', '4',
      '-loop', '0', '-an', anim]);
    kb = Math.round(statSync(anim).size / 1024);
    if (kb <= MAX_KB) break;
  }
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-vf', [...base, 'format=yuva420p'].join(','),
    '-frames:v', '1', '-c:v', 'libwebp', '-q:v', '80', still]);
  if (statSync(still).size === 0) throw new Error(`${it.id}: empty still`);
  const how = hasClip ? 'clip' : `png+${it.motion ?? 'bob'}`;
  console.log(`${it.kind}/${it.id} (${how}): ${kb} KB q${q}${kb > MAX_KB ? `  (over ${MAX_KB} KB)` : ''}`);
}
