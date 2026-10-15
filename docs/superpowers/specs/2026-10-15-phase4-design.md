# Phase 4 Design — more places, picking together, getting there, coming back, growth

Date: 2026-10-15
Status: Decided by Claude under the user's standing instruction (no check-ins). Features approved
2026-10-15: "lets do all of them exept the home safe bit also can we add more catagories bc places
like the movies and arcades dont get picked up". Left out: "Home safe?" (declined) and the "bigger
bets for later" (SA ticketing feeds, AI suggestions, paid invite designs).
Branches: Quorum `feat/phase4` (off `feat/coordination-phase3`), quorum-web `feat/phase4`.

## 0. Place categories (bug + more)

Root cause: the map shows plan categories as filters; the server's `CATEGORY_QUERY` has no `Movies`
key, so "Movies" (web) silently fell back to "All", and "All" never included `movie_theater`. The app
has no Movies filter at all. Arcades only live under "Gaming" and get crowded out of "All" by
restaurants (Nearby Search ranks by popularity, 20 results).

- Server keys (old keys kept for older apps): `Food`, `Coffee`, `Drinks`, `Nightlife`, `Music`
  (live music), `Movies`, `Arcades`, `Bowling`, `Karaoke`, `MiniGolf`, `GoKarts`, `Paintball`,
  `EscapeRooms` (text search), `Trampoline` (text search), `IceSkating`, `Comedy`, `Theatre`,
  `Museums`, `Outdoors`, `Animals`, `ThemeParks`, `Sports`, `Study`, plus legacy `Art`, `Gaming`,
  `Travel`, `Party` and dietary `Halal`/`Vegan`/`Vegetarian`. Every type checked against Google's
  Table A (escape rooms and trampoline parks have no type → Text Search).
- "All" becomes a blend of two Nearby searches run together — eat & drink, and things to do
  (cinemas, arcades, bowling, karaoke, mini golf, go-karts, comedy, live music, museums, zoos…) —
  interleaved 2:1. Cache key bumped to v6.
- Clients (app map + web Places) show the new filter list (labels like "Movies", "Arcades",
  "Escape rooms", "Mini golf"); a plan made from a place gets a plan category from its types
  (cinema → Movies, arcade/bowling/karaoke… → Gaming). The app's plan categories gain "Movies"
  (the web already has it).

## 1. Pick a place together (group swipe)

Inside a plan with no venue yet. The host (or an admin) taps **Pick a place together**, chooses a
filter and up to 10 places from the search, and starts it. Everyone in the plan swipes yes/no on
each card (photo, name, rating, distance). A place matches when its yeses reach the quorum needed
(`min(requiredVotes, people in the plan)`, at least 2 unless it's just you). The server sets the
plan's place and tells everyone "It's a match: Marble Restaurant". Results list shows yes counts.

- Plan field `pickPlace: { options: [...≤10 places], startedBy, startedAt }` (creator/admin writes,
  shape-checked); server-only `pickPlace.matchedPlaceId`, `matchedAt` live as `pickPlaceMatch`.
- Member record `swipes: { [placeId]: bool }` (own record, ≤10 keys). Tally in
  `onPlanMemberWritten` (transaction), pure logic `placeMatch(options, members, needed)`.
- Push `place_match` (category `votes`), feed `pick-<planId>`.

## 2. Weather on plans

MET Norway Locationforecast (free, commercial use allowed with attribution "Weather: MET Norway").
- Callable `planWeather({ planId })` (people in the plan, or any signed-in user for public plans):
  needs coordinates and a start within 9 days; returns `{ symbol, tempC, rainMm, wet, atMs }` for
  the hour nearest the start; cached in `weather/{planId}` for 3 h (server-only collection).
- Plan page chip: "☀️ 24° at the start" / "🌧️ 18° · rain likely around the start".
- `weatherHeadsUp` (daily 16:00 SAST): plans starting 18–42 h ahead with coordinates, not yet
  warned → if wet, push everyone in it "Rain likely for Braai" / "Around 15:00 near Zoo Lake. Bring
  a jacket, or move it?" (category `weather`, feed `weather-<planId>`, `weatherWarnedAt` server-only).

## 3. Lift club + ride buttons

- Drivers: own member record `ride: { seats: 1–7, from: ≤60 chars } | null`.
- Passengers: callable `claimSeat({ planId, driverUid })` / `leaveSeat({ planId })` in a
  transaction (seats left = seats − passengers); member field `rideWith` is server-only.
- When a driver stops offering or cuts seats, the server releases passengers past capacity and tells
  them. Pushes: driver "Kea took a seat (1 left)"; passenger "Thabo isn't driving anymore" (category
  `lifts`, feed `lift-<planId>`).
- Plan page "Lifts" card (people in the plan): I'm driving (seats + from), drivers with seats left,
  Take a seat / Leave; plus **Get a ride**: Uber (universal link with the venue as drop-off) and Bolt.

## 4. Do it again

Recap card (app + web): **Do it again** → create plan pre-filled with the title, place, category,
squad and everyone who was in it, at the same weekday and time next week. Web create-plan learns to
carry a place (with coordinates) the way the app does.

## 5. "On this day" memories

`sendMemories` (daily 09:00 SAST): plans that happened 1–5 years ago today (plan's time zone) that
have photos → push the people in them "1 year ago today: Braai at Zoo Lake 📸" / "See the photos,
and plan the next one?" (category `recap`, feed `memory-<planId>-<years>`), opening the album.

## 6. Quorum Wrapped ("Your year in plans")

- Callable `myWrapped({ year })` computes, from plans you attended that year: plans that happened,
  people you saw most (top 3), top squad, favourite category, busiest month, longest week streak,
  places, photos. Cached in `wrapped/{uid}_{year}` (server-only) with a random `shareId`.
- Profile entry all year ("Your 2026 so far"); from 1 Dec a banner + a push "Your 2026 in plans is
  ready" (category `recap`).
- Share: `quorums.co.za/wrapped/<shareId>` — a public card with only your own numbers (no other
  people's names), with a WhatsApp/OG preview image (see 9).

## 7. Birthday plans

- Your birthday (day + month) is private: `birthdays/{uid}` (owner read/write, nobody else), with
  "Let friends know it's coming up" (default on).
- `birthdayNudges` (daily 08:00 SAST): 14 days before, each friend hears "Kea's birthday is on
  28 Oct 🎂" / "Plan something? They won't see it." (category `birthdays`, feed `bday-<uid>-<year>`).
  Tapping pre-fills a surprise plan: title "Kea's birthday", invite = your friends who are also
  Kea's friends, and `surpriseFor: Kea`.
- Surprise plans: `surpriseFor` can't be a participant, can't be the creator, and the plan can't be
  public (rules); joining by code/waitlist refuses them (server). The plan page suggests chip in for
  a gift.

## 8. People you may know

Callable `suggestFriends()`: people you've shared plans with (last 12 months) who aren't friends,
blocked or already requested; ranked by shared plans then mutual friends; reason "3 plans together"
/ "4 mutual friends"; dismissals in your private doc. Shown on the app's Social screen and the web
Friends page with Add / ✕.

## 9. WhatsApp link previews

- Hosting rewrites `/join/**` and `/wrapped/**` → HTTP function `sharePage`: the SPA shell
  (fetched from the site, cached) with per-link Open Graph tags — "Braai at Zoo Lake" / "Sat 18 Oct ·
  18:00 · 4 of 6 in · tap to join on Quorum" — and `og:image` → `/og/**` → function `ogImage`, a
  1200×630 PNG card (satori + resvg, bundled font). No names or exact addresses (area only).
- Cache-Control so Hosting's CDN serves repeats.

## 10. Home-screen widget (Android)

`react-native-android-widget`: "Next plan" widget — title, when ("Sat 18:00 · in 2 days"), "4/6 in"
or "It's on ✓"; tap opens the plan. The app refreshes it whenever your plans change; the widget
also redraws every 30 min. Needs the next app build (native code).

## Data + rules summary
- Member record + `swipes` (map ≤10 bools), `ride` (seats 1–7, from ≤60); `rideWith` server-only.
- Plan: `pickPlace` (creator/admin, ≤10 options, shape-checked), server-only `pickPlaceMatch`,
  `weatherWarnedAt`; `surpriseFor` (create-time, string, not in participants/creator, not public;
  can't be added to participants later).
- `weather/*`, `wrapped/*`, `shares/*` server-only; `birthdays/{uid}` owner-only.
- Push categories (Settings): + `weather` ("Weather heads-ups"), `lifts` ("Lifts"), `birthdays`
  ("Friends' birthdays").

## Testing
Unit (node:test): category specs (types valid, All blend), placeMatch, weather pick (nearest hour,
wet rule), seats/claims, memory windows (years, time zone), wrapped aggregation, birthday dates
(14 days, leap day → 28 Feb), suggestions ranking, OG text + escaping. Rules: swipes/ride/rideWith,
pickPlace shape + roles, surpriseFor, birthdays/weather/wrapped. Emulator e2e: swipe → match → place
set; seats claim/overbook/cancel; memories; birthday nudge → friend rows; wrapped numbers;
suggestions. Web: vitest for shared helpers; headless-Chrome check of the live pages. App: jest +
tsc; widget + everything on the emulator with the vc18 build.

## Out of scope
"Home safe?", ticketing feeds, AI suggestions, paid invite designs; iOS widget (Android-only app).

## As built (2026-10-15)
Server (functions + Firestore rules) and website deployed 2026-10-15; production was checked against
the code afterwards (live rules == local, all 41 functions deployed, live web bundle == local build).
The app ships in **1.1.0 (versionCode 18)**. Quorum `feat/phase4` 9f4be89…44f6dc0; quorum-web
main 3d5061f…f4a496b.

- **Categories** — `functions/places.js` (category → Places API types/queries; `placesSearch` cache
  key v7). Every Google type was checked against the live API, because one unknown type fails the
  whole request (400). "All" blends two eat/drink places per thing to do. Things that aren't
  hangouts are dropped (country clubs etc.). Arcades rank before escape rooms filed as amusement
  centres. 28 filters: app `lib/placeFilters.ts`, web `PLACE_FILTERS` (a scrolling pill row on
  phones). New plan category "Movies".
- **Link previews** — `sharePage` and `ogImage` behind Hosting rewrites: `/join/**`, `/wrapped/**`,
  `/og/**`.
  - Cards are drawn with satori + resvg, using the site's own fonts bundled in
    `functions/assets/fonts` (OFL).
  - The SPA shell is fetched from `/spa`, and its Open Graph tags are swapped in.
  - Surprise plans get the generic preview.
  - Caching: browsers re-check every time (`max-age=0`); the CDN keeps pages for an hour
    (`s-maxage=3600`).
- **Do it again** — from the recap, on both the app and the website. Plans made from a place keep
  its coordinates.
- **People you may know** — `suggestFriends` callable. Scoring: 3 per shared plan, 1 per mutual
  friend. To show up at all: one shared plan, or two mutual friends. Blocked people, pending
  requests and dismissed suggestions are left out.
- **Weather** — `planWeather` callable; MET Norway compact forecast, cached in `weatherCache`.
  - Covers plans up to 9 days ahead; uses the forecast point within 3 h of the start.
  - Wet means a rain, sleet, snow or thunder symbol, or at least 0.5 mm.
  - `weatherHeadsUp` runs at 16:00 SAST and warns once per plan (`weatherWarnedAt`).
  - Push category `weather`.
- **Pick a place together** — `startPlacePick` sets the host's shortlist of 2–10 places with
  coordinates. Votes go in `swipes` on member records.
  - When people swipe, `retallyPick` (in `onPlanMemberWritten`) checks for a winner. A place needs
    as many yeses as the plan's quorum, capped at the number of people in it.
  - A winner gives `pickPlaceMatch` and the plan's place. Ties go to the most yeses, then the
    host's order.
- **Lift club** — a driver's `ride` (1–7 seats, plus where they're leaving from) sits on their
  member record.
  - `claimSeat` and `leaveSeat` run as transactions; `rideWith` and `rideWithAt` are server-only.
  - If a driver cuts seats or leaves, `reconcileRides` bumps the latest claims.
  - The Uber button opens Uber with the venue as the destination. **Bolt has no destination deep
    link**, so its button copies the venue and opens Bolt.
  - Push category `lifts`.
- **On this day** — `sendMemories` runs at 09:00 SAST. It finds plans that happened on this date
  1–5 years ago (in each plan's own time zone) and sends a push plus a feed row that opens the
  album.
- **Birthdays + surprise plans**
  - `birthdays/{uid}` is owner-only.
  - `birthdayNudges` runs at 08:00 SAST and gives friends 14 days' notice. In non-leap years,
    29 Feb birthdays come on 28 Feb.
  - `surpriseFor` is set when the plan is made. It hides the plan from that person in the rules,
    in join links and in previews.
- **Wrapped** — `myWrapped` callable, cached for 6 h in `wrapped/{uid}_{year}` with a random
  share id.
  - `wrappedReady` sends a push on 1 Dec at 10:00 SAST.
  - The public card at `/wrapped/<shareId>` shows only the sharer's own numbers.
  - App: `app/wrapped.tsx` plus a Home banner. Web: `/app/wrapped`, `/wrapped/:shareId`.
- **Home-screen widget** — react-native-android-widget 0.22.1.
  - Code: `widgets/` (`nextPlanCore`, `NextPlanWidget`, `widgetTaskHandler`), the
    `hooks/useNextPlanWidget.ts` hook on Home, and a root `index.ts` entry (expo-router plus the
    widget's background task, Android only).
  - Change from the design: Home saves your **next 5 plans**, not one. The widget moves on to the
    next plan by itself 3 h after each one starts, so it stays right while the app is closed.
  - Refreshes every 30 min.
  - The picker preview (`assets/images/widget-preview.png`) is rendered with the same satori
    pipeline.

**Tests at ship time:**

| Suite | Result |
|---|---|
| Functions unit | 72 |
| Emulator end-to-end | 25 (7 for Phase 4) |
| Firestore rules | 274 |
| Storage rules | 5, plus 6 cross-service tests skipped by design |
| App jest | 392; the GifPicker UI test can time out under load and passes alone |
| Web vitest | 53 |

Type checks are clean in both repos, and the web build passes.

**Live production checks:** categories, previews (with a WhatsApp user agent), pick a place and
lifts (two accounts in a browser), and Wrapped (by script). All QA accounts and data were deleted
afterwards.

**Still to do:**
1. Build 1.1.0 (vc18). The first attempt on 2026-10-15 was stopped by Claude Code's low-memory guard
   at `compileReleaseKotlin`. `android/` is already prebuilt, with the low-memory
   `gradle.properties` applied, so next time just run `node scripts/build-aab.mjs 18 --apk` (with
   JAVA_HOME and ANDROID_HOME set).
2. Device-test it (Phases 1–4 and the widget).
3. Upload it to Play.
4. Merge the branch chain (`feat/art-v2` → phases 1–4) into main.
