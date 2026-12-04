# Plan Coordination — Phase 1 Design

Date: 2026-10-14
Status: Approved (user approved all three sections; skipped written-spec review)
Branch: `feat/coordination-phase1` (off `feat/art-v2`)

## Context

Eight features borrowed (as ideas, not code) from When2meet/Doodle, Splitwise, Partiful, Luma,
TeamSnap, Snapchat/Strava and Life360 were approved for Quorum. They are split into three phases:

- **Phase 1 (this spec): locking plans in** — find a time, capacity + waitlist, +1s, nudges +
  "1 more yes", reminders, "on my way", add-to-calendar improvements.
- **Phase 2: coming back between plans** — free tonight, weekly plan prompt, ideas board,
  squads + recurring plans.
- **Phase 3: after the plan** — chip in / split costs, album + "did it happen?" recap, streaks/stats.

Every feature is free (`ALL_FEATURES_FREE = true`). Phase 1 ships with **full parity** between the
mobile app (Documents/Quorum) and the website (Documents/quorum-web), including browser push.

## Decisions

| Topic | Decision |
|---|---|
| Website scope | Full parity, browser notifications via Firebase web push |
| Find-a-time settlement | First option to reach the plan's quorum (`requiredVotes`) locks; host can lock any option manually |
| +1s | Headcount note only — no capacity, no quorum |
| Waitlist | Auto-promote first in line when a spot opens |
| Reminders | 18:00 the day before + 2h before, server-sent |
| ETA | Free estimate from distance + travel mode (no paid routing API) |
| Architecture | **B — server-led**: per-member records written by clients; Cloud Functions make every shared decision |

## 1. Architecture and data

### Per-member record — `plans/{planId}/members/{uid}`

Written only by `uid`; readable by plan participants, waitlisted users and the creator.

```ts
type PlanMember = {
  availability?: string[];      // ids of time options this person can make
  plusOnes?: number;            // 0..5, headcount note only
  onMyWay?: {
    mode: 'drive' | 'walk' | 'transit';
    lat: number; lng: number;
    etaMinutes: number | null;  // computed client-side from distance + mode
    startedAt: Timestamp;
    updatedAt: Timestamp;
  } | null;
  updatedAt: Timestamp;
};
```

### Server-maintained fields on `plans/{planId}` (clients may not write them)

```ts
timeOptions?: { id: string; start: string /* ISO */ ; count: number }[];  // 2..5 options
lockedOptionId?: string | null;
waitlist?: string[];            // uids in order
timeZone?: string;              // IANA, e.g. 'Africa/Johannesburg' (set by client at create; immutable)
reminders?: { dayBeforeSent?: boolean; twoHourSent?: boolean };
oneMoreYesSent?: boolean;
nudges?: { [fromUid_toUid: string]: Timestamp };   // last nudge time
```

`timeOptions` are seeded by the creator at plan creation (the only client write allowed, on create,
with `count: 0`). After that only functions touch them. `date`/`dateTimestamp` stay the source of
truth for "when"; locking writes the chosen option into them.

Plans without `timeOptions` behave exactly as today.

### Cloud Functions (functions/index.js)

| Function | Trigger | Job |
|---|---|---|
| `onPlanMemberWritten` | `onDocumentWritten('plans/{planId}/members/{uid}')` | Recount `timeOptions[].count` in a transaction; if not locked and an option reaches `requiredVotes`, lock it (earliest start breaks ties). Also checks "1 more yes". |
| `lockPlanTime` | `onCall` | Host override: lock a chosen option. |
| `nudgeFriend` | `onCall` | Rate-limited nudge (1/day per from→to per plan). |
| `joinPlanByCode` (existing) | `onCall` | When full: append to `waitlist` instead of throwing `resource-exhausted`; returns `{ planId, waitlisted: true, position }`. |
| `joinWaitlist` / `leaveWaitlist` | `onCall` | For in-app joins on a full plan that don't go through a code. |
| `sendPlanReminders` | `onSchedule('every 15 minutes')` | Day-before and 2h reminders. |
| `onPlanUpdate` (existing) | — | Extended: whenever `participants` shrinks (member leaves, host removes someone), promote from the waitlist in a transaction. This is the single promotion path. |

**Locking** sets, in one transaction: `lockedOptionId`, `date`/`dateTimestamp` from the option,
`status: 'confirmed'`, and `votes` = members whose `availability` includes the option (plus the
creator if they ticked it). The existing `onPlanUpdate` confirm push fires; its body gains the time
("It's Saturday 19:00").

**Members who can't make the locked time** stay in `participants` and are shown as "can't make it".

### Notifications

A single `notify(uids, message, { category })` helper replaces direct `pushToUids` calls for new
features. It sends Expo push to `users/{uid}.pushTokens` and FCM web push to
`users/{uid}.webPushTokens`, honours `users/{uid}.notificationPrefs[category]` (default on), and
prunes tokens that return unregistered/invalid errors.

Categories: `nudges`, `reminders`, `waitlist`, `oneMoreYes` (existing pushes stay uncategorised).

## 2. Feature behaviour

### 2.1 Find a time
- Create-plan gets a "Find a time" toggle. Host adds 2–5 date/time options instead of one.
- Members tick every option they can make; editable until locked.
- Each option shows "4 of 6 needed" with avatars; the leading option is highlighted.
- First option to reach `requiredVotes` locks automatically (see Locking). Host can tap
  **Lock this time** on any option before then.
- Old app versions: plans with `timeOptions` render "Update Quorum to vote on times".

### 2.2 Capacity and waitlist
- `maxParticipants` is presented as "Spots: N".
- Full plan → "Join" becomes **Join waitlist**; waitlisted user sees "You're #2 on the waitlist".
- When a spot opens, the first waitlisted uid is moved into `participants` and gets
  "A spot opened up. You're in for {title}!" (category `waitlist`).
- Waitlisted users can read the plan doc and member records, not chat.

### 2.3 +1s
- Each member sets "+1"/"+2" (max 5) on their own record. Host and members see
  "8 going (+3 guests)". No effect on capacity or quorum.

### 2.4 Nudges and "1 more yes"
- **Nudge:** bell next to a participant who hasn't voted on a pending plan. Push:
  "{name} is waiting on you for {title}". Max once per day per sender→recipient per plan;
  button shows "Nudged today". Rejected server-side if rate-limited, if the recipient already
  voted, or if the plan isn't pending.
- **1 more yes:** when a pending plan is exactly one yes short (`votes.length === requiredVotes - 1`,
  or for time-option plans the leading option's `count === requiredVotes - 1`), every participant who
  hasn't voted/ticked gets "{title} needs 1 more yes!" once per plan (`oneMoreYesSent`).

### 2.5 Reminders
- To yes-voters of confirmed plans, in the plan's `timeZone` (fallback `Africa/Johannesburg`):
  - 18:00 the day before: "Tomorrow: {title} at {HH:mm}".
  - 2h before: "2 hours to go. Tap if you're on your way." (opens On my way).
- If a plan is created/locked inside a reminder's window, that reminder is skipped.
- Missed runs catch up via sent-flags; anything more than 60 minutes late is dropped.
- Query: confirmed plans with `dateTimestamp` in the next ~26h (needs a composite index on
  `status` + `dateTimestamp`).

### 2.6 On my way
- From the 2h reminder or a plan button: tap **On my way**, choose drive/walk/transit.
- Position + ETA written to own member record about every 30s or 100m; shown on the plan map and
  member list ("Jabu, about 12 min").
- ETA = straight-line distance × detour factor ÷ mode speed (reuse the map's existing travel-time
  maths). Null when no location → shows "On my way" without an ETA.
- Stops on arrival (≤100m from the venue), Stop tap, or 3h after plan start.
- App reuses existing live-location code. Website runs while the tab is open and says so.

### 2.7 Add to calendar
- App: existing `handleAddToCalendar` (app/plan-detail.tsx) gains venue address + plan deep link,
  a one-tap prompt when a plan locks, and an "Update calendar entry" offer when the plan time
  changes (event id stored locally per plan).
- Website: "Add to Google Calendar" link and a downloadable `.ics` (Apple/Outlook).

## 3. Notifications setup, failures, testing

### Web push setup
- One-time: Firebase console → Project settings → Cloud Messaging → Web Push certificates →
  **Generate key pair**; the public VAPID key goes into quorum-web config.
- quorum-web adds `firebase-messaging-sw.js`; asks permission only after a useful action
  (voting, joining a waitlist), never on load. Tokens stored in `users/{uid}.webPushTokens`.
- Settings (app + web) gets per-category toggles; all on by default.

### Failure handling
- Concurrent ticks: tally + lock run in a transaction; only one option can ever lock; ticks on a
  locked plan are ignored.
- Host lock vs auto lock: first transaction wins; the other no-ops.
- Waitlist promotion: transactional and idempotent; nobody promoted twice or lost.
- Reminder runs missed: sent-flags make the next run catch up; >60 min late is dropped.
- Location/ETA unavailable: "On my way" with no ETA; nothing blocks.
- Calendar permission refused: toast, as today.

### Testing
- **Rules** (`rules-test/`): own member record only; clients can't write `waitlist`,
  `lockedOptionId`, `timeOptions` (after create), `reminders`, `oneMoreYesSent`, `nudges`;
  waitlisted users read plan + members but not chat.
- **Functions:** unit tests for tally/lock (incl. ties and races), promotion, nudge rate limit,
  one-more-yes once, reminder window maths across time zones.
- **App:** Jest tests for the time-option picker and waitlist states; device run-through of create →
  tick → lock → reminder → on my way.
- **Website:** same loop in a browser, including a real web push.

## As built (2026-10-14) — changes from the design above

- **Older app versions** can't render new UI: a find-a-time plan's `date` reads "Finding a time" until a
  time locks, and the rules refuse direct votes/confirms on it (they see a failed-vote toast).
- **Nudge limit** lives in server-only `nudges/{planId}__{from}__{to}` docs, not on the plan.
- **Server fields** also include `startAt` (normalised Timestamp for the reminder query; the app writes
  ISO strings, the website Timestamps) and `confirmedAt`. One-off backfill: `scripts/backfill-plan-startAt.mjs`
  (applied to 18 plans).
- **Member records** are readable by participants and the host only (positions are private to the plan);
  people on a waitlist read the plan doc, not members or chat.
- **Joining:** `joinPlanByCode` queues only when the caller passes `allowWaitlist` (current app + site);
  `joinWaitlist` joins a public plan outright when it has room and nobody is waiting.
- **"1 more yes"** waits until someone besides the host has said yes.
- **Browser push** uses Firebase's default Web Push key, so no console key step was needed (optional
  `VITE_FIREBASE_VAPID_KEY`). Verified end to end: token → FCM → service worker showed the notification.
- **Added at the user's request:** a vote push ("Kea is in · 3/5"; "picked the times they can make" on
  find-a-time plans), push categories `messages` and `votes`, and an in-app notification list
  `users/{uid}/notifications` (one row per conversation/plan event with an unread count) on the app's
  Activity tab and the website's Activity page — DMs, plan chat, votes, invites, joins, confirmations,
  nudges, reminders, waitlist moves, "1 more yes".

## Out of scope (Phase 1)
- Paid traffic ETAs (Google Routes API).
- +1s affecting capacity or quorum.
- Phases 2 and 3 features.
