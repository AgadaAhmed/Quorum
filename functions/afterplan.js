'use strict';
/**
 * Plan coordination, Phase 3 ("after the plan"): did it happen, the recap,
 * chip in, and streaks. Pure decisions (no Firebase), unit-tested in
 * test/afterplan.test.js; index.js wires them to Firestore.
 * Design: docs/superpowers/specs/2026-10-14-plan-coordination-phase3-design.md
 */
const co = require('./coordination');

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
const ASK_AFTER_MS = 2 * HOUR;
const ASK_UNTIL_MS = 24 * HOUR;
const MILESTONES = [3, 5, 10, 20, 50];

// ── Did it happen? ──────────────────────────────────────────────────────────

/** Among people still in the plan who answered: most answers win; a tie counts as happened. */
function happenedOutcome(members, participants) {
  const inPlan = new Set(participants || []);
  let yes = 0;
  let no = 0;
  for (const m of members || []) {
    if (!inPlan.has(m.uid)) continue;
    if (m.happened === true) yes++;
    else if (m.happened === false) no++;
  }
  const outcome = yes === 0 && no === 0 ? null : yes >= no ? 'yes' : 'no';
  return { outcome, yes, no };
}

/** Ask once, 2–24 hours after a confirmed plan started, unless it's already settled. */
function recapAskDue(plan, nowMs) {
  if (!plan || plan.status !== 'confirmed' || plan.happenedAskedAt || plan.happened) return false;
  const start = co.toMs(plan.startAt) ?? co.toMs(plan.dateTimestamp);
  if (start == null) return false;
  const since = nowMs - start;
  return since >= ASK_AFTER_MS && since <= ASK_UNTIL_MS;
}

/** Was `uid` there: in the plan, said yes or that it happened (and not that it didn't), and it happened. */
function attended(plan, member, uid) {
  if (!plan || plan.happened !== 'yes' || !(plan.participants || []).includes(uid)) return false;
  if (member && member.happened === false) return false;
  return (plan.votes || []).includes(uid) || !!(member && member.happened === true);
}

// ── Streaks ─────────────────────────────────────────────────────────────────

/** Monday-to-Sunday week number of an instant in a zone. */
function weekIndex(ms, tz) {
  const p = co.zonedParts(ms, tz);
  const dayNum = Date.UTC(p.y, p.m - 1, p.d) / DAY; // 1970-01-01 was a Thursday
  return Math.floor((dayNum + 3) / 7);
}

/** Consecutive weeks with a plan that happened, counting back from this week (or last, if none yet). */
function weekStreak(weeks, nowMs, tz) {
  const set = new Set(weeks || []);
  const sorted = [...set].sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  for (let i = 0; i < sorted.length; i++) {
    run = i > 0 && sorted[i] === sorted[i - 1] + 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  const current = weekIndex(nowMs, tz);
  let from = set.has(current) ? current : set.has(current - 1) ? current - 1 : null;
  let streak = 0;
  while (from != null && set.has(from)) {
    streak++;
    from--;
  }
  return { streak, best };
}

/**
 * A squad's run of plans that happened (oldest first in `plans`): unanswered
 * plans are skipped, a "didn't happen" breaks the run.
 */
function squadStreak(plans) {
  let happened = 0;
  let run = 0;
  let bestStreak = 0;
  let lastHappenedMs = null;
  for (const p of plans || []) {
    if (p.happened === 'yes') {
      happened++;
      run++;
      bestStreak = Math.max(bestStreak, run);
      lastHappenedMs = p.startMs;
    } else if (p.happened === 'no') {
      run = 0;
    }
  }
  return { happened, streak: run, bestStreak, lastHappenedMs };
}

/** The milestone a streak just reached (3, 5, 10, 20, 50), else null. */
function streakMilestone(prev, next) {
  const hit = MILESTONES.filter((m) => prev < m && next >= m);
  return hit.length ? hit[hit.length - 1] : null;
}

// ── Chip in ─────────────────────────────────────────────────────────────────

/** Who's going: yes votes still in the plan (everyone in it before anyone votes). */
function chipInGoing(plan) {
  const participants = plan.participants || [];
  const yes = (plan.votes || []).filter((u) => participants.includes(u));
  return yes.length ? yes : participants;
}

/** Each person's share: the amount, or the total split (rounded up to the cent). */
function chipInShare(chipIn, going) {
  const amount = Number(chipIn && chipIn.amount) || 0;
  if (!chipIn || chipIn.mode !== 'split') return amount;
  return going > 0 ? Math.ceil((amount * 100) / going) / 100 : amount;
}

/** Going, not the host, and neither marked paid nor confirmed by the host. */
function chipInUnpaid(plan, members) {
  const confirmed = plan.chipInConfirmed || {};
  const paid = new Set((members || []).filter((m) => m.paid === true).map((m) => m.uid));
  return chipInGoing(plan).filter((u) => u !== plan.createdBy && !paid.has(u) && !confirmed[u]);
}

const formatRand = (n) => `R${Number.isInteger(n) ? n : Number(n).toFixed(2)}`;

// ── Copy ────────────────────────────────────────────────────────────────────

const t = (plan) => plan.title || 'Your plan';
const didItHappenMessage = (plan) => ({ title: `Did ${t(plan)} happen?`, body: 'Tap to say, and add your photos.' });
const happenedMessage = (plan, name) => ({ title: `${t(plan)} happened 🎉`, body: `${name} says it happened. Add your photos?` });
const albumMessage = (plan, name, n = 1) => ({ title: t(plan), body: `${name} added ${n > 1 ? `${n} photos` : 'a photo'}` });
const streakMessage = (squadName, n) => ({ title: `🔥 ${n} in a row for ${squadName}!`, body: 'Keep it going. What’s next?' });
const chipInSetMessage = (plan, hostName, share) => ({ title: `Chip in for ${t(plan)}`, body: `${formatRand(share)} each. Pay ${hostName} directly.` });
const chipInReminderMessage = (plan, hostName, share) => ({
  title: `Reminder: chip in for ${t(plan)}`,
  body: `${formatRand(share)} to ${hostName}. Tap for how to pay.`,
});

module.exports = {
  ASK_AFTER_MS, MILESTONES,
  happenedOutcome, recapAskDue, attended,
  weekIndex, weekStreak, squadStreak, streakMilestone,
  chipInGoing, chipInShare, chipInUnpaid, formatRand,
  didItHappenMessage, happenedMessage, albumMessage, streakMessage, chipInSetMessage, chipInReminderMessage,
};
