import { feedFromDocs, feedIcon, feedTarget, unreadCount } from '../lib/notificationFeedCore';

const row = (id: string, data: Record<string, unknown>) => ({ id, data });

describe('notification list', () => {
  it('parses Firestore docs, newest first, tolerating missing fields', () => {
    const items = feedFromDocs([
      row('chat-p1', { type: 'chat', title: 'Braai', body: 'Ann: hi', planId: 'p1', read: false, count: 3, updatedAt: { toMillis: () => 200 } }),
      row('dm-dm__a__b', { type: 'dm', title: 'Ann', body: 'Hey', roomId: 'dm__a__b', read: true, count: 0, updatedAt: { toMillis: () => 300 } }),
      row('weird', {}),
    ]);
    expect(items.map((i) => i.id)).toEqual(['dm-dm__a__b', 'chat-p1', 'weird']);
    expect(items[1]).toEqual({
      id: 'chat-p1', type: 'chat', title: 'Braai', body: 'Ann: hi', planId: 'p1', roomId: null, ideaId: null, squadId: null, birthdayUid: null, read: false, count: 3, updatedAtMs: 200,
    });
    expect(items[2]).toMatchObject({ type: 'other', title: '', body: '', read: true, count: 0, updatedAtMs: 0 });
  });

  it('counts unread entries', () => {
    const items = feedFromDocs([
      row('a', { read: false, count: 2 }),
      row('b', { read: true, count: 0 }),
      row('c', { read: false, count: 1 }),
    ]);
    expect(unreadCount(items)).toBe(2);
  });

  it('knows where each entry opens', () => {
    const [dm, chat, remind, vote, orphan] = feedFromDocs([
      row('1', { type: 'dm', roomId: 'dm__a__b', title: 'Ann' }),
      row('2', { type: 'chat', planId: 'p1', title: 'Braai' }),
      row('3', { type: 'plan_reminder_2h', planId: 'p2' }),
      row('4', { type: 'vote', planId: 'p3' }),
      row('5', { type: 'vote' }),
    ]);
    expect(feedTarget(dm)).toEqual({ pathname: '/chat', params: { roomId: 'dm__a__b', kind: 'dm', title: 'Ann' } });
    expect(feedTarget(chat)).toEqual({ pathname: '/chat', params: { planId: 'p1', planTitle: 'Braai' } });
    expect(feedTarget(remind)).toEqual({ pathname: '/plan-detail', params: { id: 'p2', onMyWay: '1' } });
    expect(feedTarget(vote)).toEqual({ pathname: '/plan-detail', params: { id: 'p3' } });
    expect(feedTarget(orphan)).toBeNull();
  });

  it('opens the planner and the ideas board for Phase 2 rows', () => {
    const [free, weekly, idea] = feedFromDocs([
      row('1', { type: 'free_match', updatedAt: { toMillis: () => 3 } }),
      row('2', { type: 'weekly', updatedAt: { toMillis: () => 2 } }),
      row('3', { type: 'idea_ready', ideaId: 'i9', updatedAt: { toMillis: () => 1 } }),
    ]);
    expect(feedTarget(free)).toEqual({ pathname: '/planner', params: {} });
    expect(feedTarget(weekly)).toEqual({ pathname: '/planner', params: {} });
    expect(feedTarget(idea)).toEqual({ pathname: '/ideas', params: { focus: 'i9' } });
    expect(feedIcon('idea_ready')).toBe('bulb-outline');
  });

  it('opens the squad for a streak and the album for new photos', () => {
    const [streak, album, recap, chipIn] = feedFromDocs([
      row('1', { type: 'streak', squadId: 's1', updatedAt: { toMillis: () => 4 } }),
      row('2', { type: 'album', planId: 'p1', updatedAt: { toMillis: () => 3 } }),
      row('3', { type: 'did_it_happen', planId: 'p2', updatedAt: { toMillis: () => 2 } }),
      row('4', { type: 'chip_in', planId: 'p3', updatedAt: { toMillis: () => 1 } }),
    ]);
    expect(feedTarget(streak)).toEqual({ pathname: '/squad', params: { id: 's1' } });
    expect(feedTarget(album)).toEqual({ pathname: '/plan-detail', params: { id: 'p1', tab: 'Moments' } });
    expect(feedTarget(recap)).toEqual({ pathname: '/plan-detail', params: { id: 'p2' } });
    expect(feedTarget(chipIn)).toEqual({ pathname: '/plan-detail', params: { id: 'p3' } });
    expect(feedIcon('streak')).toBe('flame-outline');
    expect(feedIcon('chip_in')).toBe('cash-outline');
    const [bday] = feedFromDocs([row('b', { type: 'birthday', birthdayUid: 'kea' })]);
    expect(feedTarget(bday)).toEqual({ pathname: '/create-plan', params: { surpriseFor: 'kea' } });
    const [memory] = feedFromDocs([row('m', { type: 'memory', planId: 'p9' })]);
    expect(feedTarget(memory)).toEqual({ pathname: '/plan-detail', params: { id: 'p9', tab: 'Moments' } });
  });

  it('has an icon for every kind', () => {
    expect(feedIcon('dm')).toBe('chatbubble-ellipses-outline');
    expect(feedIcon('vote')).toBe('thumbs-up-outline');
    expect(feedIcon('something-new')).toBe('notifications-outline');
  });
});
