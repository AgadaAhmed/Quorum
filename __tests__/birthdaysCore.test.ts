import { birthdayFromDoc, birthdayLabel, daysInMonth, mutualFriends, surpriseTitle } from '../lib/birthdaysCore';

describe('birthdays', () => {
  it('parses and labels', () => {
    expect(birthdayFromDoc({ month: 10, day: 28 })).toEqual({ month: 10, day: 28, tellFriends: true });
    expect(birthdayFromDoc({ month: 2, day: 29, tellFriends: false })).toEqual({ month: 2, day: 29, tellFriends: false });
    expect(birthdayFromDoc({ month: 2, day: 30 })).toBeNull();
    expect(birthdayFromDoc(undefined)).toBeNull();
    expect(birthdayLabel({ month: 10, day: 28 })).toBe('28 October');
    expect(daysInMonth(4)).toBe(30);
    expect(daysInMonth(2)).toBe(29);
  });
  it('surprise invites: mutual friends, never the birthday person', () => {
    expect(mutualFriends(['a', 'b', 'k', 'c'], ['b', 'c', 'd', 'me'], 'k')).toEqual(['b', 'c']);
    expect(surpriseTitle('Kea Molefe')).toBe('Kea’s birthday 🎂');
  });
});
