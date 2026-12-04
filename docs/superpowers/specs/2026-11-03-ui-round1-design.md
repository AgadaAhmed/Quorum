# UI Round 1 (1.1.6) — design

Date: 2026-11-03 · Branch: `feat/ui-round1` (off `feat/app-ui-slim`)

Six UI features on the core loop, all JS-only (no native changes). Round 2 (per-plan recap) and Round 3 (Android home-screen widget) get their own specs.

**Motion bar for everything here:** built with the `animate-expo` approach — Reanimated on the UI thread, springs over timed fades, interruptible gestures, haptics on commit, and a calm fallback when Reduce Motion is on (`useReducedMotion`).

## 1. "Can't make it" — data model

- Plans gain `declines: string[]` beside `votes`. "Waiting" = participants in neither list; never stored.
- In and out are mutually exclusive. One atomic write per switch: `In` = `votes ∪ uid`, `declines − uid`; `Out` = the reverse. Tapping your current choice again clears it.
- `firestore.rules`:
  - `declinesSelfToggle()` mirrors `votesSelfToggle()` (only your own uid, ±1 entry, everything else kept). An absent `declines` counts as `[]`.
  - The participant-update branch accepts `changedKeys().hasOnly(['votes','declines'])` when each changed list is a self-toggle, under the same gating as votes (`canAccess()`, `!timeUnlocked()`).
  - The two leave branches (current lines ~282 and ~293) also allow `declines`, and require your uid not to be in the incoming `declines`.
  - Find-a-time plans before time-lock: neither list writable by clients (unchanged server ownership).
- Declining is quiet: no push to the host.
- Quorum confirmation is unchanged (client sets `status: 'confirmed'` after the tipping `In`).
- Web parity: `quorum-web/src/lib/plans.ts` vote toggle also removes from `declines`; leave also removes from `declines`.

Code: `lib/rsvpCore.ts` (pure: `rsvpOf(plan, uid)`, `rsvpCounts(plan)`, `rsvpUpdate(plan, uid, choice)` returning the Firestore update object) and `lib/rsvp.ts` (the write + tip-to-confirmed check, lifted from `handleVote` in `app/plan-detail.tsx`).

## 2. Sticky vote bar (plan detail)

`components/plan-detail/StickyVoteBar.tsx`, pinned above the bottom safe area; site style (1px top rule, no shadow).

- Left: "4 in · 2 out · 1 waiting" (counts via `RollingNumber`) over a thin progress bar (spring fill).
- Right: **I'm in** / **Can't make it**; the active choice is filled; press = squash to 0.96, release spring back.
- Confirmed: bar morphs (layout transition) to "Confirmed · N going" + **Add to calendar** (reuses `planCalendar`/CalendarPrompt logic).
- Hidden for non-participants (existing join/waitlist flow stays) and for find-a-time plans before lock.
- The old in-card "I'm In" button is removed; the Quorum card keeps the rolling count and bar. Scroll content gets bottom padding equal to the bar height.

## 3. "Waiting on you" deck (Home)

`components/home/WaitingDeck.tsx`, at the top of the Home list.

- Source: plans where you're in `participants`, in neither list, not past (`isPastPlan`), not archived, not a pre-lock find-a-time plan. Max 3 cards stacked.
- Card: cover, title, date label, "N more to confirm", `AvatarStack` of who's in.
- Gesture (Gesture Handler `Pan` + Reanimated): rotate up to ±12° with drag; IN/OUT stamp fades in past threshold with one selection haptic on crossing; release past threshold or with fling velocity commits (success haptic) and flies off; otherwise spring back. Next card scales 0.95 → 1. Tap = open plan.
- Write failure: card springs back to the top + error toast.
- Empty: the deck collapses (layout transition), no placeholder.

## 4. Quorum-reached takeover

`components/QuorumTakeover.tsx`, full-screen modal in the current theme.

- Trigger: immediately for the tipping voter; for every other participant, the first time they open the plan after `status === 'confirmed'`, unless they declined. Seen-flag in AsyncStorage `quorumSeen:<planId>`.
- Content: plan cover full-bleed + scrim; "QUORUM REACHED"; title, date, place; face row of who's going; **Add to calendar**, **Open chat**; close via ✕ or swipe down.
- Sequence: cover 1.08 → 1 with scrim fade → headline stamps 1.4 → 1 (bouncy spring) + heavy haptic → faces stagger in 40 ms apart with light ticks → existing `ConfettiParticles` (accent) → buttons rise. Swipe-down is finger-tracked; release dismisses or springs back.
- Reduce Motion: plain fade, no confetti, success haptic kept.

## 5. Faces on cards

- `components/AvatarStack.tsx`: up to 4 overlapping faces with a 1px ring in the card's surface colour, then "+N". New faces pop 0.6 → 1 (spring), others shift via layout transition. Initials until the photo loads.
- `lib/peopleCache.ts`: module-level `Map<uid, {name, photoURL}>`; `usePeople(uids)` hook fetches missing uids in `in`-query batches of 10, deduped across concurrent callers.
- Home cards: who's in. Discover cards: who's going, mutual friend first when there is one.

## 6. Long-press quick actions

- Home `ContextSheet` adds **I'm in / Can't make it** (via `lib/rsvp.ts`) and **Share invite** (existing invite link + share text).
- Discover gets the same sheet with **Join**, **View**, **Share** (no delete/archive/leave).
- Sheet moves from RN `Animated` to Reanimated: spring up, backdrop dims, drag-to-dismiss. Pressed card scales to 0.97 while held; medium haptic when the sheet opens.

## 7. Empty states

- Home: "No plans yet" → **Plan something with \<last squad\>** (create-plan prefilled with that squad; falls back to **Create a plan**).
- Discover: "Nothing near you yet" → **Widen radius**, **Start a public plan**.
- Squads: "No squads yet" → **Make one from your friends**.
- History: unchanged.
- Motion: icon floats on a slow 3 s loop (off with Reduce Motion); title, body and button stagger in.

## Testing and rollout

- Jest: `rsvpCore` (counts, mutual exclusivity, toggle-off, update objects).
- Rules tests (emulator): in↔out swap allowed; touching another uid refused; leave clears decline; find-a-time pre-lock refuses both.
- Web check via `expo start --web` + device test of the 1.1.6 build.
- Order: rules + quorum-web deploy → app 1.1.6 build → Play closed track.

## Out of scope

Per-plan recap (Round 2), Android widget (Round 3), host notifications for declines, server-side quorum.
