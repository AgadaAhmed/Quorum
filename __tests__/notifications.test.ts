import { hasUnreadDMs, type DMThreadLite } from '../lib/notifications';

const ME = 'me';

describe('hasUnreadDMs', () => {
  it('is false with no threads', () => {
    expect(hasUnreadDMs([], {}, ME)).toBe(false);
  });

  it('flags a thread whose last message is from someone else and unread', () => {
    const threads: DMThreadLite[] = [{ id: 'dm__a__me', lastSenderId: 'a', lastMillis: 100 }];
    expect(hasUnreadDMs(threads, {}, ME)).toBe(true);
  });

  it('ignores my own last message', () => {
    const threads: DMThreadLite[] = [{ id: 'dm__a__me', lastSenderId: ME, lastMillis: 100 }];
    expect(hasUnreadDMs(threads, {}, ME)).toBe(false);
  });

  it('is read when the read cursor is newer than the last message', () => {
    const threads: DMThreadLite[] = [{ id: 'dm__a__me', lastSenderId: 'a', lastMillis: 100 }];
    expect(hasUnreadDMs(threads, { 'dm__a__me': 200 }, ME)).toBe(false);
  });

  it('is unread when a newer message arrives after the read cursor', () => {
    const threads: DMThreadLite[] = [{ id: 'dm__a__me', lastSenderId: 'a', lastMillis: 300 }];
    expect(hasUnreadDMs(threads, { 'dm__a__me': 200 }, ME)).toBe(true);
  });

  it('ignores empty threads (no messages yet)', () => {
    const threads: DMThreadLite[] = [{ id: 'dm__a__me', lastSenderId: undefined, lastMillis: 0 }];
    expect(hasUnreadDMs(threads, {}, ME)).toBe(false);
  });

  it('is true if any one of several threads is unread', () => {
    const threads: DMThreadLite[] = [
      { id: 'dm__a__me', lastSenderId: ME, lastMillis: 100 },
      { id: 'dm__b__me', lastSenderId: 'b', lastMillis: 100 },
    ];
    expect(hasUnreadDMs(threads, {}, ME)).toBe(true);
  });
});
