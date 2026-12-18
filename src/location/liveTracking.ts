/**
 * Live position sharing (see /docs/driver, "Driving the job" and "Sharing the position").
 *
 * While a job is live (on_the_way, arrived, on_board) the chauffeur's position
 * is written straight to Firebase Realtime Database. Our API only hands out a
 * short-lived Firebase token (POST /v1/driver/jobs/{id}/live).
 *
 * This module runs outside React: it watches the jobs store, so it starts on
 * "On the way", keeps going when the app is in the background (Android
 * foreground service, iOS background location) and starts again by itself when
 * the app restarts during a live job.
 */
import Geolocation, {
  GeolocationResponse,
} from '@react-native-community/geolocation';
import notifee, {
  AndroidForegroundServiceType,
  AndroidImportance,
} from '@notifee/react-native';
import { getApp } from '@react-native-firebase/app';
import {
  getAuth,
  signInWithCustomToken,
  signOut,
} from '@react-native-firebase/auth';
import {
  getDatabase,
  ref,
  serverTimestamp,
  set,
} from '@react-native-firebase/database';
import { Alert, PermissionsAndroid, Platform } from 'react-native';
import { ApiError } from '../api';
import type { Job, JobStatus } from '../store/types';
import { useJobsStore } from '../store/useJobsStore';
import type { LiveAccess } from '../store/useJobsStore';

const LIVE_STATUSES: JobStatus[] = ['on_the_way', 'arrived', 'on_board'];
export const isLiveStatus = (status: JobStatus | undefined) =>
  Boolean(status && LIVE_STATUSES.includes(status));

/** Write about every 5 s while moving. */
const MOVING_INTERVAL_MS = 5000;
/** Standing still: still say "I am here" every 30 s so the map is not stale. */
const STILL_INTERVAL_MS = 30000;
/** Below this speed (m/s) the car counts as standing still. */
const STILL_SPEED = 1;
/** Ask for a new Firebase token this long before the old one runs out. */
const RENEW_BEFORE_MS = 5 * 60000;
/** If /live fails for another reason (network), try again after this. */
const RETRY_MS = 60000;
/** Reload the job now and then: the office may move it on from the admin panel. */
const CHECK_JOB_MS = 2 * 60000;

const CHANNEL_ID = 'live_location';
const NOTIFICATION_ID = 'live_location';

type Session = {
  jobId: string;
  bookingNumber: string;
  access: LiveAccess | null;
  watchId: number | null;
  renewTimer: ReturnType<typeof setTimeout> | null;
  heartbeat: ReturnType<typeof setInterval> | null;
  checkTimer: ReturnType<typeof setInterval> | null;
  lastFix: GeolocationResponse | null;
  lastWriteAt: number;
  stopped: boolean;
};

let session: Session | null = null;
/** Jobs where the office has live tracking off: do not ask again (503). */
const trackingOff = new Set<string>();
/** Jobs where the chauffeur said no to location: do not ask again this run. */
const permissionDenied = new Set<string>();
/** Jobs the API called not_driving: wait a minute before trying again. */
const pausedUntil = new Map<string, number>();

const log = (...args: unknown[]) => console.log('[live]', ...args);

// ---------------------------------------------------------------- permission

let geoConfigured = false;
const configureGeolocation = () => {
  if (geoConfigured) {
    return;
  }
  geoConfigured = true;
  Geolocation.setRNConfiguration({
    skipPermissionRequests: true,
    authorizationLevel: 'whenInUse',
    enableBackgroundLocationUpdates: true,
    locationProvider: 'auto',
  });
};

const PERMISSION_REASON =
  'Your passenger sees your car on a map while you drive to them and during the ride.';

/** Asks for location with a clear reason. True when it can be used. */
const askLocationPermission = async (): Promise<boolean> => {
  configureGeolocation();
  if (Platform.OS === 'android') {
    const fine = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
    if (await PermissionsAndroid.check(fine)) {
      return true;
    }
    // Say why first, then the system asks.
    await new Promise<void>(resolve =>
      Alert.alert(
        'Share your location',
        PERMISSION_REASON,
        [{ text: 'Continue', onPress: () => resolve() }],
        { cancelable: true, onDismiss: () => resolve() },
      ),
    );
    const result = await PermissionsAndroid.request(fine, {
      title: 'Share your location',
      message: PERMISSION_REASON,
      buttonPositive: 'Allow',
      buttonNegative: 'Not now',
    });
    return result === PermissionsAndroid.RESULTS.GRANTED;
  }
  return new Promise(resolve => {
    Geolocation.requestAuthorization(
      () => resolve(true),
      () => resolve(false),
    );
  });
};

// ------------------------------------------------------------ foreground service

let serviceRunnerRegistered = false;
let releaseService: (() => void) | null = null;

/**
 * Android needs a foreground service to keep the position coming when the
 * app is in the background. Call once at startup (index.js).
 */
export const registerLiveTrackingService = () => {
  if (Platform.OS !== 'android' || serviceRunnerRegistered) {
    return;
  }
  serviceRunnerRegistered = true;
  notifee.registerForegroundService(
    () =>
      new Promise<void>(resolve => {
        releaseService = resolve;
      }),
  );
};

const startForegroundService = async (bookingNumber: string) => {
  if (Platform.OS !== 'android') {
    return;
  }
  try {
    await notifee.createChannel({
      id: CHANNEL_ID,
      name: 'Location sharing',
      importance: AndroidImportance.LOW,
    });
    await notifee.displayNotification({
      id: NOTIFICATION_ID,
      title: 'Valiant Limo',
      body: `Sharing your location for trip ${bookingNumber}`,
      android: {
        channelId: CHANNEL_ID,
        asForegroundService: true,
        foregroundServiceTypes: [
          AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_LOCATION,
        ],
        ongoing: true,
        onlyAlertOnce: true,
        smallIcon: 'ic_notification',
        color: '#C9A227',
        pressAction: { id: 'default' },
      },
    });
  } catch (err) {
    log('foreground service failed', err);
  }
};

const stopForegroundService = async () => {
  if (Platform.OS !== 'android') {
    return;
  }
  try {
    await notifee.stopForegroundService();
    await notifee.cancelNotification(NOTIFICATION_ID);
  } catch {
    // Already stopped.
  }
  releaseService?.();
  releaseService = null;
};

// ------------------------------------------------------------------ firebase

const firebaseSignIn = async (access: LiveAccess) => {
  await signInWithCustomToken(getAuth(getApp()), access.token);
};

const firebaseSignOut = async () => {
  try {
    const auth = getAuth(getApp());
    if (auth.currentUser) {
      await signOut(auth);
    }
  } catch {
    // Not signed in.
  }
};

/** Heading in degrees from one point to the next (when the GPS gives none). */
const bearing = (from: GeolocationResponse, to: GeolocationResponse) => {
  const rad = Math.PI / 180;
  const lat1 = from.coords.latitude * rad;
  const lat2 = to.coords.latitude * rad;
  const dLng = (to.coords.longitude - from.coords.longitude) * rad;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (Math.atan2(y, x) / rad + 360) % 360;
};

const validNumber = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** Exactly { lat, lng, heading, speed, at }: the database rules reject anything else. */
const writePosition = async (s: Session, fix: GeolocationResponse) => {
  if (!s.access || s.stopped) {
    return;
  }
  const previous = s.lastFix;
  const heading = validNumber(fix.coords.heading)
    ? (fix.coords.heading as number)
    : previous
    ? bearing(previous, fix)
    : 0;
  const speed = validNumber(fix.coords.speed)
    ? (fix.coords.speed as number)
    : 0;
  s.lastWriteAt = Date.now();
  try {
    const db = getDatabase(getApp(), s.access.databaseUrl);
    await set(ref(db, s.access.path), {
      lat: Number(fix.coords.latitude),
      lng: Number(fix.coords.longitude),
      heading: Math.round(heading * 10) / 10,
      speed: Math.round(speed * 10) / 10,
      at: serverTimestamp(),
    });
  } catch (err) {
    log('write failed', err);
  }
};

const onFix = (s: Session, fix: GeolocationResponse) => {
  if (s.stopped) {
    return;
  }
  const moving = validNumber(fix.coords.speed)
    ? (fix.coords.speed as number) >= STILL_SPEED
    : true;
  const wait = moving ? MOVING_INTERVAL_MS : STILL_INTERVAL_MS;
  if (Date.now() - s.lastWriteAt >= wait) {
    writePosition(s, fix);
  }
  // Keep the newest fix for the heading and the heartbeat, even when skipped.
  if (
    !s.lastFix ||
    s.lastFix.coords.latitude !== fix.coords.latitude ||
    s.lastFix.coords.longitude !== fix.coords.longitude
  ) {
    s.lastFix = fix;
  }
};

const startWatching = (s: Session) => {
  configureGeolocation();
  s.watchId = Geolocation.watchPosition(
    fix => onFix(s, fix),
    err => log('gps error', err?.message),
    {
      enableHighAccuracy: true,
      distanceFilter: 25,
      interval: MOVING_INTERVAL_MS,
      fastestInterval: MOVING_INTERVAL_MS,
      maximumAge: 10000,
    },
  );
  // Standing still sends no new fixes: repeat the last one now and then.
  s.heartbeat = setInterval(() => {
    if (s.lastFix && Date.now() - s.lastWriteAt >= STILL_INTERVAL_MS) {
      writePosition(s, s.lastFix);
    }
  }, STILL_INTERVAL_MS);
};

// ------------------------------------------------------------------ session

/**
 * Gets a token. false = live tracking cannot run for this job (office has it
 * off, or the job is not live). Network trouble retries and returns true.
 */
const renewAccess = async (s: Session): Promise<boolean> => {
  if (s.stopped) {
    return false;
  }
  if (s.renewTimer) {
    clearTimeout(s.renewTimer);
    s.renewTimer = null;
  }
  const scheduleRetry = () => {
    if (!s.stopped) {
      s.renewTimer = setTimeout(() => renewAccess(s), RETRY_MS);
    }
  };

  let access: LiveAccess;
  try {
    access = await useJobsStore.getState().requestLive(s.jobId);
  } catch (err) {
    if (err instanceof ApiError && err.code === 'live_tracking_off') {
      // The office has not switched it on: drive normally, no error.
      trackingOff.add(s.jobId);
      stopSharing();
      return false;
    }
    if (
      err instanceof ApiError &&
      (err.code === 'not_driving' || err.status === 404)
    ) {
      // The job is not live any more: reload it, the store decides the rest.
      pausedUntil.set(s.jobId, Date.now() + RETRY_MS);
      useJobsStore
        .getState()
        .fetchJob(s.jobId)
        .catch(() => {});
      stopSharing();
      return false;
    }
    scheduleRetry();
    // Network trouble: keep going, positions are written once a token comes.
    return true;
  }
  if (s.stopped) {
    return false;
  }

  try {
    await firebaseSignIn(access);
  } catch (err) {
    log('firebase sign-in failed', err);
    scheduleRetry();
    // Network trouble: keep going, positions are written once a token comes.
    return true;
  }
  s.access = access;
  const renewIn = Math.max(
    new Date(access.expiresAt).getTime() - Date.now() - RENEW_BEFORE_MS,
    RETRY_MS,
  );
  s.renewTimer = setTimeout(() => {
    // Check the job is still live before asking for a new token.
    useJobsStore
      .getState()
      .fetchJob(s.jobId)
      .then(job => {
        if (job && isLiveStatus(job.status)) {
          renewAccess(s);
        }
      })
      .catch(() => {
        // 404 removes the job from the store, which stops sharing.
        if (session === s) {
          renewAccess(s);
        }
      });
  }, renewIn);
  return true;
};

const startSharing = async (job: Job) => {
  if (session && session.jobId === job.id) {
    return;
  }
  if (session) {
    await stopSharing();
  }
  if (
    trackingOff.has(job.id) ||
    permissionDenied.has(job.id) ||
    (pausedUntil.get(job.id) ?? 0) > Date.now()
  ) {
    return;
  }
  const s: Session = {
    jobId: job.id,
    bookingNumber: job.bookingNumber,
    access: null,
    watchId: null,
    renewTimer: null,
    heartbeat: null,
    checkTimer: null,
    lastFix: null,
    lastWriteAt: 0,
    stopped: false,
  };
  session = s;
  log('start', job.bookingNumber);

  // Token first: when the office has it off, never ask for location.
  const ok = await renewAccess(s);
  if (!ok || s.stopped) {
    return;
  }
  const allowed = await askLocationPermission();
  if (s.stopped) {
    return;
  }
  if (!allowed) {
    permissionDenied.add(job.id);
    stopSharing();
    return;
  }
  await startForegroundService(job.bookingNumber);
  if (s.stopped) {
    stopForegroundService();
    return;
  }
  startWatching(s);
  // A 404 or a new status lands in the jobs store, which stops sharing.
  s.checkTimer = setInterval(() => {
    useJobsStore
      .getState()
      .fetchJob(s.jobId)
      .catch(() => {});
  }, CHECK_JOB_MS);
};

/** Stops GPS, the background service and the map sign-in (not the app login). */
export const stopSharing = async () => {
  const s = session;
  if (!s) {
    return;
  }
  session = null;
  s.stopped = true;
  log('stop', s.bookingNumber);
  if (s.watchId !== null) {
    Geolocation.clearWatch(s.watchId);
  }
  if (s.renewTimer) {
    clearTimeout(s.renewTimer);
  }
  if (s.heartbeat) {
    clearInterval(s.heartbeat);
  }
  if (s.checkTimer) {
    clearInterval(s.checkTimer);
  }
  await stopForegroundService();
  await firebaseSignOut();
};

/** Looks at the jobs we know and starts or stops sharing to match. */
const syncWithJobs = (jobs: Record<string, Job>) => {
  if (session) {
    const current = jobs[session.jobId];
    // Gone (404, signed out) or no longer live: stop.
    if (!current || !isLiveStatus(current.status) || current.bookingCancelled) {
      stopSharing();
    } else {
      return;
    }
  }
  const live = Object.values(jobs).find(
    job => isLiveStatus(job.status) && !job.bookingCancelled,
  );
  if (live) {
    startSharing(live);
  }
};

let started = false;

/**
 * Call once at startup. From then on sharing follows the jobs store: it starts
 * after "On the way", and again after a restart as soon as the live job loads.
 */
export const startLiveTracking = () => {
  if (started) {
    return;
  }
  started = true;
  useJobsStore.subscribe((state, previous) => {
    if (state.jobs !== previous.jobs) {
      syncWithJobs(state.jobs);
    }
  });
  syncWithJobs(useJobsStore.getState().jobs);
};

/** After a restart: load today's jobs so a live one starts sharing again. */
export const resumeLiveTracking = () => {
  useJobsStore
    .getState()
    .fetchJobs('today')
    .catch(() => {});
};
