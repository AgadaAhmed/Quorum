// Birthdays: your day + month (private), and the surprise plans friends make.
// Pure helpers; the Firestore side is lib/birthdays.ts.
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export type Birthday = { month: number; day: number; tellFriends: boolean };

/** Days a month can have (February: 29, so leap-day birthdays fit). */
export const daysInMonth = (m: number) => [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][(m - 1 + 12) % 12];
export const birthdayLabel = (b: Pick<Birthday, 'month' | 'day'>) => `${b.day} ${MONTHS[b.month - 1]}`;

export function birthdayFromDoc(d: any): Birthday | null {
  const month = Number(d?.month);
  const day = Number(d?.day);
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(day) || day < 1 || day > daysInMonth(month)) return null;
  return { month, day, tellFriends: d?.tellFriends !== false };
}

/** Who to invite to someone's surprise: my friends who are also theirs, never them. */
export function mutualFriends(mine: string[], theirs: string[], forUid: string): string[] {
  const t = new Set(theirs);
  return [...new Set(mine)].filter((u) => u !== forUid && t.has(u));
}

export const surpriseTitle = (name: string) => `${(name || 'Their').trim().split(/\s+/)[0]}’s birthday 🎂`;
