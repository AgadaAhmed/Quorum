import AsyncStorage from '@react-native-async-storage/async-storage';

// An invite link opened while signed out used to bounce to login and lose the
// code. The join screen parks it here; the root layout picks it up once the
// user is signed in with a complete profile and reopens /join/<code>.
// Persisted so it survives the app being killed mid-signup (e.g. email
// verification or a social sign-in hop). Expires after a day.

const KEY = 'pendingInviteCode';
const TTL_MS = 24 * 60 * 60 * 1000;

export async function savePendingInvite(code: string): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() })).catch(() => {});
}

/** Returns the parked code (if fresh) and clears it. */
export async function takePendingInvite(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    await AsyncStorage.removeItem(KEY);
    const { code, at } = JSON.parse(raw) as { code?: string; at?: number };
    if (!code || !at || Date.now() - at > TTL_MS) return null;
    return code;
  } catch {
    return null;
  }
}
