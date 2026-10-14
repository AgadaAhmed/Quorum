# Plan Coordination — Phase 3 Design ("after the plan")

Date: 2026-10-14
Status: Decided by Claude under the user's standing instruction (no check-ins); features approved
2026-10-13 ("chip in / split costs", "plan album + did-it-happen recap", "streaks + group stats").
Branch: `feat/coordination-phase3` (Quorum, off `feat/coordination-phase2`); quorum-web via a branch.

## Goal

Close the loop after a plan: did it actually happen, the photos, settling up, and the streaks that
make a group want to go again. App + website, server-led, all free.

## 1. "Did it happen?" + recap

- **Ask:** hourly job; confirmed plans that started 2–24 hours ago and haven't been asked → push the
  people who said yes: "Did Sunday 5-a-side happen?" ("Tap to say, and add your photos.").
  Category `recap`; notification row `recap-<planId>`; `happenedAskedAt` claims it.
- **Answer:** on the plan page (participants, from 1 hour after the start): **It happened** / **It didn't
  happen** → own member record `happened: true|false` (changeable).
- **Outcome (server):** among participants who answered: `happened = 'yes'` if yes ≥ no (and ≥1 yes),
  `'no'` if more said no, else null; stored with `happenedYes`, `happenedNo`; `happenedAt` set the first
  time it becomes yes → the others hear "Kea says Sunday 5-a-side happened. Add your photos?".
- **Recap card:** when it happened: date, how many came, photos, **Add photos**, and the squad streak
  line ("That's 6 in a row for 5-a-side 🔥").

## 2. Album (moments)

The existing Moments gallery is the album: multi-photo upload, a full-screen viewer, and a push +
notification row to the others when photos are added ("Kea added 3 photos to Braai", collapsing per
plan, category `recap`). The plan page's empty "Last time…" strip shows photos from the squad's last
plan that happened (hidden when there are none).

## 3. Chip in (settle up — Quorum never touches money)

- The host sets it on the plan: amount, **each** or **split** (total ÷ people going), and how to pay
  (free text ≤200: "SnapScan link / PayShap 082… / bank details").
  `plans/{id}.chipIn = { amount, mode, payTo, note? }`; host-confirmed payments in
  `chipInConfirmed: { [uid]: true }`.
- People going = yes votes still in the plan (or everyone in it before any votes).
- Everyone going sees their share, the pay details (copy button), who's paid, and **I've paid**
  (own member record `paid: true`). The host can mark someone paid and **Remind who hasn't paid**
  (once a day; server-checked).
- Setting it up notifies the people going ("Chip in for Braai: R150 each"). Category `chipIn`.
- Copy everywhere: "Quorum doesn't handle money — pay the host directly."

## 4. Streaks + stats

- **Attended** = in the plan, said yes or said it happened, and the plan happened.
- **You** (`userStats/{uid}`, server-written, readable by signed-in users): plans that happened, this
  year, **week streak** (consecutive weeks with one, counting this week or last), best streak. Shown
  on Profile (yours and others').
- **Squads** (`squads/{id}.stats`): plans that happened, current streak (consecutive squad plans that
  happened; unanswered ones don't break it, a "didn't happen" does), best streak. Milestones (3, 5,
  10, 20, 50 in a row) push the squad "🔥 5 in a row for 5-a-side!".
- Recomputed by the server whenever a plan's outcome changes.

## Data + rules
- Member records: + `happened` (bool), `paid` (bool) — own record only.
- Plan server-only keys: + `happened`, `happenedYes`, `happenedNo`, `happenedAt`, `happenedAskedAt`.
- `chipIn` / `chipInConfirmed`: creator only, shape-checked (amount 0–100 000, mode each|split,
  payTo/note ≤200).
- `userStats/{uid}`: read signed-in, write none. `chipInReminders/*`: server only.
- Push categories (Settings): `recap`, `chipIn`.

## Server
`askDidItHappen` (hourly), `onPlanMemberWritten` (+ outcome tally on `happened` changes),
`onMomentCreated`, `onPlanUpdate` (+ chip-in set notice), `remindChipIn` (callable, host, 1/day);
stats recompute (squad + every participant) after outcome changes. Pure logic in
`functions/afterplan.js` (node:test).

## Testing
Unit: outcome, ask window, attended, ISO week keys, week streak (this/last week), squad streak
(unanswered skipped, "no" breaks), milestones, chip-in share/going/unpaid, rand formatting, copy.
Rules: member `happened`/`paid`, server-only outcome fields, chipIn shape + creator-only, userStats.
Emulator: answers → outcome + stats + squad streak; photo → others' rows; chip-in set → rows;
remindChipIn limits.

## Out of scope
Real payments or payment-provider integrations; per-photo comments/likes; public leaderboards.
