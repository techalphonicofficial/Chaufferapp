/**
 * Firebase Cloud Messaging for the chauffeur app.
 * The token is saved on the API (PUT /v1/driver/me/push-token) while signed in.
 */
import { getApp } from '@react-native-firebase/app';
import {
  AuthorizationStatus,
  getInitialNotification,
  getMessaging,
  getToken,
  onMessage,
  onNotificationOpenedApp,
  onTokenRefresh,
  requestPermission,
  setBackgroundMessageHandler,
} from '@react-native-firebase/messaging';
import { PermissionsAndroid, Platform } from 'react-native';
import {
  useAuthStore,
  useChatStore,
  useJobsStore,
  useNotificationsStore,
  usePushBannerStore,
  useTeamStore,
  useWalletStore,
} from '../store';
import { clearPushNotification, onRingPressed, ringForPush } from './ring';

const messaging = () => getMessaging(getApp());

type RemoteMessage = Parameters<Parameters<typeof onMessage>[1]>[0];

/** Push values as strings (that is what the API sends). */
const stringData = (value: RemoteMessage['data']) => {
  const data: Record<string, string> = {};
  Object.entries(value ?? {}).forEach(([key, item]) => {
    if (typeof item === 'string') {
      data[key] = item;
    }
  });
  return data;
};

/**
 * A push tapped in the system tray (app in the background, or opened from
 * closed): open what data.screen names, like a row of the bell list.
 */
const openTappedPush = (message: RemoteMessage | null) => {
  if (!message?.data) {
    return;
  }
  const data = stringData(message.data);
  usePushBannerStore.getState().openPush({
    id: data.notificationId ?? message.messageId ?? String(Date.now()),
    event: data.event ?? '',
    title: message.notification?.title ?? '',
    body: message.notification?.body ?? '',
    data,
    read: false,
    createdAt: new Date().toISOString(),
  });
};

/** Must run once at startup, outside React (index.js). */
export const registerBackgroundHandler = () => {
  setBackgroundMessageHandler(messaging(), async () => {
    // Android shows the notification itself; the bell refreshes on next open.
  });
};

const askPermission = async (): Promise<boolean> => {
  if (Platform.OS === 'android') {
    if (Platform.Version < 33) {
      return true;
    }
    const result = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
    );
    return result === PermissionsAndroid.RESULTS.GRANTED;
  }
  const status = await requestPermission(messaging());
  return (
    status === AuthorizationStatus.AUTHORIZED ||
    status === AuthorizationStatus.PROVISIONAL
  );
};

/** Asks permission, saves the token, listens for pushes. Returns cleanup. */
export const startPush = (): (() => void) => {
  let stopped = false;

  askPermission()
    .then(() => getToken(messaging()))
    .then(token => {
      if (!stopped && token) {
        console.log('[push] FCM token:', token);
        useAuthStore.getState().savePushToken(token);
      }
    })
    .catch(err => console.warn('[push] token failed', err));

  const offRefresh = onTokenRefresh(messaging(), token => {
    useAuthStore.getState().savePushToken(token);
  });

  // Android shows nothing for a push while the app is open: show our own banner.
  const offMessage = onMessage(messaging(), message => {
    useNotificationsStore.getState().fetchUnread();
    const data: Record<string, string> = {};
    Object.entries(message.data ?? {}).forEach(([key, value]) => {
      if (typeof value === 'string') {
        data[key] = value;
      }
    });
    const event = data.event ?? '';
    // The push only says something changed: reload the jobs at once.
    if (event.startsWith('chauffeur.job_')) {
      useJobsStore.getState().refreshAll();
      if (data.jobId) {
        useJobsStore
          .getState()
          .fetchJob(data.jobId)
          .catch(() => {});
      }
    }
    // Approved / rejected by the office, agreement to sign, or switched off by
    // the Lead: GET me routes by nextStep, so reload it at once.
    if (
      event === 'chauffeur.account_approved' ||
      event === 'chauffeur.account_rejected' ||
      event === 'chauffeur.agreement_to_sign' ||
      event === 'chauffeur.team_paused'
    ) {
      useAuthStore.getState().loadAccount();
    }
    // Lead: a member or a team job changed. A declined job is back in my jobs.
    if (event.startsWith('chauffeur.team_')) {
      if (useAuthStore.getState().account?.chauffeur?.role === 'lead') {
        useTeamStore.getState().refreshTeam();
      }
      if (event.startsWith('chauffeur.team_job_')) {
        useJobsStore.getState().refreshAll();
      }
    }
    // Wallet money changed (credited, owed, paid out …): reload the wallet.
    if (event.startsWith('chauffeur.wallet_')) {
      const wallet = useWalletStore.getState();
      if (!useAuthStore.getState().account?.chauffeur?.lead) {
        wallet.fetchWallet();
        if (wallet.entriesLoaded) {
          wallet.fetchEntries();
        }
        if (wallet.payoutsLoaded && event === 'chauffeur.wallet_payout') {
          wallet.fetchPayouts();
        }
      }
    }
    // A new chat message: load it. When that chat is on screen, that is enough.
    if (event === 'chauffeur.chat_message' && data.jobId) {
      const chat = useChatStore.getState();
      chat.load(data.jobId).catch(() => {});
      if (chat.visibleJobId === data.jobId) {
        return;
      }
    }
    const { title, body } = message.notification ?? {};
    if (title || body) {
      const item = {
        id: data.notificationId ?? message.messageId ?? String(Date.now()),
        event,
        title: title ?? 'Valiant Limo',
        body: body ?? '',
        data,
        read: false,
        createdAt: new Date().toISOString(),
      };
      usePushBannerStore.getState().show(item);
      // A new job (or a reminder of one not accepted yet) rings loud; the
      // other pushes only show the banner and a quiet copy in the tray.
      const waiting =
        event === 'chauffeur.job_reminder' &&
        !!data.jobId &&
        !!useJobsStore.getState().jobs[data.jobId]?.actions.includes('accept');
      ringForPush(item, event === 'chauffeur.job_new' || waiting);
    }
  });

  // Tapped our copy in the tray: open it like "View" on the banner.
  const offRingPress = onRingPressed(({ id, data }) => {
    usePushBannerStore.getState().openPush({
      id,
      event: data.event ?? '',
      title: '',
      body: '',
      data,
      read: false,
      createdAt: new Date().toISOString(),
    });
  });

  // Opened in the app: take our copy out of the tray.
  const offOpened = usePushBannerStore.subscribe((state, previous) => {
    if (state.toOpen && state.toOpen !== previous.toOpen) {
      clearPushNotification(state.toOpen.id);
    }
  });

  // Tapped in the tray: reminders, new jobs … open their screen.
  const offTapped = onNotificationOpenedApp(messaging(), openTappedPush);
  getInitialNotification(messaging())
    .then(openTappedPush)
    .catch(() => {});

  return () => {
    stopped = true;
    offRefresh();
    offMessage();
    offTapped();
    offRingPress();
    offOpened();
  };
};
