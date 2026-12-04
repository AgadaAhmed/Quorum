'use strict';
// Place filters for the map / Places pages: how to ask Google Places (API New)
// for each one, the "All" blend, and what counts as a hangout. Pure, node:test.
//
//   primary: match the place's PRIMARY type only (accurate: a mall that lists
//            "movie_theater" as a side type isn't returned as a cinema).
//   types:   match any type (restaurants use dozens of cuisine primaries), then
//            post-filtered by primaryType (foodOnly).
//   text:    Text Search for things Google has no type for (escape rooms,
//            trampoline parks, laser tag) and the dietary filters.
// Every type here was checked against the live API on 2026-10-15 (an unknown
// type 400s the whole request) — see GOOGLE_TYPES and its test.

const FOOD_TYPES = ['restaurant', 'cafe', 'coffee_shop', 'bakery', 'ice_cream_shop', 'dessert_shop', 'brunch_restaurant', 'fast_food_restaurant'];

const CATEGORY_QUERY = {
  // Current filters (labels live in the clients).
  Food: { types: FOOD_TYPES, foodOnly: true },
  Coffee: { primary: ['cafe', 'coffee_shop', 'tea_house', 'coffee_roastery', 'dessert_shop', 'bakery', 'ice_cream_shop', 'juice_shop'] },
  Drinks: { primary: ['bar', 'pub', 'wine_bar', 'cocktail_bar', 'lounge_bar', 'beer_garden', 'brewpub', 'brewery', 'gastropub', 'sports_bar', 'irish_pub', 'bar_and_grill', 'winery'] },
  Nightlife: { primary: ['night_club', 'dance_hall', 'karaoke', 'hookah_bar', 'lounge_bar', 'cocktail_bar'] },
  Music: { primary: ['live_music_venue', 'concert_hall', 'night_club', 'karaoke', 'opera_house', 'amphitheatre', 'philharmonic_hall'] },
  Movies: { primary: ['movie_theater'] },
  // Google files escape rooms and trampoline parks as amusement centres too: real arcades first.
  Arcades: { primary: ['video_arcade', 'amusement_center'], prefer: ['video_arcade'] },
  Bowling: { primary: ['bowling_alley'] },
  Karaoke: { primary: ['karaoke'] },
  MiniGolf: { primary: ['miniature_golf_course', 'indoor_golf_course'] },
  GoKarts: { primary: ['go_karting_venue'] },
  Paintball: { primary: ['paintball_center'] },
  LaserTag: { text: 'laser tag' },
  EscapeRooms: { text: 'escape room' },
  Trampoline: { text: 'trampoline park' },
  IceSkating: { primary: ['ice_skating_rink'] },
  Comedy: { primary: ['comedy_club'] },
  Theatre: { primary: ['performing_arts_theater', 'auditorium', 'opera_house'] },
  Museums: { primary: ['museum', 'art_gallery', 'art_museum', 'history_museum', 'planetarium', 'cultural_center', 'art_studio'] },
  Outdoors: { primary: ['park', 'city_park', 'hiking_area', 'botanical_garden', 'picnic_ground', 'garden', 'national_park', 'beach', 'observation_deck'] },
  Animals: { primary: ['zoo', 'aquarium', 'wildlife_park'] },
  ThemeParks: { primary: ['amusement_park', 'water_park', 'roller_coaster', 'adventure_sports_center', 'indoor_playground'] },
  Sports: { primary: ['gym', 'fitness_center', 'stadium', 'sports_complex', 'sports_club', 'golf_course', 'swimming_pool', 'ice_skating_rink', 'athletic_field', 'sports_activity_location'] },
  Study: { primary: ['library', 'book_store', 'coffee_shop', 'cafe'] },
  Halal: { text: 'halal restaurant', foodOnly: true },
  Vegan: { text: 'vegan restaurant', foodOnly: true },
  Vegetarian: { text: 'vegetarian restaurant', foodOnly: true },
  // Older apps still send these.
  Party: { primary: ['bar', 'night_club', 'pub', 'wine_bar', 'cocktail_bar', 'lounge_bar', 'bar_and_grill', 'karaoke', 'comedy_club', 'beer_garden', 'brewpub'] },
  Art: { primary: ['art_gallery', 'museum', 'art_studio', 'cultural_center', 'performing_arts_theater', 'history_museum'] },
  Gaming: { primary: ['video_arcade', 'amusement_center', 'bowling_alley', 'amusement_park', 'go_karting_venue', 'paintball_center', 'miniature_golf_course'] },
  Travel: { primary: ['tourist_attraction', 'park', 'national_park', 'zoo', 'aquarium', 'hiking_area', 'botanical_garden', 'observation_deck', 'beach', 'historical_landmark'] },
};

// "All" is two searches blended, so things to do aren't drowned by restaurants
// (Nearby Search ranks by popularity and returns 20).
// eatDrinkOnly: clubs and sports grounds also list 'restaurant'; keep places whose main thing is food or drink.
const ALL_EAT_DRINK = { types: ['restaurant', 'cafe', 'coffee_shop', 'bar', 'pub', 'bakery', 'brunch_restaurant', 'wine_bar', 'cocktail_bar'], eatDrinkOnly: true };
const ALL_THINGS_TO_DO = {
  primary: [
    'movie_theater', 'video_arcade', 'amusement_center', 'bowling_alley', 'karaoke', 'miniature_golf_course',
    'go_karting_venue', 'paintball_center', 'ice_skating_rink', 'comedy_club', 'live_music_venue', 'night_club',
    'performing_arts_theater', 'museum', 'art_gallery', 'zoo', 'aquarium', 'amusement_park', 'water_park',
    'botanical_garden', 'adventure_sports_center', 'indoor_playground', 'observation_deck', 'tourist_attraction',
  ],
};

/** Every Google type this file uses (each verified against the live API). */
const GOOGLE_TYPES = new Set([
  'adventure_sports_center', 'amphitheatre', 'amusement_center', 'amusement_park', 'aquarium', 'art_gallery',
  'art_museum', 'art_studio', 'athletic_field', 'auditorium', 'bakery', 'bar', 'bar_and_grill', 'beach',
  'beer_garden', 'book_store', 'botanical_garden', 'bowling_alley', 'brewery', 'brewpub', 'brunch_restaurant',
  'cafe', 'city_park', 'cocktail_bar', 'coffee_roastery', 'coffee_shop', 'comedy_club', 'concert_hall',
  'cultural_center', 'dance_hall', 'dessert_shop', 'fast_food_restaurant', 'fitness_center', 'garden',
  'gastropub', 'go_karting_venue', 'golf_course', 'gym', 'hiking_area', 'historical_landmark', 'history_museum',
  'hookah_bar', 'ice_cream_shop', 'ice_skating_rink', 'indoor_golf_course', 'indoor_playground', 'irish_pub',
  'juice_shop', 'karaoke', 'library', 'live_music_venue', 'lounge_bar', 'miniature_golf_course', 'movie_theater',
  'museum', 'national_park', 'night_club', 'observation_deck', 'opera_house', 'paintball_center', 'park',
  'performing_arts_theater', 'philharmonic_hall', 'picnic_ground', 'planetarium', 'pub', 'restaurant', 'roller_coaster', 'sports_activity_location',
  'sports_bar', 'sports_club', 'sports_complex', 'stadium', 'swimming_pool', 'tea_house', 'tourist_attraction',
  'video_arcade', 'water_park', 'wildlife_park', 'wine_bar', 'winery', 'zoo',
]);

// Never a hangout: groceries, retail, fuel, services. Excluded at the source and
// checked again after (a place can carry these as side types).
const NOT_A_HANGOUT = [
  'supermarket', 'grocery_store', 'convenience_store', 'department_store', 'shopping_mall', 'gas_station',
  'hypermarket', 'food_store', 'liquor_store', 'pharmacy', 'drugstore', 'discount_store', 'warehouse_store',
  'wholesaler', 'store', 'butcher_shop', 'market', 'asian_grocery_store', 'car_repair', 'lodging', 'hotel',
];
const FOOD_PRIMARY = /(restaurant|cafe|coffee|bakery|dessert|ice_cream|steak_house|diner|bistro|brasserie|food_court|tea_house|juice|pizza|sandwich|bagel|donut|chocolate|confectionery|deli|bar_and_grill|meal_takeaway)/;
const DRINK_PRIMARY = /(^bar$|_bar$|pub$|brew|wine|winery|beer_garden|night_club)/;
// Too few reviews usually means a registered business, not a place people go.
const MIN_RATINGS = 8;

/** A known filter key, or '' (= All). Keys flow into cache doc ids, so nothing else gets through. */
const normaliseCategory = (c) => (typeof c === 'string' && Object.prototype.hasOwnProperty.call(CATEGORY_QUERY, c) ? c : '');

/** True when a Google place is a real hangout for this filter. */
function isHangout(p, spec) {
  const primary = (p && p.primaryType) || '';
  if (NOT_A_HANGOUT.includes(primary)) return false;
  if (((p && p.types) || []).some((t) => t === 'supermarket' || t === 'grocery_store' || t === 'gas_station')) return false;
  if (((p && p.userRatingCount) || 0) < MIN_RATINGS) return false;
  if (spec && spec.foodOnly && !FOOD_PRIMARY.test(primary)) return false;
  if (spec && spec.eatDrinkOnly && !FOOD_PRIMARY.test(primary) && !DRINK_PRIMARY.test(primary)) return false;
  return true;
}

/** Places whose primary type the filter prefers come first (stable otherwise). */
function preferFirst(rows, spec) {
  const pref = (spec && spec.prefer) || [];
  if (!pref.length) return rows;
  const rank = (p) => (pref.includes(p.primaryType) ? 0 : 1);
  return rows.map((p, i) => [p, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([p]) => p);
}

/** The request body for one search (Nearby for types, Text for text filters). */
function searchBody(spec, lat, lng, radius) {
  const circle = { center: { latitude: lat, longitude: lng }, radius };
  if (spec.text) return { textQuery: spec.text, maxResultCount: 20, locationBias: { circle } };
  const body = { maxResultCount: 20, locationRestriction: { circle }, excludedPrimaryTypes: NOT_A_HANGOUT };
  if (spec.primary) body.includedPrimaryTypes = spec.primary;
  else body.includedTypes = spec.types;
  return body;
}

/** "All": two eat/drink places for every thing to do, no repeats, up to `max`. */
function blendAll(eatDrink, thingsToDo, max = 24) {
  const out = [];
  const seen = new Set();
  const cursor = { eat: 0, todo: 0 };
  // Next unseen place from one list (repeats are skipped, not counted).
  const take = (list, key) => {
    while (cursor[key] < list.length && out.length < max) {
      const p = list[cursor[key]++];
      if (p && !seen.has(p.id)) { seen.add(p.id); out.push(p); return; }
    }
  };
  while (out.length < max && (cursor.eat < eatDrink.length || cursor.todo < thingsToDo.length)) {
    take(eatDrink, 'eat');
    take(eatDrink, 'eat');
    take(thingsToDo, 'todo');
  }
  return out;
}

/** Every Google type the specs ask for (for the type check). */
function typesUsed() {
  const all = [...Object.values(CATEGORY_QUERY), ALL_EAT_DRINK, ALL_THINGS_TO_DO];
  return [...new Set(all.flatMap((s) => (s.primary || []).concat(s.types || [])))];
}

// ── Venue details (Phase 5): price, opening hours, access, booking ──────────
// Asked for in the same request as reviews (Google's top data tier either way).
const DETAIL_FIELDS = [
  'priceLevel', 'regularOpeningHours', 'utcOffsetMinutes', 'goodForChildren', 'allowsDogs',
  'accessibilityOptions', 'reservable', 'websiteUri', 'nationalPhoneNumber', 'businessStatus',
];
const PRICE_LEVELS = {
  PRICE_LEVEL_FREE: 0, PRICE_LEVEL_INEXPENSIVE: 1, PRICE_LEVEL_MODERATE: 2,
  PRICE_LEVEL_EXPENSIVE: 3, PRICE_LEVEL_VERY_EXPENSIVE: 4,
};

/** Weekly hours as [{ o: [day, minute], c: [day, minute] | null }] (day 0 = Sunday), or null. */
function compactHours(roh) {
  const periods = roh && Array.isArray(roh.periods) ? roh.periods : null;
  if (!periods || !periods.length) return null;
  const point = (x) => (x && Number.isInteger(x.day) && x.day >= 0 && x.day <= 6
    ? [x.day, (Number(x.hour) || 0) * 60 + (Number(x.minute) || 0)] : null);
  const out = periods.map((p) => ({ o: point(p.open), c: point(p.close) })).filter((p) => p.o).slice(0, 21);
  return out.length ? out : null;
}

/** A Google place's extra details for the app (null = Google doesn't say). */
function placeExtras(p) {
  const bool = (v) => (typeof v === 'boolean' ? v : null);
  const access = (p && p.accessibilityOptions) || {};
  const site = p && typeof p.websiteUri === 'string' && /^https?:\/\//.test(p.websiteUri) ? p.websiteUri.slice(0, 500) : null;
  return {
    priceLevel: p && Object.prototype.hasOwnProperty.call(PRICE_LEVELS, p.priceLevel) ? PRICE_LEVELS[p.priceLevel] : null,
    hours: compactHours(p && p.regularOpeningHours),
    utcOffset: p && Number.isFinite(p.utcOffsetMinutes) ? p.utcOffsetMinutes : null,
    kids: bool(p && p.goodForChildren),
    dogs: bool(p && p.allowsDogs),
    wheelchair: bool(access.wheelchairAccessibleEntrance),
    reservable: bool(p && p.reservable),
    website: site,
    phone: p && typeof p.nationalPhoneNumber === 'string' ? p.nationalPhoneNumber.slice(0, 40) : null,
    closedDown: !!(p && p.businessStatus === 'CLOSED_PERMANENTLY'),
  };
}

module.exports = {
  CATEGORY_QUERY, ALL_EAT_DRINK, ALL_THINGS_TO_DO, GOOGLE_TYPES, NOT_A_HANGOUT, FOOD_PRIMARY, MIN_RATINGS,
  normaliseCategory, isHangout, preferFirst, searchBody, blendAll, typesUsed,
  DETAIL_FIELDS, compactHours, placeExtras,
};
