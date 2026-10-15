'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const og = require('../og');

const plan = {
  title: 'Braai at Zoo Lake', votes: ['a', 'b', 'c', 'd'], requiredVotes: 6, participants: ['a', 'b', 'c', 'd', 'e'],
  status: 'pending', timeZone: 'Africa/Johannesburg', dateTimestamp: '2026-10-17T16:00:00.000Z',
  place: { name: 'Zoo Lake', address: '1 Prince of Wales Dr, Parkview' },
};

test('plan preview text: when, venue name, votes — no address', () => {
  const p = og.planPreview(plan);
  assert.equal(p.title, 'Braai at Zoo Lake');
  assert.equal(p.description, 'Sat 17 Oct · 18:00 · Zoo Lake · 4 of 6 in. Tap to join on Quorum.');
  assert.ok(!p.description.includes('Prince of Wales'));
  const on = og.planPreview({ ...plan, status: 'confirmed' });
  assert.equal(on.description, "Sat 17 Oct · 18:00 · Zoo Lake · It's on · 5 going");
  assert.equal(on.card.on, true);
});

test('find-a-time, missing dates and street-address locations', () => {
  const finding = og.planPreview({ ...plan, timeOptions: [{ id: 'a' }, { id: 'b' }], lockedOptionId: null });
  assert.ok(finding.description.startsWith('Picking a time'));
  const noDate = og.planPreview({ title: 'Pizza', votes: [], requiredVotes: 3, location: '12 Smith St, Melville' });
  assert.equal(noDate.description, 'Date to be decided · 0 of 3 in. Tap to join on Quorum.');
  const venueText = og.planPreview({ title: 'Pizza', votes: ['a'], requiredVotes: 2, location: 'Mama’s Kitchen, Melville', date: 'Friday night' });
  assert.equal(venueText.description, 'Friday night · Mama’s Kitchen · 1 of 2 in. Tap to join on Quorum.');
  assert.equal(og.planPreview(null).title, 'A plan on Quorum');
});

test('long titles are clipped and votes never exceed the quorum', () => {
  const p = og.planPreview({ ...plan, title: 'x'.repeat(200), votes: Array(9).fill('v') });
  assert.equal(p.title.length, 80);
  assert.ok(p.title.endsWith('…'));
  assert.equal(p.card.yes, 6);
});

test('meta tags replace the shell\'s and are escaped', () => {
  const shell = '<html><head>\n<title>Quorum</title>\n<meta name="description" content="x" />\n<meta property="og:title" content="old" />\n<meta name="twitter:card" content="y" />\n<meta charset="UTF-8" />\n</head><body><div id="root"></div></body></html>';
  const out = og.injectMeta(shell, { title: 'Tom & Jerry "<b>"', description: 'Sat', image: 'https://quorums.co.za/og/join/ABC123.png', url: 'https://quorums.co.za/join/ABC123' });
  assert.equal((out.match(/<title>/g) || []).length, 1);
  assert.equal((out.match(/property="og:title"/g) || []).length, 1);
  assert.ok(out.includes('<title>Tom &amp; Jerry &quot;&lt;b&gt;&quot;</title>'));
  assert.ok(out.includes('content="https://quorums.co.za/og/join/ABC123.png"'));
  assert.ok(out.includes('<meta charset="UTF-8" />'));
  assert.ok(out.includes('<div id="root"></div>'));
  assert.ok(!out.includes('content="old"'));
});

test('invite codes', () => {
  assert.equal(og.cleanCode('abc123'), 'ABC123');
  assert.equal(og.cleanCode('../etc'), '');
  assert.equal(og.cleanCode(''), '');
});

test('the card renders to a PNG', async () => {
  const { renderPng } = require('../ogRender');
  const png = await renderPng(og.planCard(og.planPreview(plan).card));
  assert.deepEqual([...png.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
  assert.ok(png.length > 5000 && png.length < 300000, `size ${png.length}`);
  require('fs').writeFileSync(require('path').join(require('os').tmpdir(), 'quorum-og-test.png'), png);
});

test('surprise plans say nothing in previews', () => {
  const p = og.planPreview({ ...plan, title: "Kea's birthday", surpriseFor: 'kea' });
  assert.equal(p.title, 'A plan on Quorum');
  assert.equal(p.card, null);
  assert.ok(!p.description.includes('birthday'));
});

test('the Wrapped card renders, with their numbers only', async () => {
  const { renderPng } = require('../ogRender');
  const tree = og.wrappedCard({ name: 'Kea Molefe', year: 2026, happened: 14, places: 9, photos: 42, longestWeekStreak: 6,
    topCategory: 'Food', busiestMonth: { name: 'March' }, topPeople: [{ uid: 'x', plans: 5 }] });
  const json = JSON.stringify(tree);
  assert.ok(json.includes("KEA'S 2026 IN PLANS"));
  assert.ok(!json.includes('"x"'), 'no other people');
  const png = await renderPng(tree);
  assert.deepEqual([...png.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
  require('fs').writeFileSync(require('path').join(require('os').tmpdir(), 'quorum-wrapped-test.png'), png);
  assert.equal(og.cleanShareId('abcDEF12345'), 'abcDEF12345');
  assert.equal(og.cleanShareId('../x'), '');
});

// All the text in a satori tree, for checking what a card says.
const textIn = (node) => (node == null ? '' : typeof node === 'string' || typeof node === 'number' ? String(node)
  : Array.isArray(node) ? node.map(textIn).join(' ') : textIn(node.props && node.props.children));

test('story card: tall, the plan, the yes count and the join link printed on it', () => {
  const card = og.planPreview({
    title: 'Braai at Zoo Lake', votes: ['a', 'b', 'c'], requiredVotes: 6, status: 'pending', participants: ['a', 'b', 'c', 'd'],
    dateTimestamp: '2026-10-17T16:00:00.000Z', place: { name: 'Zoo Lake' },
  }).card;
  const tree = og.storyCard(card, 'AB12CD');
  assert.equal(tree.props.style.width, 1080);
  assert.equal(tree.props.style.height, 1920);
  const words = textIn(tree);
  assert.match(words, /Braai at Zoo Lake/);
  assert.match(words, /3 OF 6 IN/);
  assert.match(words, /QUORUMS\.CO\.ZA\/JOIN\/AB12CD/);
  assert.match(words, /ZOO LAKE/);
});

test('recap story card: we did it, how many went and the photos, nothing else private', () => {
  const r = og.recapOf({ title: 'Braai at Zoo Lake', place: { name: 'Zoo Lake', address: '1 Prince of Wales Dr' },
    dateTimestamp: '2026-10-17T16:00:00.000Z', timeZone: 'Africa/Johannesburg', participants: ['a', 'b'] }, 8, 23);
  assert.deepEqual(r, { title: 'Braai at Zoo Lake', where: 'Zoo Lake', day: 'Sat 17 Oct', went: 8, photos: 23 });
  const words = textIn(og.recapStoryCard(r));
  assert.match(words, /WE DID IT/);
  assert.match(words, /8 PEOPLE WENT/);
  assert.match(words, /23 PHOTOS/);
  assert.doesNotMatch(words, /Prince of Wales/);
  assert.doesNotMatch(textIn(og.recapStoryCard({ ...r, photos: 0 })), /PHOTO/);
});
