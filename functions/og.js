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

/** A Wrapped share id: 10–24 letters/digits. */
const cleanShareId = (s) => {
  const c = String(s || '').trim();
  return /^[A-Za-z0-9]{10,24}$/.test(c) ? c : '';
};

/** "Kea's 2026 in plans": their own numbers only (no emoji: the card fonts don't have them). */
function wrappedCard(w) {
  const first = String(w.name || '').trim().split(/\s+/)[0];
  const heading = `${first ? `${first}'s` : 'My'} ${w.year} in plans`.toUpperCase();
  const stat = (n, label) => el('div', { display: 'flex', flexDirection: 'column', marginRight: 56 }, [
    el('div', { display: 'flex', fontFamily: 'Anton', fontSize: 64, lineHeight: 1 }, String(n)),
    el('div', { display: 'flex', fontSize: 20, fontWeight: 700, letterSpacing: 3, color: GREY, marginTop: 6 }, label),
  ]);
  const stats = [];
  if (w.longestWeekStreak >= 2) stats.push(stat(w.longestWeekStreak, 'WEEK STREAK'));
  stats.push(stat(w.places || 0, (w.places === 1 ? 'PLACE' : 'PLACES')));
  if (w.photos) stats.push(stat(w.photos, w.photos === 1 ? 'PHOTO' : 'PHOTOS'));
  const extra = [w.topCategory ? `FAVOURITE: ${String(w.topCategory).toUpperCase()}` : '', w.busiestMonth ? `BUSIEST: ${String(w.busiestMonth.name).toUpperCase()}` : '']
    .filter(Boolean).join('  ·  ');
  return el('div', {
    width: 1200, height: 630, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
    backgroundColor: INK, color: PAPER, padding: '52px 64px', fontFamily: 'JetBrains Mono',
  }, [
    el('div', { display: 'flex', justifyContent: 'space-between', alignItems: 'center' }, [
      el('div', { display: 'flex', fontFamily: 'Anton', fontSize: 44, letterSpacing: 2 }, 'QUORUM'),
      el('div', { display: 'flex', fontSize: 22, fontWeight: 700, letterSpacing: 4, color: GREY }, heading),
    ]),
    el('div', { display: 'flex', alignItems: 'flex-end' }, [
      el('div', { display: 'flex', fontFamily: 'Anton', fontSize: 210, lineHeight: 0.9, color: ACCENT, marginRight: 32 }, String(w.happened || 0)),
      el('div', { display: 'flex', flexDirection: 'column', marginBottom: 18 }, [
        el('div', { display: 'flex', fontFamily: 'Anton', fontSize: 64, lineHeight: 1 }, w.happened === 1 ? 'PLAN' : 'PLANS'),
        el('div', { display: 'flex', fontFamily: 'Anton', fontSize: 64, lineHeight: 1 }, 'THAT HAPPENED'),
      ]),
    ]),
    el('div', { display: 'flex', flexDirection: 'column' }, [
      el('div', { display: 'flex' }, stats),
      el('div', { display: 'flex', justifyContent: 'space-between', marginTop: 22, fontSize: 20, fontWeight: 700, letterSpacing: 3 }, [
        el('div', { display: 'flex' }, extra || ' '),
        el('div', { display: 'flex', color: GREY }, 'QUORUMS.CO.ZA'),
      ]),
    ]),
  ]);
}

// ── Story cards (Phase 5): 1080x1920 for WhatsApp Status and Instagram stories ──
const storyTitleSize = (t) => (t.length <= 12 ? 168 : t.length <= 24 ? 132 : t.length <= 44 ? 104 : 80);

/** The plan, tall: title, when and where, the yes boxes, and the join link printed on it. */
function storyCard(card, code) {
  const n = Math.min(card.needed, 12);
  const rows = n > 6 ? 2 : 1;
  const perRow = Math.ceil(n / rows);
  const boxRows = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let i = r * perRow; i < Math.min(n, (r + 1) * perRow); i++) {
      const filled = i < card.yes || card.on;
      row.push(el('div', {
        display: 'flex', flex: 1, height: 84, marginRight: 14, border: `7px solid ${card.on ? ACCENT : INK}`,
        backgroundColor: filled ? (card.on ? ACCENT : INK) : PAPER,
      }));
    }
    boxRows.push(el('div', { display: 'flex', marginTop: r ? 14 : 0, marginRight: -14 }, row));
  }
  return el('div', {
    width: 1080, height: 1920, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
    backgroundColor: PAPER, color: INK, padding: '110px 84px', border: `24px solid ${INK}`, fontFamily: 'JetBrains Mono',
  }, [
    el('div', { display: 'flex', flexDirection: 'column' }, [
      el('div', { display: 'flex', fontFamily: 'Anton', fontSize: 72, letterSpacing: 3 }, 'QUORUM'),
      el('div', { display: 'flex', marginTop: 18, fontSize: 32, fontWeight: 700, letterSpacing: 6, color: GREY }, card.on ? "IT'S ON" : "YOU'RE INVITED"),
    ]),
    el('div', { display: 'flex', flexDirection: 'column' }, [
      el('div', { display: 'flex', fontFamily: 'Anton', fontSize: storyTitleSize(card.title), lineHeight: 1.0, textTransform: 'uppercase' }, card.title),
      el('div', { display: 'flex', marginTop: 40, fontSize: 40, fontWeight: 700, letterSpacing: 4 }, String(card.when || '').toUpperCase() || ' '),
      el('div', { display: 'flex', marginTop: 12, fontSize: 40, fontWeight: 700, letterSpacing: 4, color: GREY }, String(card.where || '').toUpperCase() || ' '),
    ]),
    el('div', { display: 'flex', flexDirection: 'column' }, [
      el('div', { display: 'flex', flexDirection: 'column' }, boxRows),
      el('div', { display: 'flex', marginTop: 28, fontSize: 40, fontWeight: 700, letterSpacing: 4, color: card.on ? ACCENT : INK },
        card.on ? `QUORUM REACHED · ${card.going} GOING` : `${card.yes} OF ${card.needed} IN`),
      el('div', { display: 'flex', marginTop: 72, fontSize: 30, fontWeight: 700, letterSpacing: 4, color: GREY }, card.on ? 'SEE IT ON QUORUM' : 'JOIN ON QUORUM'),
      el('div', { display: 'flex', marginTop: 10, fontSize: 44, fontWeight: 700, letterSpacing: 2 }, `QUORUMS.CO.ZA/JOIN/${code}`),
    ]),
  ]);
}

/** What the recap card shows: only what the invite card already did, plus how many went and the photo count. */
function recapOf(plan, went, photos) {
  const p = plan || {};
  const start = toMs(p.dateTimestamp);
  const day = start != null
    ? new Intl.DateTimeFormat('en-GB', { timeZone: p.timeZone || 'Africa/Johannesburg', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(start))
    : '';
  return { title: clip(p.title || 'A plan on Quorum', 80), where: whereLabel(p), day, went: Math.max(0, went | 0), photos: Math.max(0, photos | 0) };
}

/** After it happened: "WE DID IT", the plan, and how many went / photos. */
function recapStoryCard(r) {
  const stat = (n, label) => el('div', { display: 'flex', flexDirection: 'column', marginRight: 80 }, [
    el('div', { display: 'flex', fontFamily: 'Anton', fontSize: 150, lineHeight: 1, color: PAPER }, String(n)),
    el('div', { display: 'flex', fontSize: 32, fontWeight: 700, letterSpacing: 5, color: GREY, marginTop: 8 }, label),
  ]);
  const stats = [stat(r.went, r.went === 1 ? 'WENT' : 'PEOPLE WENT')];
  if (r.photos) stats.push(stat(r.photos, r.photos === 1 ? 'PHOTO' : 'PHOTOS'));
  return el('div', {
    width: 1080, height: 1920, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
    backgroundColor: INK, color: PAPER, padding: '110px 84px', fontFamily: 'JetBrains Mono',
  }, [
    el('div', { display: 'flex', fontFamily: 'Anton', fontSize: 72, letterSpacing: 3 }, 'QUORUM'),
    el('div', { display: 'flex', flexDirection: 'column' }, [
      el('div', { display: 'flex', fontFamily: 'Anton', fontSize: 190, lineHeight: 0.95, color: ACCENT }, 'WE DID IT'),
      el('div', { display: 'flex', marginTop: 48, fontFamily: 'Anton', fontSize: storyTitleSize(r.title) * 0.7, lineHeight: 1.05, textTransform: 'uppercase' }, r.title),
      el('div', { display: 'flex', marginTop: 28, fontSize: 38, fontWeight: 700, letterSpacing: 4, color: GREY },
        [r.where, r.day].filter(Boolean).join('  ·  ').toUpperCase() || ' '),
    ]),
    el('div', { display: 'flex', flexDirection: 'column' }, [
      el('div', { display: 'flex' }, stats),
      el('div', { display: 'flex', marginTop: 80, fontSize: 30, fontWeight: 700, letterSpacing: 4, color: GREY }, 'PLANS THAT ACTUALLY HAPPEN'),
      el('div', { display: 'flex', marginTop: 10, fontSize: 44, fontWeight: 700, letterSpacing: 2 }, 'QUORUMS.CO.ZA'),
    ]),
  ]);
}

module.exports = {
  SITE, GENERIC, esc, clip, toMs, whenLabel, whereLabel, planPreview, injectMeta, cleanCode, cleanShareId, planCard, wrappedCard, titleSize,
  storyCard, recapOf, recapStoryCard,
};
