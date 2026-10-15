'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const p5 = require('../phase5');

const H = 3600 * 1000;
// 2026-10-16 is a Friday; SAST is UTC+2.
const sast = (h, m = 0) => Date.UTC(2026, 9, 16, h - 2, m);

test('quiet hours: overnight window in the person\'s own zone', () => {
  const q = { on: true, from: '22:00', to: '07:00', tz: 'Africa/Johannesburg' };
  assert.equal(p5.inQuietHours(q, sast(21, 59)), false);
  assert.equal(p5.inQuietHours(q, sast(22, 0)), true);
  assert.equal(p5.inQuietHours(q, sast(3, 0)), true);
  assert.equal(p5.inQuietHours(q, sast(6, 59)), true);
  assert.equal(p5.inQuietHours(q, sast(7, 0)), false);
  // Same instant, London (UTC+1 in October): 21:30 SAST is 20:30 there.
  assert.equal(p5.inQuietHours({ ...q, tz: 'Europe/London' }, sast(21, 30)), false);
  assert.equal(p5.inQuietHours({ ...q, tz: 'Europe/London' }, sast(23, 30)), true);
});

test('quiet hours: daytime windows, off, and nonsense', () => {
  const q = { on: true, from: '13:00', to: '14:00', tz: 'Africa/Johannesburg' };
  assert.equal(p5.inQuietHours(q, sast(13, 30)), true);
  assert.equal(p5.inQuietHours(q, sast(14, 0)), false);
  assert.equal(p5.inQuietHours({ ...q, on: false }, sast(13, 30)), false);
  assert.equal(p5.inQuietHours({ ...q, from: '13:00', to: '13:00' }, sast(13, 0)), false);
  assert.equal(p5.inQuietHours({ ...q, from: '25:00' }, sast(13, 30)), false);
  assert.equal(p5.inQuietHours(null, sast(13, 30)), false);
  assert.equal(p5.inQuietHours({ ...q, tz: 'Not/AZone' }, sast(13, 30)), true, 'bad zone falls back to SAST');
});

test('muted chats: until a time, always, or not at all', () => {
  const now = sast(12);
  assert.equal(p5.isMuted({ room1: now + H }, 'room1', now), true);
  assert.equal(p5.isMuted({ room1: now - 1 }, 'room1', now), false);
  assert.equal(p5.isMuted({ room1: 0 }, 'room1', now), true);
  assert.equal(p5.isMuted({ room1: 0 }, 'room2', now), false);
  assert.equal(p5.isMuted(undefined, 'room1', now), false);
  assert.equal(p5.isMuted({ room1: '0' }, 'room1', now), false);
});

test('live plan pushes: starting within 12 h or under way (up to 6 h)', () => {
  const now = sast(12);
  const at = (ms) => ({ dateTimestamp: new Date(ms).toISOString() });
  assert.equal(p5.isLive(at(now + 2 * H), now), true);
  assert.equal(p5.isLive(at(now + 13 * H), now), false);
  assert.equal(p5.isLive(at(now - 2 * H), now), true);
  assert.equal(p5.isLive(at(now - 7 * H), now), false);
  assert.equal(p5.isLive({}, now), false);
});

test('voice note previews', () => {
  assert.equal(p5.voicePreview(12000), 'Voice note (0:12)');
  assert.equal(p5.voicePreview(75400), 'Voice note (1:15)');
  assert.equal(p5.voicePreview(undefined), 'Voice note (0:00)');
});

test('bring list: lists read naturally', () => {
  assert.equal(p5.listText(['ice']), 'ice');
  assert.equal(p5.listText(['ice', 'charcoal']), 'ice and charcoal');
  assert.equal(p5.listText(['ice', 'charcoal', 'meat']), 'ice, charcoal and meat');
  assert.equal(p5.listText(['a', 'b', 'c', 'd', 'e', 'f']), 'a, b, c, d +2 more');
});

test('bring list: the day-before reminder says what you are bringing; the host hears the gaps', () => {
  const items = [
    { text: 'Ice', bringer: 'kea' }, { text: 'Charcoal', bringer: 'kea' }, { text: 'Meat', bringer: 'host' },
    { text: 'Speaker', bringer: null }, { text: '  ', bringer: null },
  ];
  const out = p5.bringReminderBodies('Starts at 14:00.', items, ['host', 'kea', 'sipho'], 'host');
  const bodyOf = (u) => out.find((g) => g.uids.includes(u)).body;
  assert.equal(bodyOf('kea'), "Starts at 14:00. You're bringing Ice and Charcoal.");
  assert.equal(bodyOf('host'), "Starts at 14:00. You're bringing Meat. Nobody's bringing Speaker yet.");
  assert.equal(bodyOf('sipho'), 'Starts at 14:00.');
  assert.equal(out.length, 3);
  // No list: everyone shares the plain reminder.
  assert.deepEqual(p5.bringReminderBodies('Hi.', [], ['a', 'b'], 'a'), [{ body: 'Hi.', uids: ['a', 'b'] }]);
});

test('playlists: only Spotify, YouTube, Apple Music and Deezer links over https', () => {
  assert.equal(p5.playlistService('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M'), 'spotify');
  assert.equal(p5.playlistService('https://spotify.link/abc'), 'spotify');
  assert.equal(p5.playlistService('https://music.youtube.com/playlist?list=PL123'), 'youtube');
  assert.equal(p5.playlistService('https://www.youtube.com/playlist?list=PL123'), 'youtube');
  assert.equal(p5.playlistService('https://youtu.be/xyz'), 'youtube');
  assert.equal(p5.playlistService('https://music.apple.com/za/playlist/braai/pl.u-123'), 'apple');
  assert.equal(p5.playlistService('https://www.deezer.com/en/playlist/123'), 'deezer');
  assert.equal(p5.playlistService('http://open.spotify.com/playlist/1'), null);
  assert.equal(p5.playlistService('https://open.spotify.com.evil.example/playlist/1'), null);
  assert.equal(p5.playlistService('https://evil.example/?u=open.spotify.com'), null);
  assert.equal(p5.playlistService('not a url'), null);
  assert.equal(p5.playlistService(`https://open.spotify.com/${'x'.repeat(300)}`), null);
});

test('playlists: oEmbed endpoints, and only safe titles and covers kept', () => {
  assert.match(p5.oembedUrl('https://open.spotify.com/playlist/1', 'spotify'), /^https:\/\/open\.spotify\.com\/oembed\?url=https%3A%2F%2F/);
  assert.match(p5.oembedUrl('https://youtu.be/x', 'youtube'), /^https:\/\/www\.youtube\.com\/oembed\?format=json&url=/);
  assert.equal(p5.oembedUrl('https://music.apple.com/x', 'apple'), null);
  assert.deepEqual(p5.playlistMeta({ title: '  Braai   bangers ', thumbnail_url: 'https://i.scdn.co/image/ab67' }), { title: 'Braai bangers', image: 'https://i.scdn.co/image/ab67' });
  assert.deepEqual(p5.playlistMeta({ title: 5, thumbnail_url: 'javascript:alert(1)' }), { title: null, image: null });
  assert.deepEqual(p5.playlistMeta(null), { title: null, image: null });
});

test('moment drop: who gets it, and only while the plan is under way', () => {
  const M = 60 * 1000;
  const start = Date.UTC(2026, 9, 17, 16, 0);
  const plan = { status: 'confirmed', participants: ['a', 'b', 'c'], votes: ['a', 'b', 'x'], dateTimestamp: new Date(start).toISOString() };
  assert.deepEqual(p5.dropRecipients(plan), ['a', 'b']);
  assert.deepEqual(p5.dropRecipients({ ...plan, votes: ['a'] }), []);
  assert.equal(p5.dropEligible(plan, start + 30 * M), true);
  assert.equal(p5.dropEligible(plan, start - M), false);
  assert.equal(p5.dropEligible(plan, start + 151 * M), false);
  assert.equal(p5.dropEligible({ ...plan, noDrop: true }, start + 30 * M), false);
  assert.equal(p5.dropEligible({ ...plan, dropSentAt: 'x' }, start + 30 * M), false);
  assert.equal(p5.dropEligible({ ...plan, status: 'pending' }, start + 30 * M), false);
});

test('moment drop: a random moment 20–150 min in, never in the past', () => {
  const M = 60 * 1000;
  const start = Date.UTC(2026, 9, 17, 16, 0);
  assert.equal(p5.pickDropAt(start, start, 0), start + 20 * M);
  assert.ok(p5.pickDropAt(start, start, 0.999) < start + 150 * M);
  assert.equal(p5.pickDropAt(start, start + 100 * M, 0), start + 100 * M);
  assert.equal(p5.pickDropAt(start, start + 150 * M, 0.5), null);
  for (let i = 0; i < 50; i++) {
    const at = p5.pickDropAt(start, start + 5 * M, Math.random());
    assert.ok(at >= start + 20 * M && at < start + 150 * M);
  }
});

test('moment drop: on time within 2 minutes, late up to 30', () => {
  const M = 60 * 1000;
  const sent = Date.UTC(2026, 9, 17, 17, 0);
  assert.equal(p5.dropTiming(sent + 90 * 1000, sent), 'onTime');
  assert.equal(p5.dropTiming(sent + 10 * M, sent), 'late');
  assert.equal(p5.dropTiming(sent + 31 * M, sent), null);
  assert.equal(p5.dropTiming(sent - 5 * M, sent), null);
  assert.equal(p5.dropTiming(null, sent), null);
  assert.match(p5.dropMessage({ title: 'Braai' }).body, /^2 minutes to snap Braai/);
});

test('tickets: the reminder is due about an hour before a confirmed plan, once', () => {
  const M = 60 * 1000;
  const start = Date.UTC(2026, 9, 17, 17, 0);
  const plan = { status: 'confirmed', title: 'Kings of Leon', timeZone: 'Africa/Johannesburg', dateTimestamp: new Date(start).toISOString() };
  assert.equal(p5.ticketReminderDue(plan, start - 70 * M), true);
  assert.equal(p5.ticketReminderDue(plan, start - 80 * M), false);
  assert.equal(p5.ticketReminderDue(plan, start + M), false);
  assert.equal(p5.ticketReminderDue({ ...plan, ticketsRemindedAt: 'x' }, start - 70 * M), false);
  assert.equal(p5.ticketReminderDue({ ...plan, status: 'pending' }, start - 70 * M), false);
  assert.deepEqual(p5.ticketMessage(plan, 1), { title: 'Your ticket for Kings of Leon', body: 'Starts at 19:00. Tap to open it.' });
  assert.equal(p5.ticketMessage(plan, 2).title, 'Your tickets for Kings of Leon');
});

test('multi-stop nights: a move is the host going to a later stop, and it says where', () => {
  const stops = [{ name: 'Marble' }, { name: 'Kitchen Bar', at: '2026-10-17T19:30:00.000Z' }, { name: 'Truth' }];
  const plan = { title: 'Rosebank crawl', timeZone: 'Africa/Johannesburg', stops, currentStop: 1 };
  assert.equal(p5.stopMoved({ currentStop: 0 }, plan), 1);
  assert.equal(p5.stopMoved({ currentStop: 1 }, plan), null, 'no change');
  assert.equal(p5.stopMoved({}, { stops, currentStop: 0 }), null, 'setting the first stop is not a move');
  assert.equal(p5.stopMoved({ currentStop: 1 }, { stops, currentStop: 7 }), null, 'past the end');
  assert.deepEqual(p5.stopMovedMessage(plan, 1), { title: 'Moving on: Kitchen Bar', body: 'Stop 2 of 3 · 21:30. Rosebank crawl' });
  assert.deepEqual(p5.stopMovedMessage(plan, 2), { title: 'Moving on: Truth', body: 'Stop 3 of 3. Rosebank crawl' });
});

test('balances: who owes who across plans, netted per person', () => {
  const entries = [
    { planId: 'p1', title: 'Braai', host: 'me', payTo: 'PayShap 082', share: 100, unpaid: ['kea', 'sipho'] },
    { planId: 'p2', title: 'Sushi', host: 'kea', payTo: 'FNB 123', share: 30, unpaid: ['me', 'sipho'] },
    { planId: 'p3', title: 'Bowling', host: 'thabo', payTo: '', share: 75.5, unpaid: ['me'] },
    { planId: 'p4', title: 'Paid up', host: 'zola', payTo: '', share: 40, unpaid: ['sipho'] },
    { planId: 'p5', title: 'Free', host: 'me', payTo: '', share: 0, unpaid: ['kea'] },
  ];
  const b = p5.balances(entries, 'me');
  assert.deepEqual(b.map((x) => [x.uid, x.net]), [['sipho', 100], ['thabo', -75.5], ['kea', 70]]);
  const kea = b.find((x) => x.uid === 'kea');
  assert.deepEqual(kea.plans.map((p) => [p.planId, p.amount, p.theyOweMe]), [['p1', 100, true], ['p2', 30, false]]);
  assert.equal(b.find((x) => x.uid === 'thabo').plans[0].payTo, '');
  // Square pairs drop out.
  assert.deepEqual(p5.balances([
    { planId: 'a', title: 'A', host: 'me', share: 50, unpaid: ['x'] },
    { planId: 'b', title: 'B', host: 'x', share: 50, unpaid: ['me'] },
  ], 'me'), []);
});
