import { authRedirect } from '../lib/authRedirect';

describe('authRedirect', () => {
  it('sends signed-out users to login, except inside the auth group', () => {
    expect(authRedirect({ signedIn: false, profileComplete: undefined, segments: ['balances'] })).toBe('/(auth)/login');
    expect(authRedirect({ signedIn: false, profileComplete: undefined, segments: ['(auth)', 'login'] })).toBeNull();
  });

  it('waits while the profile doc is still loading', () => {
    expect(authRedirect({ signedIn: true, profileComplete: undefined, segments: ['(auth)', 'login'] })).toBeNull();
  });

  it('sends incomplete profiles to complete-profile', () => {
    expect(authRedirect({ signedIn: true, profileComplete: false, segments: ['(tabs)'] })).toBe('/(auth)/complete-profile');
    expect(authRedirect({ signedIn: true, profileComplete: false, segments: ['(auth)', 'complete-profile'] })).toBeNull();
  });

  it('moves complete profiles out of the auth group', () => {
    expect(authRedirect({ signedIn: true, profileComplete: true, segments: ['(auth)', 'login'] })).toBe('/(tabs)');
  });

  it('leaves every signed-in screen alone, including ones added later', () => {
    for (const screen of ['balances', 'balance', 'planner', 'ideas', 'squad', 'squads', 'wrapped', 'plan-detail', 'join', '(tabs)']) {
      expect(authRedirect({ signedIn: true, profileComplete: true, segments: [screen] })).toBeNull();
    }
  });

  it('sends the bare root and unknown links to the tabs', () => {
    expect(authRedirect({ signedIn: true, profileComplete: true, segments: [] })).toBe('/(tabs)');
    expect(authRedirect({ signedIn: true, profileComplete: true, segments: ['+not-found'] })).toBe('/(tabs)');
  });
});
