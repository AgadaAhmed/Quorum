// Each person sees "Quorum reached" once per plan, on this device.
import AsyncStorage from '@react-native-async-storage/async-storage';

const key = (planId: string) => `quorumSeen:${planId}`;

export async function hasSeenQuorum(planId: string): Promise<boolean> {
  try { return (await AsyncStorage.getItem(key(planId))) === '1'; } catch { return true; }
}

export async function markQuorumSeen(planId: string): Promise<void> {
  try { await AsyncStorage.setItem(key(planId), '1'); } catch { /* best effort */ }
}
