import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Calendar from 'expo-calendar';
import { busyBlocks, type Busy } from './calendarCore';

// Calendar clashes: off until you turn it on (Settings). Read on this phone,
// kept on this phone; the setting is per device too.
const KEY = 'calendar:clashes';
const FRESH_MS = 5 * 60_000;
const AHEAD_MS = 21 * 24 * 3600_000;

let cache: { at: number; blocks: Busy[] } | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());

export async function calendarClashesOn(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(KEY)) === '1';
  } catch {
    return false;
  }
}

/** Turn it on (asks for calendar access) or off. */
export async function setCalendarClashes(on: boolean): Promise<'on' | 'off' | 'denied'> {
  if (on) {
    const perm = await Calendar.requestCalendarPermissionsAsync();
    if (!perm.granted) return 'denied';
  }
  await AsyncStorage.setItem(KEY, on ? '1' : '0').catch(() => {});
  cache = null;
  notify();
  return on ? 'on' : 'off';
}

/** Your busy times for the next three weeks, or null when it's off (or unavailable). */
export async function readBusy(): Promise<Busy[] | null> {
  if (Platform.OS === 'web' || !(await calendarClashesOn())) return null;
  if (cache && Date.now() - cache.at < FRESH_MS) return cache.blocks;
  try {
    const perm = await Calendar.getCalendarPermissionsAsync();
    if (!perm.granted) return null;
    const cals = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
    const ids = cals.map((c) => c.id);
    if (!ids.length) return [];
    const now = Date.now();
    const events = await Calendar.getEventsAsync(ids, new Date(now - 3600_000), new Date(now + AHEAD_MS));
    const blocks = busyBlocks(events.map((e) => ({
      startDate: e.startDate, endDate: e.endDate, allDay: e.allDay, availability: String(e.availability ?? ''), status: String(e.status ?? ''),
    })));
    cache = { at: Date.now(), blocks };
    return blocks;
  } catch {
    return null;
  }
}

/** Busy blocks for the screen (null while off / loading). Refreshes when the setting changes. */
export function useBusy(): Busy[] | null {
  const [blocks, setBlocks] = useState<Busy[] | null>(cache?.blocks ?? null);
  useEffect(() => {
    let live = true;
    const load = () => { readBusy().then((b) => { if (live) setBlocks(b); }); };
    load();
    listeners.add(load);
    return () => {
      live = false;
      listeners.delete(load);
    };
  }, []);
  return blocks;
}
