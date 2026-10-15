import {
  freeFromDoc,
  freeLabel,
  freeWindow,
  ideaFromDoc,
  ideaProgress,
  liveFree,
  parseInvite,
  planPrefill,
  recurringFromDoc,
  recurringLabel,
  sortIdeas,
  squadFromDoc,
  suggestedStart,
} from '../lib/hangoutsCore';

const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
const ts = (ms: number) => ({ toMillis: () => ms });

describe('free now', () => {
  it('tonight runs to 23:59:59 today', () => {
    const now = at(2026, 10, 15, 18, 0); // Thursday
    const w = freeWindow('tonight', now);
    expect(w.from).toEqual(now);
    expect(w.until).toEqual(new Date(2026, 9, 15, 23, 59, 59));
  });

  it('this weekend runs Friday 17:00 to Sunday 23:59:59', () => {
    const thu = freeWindow('weekend', at(2026, 10, 15, 18, 0));
    expect(thu.from).toEqual(at(2026, 10, 16, 17, 0));
    expect(thu.until).toEqual(new Date(2026, 9, 18, 23, 59, 59));
    const sat = freeWindow('weekend', at(2026, 10, 17, 11, 0));
    expect(sat.from).toEqual(at(2026, 10, 17, 11, 0)); // already the weekend: from now
    expect(sat.until).toEqual(new Date(2026, 9, 18, 23, 59, 59));
    const sun = freeWindow('weekend', at(2026, 10, 18, 9, 0));
    expect(sun.until).toEqual(new Date(2026, 9, 18, 23, 59, 59)); // Sunday: today
  });

  it('parses, keeps live ones, tonight first', () => {
    const now = at(2026, 10, 15, 18, 0).getTime();
    const rows = [
      freeFromDoc('w', { window: 'weekend', note: '', from: ts(now + 1e6), until: ts(now + 3e8) }),
      freeFromDoc('t', { window: 'tonight', note: 'braai?', from: ts(now), until: ts(now + 2e7) }),
      freeFromDoc('old', { window: 'tonight', note: '', from: ts(now - 9e7), until: ts(now - 1) }),
      freeFromDoc('bad', { window: 'never' }),
    ].filter(Boolean) as NonNullable<ReturnType<typeof freeFromDoc>>[];
    expect(rows.map((r) => r.uid)).toEqual(['w', 't', 'old']);
    expect(liveFree(rows, now).map((r) => r.uid)).toEqual(['t', 'w']);
    expect(freeLabel(rows[1])).toBe('free tonight · braai?');
    expect(freeLabel(rows[0])).toBe('free this weekend');
  });

  it('suggests a start time', () => {
    expect(suggestedStart('tonight', at(2026, 10, 15, 14, 0))).toEqual(at(2026, 10, 15, 19, 0));
    expect(suggestedStart('tonight', at(2026, 10, 15, 20, 10))).toEqual(at(2026, 10, 15, 21, 0)); // past 19:00: next hour
    expect(suggestedStart('weekend', at(2026, 10, 15, 14, 0))).toEqual(at(2026, 10, 17, 14, 0)); // Saturday 14:00
    expect(suggestedStart('weekend', at(2026, 10, 17, 16, 0))).toEqual(at(2026, 10, 18, 14, 0)); // Sat afternoon → Sunday
  });
});

describe('ideas', () => {
  const idea = (id: string, data: Record<string, unknown>) => ideaFromDoc(id, {
    text: id, createdBy: 'a', createdByName: 'A', audience: ['a', 'b'], keen: ['a'], threshold: 3,
    status: 'open', createdAt: ts(0), ...data,
  });

  it('sorts open ideas by how many would go, then newest; planned after; archived hidden', () => {
    const list = sortIdeas([
      idea('quiet-new', { createdAt: ts(9) }),
      idea('popular', { keen: ['a', 'b', 'c'] }),
      idea('done', { status: 'planned', planId: 'p1', keen: ['a', 'b', 'c', 'd'] }),
      idea('gone', { status: 'archived' }),
      idea('quiet-old', { createdAt: ts(1) }),
    ]);
    expect(list.map((i) => i.id)).toEqual(['popular', 'quiet-new', 'quiet-old', 'done']);
  });

  it('progress toward a plan', () => {
    expect(ideaProgress(idea('x', { keen: ['a', 'b'], threshold: 3 }))).toEqual({ keen: 2, need: 3, ready: false });
    expect(ideaProgress(idea('x', { keen: ['a', 'b', 'c'], threshold: 3 }))).toEqual({ keen: 3, need: 3, ready: true });
    expect(idea('x', { threshold: 99 }).threshold).toBe(10);
  });
});

describe('squads and weekly plans', () => {
  it('parses squads', () => {
    expect(squadFromDoc('s', { name: '5-a-side', emoji: '⚽', members: ['a', 2, 'b'], createdBy: 'a' }))
      .toMatchObject({ id: 's', name: '5-a-side', emoji: '⚽', members: ['a', 'b'], createdBy: 'a' });
    expect(squadFromDoc('s', { name: 'x' }).stats).toBeUndefined();
    expect(squadFromDoc('s', { name: 'x', stats: { happened: 14, streak: 6, bestStreak: 'x' } }).stats)
      .toEqual({ happened: 14, streak: 6, bestStreak: 0 });
  });

  it('labels a weekly plan', () => {
    const r = recurringFromDoc('r', { squadId: 's', title: 'Footy', weekday: 0, time: '19:00', active: true });
    expect(recurringLabel(r)).toBe('Every Sunday · 19:00');
    expect(recurringLabel({ ...r, active: false })).toBe('Every Sunday · 19:00 · paused');
  });
});

describe('create-plan pre-fills', () => {
  it('builds params, dropping empties', () => {
    expect(planPrefill({ title: 'Braai', invite: ['a', 'b'], inviteLabel: 'Squad', when: at(2026, 10, 17, 14, 0) })).toEqual({
      title: 'Braai', invite: 'a,b', inviteLabel: 'Squad', when: at(2026, 10, 17, 14, 0).toISOString(),
    });
    expect(planPrefill({ squadId: 's1', fromIdeaId: '' })).toEqual({ squadId: 's1' });
  });

  it('parses the invite list', () => {
    expect(parseInvite('a,b,,a')).toEqual(['a', 'b']);
    expect(parseInvite(['x,y'])).toEqual(['x', 'y']);
    expect(parseInvite(undefined)).toEqual([]);
  });
});
