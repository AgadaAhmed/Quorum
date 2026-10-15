# Phase 5 Design — chat, planning details, the day itself, money, sharing

Date: 2026-10-16
Status: Decided by Claude under the user's standing instruction (no check-ins). All 14 ideas
approved 2026-10-16: "i like all of this let's do it". Not in this phase: the "bigger bets for
later" (multi-day trips, contact matching, app languages, event feeds, AI, paid designs).
Branches: Quorum `feat/phase5` (off `feat/phase4`), quorum-web `feat/phase5` (off main).

Same architecture as Phases 1–4: pure decisions in small node:test modules (`functions/phase5.js`),
triggers/callables/schedulers in `functions/index.js`, rules + rules tests, clients write only
their own records (plus host-owned plan fields). App and website get each feature unless noted.

## 1. Quiet hours
- Owner-only `users/{uid}/private/info.quietHours = { on, from: 'HH:MM', to: 'HH:MM', tz }`
  (opt-in; defaults 22:00–07:00, tz from the device/browser).
- `pushToUids` skips the push (the in-app list row is still written) when the recipient is inside
  their quiet hours, unless the push is `urgent` (SOS) or `live` (about a plan happening now or
  within 12 h: it's on tonight, moment drops, moving to the next stop, ticket reminders).
- Pure `inQuietHours(q, nowMs)` handles overnight windows and the user's own zone.

## 2. Mute a chat
- Owner-only `private/info.mutedChats = { [roomId]: untilMs }`, `0` = always. Options: 8 hours,
  1 week, always, unmute (chat header menu, app + web).
- `onChatMessage` passes `muteKey: roomId`; muted people get no push for that chat (list row still
  updates). Only chat messages are muted, never plan events.

## 3. Pinned message
- Room doc `chats/{roomId}.pinned = { id, text ≤ 200, by, byName ≤ 80, at }` or null. Anyone in a
  plan chat or DM can pin or unpin (like WhatsApp's default); never in the global chat. Rules check
  the shape and `by == uid`.
- A bar at the top of the chat ("Pinned by Kea"), long-press → Pin, tap the bar's ✕ to unpin.

## 4. Voice notes
- Message `{ type: 'voice', audioUrl, durationMs, … }`; file in `chat-media/{roomId}/…` (rules
  already allow it, ≤ 10 MB). Max 2 minutes.
- App: expo-audio. Tap the mic → recording bar (timer, bin, send). Bubbles: play/pause, progress,
  length, speed 1×/1.5×/2×.
- Web: MediaRecorder (audio/mp4 where supported, else webm/opus) and the same bubble.
- Push/inbox preview: "Voice note (0:12)".

## 5. Bring list (replaces the app-only Checklist)
- `plans/{planId}/bring/{itemId} = { text 1–80, addedBy, bringer: uid|null, createdAt, claimedAt? }`.
- Rules: people in the plan read and add (as themselves, bringer null or self); claim (null → you)
  or unclaim yourself; the host can release anyone's claim; the adder or host edits text or
  deletes.
- Legacy `checklist` map items are copied once into `bring` (completedBy → bringer) by an admin
  script at deploy. Old app versions keep their old Checklist.
- Day-before reminder (existing 18:00 reminder): people bringing things get "You're bringing: ice,
  charcoal"; the host also gets "Nobody's bringing: speaker".
- Empty list shows quick-add suggestions (Meat, Ice, Charcoal, Drinks, Speaker, Plates).

## 6. Venue checks
- Callable `venueInfo({placeId})`: Place Details (hours, UTC offset, reservable, website, phone,
  business status), cached 7 days in server-only `placeInfo/{placeId}`.
- Pure `openingCheck(info, startMs)` (app + web TS, tested): closed at that time (and when it
  opens), closes within 90 min of the start, closed down permanently, or nothing.
- Plan page: an amber line under the place + "Book a table" (reservable + website), "Website",
  "Call". Create-plan shows the check for picked places from search results (which now carry hours).

## 7. More place filters
- Search field mask gains price level, regular hours + UTC offset, goodForChildren, allowsDogs,
  wheelchair entrance, reservable, website (same top Google tier as today's reviews field). Cache
  key v8.
- Filters run on the client over the results: budget (R … RRRR, max), open now (computed from
  hours, never cached), kids, dogs, wheelchair. Venue cards show "RR" and "Open · closes 22:00".

## 8. Calendar clashes (app only)
- Settings toggle (off by default). On the phone only: reads busy times from the device calendars
  for the next 21 days (skips all-day and "free" events). Nothing is uploaded.
- Find a time: options that clash are marked, and your first answer pre-ticks the free ones.
  Plan page: "You have something in your calendar then." Free now: "Your calendar's clear until
  18:00" suggestion.

## 9. Playlist
- Plan field `playlist = { url ≤ 300, service, title?, image?, addedBy }`, any participant sets it.
  Rules allow Spotify, YouTube/YouTube Music, Apple Music and Deezer links only.
- Callable `playlistInfo({url})` (oEmbed) fills title + cover. Card: cover, title, "Open playlist".

## 10. Moment drop
- Server-only `dropAt`, `dropSentAt`, `dropId` on plans; host toggle `noDrop`.
- Scheduler `momentDrops` (every 10 min): confirmed plans that started up to 3 h ago with 2+
  people going get a random `dropAt` 20–150 min after the start; at `dropAt`, everyone going gets
  "Moment drop: 2 minutes to snap it" (category `drops`, live).
- Album photos may carry `drop: dropId` (rules: must equal the plan's `dropId`). Photos within
  2 minutes are "on time", later ones "late". The album shows the drop first ("The moment ·
  21:47").
- App: tapping the push opens the plan with a countdown and "Snap it" (camera). Web: banner with a
  photo upload.

## 11. QR code to join
- App (react-native-qrcode-svg) and web (qrcode): the plan's join link as a big QR in a modal, with
  the code underneath.

## 12. Share to Status / story
- `ogImage` adds tall 1080×1920 cards: `/og/story/<code>.png` (the plan: title, when, "6/8 in",
  join link) and `/og/story/recap/<code>.png` (after it happened: place, date, people, photos).
  Surprise plans get the generic card.
- App: download → share sheet (WhatsApp Status, Instagram story). Web: Web Share with the file,
  else open the image to save.

## 13. Tickets on the plan
- Storage `tickets/{planId}/{forUid}/{file}` (metadata `uploadedBy`): uploaded by people in the
  plan for people in the plan (≤ 10 MB, image or PDF); read only by that person or the uploader.
- Firestore `plans/{planId}/tickets/{id} = { forUid, uploadedBy, name, path, contentType,
  createdAt }`, readable by `forUid` or the uploader.
- An hour before the start, each ticket holder gets "Your ticket for X" (live), once
  (`ticketsRemindedAt`).

## 14. Multi-stop nights
- Plan field `stops = [{ name, lat, lng, placeId?, at? }]` (2–6), host-edited, with
  `currentStop` (int). Rules validate the shape.
- When the host moves on, `onPlanUpdate` pushes "Moving to stop 2: Kitchen Bar" (live).
- Plan page: ordered stops with times, the current one marked, "Move to next stop" (host), "Add a
  stop" (place search). Route line on the map (app + web).

## 15. Running balances + PayShap
- Callable `myBalances()`: across your plans with chip in, "You owe Kea R230" / "Thabo owes you
  R120", with the plans behind each (pure `balances()` on top of Phase 3's chip-in helpers).
- Settle up: payer marks paid on all of them; host marks all as received.
- PayShap helper: copies "R230 · <host's pay details> · ref Quorum" (banks have no shared pay
  link). Entry on Profile (app + web).

## Push categories (Settings)
- New: `drops` ("Moment drops"). Ticket reminders go under `reminders`.

## Testing
- Unit (node:test): quiet hours (overnight, zones), mutes, opening check (overnight periods, 24 h,
  week wrap), bring-list reminder text, drop timing, balances, story text, playlist URLs.
- Rules: pinned, bring, playlist, stops/currentStop, drop fields, moments `drop`, tickets.
- Emulator end-to-end: muted chat gets no push but a list row; quiet hours; bring reminder;
  moment drop scheduling + push; ticket reminder; stop push; balances.
- App: jest + tsc. Web: vitest + build. Live checks on production with throwaway accounts.

## Out of scope
- Trips, contact matching, languages, event feeds, AI suggestions, paid designs.
- Calendar on the website (it would need Google sign-in for Calendar).
- Recording voice notes longer than 2 minutes.
