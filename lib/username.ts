// One username rule for every place a username is set (web, app, Firestore rules).
// Starts with a letter so names can't be just a string of numbers ("12345").
// Keep in sync with firestore.rules (validUsername) and functions/index.js (checkUsername).
export const USERNAME_RE = /^[a-zA-Z][a-zA-Z0-9_]{2,19}$/;

export const USERNAME_RULE = 'Username: 3 to 20 letters, numbers or underscores, starting with a letter.';

export function isValidUsername(name: string): boolean {
  return USERNAME_RE.test(name.trim());
}
