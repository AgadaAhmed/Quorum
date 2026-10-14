# Plan Coordination — Phase 2 Design ("coming back between plans")

Date: 2026-10-14
Status: Decided by Claude under the user's standing instruction ("don't ask for permission, go fully,
commit"); feature descriptions were approved by the user on 2026-10-13.
Branch: `feat/coordination-phase2` (Quorum, off `feat/coordination-phase1`); quorum-web on `main` via a branch.
Phase 1: `2026-10-14-plan-coordination-phase1-design.md`.

## Goal

Give people reasons to open Quorum when there's no plan yet, and make the next plan one tap away:

1. **Free now** — "I'm free tonight / this weekend", visible to friends; when friends overlap,
   everyone involved hears "Kea and Jabu are free tonight too. Start a plan?"
2. **Weekly prompt** — Thursday 18:00: "What's the weekend plan?" opens a one-tap planner with
   friends who are free and ideas to pick from.
3. **Ideas board** — "We should…": a shared someday list with friends. People tap **I'd go**; when
   enough do, Quorum asks them to turn it into a plan.
4. **Squads + recurring plans** — named friend groups; invite a whole squad in one tap; "Sunday
   5-a-side, every week" proposes itself to the squad a few days ahead.

Full website parity, like Phase 1. All free.

## Approach

Server-led (as Phase 1): each person writes their own records; Cloud Functions do matching, the weekly
prompt, idea thresholds and recurring-plan creation in transactions, with pushes + in-app notification
rows (`users/{uid}/notifications`). Pure decisions in `functions/hangouts.js` (unit-tested), wired in
`functions/index.js`.

A new **planner** screen ("What's the plan?", app `/planner`, web `/app/planner`) ties it together:
your free status, friends who are free, top ideas, your squads, and **Start a plan** buttons that open
create-plan pre-filled (title, time, people). Entry points: a **Free now** bar on Home (app) / Events
(web), the Thursday push, free-match pushes, idea pushes.

## Data

### `freeNow/{uid}` (owner-written; friends read)
`{ window: 'tonight'|'weekend', note: string (≤60), from: Timestamp, until: Timestamp, timeZone,
viewers: string[] (friends minus blocked, never self), updatedAt: request.time }`
- Client computes the window in local time: **tonight** = now → 23:59:59 today; **weekend** =
  max(now, Friday 17:00) → Sunday 23:59:59 (this week's; on Sunday, today).
- Clearing deletes the doc. Expired docs are ignored by clients and deleted by a daily cleanup.
- Rules mirror `liveLocations`: read if owner or in `viewers`; `until` must be in the future and
  < 4 days away.

### `ideas/{ideaId}` (friends' shared someday list)
`{ text (1–100), createdBy, createdByName, audience: string[] (creator + friends minus blocked),
keen: string[] (starts [creator]), threshold: int 2–10 (default 3), status: 'open'|'planned'|'archived',
planId: string|null, promptedAt: Timestamp|null, createdAt }`
- Read if in `audience`. Anyone in the audience toggles only their own uid in `keen` while open.
- The creator may edit `text`, `threshold`, or archive/re-open; delete.
- Server-only: `planId`, `promptedAt`, status `planned`.

### `squads/{squadId}`
`{ name (1–40), emoji (≤4), members: string[] (1–50, includes creator), createdBy, createdAt }`
- Read if a member. The creator edits name/emoji/members (and can't remove themselves); any member
  can leave (remove only themselves); the creator deletes.

### `recurringPlans/{id}` (a squad's weekly plan)
`{ squadId, title (1–80), location (≤150), requiredVotes (2–50), weekday 0–6 (0 = Sunday),
time 'HH:mm', timeZone, leadDays 1–6 (default 3), active, createdBy, createdAt,
lastCreatedFor: 'YYYY-MM-DD'|null, lastPlanId: string|null }` (last two server-only)
- Read/create by squad members; edit/delete by its creator or the squad's creator.

### Plans
New optional fields written at create: `squadId`, `fromIdeaId`, `fromRecurringId`.

### Notifications
New push categories (Settings toggles, default on): `free`, `weekly`, `ideas`. New notification-row
types: `free_match`, `weekly`, `idea_ready`; recurring proposals reuse `plan_invite`.

## Server (Cloud Functions)

| Function | Trigger | Job |
|---|---|---|
| `onFreeNowWritten` | `freeNow/{uid}` written | Find friends free in an overlapping window (mutual visibility). Push the setter "Jabu and Lerato are free tonight too. Start a plan?" and each match "Kea is free tonight too…". Per recipient: at most 2 free-match pushes a day and never twice about the same friend a day (`freeMatches/{uid}` server-only log). |
| `weeklyPlanPrompt` | Thursdays 18:00 Africa/Johannesburg | To everyone (pref `weekly` on) without a plan this weekend: "What's the weekend plan?" + how many friends are free. |
| `onIdeaWritten` | `ideas/{id}` written | When `keen.length` reaches `threshold` (open, not prompted): set `promptedAt`, push the keen people "4 of you would go: Sushi at Kampai. Make it a plan?". |
| `onPlanCreate` (extend) | — | `fromIdeaId` → idea becomes `planned` with `planId` (only if the plan's creator can see the idea). `fromRecurringId` → custom push to every member "Sunday 5-a-side is on again: Sun 19 Oct · 19:00. Are you in?" instead of the generic invite. |
| `onRecurringPlanWritten` | `recurringPlans/{id}` written | Evaluate now (so a new weekly plan's first occurrence appears straight away if it's within its lead time). |
| `runRecurringPlans` | daily 07:00 Africa/Johannesburg | Evaluate every active recurring plan: when the next occurrence is within `leadDays` and not yet created, create the plan (transaction: plan doc + `lastCreatedFor`). Participants = squad members, creator = the recurring plan's creator if still a member (else the squad's creator), votes empty, private, invite code, time zone. |
| `cleanupFreeNow` | daily 04:00 Africa/Johannesburg | Delete `freeNow` docs that ended more than an hour ago. |

## Clients (app + website)

- **Free now bar** (Home / Events): "Free tonight" · "This weekend" chips (tap again to clear), an
  optional note, faces of friends who are free, **Plan** → planner.
- **Planner**: your status; friends free (window + note, **Plan with them**); top 3 open ideas
  (**Make it a plan**); your squads (**Plan with the squad**); **Start something** (free friends
  pre-invited, time suggestion: tonight 19:00 / Saturday 14:00).
- **Ideas** screen: "We should…" compose (+ how many keen people make it a plan, default 3), list
  (open first, most keen), **I'd go** toggle with count + faces, **Make it a plan** (anyone keen),
  planned → link to the plan, creator archives.
- **Squads**: list + **New squad** (name, emoji, pick friends); squad screen: members (creator adds or
  removes; members leave), **Plan with the squad**, upcoming squad plans, **Every week** section
  (add/pause/delete a weekly plan: title, weekday, time, place, quorum).
- **Create plan** accepts pre-fills: `title`, `when` (ISO), `invite` (uids) + `inviteLabel`,
  `squadId`, `fromIdeaId`; shows "Inviting: 5-a-side squad (8)" as a removable chip.
- Settings: the three new categories. Activity rows route: free/weekly → planner, ideas → ideas.

Entry points: App — Home free bar, Friends screen "Squads" row, planner links to ideas/squads, push
taps. Web — Events page free bar + links, nav gets **Plan** (planner), Friends page "Squads" section.

## Failure handling
- Free status written twice quickly → `onFreeNowWritten` dedupes per recipient/day; overlapping runs
  both see the same log in a transaction.
- Weekly prompt run twice (retry) → per-user `weekly-<date>` notification row is idempotent; the push
  log `weeklyPrompts/{date}` records who got it, skipped on re-run.
- Recurring creation races (daily job + trigger) → transaction checks `lastCreatedFor` first.
- Idea threshold flapping (keen goes 3 → 2 → 3) → `promptedAt` means one prompt per idea.

## Testing
- Unit (`functions/test/hangouts.test.js`): free windows overlap; free-match recipients + daily caps;
  weekend window in a time zone; weekly recipients; idea prompt decision; next occurrence / due
  occurrence across DST (Europe/London) and Johannesburg; recurring plan fields.
- Rules: freeNow, ideas, squads, recurringPlans allow/deny matrices.
- Emulator end-to-end: free match → rows for both; idea reaching threshold → `promptedAt` + rows;
  new recurring plan within lead time → plan created with squad members, "is on again" row; plan
  from idea → idea planned.
- App + web unit tests for the client helpers (windows, sorting, pre-fill params).

## As built (2026-10-14)

- Built and deployed as designed (rules, 6 new functions, website); the app needs a build.
- Weekly squad plans carry a typed location but no venue coordinates, so "On my way" isn't offered on
  them (it needs a venue pin); the squad screen adds, pauses and removes weekly plans (full edit is
  rules-ready but has no UI yet).
- "This weekend" may be set any day; the rules allow a free status up to 7 days ahead for that reason.
- Browser notifications for the new types open `/app/planner` (free, weekly) and `/app/ideas#<id>`.
- Tests: 11 unit (functions/test/hangouts.test.js), 42 rules, 4 emulator end-to-end
  (functions/integration/hangouts.int.test.js), 10 app + 6 website helper tests.

## Out of scope (Phase 2)
- Squad group chat (squads plan through plan chats for now).
- Per-user time zones for the Thursday prompt (fixed at 18:00 Johannesburg).
- Monthly/fortnightly recurrence (weekly only).
