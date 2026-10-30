import {
  planDateLabel,
  isMappable, midpoint, planPinLabel, planStartMs, travelLabel, travelMinutes, worstTripKm,
} from '../lib/mapCore';
import { distanceKm } from '../lib/geo';

const sandton = { lat: -26.1076, lng: 28.0567 };
const soweto = { lat: -26.2485, lng: 27.854 };
const pretoria = { lat: -25.7479, lng: 28.2293 };

describe('midpoint', () => {
  it('handles none and one', () => {
    expect(midpoint([])).toBeNull();
    expect(midpoint([sandton])).toEqual(sandton);
  });

  it('is equidistant for two people', () => {
    const m = midpoint([sandton, soweto])!;
    expect(Math.abs(distanceKm(m, sandton) - distanceKm(m, soweto))).toBeLessThan(0.05);
  });

  it('beats either person as a meeting point for three', () => {
    const people = [sandton, soweto, pretoria];
    const m = midpoint(people)!;
    expect(worstTripKm(m, people)).toBeLessThan(worstTripKm(sandton, people));
    expect(worstTripKm(m, people)).toBeLessThan(worstTripKm(pretoria, people));
  });
});

describe('travel', () => {
  it('estimates walking and driving', () => {
    const t = travelMinutes(2);
    expect(t.walk).toBe(33); // 2.6 km of road at 4.8 km/h
    expect(t.drive).toBe(9); // 2.6 km at 28 km/h + parking
  });

  it('drops walking once it is silly', () => {
    expect(travelLabel(1)).toMatch(/walk/);
    expect(travelLabel(30)).not.toMatch(/walk/);
    expect(travelLabel(30)).toMatch(/drive/);
  });
});

describe('plans on the map', () => {
  const now = Date.parse('2026-10-11T12:00:00Z');

  it('reads start times from both the app and the website', () => {
    expect(planStartMs('2026-10-11T18:00:00.000Z')).toBe(Date.parse('2026-10-11T18:00:00Z'));
    expect(planStartMs({ seconds: 1_800_000_000 })).toBe(1_800_000_000_000);
    expect(planStartMs({ toMillis: () => 42 })).toBe(42);
    expect(planStartMs(null)).toBeNull();
    expect(planStartMs('not a date')).toBeNull();
  });

  it('maps plans with coordinates that have not ended', () => {
    expect(isMappable({ lat: -26, lng: 28, startMs: now + 3600_000 }, now)).toBe(true);
    expect(isMappable({ lat: -26, lng: 28, startMs: now - 2 * 3600_000 }, now)).toBe(true); // still on
    expect(isMappable({ lat: -26, lng: 28, startMs: now - 7 * 3600_000 }, now)).toBe(false);
    expect(isMappable({ lat: -26, lng: 28, startMs: null }, now)).toBe(true);
    expect(isMappable({ lat: null, lng: 28, startMs: null }, now)).toBe(false);
  });

  it('labels pins with progress, or a tick at quorum', () => {
    expect(planPinLabel({ votes: 3, required: 5, confirmed: false })).toBe('3/5');
    expect(planPinLabel({ votes: 5, required: 5, confirmed: false })).toBe('✓');
    expect(planPinLabel({ votes: 2, required: 5, confirmed: true })).toBe('✓');
  });
});

describe('planDateLabel', () => {
  const iso = '2026-12-31T20:00:00.000Z';
  const label = new Date(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  it('keeps the saved text when it is good', () => {
    expect(planDateLabel('Friday, July 18', iso)).toBe('Friday, July 18');
  });
  it('rebuilds a broken or missing date from the start time (ISO or Timestamp)', () => {
    expect(planDateLabel('Invalid Date', iso)).toBe(label);
    expect(planDateLabel('', { seconds: Date.parse(iso) / 1000 })).toBe(label);
    expect(planDateLabel(undefined, { toMillis: () => Date.parse(iso) })).toBe(label);
  });
  it('is empty when there is nothing to show', () => {
    expect(planDateLabel('Invalid Date', null)).toBe('');
  });
});
