import { drivers, myLift, uberLink } from '../lib/liftsCore';
import type { PlanMember } from '../lib/coordinationCore';

const m = (uid: string, extra: Partial<PlanMember> = {}): PlanMember => ({ uid, availability: [], plusOnes: 0, onMyWay: null, ...extra });

describe('lift club', () => {
  const members = [
    m('d', { ride: { seats: 2, from: 'Rosebank' } }),
    m('p1', { rideWith: 'd', rideWithAtMs: 300 }),
    m('p2', { rideWith: 'd', rideWithAtMs: 100 }),
    m('gone', { rideWith: 'd', rideWithAtMs: 50 }),
    m('e', { ride: { seats: 4, from: '' } }),
  ];
  it('drivers with passengers and seats left', () => {
    expect(drivers(members, ['d', 'p1', 'p2', 'e'])).toEqual([
      { uid: 'd', seats: 2, from: 'Rosebank', passengers: ['p2', 'p1'], left: 0 },
      { uid: 'e', seats: 4, from: '', passengers: [], left: 4 },
    ]);
  });
  it('my lift', () => {
    expect(myLift(members, 'd')).toEqual({ driving: { seats: 2, from: 'Rosebank' }, ridingWith: null });
    expect(myLift(members, 'p1')).toEqual({ driving: null, ridingWith: 'd' });
    expect(myLift(members, 'nobody')).toEqual({ driving: null, ridingWith: null });
  });
  it('an Uber link with the venue as the drop-off', () => {
    const url = uberLink({ name: 'Zoo Lake', address: 'Parkview', lat: -26.15, lng: 28.03 })!;
    expect(url.startsWith('https://m.uber.com/ul/?action=setPickup&pickup=my_location')).toBe(true);
    expect(decodeURIComponent(url)).toContain('dropoff[latitude]=-26.15');
    expect(decodeURIComponent(url)).toContain('dropoff[nickname]=Zoo+Lake');
    expect(uberLink({ name: 'x' })).toBeNull();
  });
});
