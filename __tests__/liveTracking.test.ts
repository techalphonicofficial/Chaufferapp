/** Position sharing: what goes wrong on the road must be shown and tried again. */
import { PermissionsAndroid, Platform } from 'react-native';
import Geolocation from '@react-native-community/geolocation';
import { set } from '@react-native-firebase/database';
import { ApiError } from '../src/api';
import { retrySharing, startLiveTracking } from '../src/location/liveTracking';
import { useJobsStore, useLiveShareStore } from '../src/store';
import type { Job } from '../src/store';

const access = {
  token: 't',
  databaseUrl: 'https://x.firebaseio.com',
  projectId: 'p',
  path: 'live/trips/1',
  expiresAt: '2099-01-01T00:00:00Z',
};
const requestLive = jest.fn();
const fetchJob = jest.fn(async () => null);
const job = { id: 'j1', bookingNumber: 'VL1', status: 'on_the_way' } as Job;
const watch = Geolocation.watchPosition as jest.Mock;
const written = set as jest.Mock;
const share = () => useLiveShareStore.getState();

const flush = async (ms = 0) => {
  await jest.advanceTimersByTimeAsync(ms);
};
const fix = (lat: number, lng: number, over = {}) => ({
  timestamp: Date.now(),
  coords: {
    latitude: lat,
    longitude: lng,
    speed: 0,
    heading: 0,
    accuracy: 5,
    altitude: 0,
    altitudeAccuracy: 0,
    ...over,
  },
});
const lastWatch = () => watch.mock.calls[watch.mock.calls.length - 1];
const useJob = (value: Job | null) =>
  useJobsStore.setState({ jobs: value ? { [value.id]: value } : {} });

beforeAll(() => {
  jest.useFakeTimers();
  Object.defineProperty(Platform, 'OS', { get: () => 'android' });
  jest.spyOn(console, 'log').mockImplementation(() => {});
  useJobsStore.setState({ requestLive, fetchJob } as never);
  startLiveTracking();
});
beforeEach(() => {
  jest.clearAllMocks();
  written.mockResolvedValue(undefined);
  requestLive.mockResolvedValue(access);
  jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(true);
});
afterEach(async () => {
  useJob(null);
  await flush(30000);
});

test('shares, and works out speed and direction when the phone gives none', async () => {
  useJob(job);
  await flush();
  expect(share().status).toBe('waiting_gps');
  const onFix = lastWatch()[0];
  onFix(fix(28.6, 77.36));
  await flush(5000);
  onFix(fix(28.6, 77.3605)); // about 49 m east in 5 s
  await flush();
  expect(share().status).toBe('sharing');
  const sent = written.mock.calls[1][1];
  expect(Object.keys(sent).sort()).toEqual([
    'at',
    'heading',
    'lat',
    'lng',
    'speed',
  ]);
  expect(sent.speed).toBeGreaterThan(8);
  expect(sent.heading).toBeCloseTo(90, 0);
  // Stopped at a light: the car keeps its direction.
  await flush(41000);
  expect(written.mock.calls[2][1]).toMatchObject({
    speed: 0,
    heading: sent.heading,
  });
});

test('starts by itself when the office switches live tracking on during the trip', async () => {
  requestLive.mockRejectedValueOnce(
    new ApiError('off', 503, null, 'live_tracking_off'),
  );
  useJob(job);
  await flush();
  expect(share().status).toBe('off');
  expect(watch).not.toHaveBeenCalled();
  await flush(21000);
  expect(watch).toHaveBeenCalledTimes(1);
  expect(share().status).toBe('waiting_gps');
});

test('a refused write is shown and a new sign-in is made', async () => {
  written.mockRejectedValueOnce({ code: 'database/permission-denied' });
  useJob(job);
  await flush();
  lastWatch()[0](fix(28.6, 77.36));
  await flush();
  expect(share()).toMatchObject({
    status: 'refused',
    detail: 'database/permission-denied',
  });
  await flush(20000);
  expect(requestLive).toHaveBeenCalledTimes(2);
  expect(share().status).toBe('sharing');
});

test('GPS switched off: says so, sends no old position, starts again', async () => {
  useJob(job);
  await flush();
  const [onFix, onError] = lastWatch();
  onFix(fix(28.6, 77.36));
  await flush();
  onError({ code: 2, message: 'off' });
  expect(share().status).toBe('gps_off');
  const before = written.mock.calls.length;
  await flush(19000);
  expect(written.mock.calls.length).toBe(before);
  await flush(2000);
  expect(watch).toHaveBeenCalledTimes(2);
  lastWatch()[0](fix(28.61, 77.36));
  await flush();
  expect(share().status).toBe('sharing');
});

test('location refused first, allowed later with the button', async () => {
  (PermissionsAndroid.check as jest.Mock).mockResolvedValue(false);
  const ask = jest.spyOn(PermissionsAndroid, 'requestMultiple');
  const answer = (fine: string, coarse: string) =>
    ask.mockResolvedValueOnce({
      'android.permission.ACCESS_FINE_LOCATION': fine,
      'android.permission.ACCESS_COARSE_LOCATION': coarse,
    } as never);
  const { Alert } = require('react-native');
  jest
    .spyOn(Alert, 'alert')
    .mockImplementation(((
      _t: string,
      _m: string,
      buttons: { onPress: () => void }[],
    ) => buttons[0].onPress()) as never);
  answer('denied', 'granted');
  useJob(job);
  await flush();
  expect(share().status).toBe('approximate');
  answer('granted', 'granted');
  (PermissionsAndroid.check as jest.Mock)
    .mockResolvedValueOnce(false)
    .mockResolvedValue(true);
  await retrySharing();
  await flush();
  expect(share().status).toBe('waiting_gps');
});

test('iPhone: the second trip shares too, and nothing ends the watch', async () => {
  Object.defineProperty(Platform, 'OS', { get: () => 'ios' });
  const ask = Geolocation.requestAuthorization as jest.Mock;
  const once = Geolocation.getCurrentPosition as jest.Mock;
  // Like the real one: it answers only when the permission changes.
  ask.mockImplementationOnce((ok: () => void) => ok());
  once.mockImplementation((ok: (value: unknown) => void) =>
    ok(fix(28.6, 77.36)),
  );
  useJob(job);
  await flush();
  expect(watch).toHaveBeenCalledTimes(1);
  expect(once).not.toHaveBeenCalled();
  useJob({ ...job, id: 'j2' });
  await flush();
  expect(ask).toHaveBeenCalledTimes(1);
  expect(watch).toHaveBeenCalledTimes(2);
  // Only to look at the permission, before the watch starts.
  expect(once).toHaveBeenCalledTimes(1);
  expect(once.mock.invocationCallOrder[0]).toBeLessThan(
    watch.mock.invocationCallOrder[1],
  );
  lastWatch()[0](fix(28.61, 77.36));
  await flush();
  expect(share()).toMatchObject({ jobId: 'j2', status: 'sharing' });
  Object.defineProperty(Platform, 'OS', { get: () => 'android' });
});
