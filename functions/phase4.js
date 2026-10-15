'use strict';
// Phase 4 decisions, pure and node:test-covered: people you may know, pick a
// place together, weather, lifts, memories, birthdays, Wrapped. Firestore,
// pushes and HTTP stay in index.js.

const DAY = 24 * 3600 * 1000;

// ── People you may know ─────────────────────────────────────────────────────

/**
 * Rank friend suggestions for `me`.
 *  plans: participants arrays of plans I was in (recent ones).
 *  friendsOfFriends: { [friendUid]: string[] } — my friends' friend lists.
 *  profiles: { [uid]: { blockedUsers, friendRequests } } for candidates; leave
 *            it out for a first pass that only picks who to look up.
 * People I share plans with score 3 a plan, mutual friends 1 each; at least one
 * shared plan or two mutual friends to show up at all.
 */
function rankSuggestions({ me, myFriends = [], myBlocked = [], myRequests = [], dismissed = [], plans = [], friendsOfFriends = {}, profiles = null }, max = 10) {
  const friends = new Set(myFriends);
  const skip = new Set([me, ...myFriends, ...myBlocked, ...dismissed, ...myRequests.map((r) => r && r.fromId).filter(Boolean)]);
  const shared = new Map();
  for (const people of plans) {
    for (const u of new Set(people || [])) if (!skip.has(u)) shared.set(u, (shared.get(u) || 0) + 1);
  }
  const mutual = new Map();
  for (const [f, theirs] of Object.entries(friendsOfFriends)) {
    if (!friends.has(f)) continue;
    for (const u of new Set(theirs || [])) if (!skip.has(u)) mutual.set(u, (mutual.get(u) || 0) + 1);
  }
  const out = [];
  for (const uid of new Set([...shared.keys(), ...mutual.keys()])) {
    const s = shared.get(uid) || 0;
    const m = mutual.get(uid) || 0;
    if (s < 1 && m < 2) continue;
    if (profiles) {
      const p = profiles[uid];
      if (!p) continue; // gone, or unreadable
      if ((p.blockedUsers || []).includes(me)) continue;
      if ((p.friendRequests || []).some((r) => r && r.fromId === me)) continue; // already asked
    }
    const reason = s
      ? `${s} ${s === 1 ? 'plan' : 'plans'} together${m ? ` · ${m} mutual` : ''}`
      : `${m} mutual friends`;
    out.push({ uid, sharedPlans: s, mutual: m, score: s * 3 + m, reason });
  }
  out.sort((a, b) => b.score - a.score || b.sharedPlans - a.sharedPlans || a.uid.localeCompare(b.uid));
  return out.slice(0, max);
}

module.exports = { DAY, rankSuggestions };
