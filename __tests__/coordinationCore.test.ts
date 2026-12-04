import {
  ARRIVED_KM,
  buildTimeOptions,
  calendarDetails,
  canNudge,
  clampPlusOnes,
  etaMinutes,
  guestCount,
  hasArrived,
  isFindATime,
  isFull,
  isTimeUnlocked,
  joinWouldQueue,
  leadingOptionId,
  membersFromDocs,
  onMyWayAvailable,
  optionLabel,
  planLink,
  tripLabel,
  tripOver,
  validateTimeOptions,
  venueOf,
  waitlistPosition,
  type PlanMember,
} from '../lib/coordinationCore';

const H = 3600_000;
const NOW = new Date(2026, 9, 14, 10, 0).getTime();
const opt = (id: string, start: Date, count = 0) => ({ id, start: start.toISOString(), count });

describe('find a time', () => {
  const sat = new Date(2026, 9, 17, 19, 0);
  const sun = new Date(2026, 9, 18, 19, 0);

  it('knows a find-a-time plan and whether its time is still open', () => {
    expect(isFindATime({ timeOptions: [opt('a', sat), opt('b', sun)] })).toBe(true);
    expect(isFindATime({ timeOptions: [opt('a', sat)] })).toBe(false);
    expect(isFindATime({})).toBe(false);
    expect(isTimeUnlocked({ timeOptions: [opt('a', sat), opt('b', sun)] })).toBe(true);
    expect(isTimeUnlocked({ timeOptions: [opt('a', sat), opt('b', sun)], lockedOptionId: 'a' })).toBe(false);
  });

  it('labels an option in local time', () => {
    expect(optionLabel(sat.toISOString())).toBe('Sat 17 Oct · 19:00');
    expect(optionLabel('nonsense')).toBe('Time to be confirmed');
  });

  it('validates the options a host picks', () => {
    expect(validateTimeOptions([sat, sun], NOW)).toBeNull();
    expect(validateTimeOptions([sat], NOW)).toBe('Add at least 2 times');
    expect(validateTimeOptions([sat, null], NOW)).toBe('Pick a date and time for every option');
    expect(validateTimeOptions([sat, new Date(NOW - H)], NOW)).toBe('Times must be in the future');
    expect(validateTimeOptions([sat, new Date(sat)], NOW)).toBe('Two options have the same time');
    const six = Array.from({ length: 6 }, (_, i) => new Date(sat.getTime() + i * H));
    expect(validateTimeOptions(six, NOW)).toBe('Up to 5 times');
  });

  it('builds sorted options with unique ids and zero counts', () => {
    const built = buildTimeOptions([sun, sat]);
    expect(built.map((o) => o.start)).toEqual([sat.toISOString(), sun.toISOString()]);
    expect(new Set(built.map((o) => o.id)).size).toBe(2);
    expect(built.every((o) => o.count === 0)).toBe(true);
  });

  it('finds the leading option (most people, then earliest; none before anyone ticks)', () => {
    expect(leadingOptionId([opt('a', sun, 2), opt('b', sat, 2)], NOW)).toBe('b');
    expect(leadingOptionId([opt('a', sun, 3), opt('b', sat, 2)], NOW)).toBe('a');
    expect(leadingOptionId([opt('a', sat, 0)], NOW)).toBeNull();
    expect(leadingOptionId([opt('a', new Date(NOW - H), 5)], NOW)).toBeNull();
  });
});

describe('capacity, waitlist, guests', () => {
  it('positions and fullness', () => {
    expect(waitlistPosition({ waitlist: ['x', 'y'] }, 'y')).toBe(2);
    expect(waitlistPosition({ waitlist: ['x'] }, 'z')).toBeNull();
    expect(isFull({ maxParticipants: 2, participants: ['a', 'b'] })).toBe(true);
    expect(isFull({ maxParticipants: null, participants: ['a', 'b'] })).toBe(false);
    expect(joinWouldQueue({ maxParticipants: 5, participants: ['a'], waitlist: ['w'] })).toBe(true);
    expect(joinWouldQueue({ maxParticipants: 5, participants: ['a'], waitlist: [] })).toBe(false);
  });

  it('counts +1s for people still in the plan, clamped to 0–5', () => {
    const members: PlanMember[] = [
      { uid: 'a', availability: [], plusOnes: 2, onMyWay: null },
      { uid: 'b', availability: [], plusOnes: 1, onMyWay: null },
      { uid: 'gone', availability: [], plusOnes: 3, onMyWay: null },
    ];
    expect(guestCount(members, ['a', 'b'])).toBe(3);
    expect(clampPlusOnes(9)).toBe(5);
    expect(clampPlusOnes(-1)).toBe(0);
    expect(clampPlusOnes('x')).toBe(0);
  });
});

describe('nudges', () => {
  const plan = { status: 'pending', participants: ['me', 'them', 'yes'], votes: ['me', 'yes'] };
  it('offers a nudge to people in the plan who have not answered', () => {
    expect(canNudge(plan, [], 'me', 'them', new Set())).toBe(true);
    expect(canNudge(plan, [], 'me', 'yes', new Set())).toBe(false);
    expect(canNudge(plan, [], 'me', 'me', new Set())).toBe(false);
    expect(canNudge(plan, [], 'me', 'them', new Set(['them']))).toBe(false);
    expect(canNudge({ ...plan, status: 'confirmed' }, [], 'me', 'them', new Set())).toBe(false);
    expect(canNudge(plan, [], 'outsider', 'them', new Set())).toBe(false);
  });
  it('on an open find-a-time plan, ticking any time counts as answering', () => {
    const tp = { status: 'pending', participants: ['me', 'them'], votes: [], timeOptions: [opt('a', new Date(NOW + H)), opt('b', new Date(NOW + 2 * H))] };
    expect(canNudge(tp, [{ uid: 'them', availability: ['a'], plusOnes: 0, onMyWay: null }], 'me', 'them', new Set())).toBe(false);
    expect(canNudge(tp, [{ uid: 'them', availability: [], plusOnes: 0, onMyWay: null }], 'me', 'them', new Set())).toBe(true);
  });
});

describe('on my way', () => {
  it('estimates door-to-door minutes for free', () => {
    expect(etaMinutes(10, 'drive')).toBe(31);
    expect(etaMinutes(1, 'walk')).toBe(16);
    expect(etaMinutes(10, 'transit')).toBe(51);
    expect(etaMinutes(0, 'walk')).toBe(1);
  });

  it('arrival and trip expiry', () => {
    expect(hasArrived(ARRIVED_KM)).toBe(true);
    expect(hasArrived(0.5)).toBe(false);
    expect(tripOver(NOW, NOW + 3 * H + 1)).toBe(true);
    expect(tripOver(NOW, NOW + H)).toBe(false);
  });

  it('is offered around a confirmed plan with a venue, to people in it', () => {
    const plan = {
      status: 'confirmed', participants: ['me'], dateTimestamp: new Date(NOW + 2 * H).toISOString(),
      place: { lat: -26.1, lng: 28.0, name: 'Zoo Lake' },
    };
    expect(onMyWayAvailable(plan, 'me', NOW)).toBe(true);
    expect(onMyWayAvailable(plan, 'stranger', NOW)).toBe(false);
    expect(onMyWayAvailable({ ...plan, status: 'pending' }, 'me', NOW)).toBe(false);
    expect(onMyWayAvailable({ ...plan, dateTimestamp: new Date(NOW + 5 * H).toISOString() }, 'me', NOW)).toBe(false);
    expect(onMyWayAvailable({ ...plan, place: null }, 'me', NOW)).toBe(false);
    expect(onMyWayAvailable({ ...plan, place: null, lat: -26, lng: 28 }, 'me', NOW)).toBe(true);
    expect(venueOf({ lat: -26, lng: 28 })).toEqual({ lat: -26, lng: 28 });
  });

  it('describes a trip', () => {
    expect(tripLabel({ mode: 'drive', lat: 0, lng: 0, etaMinutes: 12, arrived: false, startedAtMs: 0, updatedAtMs: 0 })).toBe('about 12 min');
    expect(tripLabel({ mode: 'walk', lat: 0, lng: 0, etaMinutes: null, arrived: false, startedAtMs: 0, updatedAtMs: 0 })).toBe('on the way');
    expect(tripLabel({ mode: 'walk', lat: 0, lng: 0, etaMinutes: 0, arrived: true, startedAtMs: 0, updatedAtMs: 0 })).toBe('arrived');
  });
});

describe('member records from Firestore', () => {
  it('normalises shapes and drops bad data', () => {
    const rows = membersFromDocs([
      { id: 'a', data: { availability: ['o1', 5], plusOnes: 7, onMyWay: { mode: 'drive', lat: -26, lng: 28, etaMinutes: 9, updatedAt: { toMillis: () => 99 } } } },
      { id: 'b', data: { onMyWay: { mode: 'rocket', lat: 1, lng: 2 } } },
    ]);
    expect(rows[0]).toEqual({
      uid: 'a', availability: ['o1'], plusOnes: 5,
      onMyWay: { mode: 'drive', lat: -26, lng: 28, etaMinutes: 9, arrived: false, startedAtMs: null, updatedAtMs: 99 },
      happened: null, paid: false, swipes: {}, ride: null, rideWith: null, rideWithAtMs: null,
    });
    expect(rows[1]).toEqual({ uid: 'b', availability: [], plusOnes: 0, onMyWay: null, happened: null, paid: false, swipes: {}, ride: null, rideWith: null, rideWithAtMs: null });
    const [d] = membersFromDocs([{ id: 'd', data: { ride: { seats: 9, from: 'Rosebank' }, rideWith: 'x', rideWithAt: { toMillis: () => 5 } } }]);
    expect([d.ride, d.rideWith, d.rideWithAtMs]).toEqual([{ seats: 7, from: 'Rosebank' }, 'x', 5]);
    const [c] = membersFromDocs([{ id: 'c', data: { swipes: { p1: true, p2: 'yes', p3: false } } }]);
    expect(c.swipes).toEqual({ p1: true, p3: false });
  });
});

describe('calendar', () => {
  it('builds event details with the venue and a link back', () => {
    const start = new Date(2026, 9, 17, 19, 0);
    const d = calendarDetails({
      id: 'p1', title: 'Braai', description: 'Bring meat', dateTimestamp: start.toISOString(),
      place: { name: 'Zoo Lake', address: 'Jan Smuts Ave, Johannesburg', lat: 0, lng: 0 },
    }, planLink('p1'));
    expect(d).toEqual({
      title: 'Braai',
      startDate: start,
      endDate: new Date(start.getTime() + 2 * H),
      location: 'Zoo Lake, Jan Smuts Ave, Johannesburg',
      notes: 'Bring meat\n\nPlan on Quorum: https://quorums.co.za/app/event/p1',
    });
    expect(calendarDetails({ title: 'No time' }, 'x')).toBeNull();
  });
});
