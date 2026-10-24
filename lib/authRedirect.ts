/**
 * Where the root layout should send the user, or null to stay put.
 *
 * Signed-in screens are NOT listed here: an allow-list silently broke every
 * screen added after it (balances, planner, ideas, squads, wrapped all bounced
 * back to the tabs). A signed-in user with a complete profile is only moved
 * out of the auth group, off the bare root, or off an unknown link.
 */
export function authRedirect({
  signedIn,
  profileComplete,
  segments,
}: {
  signedIn: boolean;
  /** undefined while the profile doc is still loading. */
  profileComplete: boolean | undefined;
  segments: readonly string[];
}): string | null {
  const inAuth = segments[0] === '(auth)';
  if (!signedIn) return inAuth ? null : '/(auth)/login';
  if (profileComplete === undefined) return null;
  if (!profileComplete) {
    return inAuth && segments[1] === 'complete-profile' ? null : '/(auth)/complete-profile';
  }
  if (inAuth || segments.length === 0 || segments[0] === '+not-found') return '/(tabs)';
  return null;
}
