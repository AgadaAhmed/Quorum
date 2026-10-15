'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const pl = require('../places');

test('every Google type a filter asks for is a verified type', () => {
  const unknown = pl.typesUsed().filter((t) => !pl.GOOGLE_TYPES.has(t));
  assert.deepEqual(unknown, []);
  for (const [key, spec] of Object.entries(pl.CATEGORY_QUERY)) {
    assert.ok(spec.primary || spec.types || spec.text, `${key} has a query`);
    assert.ok(!spec.primary || spec.primary.length <= 50, `${key} under Google's 50-type cap`);
  }
  assert.ok(pl.ALL_THINGS_TO_DO.primary.length <= 50);
});

test('cinemas, arcades and the new filters are there; old keys still work', () => {
  assert.deepEqual(pl.CATEGORY_QUERY.Movies.primary, ['movie_theater']);
  assert.ok(pl.CATEGORY_QUERY.Arcades.primary.includes('video_arcade'));
  assert.equal(pl.CATEGORY_QUERY.EscapeRooms.text, 'escape room');
  for (const k of ['Food', 'Music', 'Sports', 'Art', 'Gaming', 'Travel', 'Party', 'Study', 'Halal']) {
    assert.equal(pl.normaliseCategory(k), k);
  }
  assert.ok(pl.ALL_THINGS_TO_DO.primary.includes('movie_theater'));
  assert.ok(pl.ALL_THINGS_TO_DO.primary.includes('video_arcade'));
});

test('unknown or unsafe categories fall back to All', () => {
  assert.equal(pl.normaliseCategory('Movies'), 'Movies');
  assert.equal(pl.normaliseCategory('nope'), '');
  assert.equal(pl.normaliseCategory('a/b'), '');
  assert.equal(pl.normaliseCategory('constructor'), '');
  assert.equal(pl.normaliseCategory(undefined), '');
});

test('search bodies', () => {
  const nearby = pl.searchBody(pl.CATEGORY_QUERY.Movies, -26, 28, 5000);
  assert.deepEqual(nearby.includedPrimaryTypes, ['movie_theater']);
  assert.equal(nearby.locationRestriction.circle.radius, 5000);
  assert.ok(nearby.excludedPrimaryTypes.includes('supermarket'));
  const food = pl.searchBody(pl.CATEGORY_QUERY.Food, -26, 28, 5000);
  assert.ok(food.includedTypes.includes('restaurant'));
  const text = pl.searchBody(pl.CATEGORY_QUERY.EscapeRooms, -26, 28, 5000);
  assert.equal(text.textQuery, 'escape room');
  assert.equal(text.locationBias.circle.radius, 5000);
  assert.equal(text.includedPrimaryTypes, undefined);
});

test('hangout filter', () => {
  const ok = { primaryType: 'movie_theater', types: ['movie_theater'], userRatingCount: 500 };
  assert.equal(pl.isHangout(ok, pl.CATEGORY_QUERY.Movies), true);
  assert.equal(pl.isHangout({ ...ok, userRatingCount: 3 }, pl.CATEGORY_QUERY.Movies), false);
  assert.equal(pl.isHangout({ ...ok, primaryType: 'supermarket' }, null), false);
  assert.equal(pl.isHangout({ ...ok, types: ['gas_station'] }, null), false);
  // Food-only filters drop a cinema; text results with no primary type are fine.
  assert.equal(pl.isHangout(ok, pl.CATEGORY_QUERY.Halal), false);
  assert.equal(pl.isHangout({ primaryType: 'halal_restaurant', userRatingCount: 40 }, pl.CATEGORY_QUERY.Halal), true);
  assert.equal(pl.isHangout({ userRatingCount: 113 }, pl.CATEGORY_QUERY.LaserTag), true);
  // All's eat & drink half: a country club or sports ground with a restaurant isn't one.
  const eat = pl.ALL_EAT_DRINK;
  assert.equal(pl.isHangout({ primaryType: 'italian_restaurant', userRatingCount: 90 }, eat), true);
  assert.equal(pl.isHangout({ primaryType: 'wine_bar', userRatingCount: 90 }, eat), true);
  assert.equal(pl.isHangout({ primaryType: 'pub', userRatingCount: 90 }, eat), true);
  assert.equal(pl.isHangout({ primaryType: 'sports_complex', types: ['restaurant'], userRatingCount: 900 }, eat), false);
  assert.equal(pl.isHangout({ primaryType: 'association_or_organization', userRatingCount: 900 }, eat), false);
});

test('arcades come before escape rooms filed as amusement centres', () => {
  const rows = [
    { id: 'esc', primaryType: 'amusement_center' }, { id: 'arc', primaryType: 'video_arcade' }, { id: 'fun', primaryType: 'amusement_center' },
  ];
  assert.deepEqual(pl.preferFirst(rows, pl.CATEGORY_QUERY.Arcades).map((p) => p.id), ['arc', 'esc', 'fun']);
  assert.equal(pl.preferFirst(rows, pl.CATEGORY_QUERY.Movies), rows);
});

test('All blends two eat/drink places for each thing to do, without repeats', () => {
  const eat = ['e1', 'e2', 'e3', 'e4', 'e5'].map((id) => ({ id }));
  const todo = ['t1', 'e2', 't2'].map((id) => ({ id }));
  assert.deepEqual(pl.blendAll(eat, todo).map((p) => p.id), ['e1', 'e2', 't1', 'e3', 'e4', 't2', 'e5']);
  assert.deepEqual(pl.blendAll([], todo).map((p) => p.id), ['t1', 'e2', 't2']);
  assert.equal(pl.blendAll(eat, todo, 4).length, 4);
});

test('venue details: price, weekly hours, access and booking map to small app fields', () => {
  const p = {
    priceLevel: 'PRICE_LEVEL_MODERATE',
    utcOffsetMinutes: 120,
    regularOpeningHours: { periods: [
      { open: { day: 5, hour: 18, minute: 0 }, close: { day: 6, hour: 2, minute: 0 } },
      { open: { day: 6, hour: 12, minute: 30 }, close: { day: 6, hour: 23, minute: 0 } },
      { open: { day: 9, hour: 1 } },
    ] },
    goodForChildren: true, allowsDogs: false, accessibilityOptions: { wheelchairAccessibleEntrance: true },
    reservable: true, websiteUri: 'https://marble.restaurant', nationalPhoneNumber: '010 594 5550',
    businessStatus: 'OPERATIONAL',
  };
  assert.deepEqual(pl.placeExtras(p), {
    priceLevel: 2,
    hours: [{ o: [5, 1080], c: [6, 120] }, { o: [6, 750], c: [6, 1380] }],
    utcOffset: 120, kids: true, dogs: false, wheelchair: true, reservable: true,
    website: 'https://marble.restaurant', phone: '010 594 5550', closedDown: false,
  });
  // Open all week: one period, no close.
  assert.deepEqual(pl.compactHours({ periods: [{ open: { day: 0, hour: 0, minute: 0 } }] }), [{ o: [0, 0], c: null }]);
  // Nothing known.
  const none = pl.placeExtras({ websiteUri: 'javascript:alert(1)', businessStatus: 'CLOSED_PERMANENTLY' });
  assert.equal(none.website, null);
  assert.equal(none.priceLevel, null);
  assert.equal(none.hours, null);
  assert.equal(none.closedDown, true);
  assert.equal(pl.placeExtras({ priceLevel: 'toString' }).priceLevel, null);
});
