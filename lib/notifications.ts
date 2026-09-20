/**
 * Pure helpers for the notification-badge system. Kept free of Firebase imports
 * so the unread logic can be unit-tested with plain values.
 */

/** A DM thread reduced to just what the unread check needs. */
export type DMThreadLite = {
  id: string;
  lastSenderId?: string;
  /** lastTimestamp in epoch millis; 0 when the thread has no messages yet. */
  lastMillis: number;
};

/**
 * Whether any DM thread is unread. A thread is unread when it has a message
 * (`lastMillis > 0`), you were NOT the last sender, and its last message is
 * newer than the last time you read that room (`readsMillis[roomId]`, absent = 0).
 */
export function hasUnreadDMs(
  threads: DMThreadLite[],
  readsMillis: Record<string, number>,
  myUid: string
): boolean {
  return threads.some(
    (t) =>
      t.lastMillis > 0 &&
      t.lastSenderId !== myUid &&
      t.lastMillis > (readsMillis[t.id] || 0)
  );
}
