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
