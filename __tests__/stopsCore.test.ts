import { currentStopOf, routeUrl, stopFrom, stopTime, stopsOf, walkable, withStop, withoutStop } from '../lib/stopsCore';

const marble = { name: 'Marble', lat: -26.1452, lng: 28.0436, placeId: 'ChIJm' };
const kitchen = { name: 'Kitchen Bar', lat: -26.1466, lng: 28.0412, placeId: 'ChIJk' };
const truth = { name: 'Truth', lat: -26.2041, lng: 28.0473, placeId: null };

describe('multi-stop nights', () => {
  it('a night out needs 2 or more stops', () => {
    expect(stopsOf({ stops: [marble] })).toEqual([]);
    expect(stopsOf({ stops: [marble, kitchen, { name: 'bad' }] })).toHaveLength(2);
    expect(stopsOf({})).toEqual([]);
  });
  it('adding the first stop keeps the plan\'s own place as stop 1', () => {
    const s = withStop([], stopFrom(kitchen), marble);
    expect(s.map((x) => x.name)).toEqual(['Marble', 'Kitchen Bar']);
    expect(withStop([], stopFrom(kitchen), null)).toHaveLength(1);
    expect(withStop([1, 2, 3, 4, 5, 6].map((n) => stopFrom({ ...truth, name: `S${n}` })), stopFrom(truth))).toHaveLength(6);
  });
  it('removing down to one clears the night out', () => {
    const s = [stopFrom(marble), stopFrom(kitchen), stopFrom(truth)];
    expect(withoutStop(s, 1).map((x) => x.name)).toEqual(['Marble', 'Truth']);
    expect(withoutStop(withoutStop(s, 1), 0)).toEqual([]);
  });
  it('the current stop stays in range', () => {
    const s = [stopFrom(marble), stopFrom(kitchen)];
    expect(currentStopOf({ currentStop: 1 }, s)).toBe(1);
    expect(currentStopOf({ currentStop: 9 }, s)).toBe(1);
    expect(currentStopOf({}, s)).toBe(0);
  });
  it('the whole route in Google Maps, walking when it is close', () => {
    const close = [stopFrom(marble), stopFrom(kitchen)];
    expect(walkable(close)).toBe(true);
    expect(walkable([stopFrom(marble), stopFrom(truth)])).toBe(false);
    const url = routeUrl([stopFrom(marble), stopFrom(kitchen), stopFrom(truth)], false)!;
    expect(url).toMatch(/^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&origin=-26\.1452%2C28\.0436&destination=-26\.2041%2C28\.0473&travelmode=driving&waypoints=-26\.1466%2C28\.0412$/);
    expect(routeUrl([stopFrom(marble)], true)).toBeNull();
  });
  it('pins are not Google places', () => {
    expect(stopFrom({ ...truth, placeId: 'pin-123' }).placeId).toBeNull();
    expect(stopTime('2026-10-17T19:30:00')).toBe('19:30');
    expect(stopTime(null)).toBeNull();
  });
});
