// Quorum Wrapped — your year in plans (counted by the myWrapped function).
import { httpsCallable } from 'firebase/functions';
import { functions } from './firebase';

export type Wrapped = {
  year: number;
  name: string;
  happened: number;
  places: number;
  photos: number;
  people: number;
  topPeople: { uid: string; plans: number; name: string }[];
  topSquad: { id: string; plans: number; name: string } | null;
  topCategory: string | null;
  busiestMonth: { month: number; name: string; plans: number } | null;
  longestWeekStreak: number;
  first: { title: string; ms: number } | null;
  last: { title: string; ms: number } | null;
  shareUrl: string;
};

export async function fetchWrapped(year?: number): Promise<Wrapped> {
  const { data } = await httpsCallable<{ year?: number }, Wrapped>(functions, 'myWrapped')(year ? { year } : {});
  return data;
}

/** The banner shows from 1 December to 15 January (for the year just gone, in January). */
export function wrappedSeason(now = new Date()): number | null {
  const m = now.getMonth();
  if (m === 11) return now.getFullYear();
  if (m === 0 && now.getDate() <= 15) return now.getFullYear() - 1;
  return null;
}

export const shareMessage = (w: Pick<Wrapped, 'year' | 'happened' | 'shareUrl'>) =>
  `My ${w.year} in plans: ${w.happened} ${w.happened === 1 ? 'plan' : 'plans'} that actually happened 🎉 ${w.shareUrl}`;
