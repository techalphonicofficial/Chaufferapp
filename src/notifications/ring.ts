/**
 * Makes pushes ring the phone.
 *
 * - Android channel `valiant_default` (importance high, sound, vibration):
 *   the API sends its pushes on it (see /docs/driver). Without the channel
 *   Android drops them into a quiet fallback channel.
 * - App open: Firebase shows nothing for a push, so we post the same
 *   notification ourselves. A new job rings loud on `valiant_job_alert`
 *   (sound + long vibration); other pushes go quietly to `valiant_quiet`
 *   (no sound: the in-app banner is enough). It also stays in the tray.
 */
import notifee, {
  AndroidImportance,
  AndroidVisibility,
  EventType,
} from '@notifee/react-native';
import { Platform } from 'react-native';

/** The channel the API puts its pushes on. */
export const PUSH_CHANNEL_ID = 'valiant_default';
/** Our own copy of a new job that came while the app was open: loud. */
const JOB_ALERT_CHANNEL_ID = 'valiant_job_alert';
/** Our own copy of any other push that came while the app was open. */
const QUIET_CHANNEL_ID = 'valiant_quiet';

const VIBRATION = [300, 400, 300, 400];
const LOUD_VIBRATION = [400, 600, 300, 600, 300, 600];

/** Call once at startup (index.js), before any push can arrive. */
export const setupNotificationChannels = async () => {
  if (Platform.OS !== 'android') {
    return;
  }
  try {
    await notifee.createChannel({
      id: PUSH_CHANNEL_ID,
      name: 'Jobs and updates',
      description: 'New jobs, changes and reminders from the office',
      importance: AndroidImportance.HIGH,
      sound: 'default',
      vibration: true,
      vibrationPattern: VIBRATION,
      lights: true,
      visibility: AndroidVisibility.PUBLIC,
    });
    await notifee.createChannel({
      id: JOB_ALERT_CHANNEL_ID,
      name: 'New jobs while the app is open',
      description: 'Rings loud for a new job',
      importance: AndroidImportance.HIGH,
      sound: 'default',
      vibration: true,
      vibrationPattern: LOUD_VIBRATION,
      lights: true,
      visibility: AndroidVisibility.PUBLIC,
    });
    await notifee.createChannel({
      id: QUIET_CHANNEL_ID,
      name: 'Updates while the app is open',
      description: 'Other updates: shown in the app, no sound',
      importance: AndroidImportance.LOW,
      vibration: false,
      visibility: AndroidVisibility.PUBLIC,
    });
    // The old channel for every open-app push (sound for all of them).
    await notifee.deleteChannel('valiant_alert');
  } catch (err) {
    console.warn('[push] channels failed', err);
  }
};

/**
 * Posts our copy of a push that arrived while the app is open.
 * loud = a new job: ring and vibrate; otherwise quiet (tray only).
 */
export const ringForPush = async (
  push: {
    id: string;
    title: string;
    body: string;
    data: Record<string, string>;
  },
  loud = false,
) => {
  try {
    await notifee.displayNotification({
      id: push.id,
      title: push.title,
      body: push.body,
      data: push.data,
      android: {
        channelId: loud ? JOB_ALERT_CHANNEL_ID : QUIET_CHANNEL_ID,
        smallIcon: 'ic_notification',
        color: '#C9A227',
        pressAction: { id: 'default' },
        autoCancel: true,
      },
      ios: {
        sound: loud ? 'default' : undefined,
        foregroundPresentationOptions: {
          sound: loud,
          badge: true,
          banner: false,
          list: true,
        },
      },
    });
  } catch (err) {
    console.warn('[push] could not ring', err);
  }
};

/** Takes our copy out of the tray once it was opened in the app. */
export const clearPushNotification = (id: string) => {
  notifee.cancelNotification(id).catch(() => {});
};

const dataOf = (value: Record<string, unknown> | undefined) => {
  const data: Record<string, string> = {};
  Object.entries(value ?? {}).forEach(([key, item]) => {
    if (typeof item === 'string') {
      data[key] = item;
    }
  });
  return data;
};

/** Must run once at startup (index.js): notifee needs a background handler. */
export const registerRingBackgroundHandler = () => {
  notifee.onBackgroundEvent(async () => {
    // A tap on our copy opens the app; startPush handles it from there.
  });
};

/**
 * Taps on our own copy in the tray (app open, or opened from it).
 * Returns cleanup.
 */
export const onRingPressed = (
  open: (push: { id: string; data: Record<string, string> }) => void,
): (() => void) => {
  notifee
    .getInitialNotification()
    .then(initial => {
      if (initial?.notification.id) {
        open({
          id: initial.notification.id,
          data: dataOf(initial.notification.data),
        });
      }
    })
    .catch(() => {});
  return notifee.onForegroundEvent(({ type, detail }) => {
    if (type === EventType.PRESS && detail.notification?.id) {
      open({
        id: detail.notification.id,
        data: dataOf(detail.notification.data),
      });
    }
  });
};
