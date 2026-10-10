import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { setPrivateProfile } from './privateProfile';
import { SOS_VIBRATION } from './sosCore';

// Push notifications were removed from Expo Go in SDK 53 — they only work in a
// standalone/dev build. Guard every native access on this.
export const isExpoGo = Constants.appOwnership === 'expo';

// The EAS project id is required by getExpoPushTokenAsync in bare/production
// builds; it lives in app config under extra.eas.projectId (also on easConfig).
function easProjectId(): string | undefined {
  return (
    (Constants.expoConfig as any)?.extra?.eas?.projectId ||
    (Constants as any)?.easConfig?.projectId ||
    undefined
  );
}

export type PushPermission = 'granted' | 'denied' | 'undetermined' | 'unsupported';

export type PushDiagnostics = {
  /** A real device in a non-Expo-Go build — the only place push can work. */
  supported: boolean;
  permission: PushPermission;
  /** True only after a token was successfully written to the user doc. */
  tokenRegistered: boolean;
  error?: string;
};

function lazyModules() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Device = require('expo-device');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Notifications = require('expo-notifications');
  return { Device, Notifications };
}

/**
 * Register (or refresh) this device's Expo push token onto `users/{uid}/private/info.pushToken`
 * and ensure the Android notification channel exists. Returns diagnostics so
 * callers (Settings) can surface the outcome. Never throws.
 *
 * Replaces the old fire-and-forget version whose empty catch hid every failure
 * (missing projectId, permission denial, offline write) — the reason pushes
 * could silently never arrive on an installed build.
 */
export async function registerPushToken(uid: string): Promise<PushDiagnostics> {
  if (isExpoGo) {
    return { supported: false, permission: 'unsupported', tokenRegistered: false, error: 'Not available in Expo Go' };
  }
  try {
    const { Device, Notifications } = lazyModules();
    if (!Device.isDevice) {
      return { supported: false, permission: 'unsupported', tokenRegistered: false, error: 'Requires a physical device' };
    }

    // Android needs the channel to exist before notifications display properly.
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
      });
      // SOS alerts from your contacts: loudest channel we have — long buzz,
      // sound, full content on the lock screen.
      await Notifications.setNotificationChannelAsync('sos', {
        name: 'SOS alerts',
        description: 'When someone who made you their SOS contact needs help.',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: SOS_VIBRATION,
        enableVibrate: true,
        sound: 'default',
        lightColor: '#E11D48',
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        bypassDnd: true,
      });
    }

    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;
    if (existing !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') {
      return { supported: true, permission: finalStatus as PushPermission, tokenRegistered: false };
    }

    // Two tokens, both owner-only in users/{uid}/private/info:
    //  - fcmToken (Android): the device's own Firebase Cloud Messaging token.
    //    The Cloud Functions send to it directly with the Admin SDK — no Expo
    //    credentials involved. Needs google-services.json in the build.
    //  - pushToken: the Expo push token, kept as a fallback.
    // Either one is enough; a failure of one doesn't block the other.
    const fields: { pushToken?: string; fcmToken?: string } = {};
    let lastError = '';
    if (Platform.OS === 'android') {
      try {
        const device = await Notifications.getDevicePushTokenAsync();
        if (typeof device?.data === 'string' && device.data) fields.fcmToken = device.data;
      } catch (e: any) {
        lastError = e?.message || String(e);
      }
    }
    try {
      const projectId = easProjectId();
      fields.pushToken = (
        await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)
      ).data;
    } catch (e: any) {
      lastError = e?.message || String(e);
    }
    if (!fields.fcmToken && !fields.pushToken) throw new Error(lastError || 'No push token');
    await setPrivateProfile(uid, fields);
    return { supported: true, permission: 'granted', tokenRegistered: true };
  } catch (e: any) {
    const error = e?.message || String(e);
    // Surface instead of swallow — this is what makes "push doesn't work"
    // diagnosable from device logs and the Settings status line.
    console.warn('registerPushToken failed:', error);
    return { supported: true, permission: 'granted', tokenRegistered: false, error };
  }
}

/**
 * Read the current push permission/support WITHOUT prompting or registering.
 * For the Settings status line. Token presence is checked separately by the
 * caller against `users/{uid}/private/info.pushToken`.
 */
export async function getPushDiagnostics(): Promise<PushDiagnostics> {
  if (isExpoGo) {
    return { supported: false, permission: 'unsupported', tokenRegistered: false, error: 'Not available in Expo Go' };
  }
  try {
    const { Device, Notifications } = lazyModules();
    if (!Device.isDevice) {
      return { supported: false, permission: 'unsupported', tokenRegistered: false, error: 'Requires a physical device' };
    }
    const { status } = await Notifications.getPermissionsAsync();
    return { supported: true, permission: status as PushPermission, tokenRegistered: false };
  } catch (e: any) {
    return { supported: true, permission: 'undetermined', tokenRegistered: false, error: e?.message };
  }
}
