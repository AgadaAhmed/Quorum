// The in-app notification list (users/{uid}/notifications, written by Cloud
// Functions alongside each push): one entry per conversation or plan event,
// with an unread count. Pure helpers, unit-tested.
import type { Ionicons } from '@expo/vector-icons';
import { planStartMs } from './mapCore';

export type FeedItem = {
  id: string;
  type: string;
  title: string;
  body: string;
  planId: string | null;
  roomId: string | null;
  ideaId: string | null;
  squadId: string | null;
  birthdayUid: string | null;
  read: boolean;
  count: number;
  updatedAtMs: number;
};

const str = (v: unknown) => (typeof v === 'string' ? v : '');

export function feedFromDocs(docs: { id: string; data: any }[]): FeedItem[] {
  return docs
    .map(({ id, data }) => ({
      id,
      type: str(data?.type) || 'other',
      title: str(data?.title),
      body: str(data?.body),
      planId: str(data?.planId) || null,
      roomId: str(data?.roomId) || null,
      ideaId: str(data?.ideaId) || null,
      squadId: str(data?.squadId) || null,
      birthdayUid: str(data?.birthdayUid) || null,
      read: data?.read !== false,
      count: Math.max(0, Math.floor(Number(data?.count)) || 0),
      updatedAtMs: planStartMs(data?.updatedAt) ?? 0,
    }))
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export const unreadCount = (items: FeedItem[]) => items.filter((i) => !i.read).length;

type Target = { pathname: string; params: Record<string, string> };

/** Where tapping an entry goes; null when it has nowhere to go. */
export function feedTarget(item: FeedItem): Target | null {
  if (item.type === 'dm' && item.roomId) {
    return { pathname: '/chat', params: { roomId: item.roomId, kind: 'dm', title: item.title } };
  }
  if (item.type === 'chat' && item.planId) {
    return { pathname: '/chat', params: { planId: item.planId, planTitle: item.title } };
  }
  if (item.type === 'free_match' || item.type === 'weekly') return { pathname: '/planner', params: {} };
  if (item.type === 'idea_ready') return { pathname: '/ideas', params: item.ideaId ? { focus: item.ideaId } : {} };
  if (item.type === 'plan_reminder_2h' && item.planId) {
    return { pathname: '/plan-detail', params: { id: item.planId, onMyWay: '1' } };
  }
  if (item.type === 'streak' && item.squadId) return { pathname: '/squad', params: { id: item.squadId } };
  if (item.type === 'wrapped') return { pathname: '/wrapped', params: {} };
  if (item.type === 'birthday' && item.birthdayUid) return { pathname: '/create-plan', params: { surpriseFor: item.birthdayUid } };
  if ((item.type === 'album' || item.type === 'memory') && item.planId) return { pathname: '/plan-detail', params: { id: item.planId, tab: 'Moments' } };
  if (item.planId) return { pathname: '/plan-detail', params: { id: item.planId } };
  return null;
}

const ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  dm: 'chatbubble-ellipses-outline',
  chat: 'chatbubbles-outline',
  vote: 'thumbs-up-outline',
  plan_confirmed: 'checkmark-circle-outline',
  plan_invite: 'mail-outline',
  plan_join: 'person-add-outline',
  nudge: 'hand-left-outline',
  one_more_yes: 'flash-outline',
  waitlist_promoted: 'enter-outline',
  plan_reminder_day: 'alarm-outline',
  plan_reminder_2h: 'navigate-outline',
  free_match: 'sunny-outline',
  weekly: 'calendar-outline',
  idea_ready: 'bulb-outline',
  did_it_happen: 'help-circle-outline',
  happened: 'sparkles-outline',
  album: 'images-outline',
  chip_in: 'cash-outline',
  streak: 'flame-outline',
  weather: 'rainy-outline',
  place_pick: 'albums-outline',
  place_match: 'sparkles-outline',
  lift_seat: 'car-outline',
  lift_gone: 'car-outline',
  memory: 'time-outline',
  moment_drop: 'camera-outline',
  ticket: 'ticket-outline',
  stop_moved: 'git-commit-outline',
  birthday: 'gift-outline',
  wrapped: 'trophy-outline',
};

export const feedIcon = (type: string): keyof typeof Ionicons.glyphMap => ICONS[type] ?? 'notifications-outline';

/** Which Activity filter an entry belongs to: DMs sit with friends, the rest with plans. */
export const feedFilter = (item: FeedItem): 'friends' | 'plans' => (item.type === 'dm' ? 'friends' : 'plans');
