# Plan Coordination Phase 3 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> Execution note: executed inline by the session that wrote it (user: no check-ins).

**Goal:** "Did it happen?" + recap, the album, chip in, and streaks/stats — app + website, server-led.

**Architecture:** As Phases 1–2. Pure decisions in `functions/afterplan.js` (node:test); triggers, the
hourly ask, the chip-in reminder callable and stats recomputes in `functions/index.js`; rules + tests;
clients render server fields and write only their own member record (plus the host's chip-in fields).
Spec: `docs/superpowers/specs/2026-10-14-plan-coordination-phase3-design.md`.

## Contracts
- Member record + `happened: boolean`, `paid: boolean`.
- Plan server fields: `happened: 'yes'|'no'|null`, `happenedYes`, `happenedNo`, `happenedAt`, `happenedAskedAt`.
- Plan host fields: `chipIn: { amount: number, mode: 'each'|'split', payTo: string, note?: string } | null`,
  `chipInConfirmed: { [uid]: true }`.
- `userStats/{uid}`: `{ happened, thisYear, weekStreak, bestWeekStreak, updatedAt }`.
- `squads/{id}.stats`: `{ happened, streak, bestStreak, lastHappenedAt }`.
- Push types: `did_it_happen`, `happened`, `album`, `chip_in`, `streak`; categories `recap`, `chipIn`.
- Callable: `remindChipIn({ planId })`.

## Part A — Server
- **A1** `functions/afterplan.js` + `test/afterplan.test.js`: `happenedOutcome(members, participants)`,
  `recapAskDue(plan, now)`, `attended(plan, member, uid)`, `isoWeekKey(ms, tz)`, `weekStreak(keys, now, tz)`,
  `squadStreak(plans)`, `streakMilestone(prev, next)`, `chipInGoing(plan)`, `chipInShare(chipIn, n)`,
  `chipInUnpaid(plan, members)`, `formatRand(n)`, message builders.
- **A2** Functions: `askDidItHappen` (hourly), outcome tally in `onPlanMemberWritten`, stats recompute,
  `onMomentCreated`, chip-in notice in `onPlanUpdate`, `remindChipIn`; web links for new types.
- **A3** Rules + tests (member keys, server-only outcome fields, chipIn shape/creator-only, userStats).
- **A4** Emulator end-to-end.

## Part B — App
- **B1** `lib/afterplanCore.ts` (+ tests) / `lib/afterplan.ts`.
- **B2** Plan screen: `DidItHappenCard` (ask → recap with streak + photos), `ChipInCard` (host setup,
  shares, I've paid, mark paid, remind), `LastTime` strip.
- **B3** `MomentsGallery`: multi-select upload + full-screen viewer.
- **B4** Profile + user profile stats; squad stats line.
- **B5** Settings categories, tap routing, Activity rows.

## Part C — Website
- **C1** `src/lib/afterplanCore.ts` (+ test) / `afterplan.ts`.
- **C2** Event page: did it happen / recap, chip in; moments multi-upload.
- **C3** Profile stats, squad stats; Settings categories; Activity links.

## Part D — Verify, deploy, as-built notes, memory.
