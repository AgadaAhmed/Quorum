'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const p4 = require('../phase4');

test('people you may know: shared plans first, then mutual friends', () => {
  const profiles = { kea: {}, tom: {}, ann: {}, zed: {}, bob: {}, cat: {} };
  const out = p4.rankSuggestions({
    me: 'me',
    myFriends: ['f1', 'f2', 'f3'],
    plans: [['me', 'kea', 'f1'], ['me', 'kea', 'tom'], ['me', 'ann']],
    friendsOfFriends: { f1: ['tom', 'zed', 'me'], f2: ['zed', 'bob'], f3: ['zed'], notMyFriend: ['cat', 'cat'] },
    profiles,
  });
  assert.deepEqual(out.map((s) => s.uid), ['kea', 'tom', 'ann', 'zed']);
  assert.equal(out[0].reason, '2 plans together');
  assert.equal(out[1].reason, '1 plan together · 1 mutual');
  assert.equal(out[3].reason, '3 mutual friends');
  // bob: only 1 mutual friend; cat: listed by someone who isn't my friend.
  assert.ok(!out.some((s) => s.uid === 'bob' || s.uid === 'cat'));
});

test('never suggests friends, blocked, dismissed, pending or missing people', () => {
  const plans = [['me', 'friend', 'blocked', 'gone', 'asked', 'askedMe', 'blocksMe', 'nope', 'ok']];
  const out = p4.rankSuggestions({
    me: 'me', myFriends: ['friend'], myBlocked: ['blocked'], dismissed: ['nope'], myRequests: [{ fromId: 'askedMe' }],
    plans,
    profiles: {
      friend: {}, blocked: {}, asked: { friendRequests: [{ fromId: 'me' }] }, askedMe: {}, blocksMe: { blockedUsers: ['me'] },
      nope: {}, ok: {},
    },
  });
  assert.deepEqual(out.map((s) => s.uid), ['ok']);
});

test('a first pass without profiles just picks who to look up', () => {
  const out = p4.rankSuggestions({ me: 'me', plans: [['me', 'a', 'b']] });
  assert.deepEqual(out.map((s) => s.uid), ['a', 'b']);
});

test('caps the list', () => {
  const people = Array.from({ length: 30 }, (_, i) => `u${i}`);
  const profiles = Object.fromEntries(people.map((u) => [u, {}]));
  assert.equal(p4.rankSuggestions({ me: 'me', plans: [['me', ...people]], profiles }).length, 10);
});
