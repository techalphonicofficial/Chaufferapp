/**
 * The app's API flows against a fake server (no real network).
 */
import { dollarsToCents, formatMoney } from '../src/api';
import {
  notificationTarget,
  useAuthStore,
  useDocumentsStore,
  useJobsStore,
  useNotificationsStore,
} from '../src/store';
import type { AccountInfo, NextStep } from '../src/store';

type Call = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
};

const calls: Call[] = [];
let respond: (call: Call) => { status: number; body?: unknown };

const json = (status: number, body?: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => (body === undefined ? '' : 'application/json') },
  json: async () => body,
  text: async () => '',
  blob: async () => new Blob(['file-bytes']),
});

beforeEach(() => {
  calls.length = 0;
  (globalThis as { fetch: unknown }).fetch = jest.fn(
    async (url: string, init?: RequestInit) => {
      if (url.startsWith('file://')) {
        return json(200, {});
      }
      const call: Call = {
        url,
        method: init?.method ?? 'GET',
        headers: (init?.headers ?? {}) as Record<string, string>,
        body:
          typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body,
      };
      calls.push(call);
      const { status, body } = respond(call);
      return json(status, body);
    },
  );
  useAuthStore.getState().clearSession();
  useJobsStore.getState().reset();
  useNotificationsStore.getState().reset();
});

const account: AccountInfo = {
  id: 'a1',
  type: 'chauffeur',
  name: null,
  email: null,
  emailVerified: false,
  phone: '+14165551234',
  phoneVerified: true,
  avatarUrl: null,
  signInMethods: ['phone'],
  chauffeur: {
    approvalStatus: 'pending',
    rejectionReason: null,
    dutyStatus: 'off',
  },
  createdAt: '2026-12-12T00:00:00.000Z',
};

const session = (n: number, nextStep: NextStep = 'ready') => ({
  accessToken: `access-${n}`,
  refreshToken: `refresh-${n}`,
  expiresIn: 900,
  isNewAccount: n === 1,
  account,
  nextStep,
});

test('phone sign-in: send code, verify, tokens saved, nextStep kept', async () => {
  respond = call =>
    call.url.endsWith('/v1/driver/auth/otp/send')
      ? {
          status: 200,
          body: {
            otpId: 'otp-1',
            phone: '+14165551234',
            channel: 'sms',
            expiresInSeconds: 300,
            resendInSeconds: 60,
            codeLength: 6,
            devCode: '903061',
          },
        }
      : { status: 200, body: session(1, 'complete_profile') };

  const otp = await useAuthStore.getState().sendOtp('+1 416 555 1234');
  expect(otp?.devCode).toBe('903061');
  expect(calls[0].body).toEqual({ phone: '+1 416 555 1234', channel: 'sms' });
  expect(calls[0].headers.Authorization).toBeUndefined();

  expect(await useAuthStore.getState().verifyOtp('903061')).toBe(true);
  expect(calls[1].url).toMatch(/\/v1\/driver\/auth\/otp\/verify$/);
  expect(calls[1].body).toMatchObject({ otpId: 'otp-1', code: '903061' });
  expect(
    (calls[1].body as { device: { platform: string } }).device.platform,
  ).toBeTruthy();

  const state = useAuthStore.getState();
  expect(state.isAuthenticated).toBe(true);
  expect(state.refreshToken).toBe('refresh-1');
  expect(state.nextStep).toBe('complete_profile');
});

test('wrong code shows the attempts left', async () => {
  useAuthStore.setState({
    otpSession: {
      otpId: 'otp-1',
      purpose: 'sign_in',
      phone: '+1',
      channel: 'sms',
      expiresInSeconds: 300,
      resendInSeconds: 60,
      codeLength: 6,
      sentAt: 0,
    },
  });
  respond = () => ({
    status: 400,
    body: {
      error: {
        code: 'otp_invalid',
        message: 'The code is not correct.',
        details: { attemptsLeft: 3 },
      },
    },
  });
  expect(await useAuthStore.getState().verifyOtp('111111')).toBe(false);
  expect(useAuthStore.getState().error).toBe('Wrong code. 3 tries left.');
});

test('expired access token: one refresh for parallel requests, then retry', async () => {
  useAuthStore.setState({ ...session(1), isAuthenticated: true });
  const { setAuthToken, setRefreshToken } = require('../src/api');
  setAuthToken('access-1');
  setRefreshToken('refresh-1');

  respond = call => {
    if (call.url.endsWith('/v1/driver/auth/refresh')) {
      return { status: 200, body: session(2) };
    }
    if (call.headers.Authorization === 'Bearer access-1') {
      return {
        status: 401,
        body: { error: { code: 'token_expired', message: 'Expired' } },
      };
    }
    return {
      status: 200,
      body: {
        data: [],
        nextCursor: null,
        counts: { new: 2, today: 1, upcoming: 0 },
      },
    };
  };

  await Promise.all([
    useJobsStore.getState().fetchJobs('new'),
    useJobsStore.getState().fetchJobs('today'),
  ]);

  const refreshes = calls.filter(call => call.url.endsWith('/auth/refresh'));
  expect(refreshes).toHaveLength(1);
  expect(refreshes[0].body).toEqual({ refreshToken: 'refresh-1' });
  expect(useAuthStore.getState().refreshToken).toBe('refresh-2');
  expect(useJobsStore.getState().counts).toEqual({
    new: 2,
    today: 1,
    upcoming: 0,
  });
});

test('account_not_ready moves the app to the step the API names', async () => {
  useAuthStore.setState({ ...session(1), isAuthenticated: true });
  require('../src/api').setAuthToken('access-1');
  respond = () => ({
    status: 403,
    body: {
      error: {
        code: 'account_not_ready',
        message: 'Not approved',
        details: { nextStep: 'awaiting_approval' },
      },
    },
  });
  await useJobsStore.getState().fetchJobs('new');
  expect(useAuthStore.getState().nextStep).toBe('awaiting_approval');
});

test('drive step errors use the times from details', async () => {
  require('../src/api').setAuthToken('access-1');
  respond = () => ({
    status: 409,
    body: {
      error: {
        code: 'too_early_to_start',
        message: 'Too early',
        details: { startFrom: '2026-12-14T15:00:00.000Z' },
      },
    },
  });
  const result = await useJobsStore.getState().setStatus('job-1', 'on_the_way');
  expect(result.ok).toBe(false);
  expect(!result.ok && result.message).toBe(
    'You can start this job from Mon, Dec 14 • 10:00 AM.',
  );
  expect(calls[0].body).toEqual({ status: 'on_the_way' });
});

test('finishing a job sends tolls and parking in cents', async () => {
  require('../src/api').setAuthToken('access-1');
  respond = call =>
    call.url.includes('/status')
      ? { status: 200, body: { data: { id: 'job-1', actions: [] } } }
      : {
          status: 200,
          body: {
            data: [],
            nextCursor: null,
            counts: { new: 0, today: 0, upcoming: 0 },
          },
        };
  await useJobsStore.getState().setStatus('job-1', 'completed', {
    tolls: dollarsToCents('12.50') ?? 0,
    parking: dollarsToCents('8') ?? 0,
    note: null,
  });
  expect(calls[0].url).toMatch(/\/v1\/driver\/jobs\/job-1\/status$/);
  expect(calls[0].body).toEqual({
    status: 'completed',
    tolls: 1250,
    parking: 800,
    note: null,
  });
});

test('document upload sends the raw file with its type and expiry', async () => {
  require('../src/api').setAuthToken('access-1');
  respond = call =>
    call.method === 'POST'
      ? { status: 201, body: { data: { id: 'd1' } } }
      : {
          status: 200,
          body: { data: [], compliance: { ok: false, items: [] }, types: [] },
        };
  const result = await useDocumentsStore.getState().uploadDocument({
    type: 'licence',
    number: 'A123',
    expiresOn: '2027-05-31',
    file: {
      uri: 'file:///photo.jpg',
      name: 'photo.jpg',
      mime: 'image/jpeg',
      size: 10,
    },
  });
  expect(result.ok).toBe(true);
  const upload = calls.find(call => call.method === 'POST')!;
  expect(upload.url).toMatch(
    /\/v1\/driver\/me\/documents\?type=licence&number=A123&expiresOn=2027-05-31$/,
  );
  expect(upload.headers['Content-Type']).toBe('application/octet-stream');
  expect(upload.body).toBeInstanceOf(Blob);
});

test('money helpers', () => {
  expect(formatMoney(4550)).toBe('$45.50');
  expect(dollarsToCents('')).toBe(0);
  expect(dollarsToCents('3.5')).toBe(350);
  expect(dollarsToCents('1.234')).toBeNull();
});

const notice = (id: string, read: boolean, data: Record<string, string>) => ({
  id,
  event: data.event,
  title: 'New job',
  body: 'Pickup at 10:00 AM',
  data,
  read,
  createdAt: '2026-12-12T00:00:00.000Z',
});

test('notifications: list with paging and unread filter, mark read', async () => {
  const jobNotice = notice('n1', false, {
    event: 'chauffeur.job_new',
    screen: 'job',
    jobId: 'j1',
    notificationId: 'n1',
  });
  respond = call => {
    if (call.url.includes('/v1/driver/notifications/read')) {
      return {
        status: 200,
        body: {
          unread: call.body && (call.body as { ids?: string[] }).ids ? 1 : 0,
        },
      };
    }
    return call.url.includes('cursor=c2')
      ? {
          status: 200,
          body: {
            data: [notice('n3', true, { event: 'x' })],
            nextCursor: null,
            unread: 2,
          },
        }
      : {
          status: 200,
          body: {
            data: [jobNotice, notice('n2', false, { event: 'x' })],
            nextCursor: 'c2',
            unread: 2,
          },
        };
  };
  const store = useNotificationsStore.getState();
  await store.fetchNotifications();
  expect(calls[0].url).toContain('/v1/driver/notifications?limit=20');
  expect(useNotificationsStore.getState().unread).toBe(2);

  await useNotificationsStore.getState().fetchNotifications(true);
  expect(calls[1].url).toContain('cursor=c2');
  expect(useNotificationsStore.getState().items.map(n => n.id)).toEqual([
    'n1',
    'n2',
    'n3',
  ]);

  await useNotificationsStore.getState().markRead(['n1']);
  expect(calls[2]).toMatchObject({ method: 'POST', body: { ids: ['n1'] } });
  expect(useNotificationsStore.getState().items[0].read).toBe(true);
  expect(useNotificationsStore.getState().unread).toBe(1);

  await useNotificationsStore.getState().markRead();
  expect(calls[3].body).toEqual({});
  expect(useNotificationsStore.getState().unread).toBe(0);
  expect(useNotificationsStore.getState().items.every(n => n.read)).toBe(true);

  useNotificationsStore.getState().setFilter('unread');
  await Promise.resolve();
  expect(calls[4].url).toContain('unread=true');
});

test('a tapped notification opens the screen in data.screen', () => {
  expect(
    notificationTarget({ screen: 'job', jobId: 'j1' }, 'chauffeur.job_new'),
  ).toMatchObject({ screen: 'job', jobId: 'j1', jobsChanged: true });
  expect(
    notificationTarget(
      { screen: 'cars', carId: 'c1' },
      'chauffeur.car_rejected',
    ),
  ).toMatchObject({ screen: 'cars', carId: 'c1', jobsChanged: false });
  expect(
    notificationTarget({ screen: 'home' }, 'chauffeur.account_approved')
      .accountChanged,
  ).toBe(true);
  expect(
    notificationTarget({ screen: 'job' }, 'chauffeur.job_removed').screen,
  ).toBe('jobs');
  expect(notificationTarget({}, 'something.new').screen).toBe('home');
});
