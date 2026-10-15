import { deleteField, setDoc } from 'firebase/firestore';
import { privateProfileRef } from './privateProfile';
import { deviceTimeZone } from './coordinationCore';
import { muteUntil, type MuteOption, type QuietHours } from './quietCore';

/** Save quiet hours (with this phone's time zone, so the server knows your night). */
export const saveQuietHours = (uid: string, q: QuietHours) =>
  setDoc(privateProfileRef(uid), { quietHours: { on: q.on, from: q.from, to: q.to, tz: deviceTimeZone() } }, { merge: true });

/** Mute a chat's notifications (null = unmute). Only you can see this. */
export const muteChat = (uid: string, roomId: string, option: MuteOption | null) =>
  setDoc(privateProfileRef(uid), { mutedChats: { [roomId]: option ? muteUntil(option) : deleteField() } }, { merge: true });
