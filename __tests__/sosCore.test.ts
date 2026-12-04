import {
  acceptedContacts, agoLabel, canAddContact, holdSecondsLeft, isFresh, isLiveAlert, sosLinkId,
  HOLD_TO_SOS_MS, MAX_SOS_CONTACTS, SOS_ALERT_TTL_MS, type SosLink,
} from '../lib/sosCore';

const link = (contactId: string, status: SosLink['status'], ownerId = 'me'): SosLink => ({
  id: sosLinkId(ownerId, contactId), ownerId, contactId, status,
});

describe('SOS contacts', () => {
  it('ids a link owner__contact', () => {
    expect(sosLinkId('a', 'b')).toBe('a__b');
  });

  it('alerts only accepted contacts, at most three', () => {
    const links = [link('a', 'accepted'), link('b', 'pending'), link('c', 'accepted'), link('d', 'declined'),
      link('e', 'accepted'), link('f', 'accepted'), link('x', 'accepted', 'someoneElse')];
    expect(acceptedContacts(links, 'me')).toEqual(['a', 'c', 'e']);
    expect(acceptedContacts(links, 'me')).toHaveLength(MAX_SOS_CONTACTS);
  });

  it('counts pending asks toward the cap, not declined ones', () => {
    expect(canAddContact([link('a', 'accepted'), link('b', 'pending')], 'me')).toBe(true);
    expect(canAddContact([link('a', 'accepted'), link('b', 'pending'), link('c', 'pending')], 'me')).toBe(false);
    expect(canAddContact([link('a', 'accepted'), link('b', 'declined'), link('c', 'declined')], 'me')).toBe(true);
  });
});

describe('SOS alerts', () => {
  const now = 1_800_000_000_000;

  it('is live while active and under a day old', () => {
    expect(isLiveAlert({ status: 'active', startedAtMs: now - 1000 }, now)).toBe(true);
    expect(isLiveAlert({ status: 'active', startedAtMs: null }, now)).toBe(true); // just created
    expect(isLiveAlert({ status: 'resolved', startedAtMs: now }, now)).toBe(false);
    expect(isLiveAlert({ status: 'active', startedAtMs: now - SOS_ALERT_TTL_MS - 1 }, now)).toBe(false);
  });

  it('labels how fresh the location is', () => {
    expect(agoLabel(null, now)).toBe('waiting for location');
    expect(agoLabel(now - 2000, now)).toBe('just now');
    expect(agoLabel(now - 12_000, now)).toBe('12s ago');
    expect(agoLabel(now - 4 * 60_000, now)).toBe('4 min ago');
    expect(agoLabel(now - 2 * 3600_000, now)).toBe('2 h ago');
  });

  it('calls a location stale after missing about three updates', () => {
    expect(isFresh(now - 10_000, now)).toBe(true);
    expect(isFresh(now - 16_000, now)).toBe(false);
    expect(isFresh(null, now)).toBe(false);
  });

  it('counts the hold down in whole seconds', () => {
    expect(holdSecondsLeft(0)).toBe(10);
    expect(holdSecondsLeft(100)).toBe(10);
    expect(holdSecondsLeft(1000)).toBe(9);
    expect(holdSecondsLeft(9_500)).toBe(1);
    expect(holdSecondsLeft(HOLD_TO_SOS_MS)).toBe(0);
    expect(holdSecondsLeft(1500, 2000)).toBe(1);
  });
});
