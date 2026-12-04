// Between plans (Phase 2): free now, the ideas board, squads and their weekly
// plans, create-plan pre-fills. Pure helpers (no Firebase), unit-tested. The
// server does the matching, prompts and weekly-plan creation
// (functions/hangouts.js).
import { planStartMs } from './mapCore';

export type FreeWindow = 'tonight' | 'weekend';
export type FreeStatus = { uid: string; window: FreeWindow; note: string; fromMs: number; untilMs: number };
export type IdeaStatus = 'open' | 'planned' | 'archived';
export type Idea = {
  id: string;
  text: string;
  createdBy: string;
  createdByName: string;
  audience: string[];
  keen: string[];
  threshold: number;
  status: IdeaStatus;
  planId: string | null;
  createdAtMs: number;
};
export type Squad = {
  id: string;
  name: string;
  emoji: string;
  members: string[];
  createdBy: string;
  createdAtMs: number;
  /** Server-kept: plans that happened and the run of them in a row. */
  stats?: { happened: number; streak: number; bestStreak: number };
};
export type RecurringPlan = {
  id: string;
  squadId: string;
  title: string;
  location: string;
  requiredVotes: number;
  weekday: number;
  time: string;
  timeZone: string;
  leadDays: number;
  active: boolean;
  createdBy: string;
  lastPlanId: string | null;
};

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const SQUAD_EMOJIS = ['⚽', '🍕', '🎮', '🎉', '🏃', '📚', '🎵', '🍻'];
export const MAX_NOTE = 60;
export const MAX_IDEA = 100;
export const DEFAULT_THRESHOLD = 3;

const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : []);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

// ── Free now ────────────────────────────────────────────────────────────────

/** Tonight: now → 23:59:59. This weekend: Friday 17:00 (or now, if later) → Sunday 23:59:59. */
export function freeWindow(kind: FreeWindow, now = new Date()): { from: Date; until: Date } {
  if (kind === 'tonight') {
    const until = new Date(now);
    until.setHours(23, 59, 59, 0);
    return { from: now, until };
  }
  const dow = now.getDay(); // 0 = Sunday
  const sunday = new Date(now);
  sunday.setDate(now.getDate() + (dow === 0 ? 0 : 7 - dow));
  sunday.setHours(23, 59, 59, 0);
  const friday = new Date(sunday);
  friday.setDate(sunday.getDate() - 2);
  friday.setHours(17, 0, 0, 0);
  return { from: friday > now ? friday : now, until: sunday };
}

export function freeFromDoc(uid: string, data: any): FreeStatus | null {
  if (data?.window !== 'tonight' && data?.window !== 'weekend') return null;
  const untilMs = planStartMs(data.until);
  if (untilMs == null) return null;
  return { uid, window: data.window, note: str(data.note).slice(0, MAX_NOTE), fromMs: planStartMs(data.from) ?? 0, untilMs };
}

/** Statuses still on, tonight before the weekend. */
export function liveFree(rows: FreeStatus[], now = Date.now()): FreeStatus[] {
  return rows
    .filter((r) => r.untilMs > now)
    .sort((a, b) => (a.window === b.window ? a.untilMs - b.untilMs : a.window === 'tonight' ? -1 : 1));
}

export function freeLabel(f: Pick<FreeStatus, 'window' | 'note'>): string {
  const base = f.window === 'weekend' ? 'free this weekend' : 'free tonight';
  return f.note ? `${base} · ${f.note}` : base;
}

/** A sensible start for a plan made from a free status: tonight 19:00, or Saturday (else Sunday) 14:00. */
export function suggestedStart(kind: FreeWindow, now = new Date()): Date {
  if (kind === 'tonight') {
    const seven = new Date(now);
    seven.setHours(19, 0, 0, 0);
    if (seven > now) return seven;
    const next = new Date(now);
    next.setHours(now.getHours() + 1, 0, 0, 0);
    return next;
  }
  const dow = now.getDay();
  const saturday = new Date(now);
  saturday.setDate(now.getDate() + ((6 - dow + 7) % 7));
  saturday.setHours(14, 0, 0, 0);
  if (saturday > now) return saturday;
  const sunday = new Date(saturday);
  sunday.setDate(saturday.getDate() + 1);
  return sunday;
}

// ── Ideas ───────────────────────────────────────────────────────────────────

const clampThreshold = (t: unknown) => Math.max(2, Math.min(10, Math.floor(Number(t)) || DEFAULT_THRESHOLD));

export function ideaFromDoc(id: string, data: any): Idea {
  const status: IdeaStatus = data?.status === 'planned' || data?.status === 'archived' ? data.status : 'open';
  return {
    id,
    text: str(data?.text),
    createdBy: str(data?.createdBy),
    createdByName: str(data?.createdByName) || 'A friend',
    audience: strs(data?.audience),
    keen: strs(data?.keen),
    threshold: clampThreshold(data?.threshold),
    status,
    planId: str(data?.planId) || null,
    createdAtMs: planStartMs(data?.createdAt) ?? 0,
  };
}

/** Open ideas by how many would go (then newest), planned ones after; archived ones hidden. */
export function sortIdeas(ideas: Idea[]): Idea[] {
  const open = ideas.filter((i) => i.status === 'open')
    .sort((a, b) => b.keen.length - a.keen.length || b.createdAtMs - a.createdAtMs);
  const planned = ideas.filter((i) => i.status === 'planned').sort((a, b) => b.createdAtMs - a.createdAtMs);
  return [...open, ...planned];
}

export const ideaProgress = (i: Idea) => ({ keen: i.keen.length, need: i.threshold, ready: i.keen.length >= i.threshold });

// ── Squads and their weekly plans ───────────────────────────────────────────

export function squadFromDoc(id: string, data: any): Squad {
  return {
    id,
    name: str(data?.name) || 'Squad',
    emoji: str(data?.emoji),
    members: strs(data?.members),
    createdBy: str(data?.createdBy),
    createdAtMs: planStartMs(data?.createdAt) ?? 0,
    ...(data?.stats && typeof data.stats === 'object'
      ? { stats: { happened: num(data.stats.happened), streak: num(data.stats.streak), bestStreak: num(data.stats.bestStreak) } }
      : {}),
  };
}

export function recurringFromDoc(id: string, data: any): RecurringPlan {
  return {
    id,
    squadId: str(data?.squadId),
    title: str(data?.title),
    location: str(data?.location),
    requiredVotes: Math.max(2, Math.floor(Number(data?.requiredVotes)) || 3),
    weekday: Number.isInteger(data?.weekday) ? data.weekday : 0,
    time: str(data?.time) || '19:00',
    timeZone: str(data?.timeZone),
    leadDays: Math.max(1, Math.min(6, Math.floor(Number(data?.leadDays)) || 3)),
    active: data?.active !== false,
    createdBy: str(data?.createdBy),
    lastPlanId: str(data?.lastPlanId) || null,
  };
}

export const recurringLabel = (r: Pick<RecurringPlan, 'weekday' | 'time' | 'active'>) =>
  `Every ${WEEKDAYS[r.weekday] ?? 'week'} · ${r.time}${r.active ? '' : ' · paused'}`;

export const isValidHm = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

// ── Create-plan pre-fills ───────────────────────────────────────────────────

export type Prefill = {
  title?: string;
  when?: Date | null;
  invite?: string[];
  inviteLabel?: string;
  squadId?: string;
  fromIdeaId?: string;
};

/** Route params for create-plan (only the ones that are set). */
export function planPrefill(p: Prefill): Record<string, string> {
  const out: Record<string, string> = {};
  if (p.title) out.title = p.title;
  if (p.when) out.when = p.when.toISOString();
  if (p.invite && p.invite.length) out.invite = [...new Set(p.invite)].join(',');
  if (p.inviteLabel) out.inviteLabel = p.inviteLabel;
  if (p.squadId) out.squadId = p.squadId;
  if (p.fromIdeaId) out.fromIdeaId = p.fromIdeaId;
  return out;
}

export function parseInvite(param: string | string[] | undefined): string[] {
  const raw = Array.isArray(param) ? param.join(',') : param || '';
  return [...new Set(raw.split(',').map((s) => s.trim()).filter(Boolean))];
}
