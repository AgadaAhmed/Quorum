// Key out the background, fit, loop, and export transparent animated WebP + still.
// Input:  scripts/decorations/raw/<id>.mp4  (Higgsfield clip), or raw/<id>.png plus a
//         manifest `motion` for items without a clip (decorations: spin | sway | glow;
//         stickers may also bob | pulse).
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
  // Stickers are retired (user decision 2026-10-10); only with --stickers.
  ...(process.argv.includes('--stickers') ? manifest.stickers.map((s) => ({ ...s, kind: 'stickers', size: 320 })) : []),
];
const banners = manifest.banners ?? [];
const wanted = new Set(process.argv.slice(2).filter((a) => !a.startsWith('--')));

const FPS = 15;
const MOTION_FPS = 12; // local motions are gentle; fewer frames keeps detailed art near budget
const LOOP_S = 3;
const MAX_KB = 900; // detailed AI loops (confetti, neon) need more than the old local motions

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

// Decorations must keep their centre hole on the photo every frame, so only
// motions that pivot on the centre or change colour are allowed. (bob/pulse slid
// or shrank the ring and the photo poked out — the "not centred" bug.)
const DECORATION_MOTIONS = new Set(['spin', 'sway', 'glow']);

// Seamless LOOP_S-second motions for items without a clip (all periodic in LOOP_S).
function motion(kind, S) {
  const wave = `sin(2*PI*t/${LOOP_S})`;
  switch (kind) {
    case 'spin': // 45° per loop — only for 8-fold symmetric art
      return [`rotate=PI/4*t/${LOOP_S}:c=none`];
    case 'sway':
      return [`rotate=0.07*${wave}:c=none`];
    case 'glow': // brightness/saturation breathe; geometry never moves
      return [`eq=brightness=0.06*${wave}:saturation=1+0.25*${wave}:eval=frame`];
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
  const mv = it.motion ?? (it.kind === 'decorations' ? 'sway' : 'bob');
  if (!hasClip && it.kind === 'decorations' && !DECORATION_MOTIONS.has(mv)) {
    throw new Error(`${it.id}: motion "${mv}" moves the ring off the photo; use ${[...DECORATION_MOTIONS].join(' | ')}`);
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
    // Opt-in (manifest `despill`) for chrome/glass that reflects the green
    // screen: pulls the green cast off the art and its soft edges. Off by
    // default — on coloured art it shifted gold to orange and mint to grey.
    ...(it.despill ? ['despill=type=green:mix=0.6:expand=0.1'] : []),
    // colorkey leaves still images at alpha 1, not 0: invisible, but it defeats compression.
    "lutrgb=a='if(lt(val,8),0,val)'",
    ...frame(it),
  ];
  // Per-item `fps` (manifest) for art that's heavy at full rate: soft glows and
  // lots of moving particles compress badly.
  const tail = [`fps=${it.fps ?? (hasClip ? FPS : MOTION_FPS)}`, 'format=yuva420p'];
  const animVf = [...base, ...(hasClip ? [] : motion(mv, it.size)), ...tail].join(',');
  // Detailed art that moves every pixel (sway/pulse) can't reuse frames, so step the
  // quality down until it fits the budget.
  let kb = 0;
  let q = 0;
  for (q of [65, 50, 40]) {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...input, '-t', String(LOOP_S), '-vf', animVf,
      '-c:v', 'libwebp_anim', '-lossless', '0', '-q:v', String(q), '-compression_level', '4',
      '-loop', '0', '-an', anim]);
    kb = Math.round(statSync(anim).size / 1024);
    if (kb <= MAX_KB) break;
  }
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-vf', [...base, 'format=yuva420p'].join(','),
    '-frames:v', '1', '-c:v', 'libwebp', '-q:v', '80', still]);
  if (statSync(still).size === 0) throw new Error(`${it.id}: empty still`);
  // Manifest `stabilize`: the AI clip zoomed/drifted mid-loop — lock every
  // frame's ring back onto frame 0's (stabilize.py), then re-check the size.
  if (it.stabilize && hasClip) {
    execFileSync('python', [join(here, 'stabilize.py'), anim], { stdio: 'inherit' });
    kb = Math.round(statSync(anim).size / 1024);
  }
  const how = hasClip ? 'clip' : `png+${mv}`;
  console.log(`${it.kind}/${it.id} (${how}): ${kb} KB q${q}${kb > MAX_KB ? `  (over ${MAX_KB} KB)` : ''}`);
}

// ── Banners ──────────────────────────────────────────────────────────────────
// Full-bleed scenes: no keying. Input raw/banners/<id>.mp4 (a 16:9 Kling loop
// whose first and last frame are the source image) + raw/banners/<id>.png (that
// 2K source image, used for a crisp still). Output out/banners/<id>.webp + -still.webp.
const BANNER_W = 1280;     // phones show banners ~1000-1300 px wide
const BANNER_STILL_W = 1600;
const BANNER_FPS = 24;     // Kling's native rate — no dropped frames
const BANNER_MAX_KB = 2600;

for (const it of banners) {
  if (wanted.size && !wanted.has(it.id)) continue;
  const clip = join(here, 'raw', 'banners', `${it.id}.mp4`);
  const png = join(here, 'raw', 'banners', `${it.id}.png`);
  if (!existsSync(clip) || !existsSync(png)) {
    if (wanted.size) console.log(`skip ${it.id} (needs raw/banners/${it.id}.mp4 and .png)`);
    continue;
  }
  const outDir = join(here, 'out', 'banners');
  mkdirSync(outDir, { recursive: true });
  const anim = join(outDir, `${it.id}.webp`);
  const still = join(outDir, `${it.id}-still.webp`);
  // Centre-crop to exactly 16:9 (Kling returns e.g. 1284x716), then scale.
  const vf = [`crop='min(iw,ih*16/9)':'min(ih,iw*9/16)'`, `scale=${BANNER_W}:-2:flags=lanczos`, `fps=${BANNER_FPS}`];
  let kb = 0;
  let q = 0;
  for (q of [80, 70, 60]) {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', clip, '-t', String(LOOP_S), '-vf', vf.join(','),
      '-c:v', 'libwebp_anim', '-lossless', '0', '-q:v', String(q), '-compression_level', '6',
      '-loop', '0', '-an', anim]);
    kb = Math.round(statSync(anim).size / 1024);
    if (kb <= BANNER_MAX_KB) break;
  }
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', png,
    '-vf', `crop='min(iw,ih*16/9)':'min(ih,iw*9/16)',scale=${BANNER_STILL_W}:-2:flags=lanczos`,
    '-frames:v', '1', '-c:v', 'libwebp', '-q:v', '86', still]);
  const stillKb = Math.round(statSync(still).size / 1024);
  console.log(`banners/${it.id}: ${kb} KB q${q}, still ${stillKb} KB${kb > BANNER_MAX_KB ? `  (over ${BANNER_MAX_KB} KB)` : ''}`);
}
