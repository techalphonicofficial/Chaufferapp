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
import {
  Alert,
  AppState,
  Linking,
  PermissionsAndroid,
  Platform,
} from 'react-native';
import { ApiError } from '../api';
import type { Job, JobStatus } from '../store/types';
import { useJobsStore } from '../store/useJobsStore';
import type { LiveAccess } from '../store/useJobsStore';
import { useLiveShareStore } from '../store/useLiveShareStore';
import type { LiveShareStatus } from '../store/useLiveShareStore';
import { bearingBetween, metresBetween } from './geo';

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
/** Anything that failed (network, office setup, GPS off) is tried again after this. */
const RETRY_MS = 20000;
/** A renewed token never sooner than this. */
const MIN_RENEW_MS = 60000;
/** A write with no answer for this long: the phone has no internet. */
const NO_ANSWER_MS = 20000;
/** Less than this (metres) between two positions is GPS noise, not driving. */
const NOISE_M = 4;
/** Faster than this (m/s, 250 km/h) is a GPS jump, not a speed. */
const MAX_SPEED = 70;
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
  gpsTimer: ReturnType<typeof setTimeout> | null;
  lastFix: GeolocationResponse | null;
  heading: number;
  speed: number;
  lastWriteAt: number;
  /** When the oldest write without an answer was sent. */
  waitingSince: number | null;
  stopped: boolean;
};

let session: Session | null = null;
/** Jobs where the chauffeur said no to location: ask again only from the button or after they allow it. */
const permissionDenied = new Set<string>();
/** Jobs that could not start: wait a moment before trying again. */
const pausedUntil = new Map<string, number>();
let restartTimer: ReturnType<typeof setTimeout> | null = null;

const log = (...args: unknown[]) => console.log('[live]', ...args);

const show = (status: LiveShareStatus, detail: string | null = null) =>
  useLiveShareStore.setState({ status, detail });

const errorCode = (err: unknown): string => {
  const e = err as { code?: unknown; message?: unknown } | null;
  return String(e?.code ?? e?.message ?? err ?? 'unknown').slice(0, 80);
};
const isNetworkError = (err: unknown) =>
  /network|timeout|unavailable/i.test(errorCode(err));

// ---------------------------------------------------------------- permission

let geoConfigured = false;
const configureGeolocation = () => {
  if (geoConfigured) {
    return;
  }
  geoConfigured = true;
  Geolocation.setRNConfiguration({
    skipPermissionRequests: true,
    // iPhone: only "always" makes this library keep the position coming while
    // another app (Google Maps) is in front. "While using" is enough as answer.
    authorizationLevel: 'always',
    enableBackgroundLocationUpdates: true,
    locationProvider: 'auto',
  });
};

const PERMISSION_REASON =
  'Your passenger sees your car on a map while you drive to them and during the ride.';

type LocationAnswer = 'allowed' | 'approximate' | 'denied';

/** iPhone: the question was asked since the app started. */
let askedOnIos = false;

/**
 * The iPhone answers requestAuthorization only when the permission changes: a
 * second trip would wait for ever. So the second time a position is asked for,
 * which fails at once with code 1 when location is not allowed.
 */
const isAllowedOnIos = () =>
  new Promise<LocationAnswer>(resolve =>
    Geolocation.getCurrentPosition(
      () => resolve('allowed'),
      err => resolve(err?.code === 1 ? 'denied' : 'allowed'),
      { enableHighAccuracy: false, timeout: 3000, maximumAge: 600000 },
    ),
  );

/** Asks for location with a clear reason. */
const askLocationPermission = async (): Promise<LocationAnswer> => {
  configureGeolocation();
  if (Platform.OS === 'android') {
    const fine = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
    const coarse = PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION;
    if (await PermissionsAndroid.check(fine)) {
      return 'allowed';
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
    // Android 12+ needs both in one question, else "Precise" cannot be chosen.
    const result = await PermissionsAndroid.requestMultiple([fine, coarse]);
    const granted = PermissionsAndroid.RESULTS.GRANTED;
    if (result[fine] === granted) {
      return 'allowed';
    }
    return result[coarse] === granted ? 'approximate' : 'denied';
  }
  if (askedOnIos) {
    return isAllowedOnIos();
  }
  askedOnIos = true;
  return new Promise(resolve => {
    Geolocation.requestAuthorization(
      () => resolve('allowed'),
      () => resolve('denied'),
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

const pointOf = (fix: GeolocationResponse) => ({
  lat: Number(fix.coords.latitude),
  lng: Number(fix.coords.longitude),
});

/**
 * Speed and direction of the car. Many Android phones send 0 for both when they
 * do not know them, so they are worked out from the last two positions then.
 */
const updateMotion = (s: Session, fix: GeolocationResponse) => {
  const previous = s.lastFix;
  const moved = previous ? metresBetween(pointOf(previous), pointOf(fix)) : 0;
  const seconds = previous ? (fix.timestamp - previous.timestamp) / 1000 : 0;
  const gpsSpeed = fix.coords.speed;
  const gpsHeading = fix.coords.heading;
  if (typeof gpsSpeed === 'number' && gpsSpeed > 0) {
    s.speed = gpsSpeed;
  } else {
    s.speed =
      moved > NOISE_M && seconds > 0 ? Math.min(moved / seconds, MAX_SPEED) : 0;
  }
  // Standing still keeps the last direction: the car must not spin on the map.
  if (s.speed >= STILL_SPEED) {
    if (typeof gpsHeading === 'number' && gpsHeading > 0) {
      s.heading = gpsHeading % 360;
    } else if (previous && moved > NOISE_M) {
      s.heading = bearingBetween(pointOf(previous), pointOf(fix));
    }
  }
};

/** Exactly { lat, lng, heading, speed, at }: the database rules reject anything else. */
const writePosition = async (s: Session, fix: GeolocationResponse) => {
  if (!s.access || s.stopped) {
    return;
  }
  s.lastWriteAt = Date.now();
  s.waitingSince = s.waitingSince ?? s.lastWriteAt;
  try {
    const db = getDatabase(getApp(), s.access.databaseUrl);
    await set(ref(db, s.access.path), {
      lat: Number(fix.coords.latitude),
      lng: Number(fix.coords.longitude),
      heading: Math.round(s.heading * 10) / 10,
      speed: Math.round(s.speed * 10) / 10,
      at: serverTimestamp(),
    });
    if (!s.stopped) {
      s.waitingSince = null;
      useLiveShareStore.setState({
        status: 'sharing',
        detail: null,
        lastSentAt: Date.now(),
      });
    }
  } catch (err) {
    log('write failed', err);
    if (!s.stopped) {
      s.waitingSince = null;
      // The rules said no, or the sign-in ended: get a fresh one.
      show('refused', errorCode(err));
      s.access = null;
      retryAccess(s);
    }
  }
};

const onFix = (s: Session, fix: GeolocationResponse) => {
  if (s.stopped) {
    return;
  }
  if (s.gpsTimer) {
    clearTimeout(s.gpsTimer);
    s.gpsTimer = null;
  }
  updateMotion(s, fix);
  useLiveShareStore.setState({
    position: { ...pointOf(fix), heading: s.heading, speed: s.speed },
  });
  const moving = s.speed >= STILL_SPEED;
  const wait = moving ? MOVING_INTERVAL_MS : STILL_INTERVAL_MS;
  // A little early is fine: fixes do not come exactly every 5 s.
  if (Date.now() - s.lastWriteAt >= wait - 500) {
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

const startGps = (s: Session) => {
  if (s.stopped) {
    return;
  }
  const onError = (err: { code?: number; message?: string }) => {
    log('gps error', err?.code, err?.message);
    if (s.stopped) {
      return;
    }
    if (err?.code === 1) {
      permissionDenied.add(s.jobId);
      stopSharing();
      show('no_permission');
      return;
    }
    // 3 = no position in time: the watch goes on by itself.
    if (err?.code !== 2) {
      return;
    }
    show('gps_off', err.message ?? null);
    // A tunnel: the watch goes on and a new fix clears this timer. Location
    // switched off: Android ended the watch, so start it again.
    if (!s.gpsTimer) {
      s.gpsTimer = setTimeout(() => {
        s.gpsTimer = null;
        if (s.watchId !== null) {
          Geolocation.clearWatch(s.watchId);
          s.watchId = null;
        }
        startGps(s);
      }, RETRY_MS);
    }
  };
  s.watchId = Geolocation.watchPosition(fix => onFix(s, fix), onError, {
    enableHighAccuracy: true,
    distanceFilter: 5,
    interval: MOVING_INTERVAL_MS,
    fastestInterval: MOVING_INTERVAL_MS / 2,
    maximumAge: 10000,
  });
  // Indoors the first exact position can take minutes: begin with a rough one.
  // Not on the iPhone: there this call ends the watch, and the car stands still.
  if (!s.lastFix && Platform.OS === 'android') {
    Geolocation.getCurrentPosition(
      fix => {
        if (!s.lastFix) {
          onFix(s, fix);
        }
      },
      err => log('first position', err?.code, err?.message),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 },
    );
  }
};

const startWatching = (s: Session) => {
  configureGeolocation();
  if (s.access) {
    show('waiting_gps');
  }
  startGps(s);
  s.heartbeat = setInterval(() => {
    if (s.waitingSince && Date.now() - s.waitingSince > NO_ANSWER_MS) {
      show('no_network');
    }
    // Standing still sends no new fixes: repeat the last one now and then.
    // Not while the GPS is gone: an old position must not look new.
    if (
      s.lastFix &&
      !s.gpsTimer &&
      Date.now() - s.lastWriteAt >= STILL_INTERVAL_MS
    ) {
      s.speed = 0;
      writePosition(s, s.lastFix);
    }
  }, 10000);
};

// ------------------------------------------------------------------ session

/** Tries for a new sign-in in a moment. */
const retryAccess = (s: Session) => {
  if (s.stopped) {
    return;
  }
  if (s.renewTimer) {
    clearTimeout(s.renewTimer);
  }
  s.renewTimer = setTimeout(() => renewAccess(s), RETRY_MS);
};

/** This job cannot share now (office setup, status): look at it again in a moment. */
const pauseJob = (jobId: string) => {
  pausedUntil.set(jobId, Date.now() + RETRY_MS);
  if (restartTimer) {
    clearTimeout(restartTimer);
  }
  restartTimer = setTimeout(() => {
    restartTimer = null;
    syncWithJobs(useJobsStore.getState().jobs);
  }, RETRY_MS + 500);
};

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
  let access: LiveAccess;
  try {
    access = await useJobsStore.getState().requestLive(s.jobId);
  } catch (err) {
    if (err instanceof ApiError && err.code === 'live_tracking_off') {
      // The office has not switched it on: drive normally. They may do it
      // during the trip, so keep looking.
      stopSharing();
      show('off');
      pauseJob(s.jobId);
      return false;
    }
    if (
      err instanceof ApiError &&
      (err.code === 'not_driving' || err.status === 404)
    ) {
      // The job is not live any more: reload it, the store decides the rest.
      stopSharing();
      pauseJob(s.jobId);
      useJobsStore
        .getState()
        .fetchJob(s.jobId)
        .catch(() => {});
      return false;
    }
    log('no access', err);
    if (!s.access) {
      show('no_network', errorCode(err));
    }
    retryAccess(s);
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
    if (!s.access) {
      show(isNetworkError(err) ? 'no_network' : 'refused', errorCode(err));
    }
    retryAccess(s);
    // Network trouble: keep going, positions are written once a token comes.
    return true;
  }
  if (s.stopped) {
    return false;
  }
  const first = !s.access;
  s.access = access;
  if (first) {
    if (s.lastFix) {
      // Positions were already coming: put the car on the map at once.
      writePosition(s, s.lastFix);
    } else {
      show('waiting_gps');
    }
  }
  const renewIn = Math.max(
    new Date(access.expiresAt).getTime() - Date.now() - RENEW_BEFORE_MS,
    MIN_RENEW_MS,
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
    gpsTimer: null,
    lastFix: null,
    heading: 0,
    speed: 0,
    lastWriteAt: 0,
    waitingSince: null,
    stopped: false,
  };
  session = s;
  log('start', job.bookingNumber);
  useLiveShareStore.setState({
    jobId: job.id,
    status: 'connecting',
    detail: null,
    lastSentAt: null,
    position: null,
  });

  // Token first: when the office has it off, never ask for location.
  const ok = await renewAccess(s);
  if (!ok || s.stopped) {
    return;
  }
  const answer = await askLocationPermission();
  if (s.stopped) {
    return;
  }
  if (answer !== 'allowed') {
    permissionDenied.add(job.id);
    stopSharing();
    show(answer === 'approximate' ? 'approximate' : 'no_permission');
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
  useLiveShareStore.setState({ status: 'idle', detail: null, position: null });
  if (s.gpsTimer) {
    clearTimeout(s.gpsTimer);
  }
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

/** Location was allowed in the phone's settings: start without a tap. */
const checkPermissionAgain = async () => {
  if (permissionDenied.size === 0 || Platform.OS !== 'android') {
    return;
  }
  const allowed = await PermissionsAndroid.check(
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
  );
  if (allowed) {
    permissionDenied.clear();
    pausedUntil.clear();
    syncWithJobs(useJobsStore.getState().jobs);
  }
};

/** The "Try again" / "Allow location" button on the job screen. */
export const retrySharing = async () => {
  const { status } = useLiveShareStore.getState();
  if (status === 'no_permission' || status === 'approximate') {
    const answer = await askLocationPermission();
    if (answer !== 'allowed') {
      // The phone does not ask any more: only its settings can change it.
      show(answer === 'approximate' ? 'approximate' : 'no_permission');
      Linking.openSettings().catch(() => {});
      return;
    }
  }
  permissionDenied.clear();
  pausedUntil.clear();
  await stopSharing();
  syncWithJobs(useJobsStore.getState().jobs);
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
  AppState.addEventListener('change', state => {
    if (state === 'active') {
      checkPermissionAgain().catch(() => {});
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
