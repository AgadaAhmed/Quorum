// People you may know: ranked by the server (suggestFriends); dismissals live in
// your own private doc so they never come back.
import { arrayUnion, doc, setDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from './firebase';

export type Suggestion = {
  uid: string;
  reason: string;
  sharedPlans: number;
  mutual: number;
  displayName: string;
  username: string;
  avatarUrl: string | null;
  avatarGifUrl: string | null;
  avatarStillUrl: string | null;
  decorationId: string | null;
};

export async function fetchSuggestions(): Promise<Suggestion[]> {
  const { data } = await httpsCallable<Record<string, never>, { suggestions: Suggestion[] }>(functions, 'suggestFriends')({});
  return Array.isArray(data?.suggestions) ? data.suggestions : [];
}

export const dismissSuggestion = (myUid: string, theirUid: string) =>
  setDoc(doc(db, 'users', myUid, 'private', 'info'), { dismissedSuggestions: arrayUnion(theirUid) }, { merge: true });
