# Plan Coordination Phase 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> Execution note: executed inline by the session that wrote it (user: no check-ins). Server logic, rules and
> tests carry full contracts and test cases here; UI tasks give files, props, copy and behaviour.

**Goal:** Free now, the Thursday weekend prompt, the ideas board, and squads with weekly recurring plans —
app + website, server-led — plus a planner screen that ties them together.

**Architecture:** Same as Phase 1: clients write their own docs (`freeNow/{uid}`, `ideas`, `squads`,
`recurringPlans`); Cloud Functions do matching, prompts, thresholds and recurring creation in
transactions; pushes + notification rows via `pushToUids(..., { category, feedKey })`. Pure decisions in
`functions/hangouts.js` (node:test). Spec: `docs/superpowers/specs/2026-10-14-plan-coordination-phase2-design.md`.

**Tech Stack:** Firebase Functions v2 (Node 22, `onSchedule` with `timeZone`), Firestore rules, Expo Router
(React Native), React + Vite (website).

---

## Contracts

`freeNow/{uid}`: `{ window: 'tonight'|'weekend', note ≤60, from: Timestamp, until: Timestamp, timeZone,
viewers: string[], updatedAt }`. Client window: tonight = now→23:59:59 local; weekend = max(now, Fri 17:00)
→ Sun 23:59:59 (Sunday = today). `until` must be future and < 7 days.

`ideas/{id}`: `{ text 1–100, createdBy, createdByName ≤50, audience[], keen[], threshold 2–10, status
'open'|'planned'|'archived', planId?, promptedAt?, createdAt }`.

`squads/{id}`: `{ name 1–40, emoji ≤8, members[] 1–50, createdBy, createdAt }`.

`recurringPlans/{id}`: `{ squadId, title 1–80, location ≤150, requiredVotes 2–50, weekday 0–6, time 'HH:mm',
timeZone, leadDays 1–6, active, createdBy, createdAt, lastCreatedFor?, lastPlanId? }`.

Plans gain optional `squadId`, `fromIdeaId`, `fromRecurringId`. Notification rows gain `ideaId`.
Push types: `free_match`, `weekly`, `idea_ready`; categories `free`, `weekly`, `ideas`.
Server-only collections: `freeMatches/{uid}` (`{ day, count, about[] }`), `weeklyPrompts/{YYYY-MM-DD}` (`{ uids[] }`).

Create-plan pre-fill params (app route params / web query string): `title`, `when` (ISO), `invite`
(comma-separated uids), `inviteLabel`, `squadId`, `fromIdeaId`.

---

## Part A — Server

### Task A1: `functions/hangouts.js` (pure) + `functions/test/hangouts.test.js`

Exports and required behaviour (tests first, then implement):

- `dateKey(ms, tz)` → `'YYYY-MM-DD'` in the zone.
- `isFreeLive(f, now)`; `freeOverlap(a, b, now)` — both live and `max(from, now) < min(until)`.
- `freeMatches(me, others, now)` → uids of `others` (not me) where I name them in my `viewers`, they name
  me in theirs, and windows overlap.
- `freePushAllowance(log, aboutUids, day)` → the uids still worth mentioning today (cap 2 pushes/day per
  recipient, never the same friend twice a day; a log from another day counts as empty);
  `freeLogAfter(log, mentioned, day)` → next log.
- `overlapWord(a, b)` → `'tonight'` if either window is tonight, else `'this weekend'`;
  `freeMatchMessage(names, word)` → `{ title: 'Jabu and Lerato are free tonight too', body: 'Start a plan?' }`
  (1 name: "is"; 3+: "A, B and 1 more").
- `weekendWindow(now, tz)` → `{ startMs: Fri 00:00, endMs: Mon 00:00 }` local (Thu → coming weekend;
  Sat/Sun → current).
- `weeklyRecipients(users, busySet, sentSet)` → users not busy, not already sent, `notificationPrefs.weekly !== false`.
- `freeFriendCount(user, freeDocs, weekend, now)` → friends free (overlapping the weekend, naming the user).
- `weeklyMessage(n)` → title "What's the weekend plan?", body "3 friends are free this weekend. Start
  something?" / "1 friend is…" / "See who's free and pick an idea."
- `clampThreshold(t)` (2–10, default 3); `ideaPromptDue(idea)` (open, not prompted, keen ≥ threshold);
  `ideaPromptMessage(idea)` → `{ title: '4 of you would go', body: 'Sushi at Kampai — make it a plan?' }`.
- `parseHm('19:05')` → `{ h: 19, min: 5 }` | null; `nextOccurrence(rec, now)` → next start strictly after now
  in `rec.timeZone` (DST-safe via `co.zonedTimeToMs`), null for bad weekday/time;
  `dueOccurrence(rec, now)` → `{ startMs, dateKey }` when active, within `leadDays` (1–6, default 3) and
  `lastCreatedFor !== dateKey`, else null.
- `recurringPlanFields(rec, squad, startMs)` → plan doc fields (participants = host + members, host = rec
  creator if still a member else squad creator; `votes: []`, private, pending, `date` label, ISO
  `dateTimestamp`, `timeZone`, `requiredVotes`, `squadId`, `fromRecurringId`).
- `recurringMessage(plan)` → `{ title: 'Sunday 5-a-side is on again', body: 'Sunday 19:00. Are you in?' }`.

Commit: `feat(functions): pure logic for free now, weekly prompt, ideas, recurring plans`.

### Task A2: Functions in `functions/index.js`

`onFreeNowWritten`, `weeklyPlanPrompt` (`0 18 * * 4`, Africa/Johannesburg), `onIdeaWritten`,
`onRecurringPlanWritten`, `runRecurringPlans` (`0 7 * * *`), `cleanupFreeNow` (`0 4 * * *`); `onPlanCreate`
extended for `fromIdeaId` / `fromRecurringId`; `addToFeed` stores `ideaId`. Server invite codes from the
app's alphabet. Commit: `feat(functions): free matches, Thursday prompt, idea prompts, weekly squad plans`.

### Task A3: Rules + tests

`freeNow`, `ideas`, `squads`, `recurringPlans` per the spec (see contracts). Tests: owner/viewer reads,
bad shapes, keen self-toggle only, creator-only edits, squad leave-only-self, recurring member-only create,
bad time format. Commit: `feat(rules): free now, ideas, squads, recurring plans`.

### Task A4: Emulator end-to-end

Free match rows for both people; idea threshold → `promptedAt` + rows; new recurring plan within lead →
plan with squad members + "is on again" row + `lastCreatedFor`; plan with `fromIdeaId` → idea planned.
Commit: `test(functions): Phase 2 end-to-end`.

---

## Part B — App

- **B1** `lib/hangoutsCore.ts` (tested): `freeWindow(kind, now)`, `liveFree(rows, now)`, `freeLabel(row)`,
  `sortIdeas(ideas, uid)`, `ideaProgress(idea)`, `weekdayLabel(n)`, `recurringLabel(rec)`,
  `planPrefill({ title, when, invite, inviteLabel, squadId, fromIdeaId })` → route params,
  `suggestedStart(kind, now)` (tonight 19:00 / Saturday 14:00), `parseInvite(param)`.
- **B2** `lib/hangouts.ts`: Firestore wrappers (free now set/clear/subscribe; ideas CRUD + keen toggle +
  subscribe; squads CRUD + leave + subscribe; recurring CRUD + subscribe).
- **B3** Home `components/home/FreeNowBar.tsx`; `app/planner.tsx`.
- **B4** `app/ideas.tsx`.
- **B5** `app/squads.tsx` (list + new squad), `app/squad.tsx` (detail, members, plan with squad, weekly
  plans editor); Friends screen "Squads" row.
- **B6** create-plan pre-fills (`title`, `when`, `invite` + chip, `squadId`, `fromIdeaId`).
- **B7** Settings categories `free`, `weekly`, `ideas`; tap routing + Activity rows for new types.

## Part C — Website

- **C1** `src/lib/hangoutsCore.ts` (+ test) and `src/lib/hangouts.ts`.
- **C2** `FreeNowBar` on Events; `/app/planner`; nav link "Plan".
- **C3** `/app/ideas`.
- **C4** `/app/squads`, `/app/squads/:id`; Friends page "Squads" section.
- **C5** CreatePlan pre-fills from the query string; plans.ts writes invited people, `squadId`, `fromIdeaId`.
- **C6** Settings categories; Activity links for new types.

## Part D — Verify and ship

All suites green → deploy rules/indexes/functions → web build + deploy → spec as-built notes → memory.
