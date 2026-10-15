// Quiet hours and muted chats (owner-only users/{uid}/private/info). The server
// (functions/phase5.js) decides who gets a push; these helpers drive the screens.

export type QuietHours = { on: boolean; from: string; to: string; tz?: string };
export const DEFAULT_QUIET: QuietHours = { on: false, from: '22:00', to: '07:00' };

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const HOUR = 3600_000;
const pad = (n: number) => String(n).padStart(2, '0');

/** What's saved, cleaned up (bad times fall back to 22:00–07:00). */
export function quietFrom(raw: any): QuietHours {
  const time = (s: unknown, fallback: string) => (typeof s === 'string' && HHMM.test(s) ? s : fallback);
  return {
    on: raw?.on === true,
    from: time(raw?.from, DEFAULT_QUIET.from),
    to: time(raw?.to, DEFAULT_QUIET.to),
    ...(typeof raw?.tz === 'string' ? { tz: raw.tz } : {}),
  };
}

export const toHhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** 'HH:MM' as a Date today (for the time picker). */
export function fromHhmm(s: string, base = new Date()): Date {
  const [h, m] = (HHMM.test(s) ? s : '00:00').split(':').map(Number);
  const d = new Date(base);
  d.setHours(h, m, 0, 0);
  return d;
}

export type MuteOption = '8h' | 'week' | 'always';
export const MUTE_OPTIONS: { key: MuteOption; label: string }[] = [
  { key: '8h', label: 'For 8 hours' },
  { key: 'week', label: 'For a week' },
  { key: 'always', label: 'Until I turn it back on' },
];

/** When a mute ends (0 = never). */
export const muteUntil = (option: MuteOption, now = Date.now()) =>
  option === 'always' ? 0 : now + (option === '8h' ? 8 : 7 * 24) * HOUR;

export function isChatMuted(muted: Record<string, number> | undefined, roomId: string, now = Date.now()) {
  const until = muted?.[roomId];
  return until === 0 || (typeof until === 'number' && until > now);
}

/** "Muted" / "Muted until 18:00" / "Muted until Fri 18:00", or null when not muted. */
export function muteLabel(muted: Record<string, number> | undefined, roomId: string, now = Date.now()): string | null {
  const until = muted?.[roomId];
  if (until === 0) return 'Muted';
  if (typeof until !== 'number' || until <= now) return null;
  const d = new Date(until);
  if (d.toDateString() === new Date(now).toDateString()) return `Muted until ${toHhmm(d)}`;
  return `Muted until ${d.toLocaleDateString('en-GB', { weekday: 'short' })} ${toHhmm(d)}`;
}
