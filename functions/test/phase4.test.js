'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const p4 = require('../phase4');

test('people you may know: shared plans first, then mutual friends', () => {
  const profiles = { kea: {}, tom: {}, ann: {}, zed: {}, bob: {}, cat: {} };
  const out = p4.rankSuggestions({
    me: 'me',
    myFriends: ['f1', 'f2', 'f3'],
    plans: [['me', 'kea', 'f1'], ['me', 'kea', 'tom'], ['me', 'ann']],
    friendsOfFriends: { f1: ['tom', 'zed', 'me'], f2: ['zed', 'bob'], f3: ['zed'], notMyFriend: ['cat', 'cat'] },
    profiles,
  });
  assert.deepEqual(out.map((s) => s.uid), ['kea', 'tom', 'ann', 'zed']);
  assert.equal(out[0].reason, '2 plans together');
  assert.equal(out[1].reason, '1 plan together · 1 mutual');
  assert.equal(out[3].reason, '3 mutual friends');
  // bob: only 1 mutual friend; cat: listed by someone who isn't my friend.
  assert.ok(!out.some((s) => s.uid === 'bob' || s.uid === 'cat'));
});

test('never suggests friends, blocked, dismissed, pending or missing people', () => {
  const plans = [['me', 'friend', 'blocked', 'gone', 'asked', 'askedMe', 'blocksMe', 'nope', 'ok']];
  const out = p4.rankSuggestions({
    me: 'me', myFriends: ['friend'], myBlocked: ['blocked'], dismissed: ['nope'], myRequests: [{ fromId: 'askedMe' }],
    plans,
    profiles: {
      friend: {}, blocked: {}, asked: { friendRequests: [{ fromId: 'me' }] }, askedMe: {}, blocksMe: { blockedUsers: ['me'] },
      nope: {}, ok: {},
    },
  });
  assert.deepEqual(out.map((s) => s.uid), ['ok']);
});

test('a first pass without profiles just picks who to look up', () => {
  const out = p4.rankSuggestions({ me: 'me', plans: [['me', 'a', 'b']] });
  assert.deepEqual(out.map((s) => s.uid), ['a', 'b']);
});

test('caps the list', () => {
  const people = Array.from({ length: 30 }, (_, i) => `u${i}`);
  const profiles = Object.fromEntries(people.map((u) => [u, {}]));
  assert.equal(p4.rankSuggestions({ me: 'me', plans: [['me', ...people]], profiles }).length, 10);
});

test('weather: nearest forecast to the start, wet or not', () => {
  const rows = p4.trimForecast([
    { time: '2026-10-17T14:00:00Z', data: { instant: { details: { air_temperature: 24.4 } }, next_1_hours: { summary: { symbol_code: 'clearsky_day' }, details: { precipitation_amount: 0 } } } },
    { time: '2026-10-17T15:00:00Z', data: { instant: { details: { air_temperature: 21.6 } }, next_1_hours: { summary: { symbol_code: 'lightrainshowers_day' }, details: { precipitation_amount: 0.4 } } } },
    { time: '2026-10-20T12:00:00Z', data: { instant: { details: { air_temperature: 18 } }, next_6_hours: { summary: { symbol_code: 'cloudy' }, details: { precipitation_amount: 6 } } } },
  ]);
  const dry = p4.pickForecast(rows, Date.parse('2026-10-17T14:10:00Z'));
  assert.deepEqual([dry.tempC, dry.wet, dry.emoji, dry.line], [24, false, '☀️', '☀️ 24° at the start']);
  const wet = p4.pickForecast(rows, Date.parse('2026-10-17T15:20:00Z'));
  assert.deepEqual([wet.wet, wet.emoji, wet.line], [true, '🌧️', '🌧️ 22° · rain likely around the start']);
  // 6-hourly points: 6 mm over 6 h is 1 mm/h → wet even though the symbol is just cloudy.
  const six = p4.pickForecast(rows, Date.parse('2026-10-20T13:00:00Z'));
  assert.deepEqual([six.rainMm, six.wet], [1, true]);
  // Too far from any forecast point (past the horizon).
  assert.equal(p4.pickForecast(rows, Date.parse('2026-10-28T12:00:00Z')), null);
});

test('weather symbols, coordinates, horizon and the heads-up', () => {
  assert.equal(p4.weatherEmoji('rainandthunder'), '⛈️');
  assert.equal(p4.weatherEmoji('partlycloudy_night'), '🌙');
  assert.equal(p4.weatherEmoji('fog'), '🌫️');
  assert.equal(p4.isWet('heavysleet', 0), true);
  assert.equal(p4.isWet('cloudy', 0.2), false);
  assert.deepEqual(p4.planCoords({ place: { lat: -26.1, lng: 28 } }), { lat: -26.1, lng: 28 });
  assert.deepEqual(p4.planCoords({ place: null, lat: -26, lng: 28 }), { lat: -26, lng: 28 });
  assert.equal(p4.planCoords({ location: 'Zoo Lake' }), null);
  const now = Date.UTC(2026, 9, 15, 12);
  assert.equal(p4.forecastable(now + 2 * p4.DAY, now), true);
  assert.equal(p4.forecastable(now + 10 * p4.DAY, now), false);
  assert.equal(p4.forecastable(now - 4 * p4.HOUR, now), false);
  assert.equal(p4.forecastable(null, now), false);
  const w = p4.pickForecast(p4.trimForecast([{ time: '2026-10-17T15:00:00Z', data: { instant: { details: { air_temperature: 20 } }, next_1_hours: { summary: { symbol_code: 'heavyrain' }, details: { precipitation_amount: 3 } } } }]), Date.parse('2026-10-17T15:00:00Z'));
  assert.deepEqual(p4.weatherHeadsUpMessage({ title: 'Braai', place: { name: 'Zoo Lake' } }, w, '17:00'),
    { title: 'Rain likely for Braai', body: 'Around 17:00 near Zoo Lake. Bring a jacket, or move it?' });
});

test('pick a place: the shortlist is checked', () => {
  const o = (id) => ({ placeId: id, name: `Place ${id}`, lat: -26, lng: 28, rating: 4.5, userRatingCount: 120, photoRef: 'places/x/photos/y' });
  const ok = p4.validPickOptions([o('a'), o('b')]);
  assert.equal(ok.length, 2);
  assert.deepEqual(Object.keys(ok[0]).sort(), ['address', 'category', 'lat', 'lng', 'name', 'photoRef', 'placeId', 'rating', 'userRatingCount']);
  assert.equal(p4.validPickOptions([o('a')]), null, 'at least 2');
  assert.equal(p4.validPickOptions(Array.from({ length: 11 }, (_, i) => o(`p${i}`))), null, 'at most 10');
  assert.equal(p4.validPickOptions([o('a'), o('a')]), null, 'no repeats');
  assert.equal(p4.validPickOptions([o('a'), { ...o('b'), lat: 'x' }]), null, 'coordinates');
  assert.equal(p4.validPickOptions('nope'), null);
});

test('pick a place: yeses needed, tally and the match', () => {
  assert.equal(p4.pickNeeded({ participants: ['a'], requiredVotes: 5 }), 1);
  assert.equal(p4.pickNeeded({ participants: ['a', 'b', 'c'], requiredVotes: 5 }), 3);
  assert.equal(p4.pickNeeded({ participants: ['a', 'b', 'c', 'd'], requiredVotes: 1 }), 2);
  const options = [{ placeId: 'x' }, { placeId: 'y' }, { placeId: 'z' }];
  const members = [
    { uid: 'a', swipes: { x: true, y: true } },
    { uid: 'b', swipes: { x: false, y: true, z: true } },
    { uid: 'c', swipes: { y: true } },
    { uid: 'gone', swipes: { x: true } }, // left the plan
    { uid: 'd' },
  ];
  const t = p4.pickTally(options, members, ['a', 'b', 'c', 'd']);
  assert.deepEqual(t, { counts: { x: 1, y: 3, z: 1 }, swiped: 3 });
  assert.deepEqual(p4.placeMatch(options, members, ['a', 'b', 'c', 'd'], 3), { placeId: 'y', yes: 3 });
  assert.equal(p4.placeMatch(options, members, ['a', 'b', 'c', 'd'], 4), null);
  // Two at the line: most yeses wins, then the host's order.
  const tie = [{ uid: 'a', swipes: { x: true, z: true } }, { uid: 'b', swipes: { x: true, z: true } }];
  assert.deepEqual(p4.placeMatch(options, tie, ['a', 'b'], 2), { placeId: 'x', yes: 2 });
  assert.deepEqual(p4.pickMatchMessage({ title: 'Braai' }, { name: 'Zoo Lake' }, 3), { title: "It's a match: Zoo Lake", body: '3 said yes. Braai is at Zoo Lake.' });
});

test('lift club: offers, passengers in claim order, seats left, who gets bumped', () => {
  const members = [
    { uid: 'd', ride: { seats: 2, from: 'Rosebank' } },
    { uid: 'p1', rideWith: 'd', rideWithAt: 300 },
    { uid: 'p2', rideWith: 'd', rideWithAt: 100 },
    { uid: 'p3', rideWith: 'd', rideWithAt: 200 },
    { uid: 'x', rideWith: 'other' },
  ];
  assert.deepEqual(p4.rideOffer(members[0]), { seats: 2, from: 'Rosebank' });
  assert.equal(p4.rideOffer({ ride: { seats: 0 } }), null);
  assert.equal(p4.rideOffer({ ride: { seats: 'two' } }), null);
  assert.deepEqual(p4.rideOffer({ ride: { seats: 12 } }), { seats: 7, from: '' });
  assert.deepEqual(p4.passengersOf(members, 'd').map((m) => m.uid), ['p2', 'p3', 'p1']);
  assert.equal(p4.seatsLeft(members, 'd'), 0);
  assert.deepEqual(p4.bumpedPassengers(members, 'd'), ['p1']);
  // The driver stops: everyone's off.
  assert.deepEqual(p4.bumpedPassengers([{ uid: 'd' }, ...members.slice(1)], 'd'), ['p2', 'p3', 'p1']);
  assert.equal(p4.seatsLeft([{ uid: 'd', ride: { seats: 3 } }], 'd'), 3);
  assert.equal(p4.seatTakenMessage({ title: 'Braai' }, 'Kea', 1).body, 'Kea took a seat in your car (1 left)');
  assert.equal(p4.seatTakenMessage({ title: 'Braai' }, 'Kea', 0).body, 'Kea took a seat in your car (you’re full)');
  assert.ok(p4.seatGoneMessage({ title: 'Braai' }, 'Thabo', true).body.startsWith('Thabo isn’t driving anymore'));
});

test('memories: today 1–5 years back, in the plan\'s zone', () => {
  const now = Date.UTC(2026, 9, 15, 7, 0); // 09:00 SAST, 15 Oct 2026
  const w = p4.memoryWindows(now, 'Africa/Johannesburg');
  assert.deepEqual(w.map((x) => [x.years, x.y, x.m, x.d]), [[1, 2025, 10, 15], [2, 2024, 10, 15], [3, 2023, 10, 15], [4, 2022, 10, 15], [5, 2021, 10, 15]]);
  assert.equal(w[0].start, Date.UTC(2025, 9, 14, 22, 0)); // midnight SAST
  assert.equal(w[0].end - w[0].start, 24 * 3600 * 1000);
  const plan = (iso, extra = {}) => ({ happened: 'yes', title: 'Braai', place: { name: 'Zoo Lake' }, timeZone: 'Africa/Johannesburg', dateTimestamp: iso, ...extra });
  assert.equal(p4.isMemory(plan('2025-10-15T16:00:00Z'), w[0]), true);
  assert.equal(p4.isMemory(plan('2025-10-14T23:30:00Z'), w[0]), true, '01:30 SAST on the 15th');
  assert.equal(p4.isMemory(plan('2025-10-14T21:30:00Z'), w[0]), false, '23:30 SAST on the 14th');
  assert.equal(p4.isMemory(plan('2025-10-15T16:00:00Z', { happened: 'no' }), w[0]), false);
  assert.deepEqual(p4.memoryMessage(plan('x'), 1), { title: 'A year ago today 📸', body: 'Braai at Zoo Lake. See the photos, and plan the next one?' });
  assert.equal(p4.memoryMessage({ title: 'Braai' }, 3).title, '3 years ago today 📸');
});

test('memories: 29 February only looks back to leap years', () => {
  const w = p4.memoryWindows(Date.UTC(2028, 1, 29, 7, 0), 'Africa/Johannesburg');
  assert.deepEqual(w.map((x) => x.years), [4]);
});

test('birthdays: two weeks ahead, 29 Feb on non-leap years, the nudge', () => {
  assert.deepEqual(p4.birthdayTarget(Date.UTC(2026, 9, 14, 6), 'Africa/Johannesburg'), { y: 2026, m: 10, d: 28, alsoFeb29: false });
  assert.deepEqual(p4.birthdayTarget(Date.UTC(2026, 11, 25, 6), 'Africa/Johannesburg'), { y: 2027, m: 1, d: 8, alsoFeb29: false });
  assert.deepEqual(p4.birthdayTarget(Date.UTC(2027, 1, 14, 6), 'Africa/Johannesburg'), { y: 2027, m: 2, d: 28, alsoFeb29: true });
  assert.deepEqual(p4.birthdayTarget(Date.UTC(2028, 1, 14, 6), 'Africa/Johannesburg'), { y: 2028, m: 2, d: 28, alsoFeb29: false });
  assert.deepEqual(p4.birthdayMessage('Kea Molefe', 10, 28), { title: 'Kea’s birthday is on 28 Oct 🎂', body: 'Plan something? They won’t see it.' });
});

test('wrapped: the year in plans', () => {
  const at = (iso) => Date.parse(iso);
  const e = (iso, plan, went, photos = 0) => ({ plan: { title: 'x', ...plan }, startMs: at(iso), went, photos });
  const w = p4.wrapUp([
    e('2026-03-07T16:00:00Z', { title: 'Braai', place: { name: 'Zoo Lake' }, categories: ['Food'], squadId: 's1' }, ['me', 'kea', 'tom'], 5),
    e('2026-03-14T16:00:00Z', { title: '5-a-side', location: 'Wanderers, Illovo', category: 'Sports', squadId: 's1' }, ['me', 'kea'], 2),
    e('2026-03-21T16:00:00Z', { title: 'Sushi', place: { name: 'Zoo Lake' }, categories: ['Food'] }, ['me', 'ann']),
    e('2026-01-10T16:00:00Z', { title: 'New year walk', place: { name: 'Emmarentia' } }, ['me', 'kea'], 1),
  ], 'me', 'Africa/Johannesburg');
  assert.equal(w.happened, 4);
  assert.equal(w.places, 3);
  assert.equal(w.photos, 8);
  assert.equal(w.people, 3);
  assert.deepEqual(w.topPeople, [{ uid: 'kea', plans: 3 }, { uid: 'ann', plans: 1 }, { uid: 'tom', plans: 1 }]);
  assert.deepEqual(w.topSquad, { id: 's1', plans: 2 });
  assert.equal(w.topCategory, 'Food');
  assert.deepEqual(w.busiestMonth, { month: 3, name: 'March', plans: 3 });
  assert.equal(w.longestWeekStreak, 3);
  assert.deepEqual([w.first.title, w.last.title], ['New year walk', 'Sushi']);
  assert.deepEqual(p4.wrappedShareText('Kea Molefe', 2026, w), {
    title: 'Kea’s 2026 in plans',
    description: '4 plans that happened · 🔥 3-week streak · 3 places · favourite: Food. Make plans that actually happen on Quorum.',
  });
  const empty = p4.wrapUp([], 'me');
  assert.deepEqual([empty.happened, empty.topSquad, empty.first, empty.longestWeekStreak], [0, null, null, 0]);
  assert.equal(p4.longestRun([5, 1, 2, 3, 9, 10]), 3);
});
