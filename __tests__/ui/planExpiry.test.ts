import { isPublicPlanExpired, PUBLIC_PLAN_TTL_DAYS, isPastPlan } from '../../lib/planExpiry';

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_700_000_000_000;

describe('isPublicPlanExpired', () => {
  it('hides a plan whose event date is more than 3 days past', () => {
    const date = new Date(NOW - 4 * DAY).toISOString();
    expect(isPublicPlanExpired({ date }, NOW)).toBe(true);
  });

  it('keeps a plan whose event date is within 3 days', () => {
    const date = new Date(NOW - 2 * DAY).toISOString();
    expect(isPublicPlanExpired({ date }, NOW)).toBe(false);
  });

  it('keeps a future-dated plan', () => {
    const date = new Date(NOW + 5 * DAY).toISOString();
    expect(isPublicPlanExpired({ date }, NOW)).toBe(false);
  });

  it('falls back to createdAt when there is no event date', () => {
    const old = { createdAt: { seconds: (NOW - 4 * DAY) / 1000 } };
    const recent = { createdAt: { seconds: (NOW - 1 * DAY) / 1000 } };
    expect(isPublicPlanExpired(old, NOW)).toBe(true);
    expect(isPublicPlanExpired(recent, NOW)).toBe(false);
  });

  it('does not hide a plan with no date and no createdAt', () => {
    expect(isPublicPlanExpired({}, NOW)).toBe(false);
  });

  it('exposes the TTL as 3 days', () => {
    expect(PUBLIC_PLAN_TTL_DAYS).toBe(3);
  });
});

describe('isPastPlan', () => {
  const H = 60 * 60 * 1000;
  const now = Date.parse('2026-10-24T12:00:00Z');

  it('is past 12 hours after the plan time (Firestore timestamp or ISO string)', () => {
    expect(isPastPlan({ startAt: { seconds: (now - 13 * H) / 1000 } }, now)).toBe(true);
    expect(isPastPlan({ dateTimestamp: new Date(now - 11 * H).toISOString() }, now)).toBe(false);
  });

  it('prefers startAt over dateTimestamp', () => {
    expect(isPastPlan({ startAt: { seconds: (now + 24 * H) / 1000 }, dateTimestamp: new Date(now - 48 * H).toISOString() }, now)).toBe(false);
  });

  it('falls back to 14 days after creation when undated', () => {
    expect(isPastPlan({ dateTimestamp: null, createdAt: { seconds: (now - 15 * 24 * H) / 1000 } }, now)).toBe(true);
    expect(isPastPlan({ createdAt: { seconds: (now - 13 * 24 * H) / 1000 } }, now)).toBe(false);
  });

  it('never calls a plan with no dates at all past', () => {
    expect(isPastPlan({}, now)).toBe(false);
  });
});
