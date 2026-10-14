// The plan in the phone's calendar: one entry per plan, remembered so a moved
// time updates it instead of adding a second one.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Calendar from 'expo-calendar';
import { calendarDetails, planLink, type CoordinationPlan } from './coordinationCore';
import { planStartMs } from './mapCore';

type Saved = { eventId: string; startMs: number };
const eventKey = (planId: string) => `@quorum/calendarEvent/${planId}`;
const dismissKey = (planId: string) => `@quorum/calendarPromptDismissed/${planId}`;

export async function savedCalendarEvent(planId: string): Promise<Saved | null> {
  try {
    const raw = await AsyncStorage.getItem(eventKey(planId));
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

/**
 * What the plan screen should offer: 'add' (not in the calendar yet and not
 * waved away), 'update' (in the calendar at an old time), or null.
 */
export async function calendarPromptState(plan: CoordinationPlan & { id: string }): Promise<'add' | 'update' | null> {
  const start = planStartMs(plan.dateTimestamp);
  if (start == null) return null;
  const saved = await savedCalendarEvent(plan.id);
  if (saved) return saved.startMs === start ? null : 'update';
  const dismissed = await AsyncStorage.getItem(dismissKey(plan.id)).catch(() => null);
  return dismissed ? null : 'add';
}

export function dismissCalendarPrompt(planId: string) {
  return AsyncStorage.setItem(dismissKey(planId), '1').catch(() => {});
}

export type CalendarResult = 'added' | 'updated' | 'denied' | 'no-calendar' | 'no-time';

/** Add the plan to the calendar, or update the entry added before. */
export async function addOrUpdatePlanEvent(plan: CoordinationPlan & { id: string }): Promise<CalendarResult> {
  const details = calendarDetails(plan, planLink(plan.id));
  if (!details) return 'no-time';
  const { status } = await Calendar.requestCalendarPermissionsAsync();
  if (status !== 'granted') return 'denied';
  const remember = (eventId: string) =>
    AsyncStorage.setItem(eventKey(plan.id), JSON.stringify({ eventId, startMs: details.startDate.getTime() })).catch(() => {});

  const saved = await savedCalendarEvent(plan.id);
  if (saved) {
    try {
      await Calendar.updateEventAsync(saved.eventId, details);
      await remember(saved.eventId);
      return 'updated';
    } catch {
      // Deleted in the calendar app since — add a fresh one below.
    }
  }
  const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
  const writable = calendars.find((c) => c.allowsModifications && c.isPrimary) ?? calendars.find((c) => c.allowsModifications);
  if (!writable) return 'no-calendar';
  const eventId = await Calendar.createEventAsync(writable.id, details);
  await remember(eventId);
  return 'added';
}
