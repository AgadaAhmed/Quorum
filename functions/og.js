'use strict';
// Link previews (WhatsApp, iMessage, Slack…): the Open Graph text for a shared
// plan, the tags swapped into the site's HTML shell, and the 1200×630 card
// layout as a satori element tree. Pure, node:test. Only what an invite already
// shows: title, when, the venue's name, the vote count — no names, no address.

const SITE = 'https://quorums.co.za';
const INK = '#0b0b0b';
const PAPER = '#f4f2ec';
const ACCENT = '#1E9E52'; // the brand's one accent: quorum reached
const GREY = '#6b6862';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clip = (s, n) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

function toMs(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') { const t = Date.parse(v); return Number.isNaN(t) ? null : t; }
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v.seconds === 'number') return v.seconds * 1000;
  if (typeof v._seconds === 'number') return v._seconds * 1000;
  return null;
}

/** "Sat 18 Oct · 18:00" in the plan's time zone. */
function whenLabel(ms, tz = 'Africa/Johannesburg') {
  const d = new Date(ms);
  const day = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).format(d);
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  return `${day} · ${time}`;
}

/** The venue's name only (never a street address). */
function whereLabel(plan) {
  const name = plan.place && plan.place.name;
  if (name) return clip(name, 40);
  const loc = String(plan.location || '').split(',')[0].trim();
  return /\d/.test(loc) ? '' : clip(loc, 40); // "12 Smith St" stays out of previews
}

/** Everything the preview needs from a plan doc. */
function planPreview(plan) {
  const p = plan || {};
  // A surprise plan's link could reach the person it's for: say nothing.
  if (p.surpriseFor) {
    return { title: 'A plan on Quorum', description: 'Tap to see it on Quorum.', card: null };
  }
  const title = clip(p.title || 'A plan on Quorum', 80);
  const unlocked = Array.isArray(p.timeOptions) && p.timeOptions.length >= 2 && !p.lockedOptionId;
  const start = toMs(p.dateTimestamp);
  const when = unlocked ? 'Picking a time' : start != null ? whenLabel(start, p.timeZone || 'Africa/Johannesburg') : clip(p.date || 'Date to be decided', 40);
  const where = whereLabel(p);
  const yes = (p.votes || []).length;
  const needed = Math.max(1, Number(p.requiredVotes) || 1);
  const on = p.status === 'confirmed';
  const going = (p.participants || []).length;
  const line = on ? `It's on · ${going} going` : `${Math.min(yes, needed)} of ${needed} in`;
  const description = [when, where, line].filter(Boolean).join(' · ') + (on ? '' : '. Tap to join on Quorum.');
  return { title, description, card: { title, when, where, yes: Math.min(yes, needed), needed, on, going } };
}

const GENERIC = {
  title: 'Quorum — plans that actually happen',
  description: 'Quorum turns group chat into real plans. Propose it, invite your people, and once enough vote yes, it\'s on.',
  image: `${SITE}/og.png`,
};

/** The site's HTML shell with this link's title, description, image and URL. */
function injectMeta(html, m) {
  const meta = { ...GENERIC, ...m };
  let out = String(html)
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta\s+(?:property|name)="(?:og:[^"]*|twitter:[^"]*|description)"[^>]*>\s*/gi, '');
  const tags = [
    `<title>${esc(meta.title)}</title>`,
    `<meta name="description" content="${esc(meta.description)}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="Quorum" />',
    `<meta property="og:url" content="${esc(meta.url || SITE)}" />`,
    `<meta property="og:title" content="${esc(meta.title)}" />`,
    `<meta property="og:description" content="${esc(meta.description)}" />`,
    `<meta property="og:image" content="${esc(meta.image)}" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    `<meta property="og:image:alt" content="${esc(meta.title)}" />`,
    '<meta property="og:locale" content="en_ZA" />',
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${esc(meta.title)}" />`,
    `<meta name="twitter:description" content="${esc(meta.description)}" />`,
    `<meta name="twitter:image" content="${esc(meta.image)}" />`,
  ].join('\n    ');
  out = out.replace(/<head([^>]*)>/i, (h) => `${h}\n    ${tags}`);
  return out;
}

/** Invite codes are 6–12 letters/digits; anything else gets the generic preview. */
const cleanCode = (s) => {
  const c = String(s || '').trim().toUpperCase();
  return /^[A-Z0-9]{4,16}$/.test(c) ? c : '';
};

// ── The card (satori element tree; flexbox only) ─────────────────────────────
const el = (type, style, children) => ({ type, props: { style, children } });
const titleSize = (t) => (t.length <= 14 ? 124 : t.length <= 26 ? 100 : t.length <= 44 ? 80 : 62);

function planCard(card) {
  const boxes = [];
  const n = Math.min(card.needed, 12);
  for (let i = 0; i < n; i++) {
    const filled = i < card.yes || card.on;
    boxes.push(el('div', {
      display: 'flex', flex: 1, height: 44, marginRight: i < n - 1 ? 10 : 0, border: `5px solid ${card.on ? ACCENT : INK}`,
      backgroundColor: filled ? (card.on ? ACCENT : INK) : PAPER,
    }));
  }
  const meta = [card.when, card.where].filter(Boolean).join('  ·  ').toUpperCase();
  return el('div', {
    width: 1200, height: 630, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
    backgroundColor: PAPER, color: INK, padding: '56px 64px', border: `14px solid ${INK}`, fontFamily: 'JetBrains Mono',
  }, [
    el('div', { display: 'flex', justifyContent: 'space-between', alignItems: 'center' }, [
      el('div', { display: 'flex', fontFamily: 'Anton', fontSize: 46, letterSpacing: 2 }, 'QUORUM'),
      el('div', { display: 'flex', fontSize: 22, fontWeight: 700, letterSpacing: 4, color: GREY }, card.on ? "IT'S ON" : "YOU'RE INVITED"),
    ]),
    el('div', { display: 'flex', flexDirection: 'column' }, [
      el('div', { display: 'flex', fontFamily: 'Anton', fontSize: titleSize(card.title), lineHeight: 1.0, textTransform: 'uppercase' }, card.title),
      el('div', { display: 'flex', marginTop: 22, fontSize: 28, fontWeight: 700, letterSpacing: 3 }, meta || ' '),
    ]),
    el('div', { display: 'flex', flexDirection: 'column' }, [
      el('div', { display: 'flex' }, boxes),
      el('div', { display: 'flex', justifyContent: 'space-between', marginTop: 18, fontSize: 24, fontWeight: 700, letterSpacing: 3 }, [
        el('div', { display: 'flex', color: card.on ? ACCENT : INK }, card.on ? `QUORUM REACHED · ${card.going} GOING` : `${card.yes} OF ${card.needed} IN`),
        el('div', { display: 'flex', color: GREY }, 'QUORUMS.CO.ZA'),
      ]),
    ]),
  ]);
}

module.exports = { SITE, GENERIC, esc, clip, toMs, whenLabel, whereLabel, planPreview, injectMeta, cleanCode, planCard, titleSize };
