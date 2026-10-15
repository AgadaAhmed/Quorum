// A plan's forecast at its start (MET Norway via the planWeather function).
import { httpsCallable } from 'firebase/functions';
import { functions } from './firebase';
import { planStartMs } from './mapCore';

export type Forecast = { atMs: number; symbol: string; tempC: number | null; rainMm: number; wet: boolean; emoji: string; line: string };

const DAY = 24 * 3600_000;
/** Worth asking: the plan has coordinates and starts between 3 h ago and 9 days ahead. */
export function weatherWorthAsking(plan: any, now = Date.now()): boolean {
  const lat = plan?.place?.lat ?? plan?.lat;
  const lng = plan?.place?.lng ?? plan?.lng;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  const start = planStartMs(plan?.startAt) ?? planStartMs(plan?.dateTimestamp);
  return start != null && start >= now - 3 * 3600_000 && start <= now + 9 * DAY;
}

export async function fetchPlanWeather(planId: string): Promise<Forecast | null> {
  const { data } = await httpsCallable<{ planId: string }, { forecast: Forecast | null }>(functions, 'planWeather')({ planId });
  return data?.forecast ?? null;
}
