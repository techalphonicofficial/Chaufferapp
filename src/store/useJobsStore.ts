import { create } from 'zustand';
import { apiClient, ApiError, ENDPOINTS, formatDateTime } from '../api';
import type { TripRoute } from '../location/useTripRoute';
import { useAppConfigStore } from './useAppConfigStore';
import type {
  ActionResult,
  DriveStep,
  FinishPreview,
  InCarMethod,
  Job,
  JobCounts,
  JobTab,
} from './types';

type JobList = {
  items: Job[];
  nextCursor: string | null;
  isLoading: boolean;
  isLoaded: boolean;
  error: string | null;
};

type JobsPage = { data: Job[]; nextCursor: string | null; counts: JobCounts };

export type { TripRoute };

export type LiveAccess = {
  token: string;
  databaseUrl: string;
  projectId: string;
  path: string;
  expiresAt: string;
};

export const JOB_TABS: JobTab[] = ['new', 'today', 'upcoming', 'past'];

const EMPTY_LIST: JobList = {
  items: [],
  nextCursor: null,
  isLoading: false,
  isLoaded: false,
  error: null,
};

const emptyLists = (): Record<JobTab, JobList> => ({
  new: { ...EMPTY_LIST },
  today: { ...EMPTY_LIST },
  upcoming: { ...EMPTY_LIST },
  past: { ...EMPTY_LIST },
});

/** Text for a job error, with the times the API sends in `details`. */
export const describeJobError = (err: unknown, fallback: string): string => {
  if (!(err instanceof ApiError)) {
    return err instanceof Error && err.message ? err.message : fallback;
  }
  const { timezone } = useAppConfigStore.getState().config;
  const at = (value: unknown) =>
    typeof value === 'string' ? formatDateTime(value, timezone) : null;
  switch (err.code) {
    case 'too_early_to_start': {
      const when = at(err.details?.startFrom);
      return when ? `You can start this job from ${when}.` : err.message;
    }
    case 'too_early_for_no_show': {
      const when = at(err.details?.from);
      return when ? `You can mark a no-show from ${when}.` : err.message;
    }
    case 'other_trip_active':
      return 'You are driving another job. Please finish it first.';
    case 'trip_status_changed':
      return 'The office changed this job. It has been reloaded.';
    case 'pickup_code_wrong':
      return 'This code is not right. Please check it with the passenger.';
    case 'pickup_code_required':
      return 'Please ask the passenger for their pickup code.';
    case 'not_found':
      return 'This job is no longer yours. The office may have cancelled it or given it to someone else.';
    case 'account_not_ready':
      return 'Your account is not approved yet.';
    case 'payment_not_received':
      return 'Please collect the money and mark it received first.';
    case 'amount_changed':
      return 'The amount to collect has changed. Please check it again.';
    case 'too_early_to_mark':
      return 'You cannot mark the payment yet.';
    case 'nothing_to_collect':
      return 'There is nothing to collect on this job.';
    case 'method_not_allowed':
      return 'This payment method is not allowed. The job has been reloaded.';
    default:
      return err.message || fallback;
  }
};

const failure = (err: unknown, fallback: string): ActionResult => ({
  ok: false,
  code: err instanceof ApiError ? err.code ?? null : null,
  message: describeJobError(err, fallback),
  details: err instanceof ApiError ? err.details : null,
});

type JobsStoreState = {
  lists: Record<JobTab, JobList>;
  counts: JobCounts;
  /** Latest copy of every job opened or listed, by id. */
  jobs: Record<string, Job>;
  fetchJobs: (tab: JobTab, more?: boolean) => Promise<void>;
  /** Reloads every tab that was opened before (after a change). */
  refreshAll: () => Promise<void>;
  fetchJob: (id: string) => Promise<Job | null>;
  accept: (id: string) => Promise<ActionResult>;
  decline: (id: string, reason: string) => Promise<ActionResult>;
  setStatus: (
    id: string,
    status: DriveStep,
    extra?: {
      tolls?: number;
      parking?: number;
      note?: string | null;
      /** Pickup code from the passenger (on_board, when needsPickupCode). */
      code?: string;
      /** completed only: the rest received now (amount = preview remaining). */
      payment?: { amount: number; method: InCarMethod };
    },
  ) => Promise<ActionResult>;
  /**
   * Firebase access for sharing the position. Throws ApiError:
   * 503 live_tracking_off (office has it off: drive normally), 400 not_driving.
   */
  requestLive: (id: string) => Promise<LiveAccess>;
  /** The road of the job; with the car position also distance and time to go. */
  loadRoute: (
    id: string,
    car: { lat: number; lng: number } | null,
  ) => Promise<TripRoute>;
  /** During the ride: so many stops are finished now. */
  setStopsDone: (id: string, done: number) => Promise<ActionResult>;
  /** POST …/payment-received: amount = payment.inCar.remaining shown. */
  markPaymentReceived: (
    id: string,
    amount: number,
    method: InCarMethod,
  ) => Promise<ActionResult>;
  /** POST …/finish-preview: what to collect when finishing. Saves nothing. */
  finishPreview: (
    id: string,
    tolls: number,
    parking: number,
  ) => Promise<
    { ok: true; preview: FinishPreview } | Extract<ActionResult, { ok: false }>
  >;
  forget: (id: string) => void;
  reset: () => void;
};

export const useJobsStore = create<JobsStoreState>((set, get) => {
  const patchList = (tab: JobTab, patch: Partial<JobList>) =>
    set(state => ({
      lists: { ...state.lists, [tab]: { ...state.lists[tab], ...patch } },
    }));

  /** Puts the new copy of a job everywhere it is shown. */
  const remember = (job: Job) =>
    set(state => {
      const lists = { ...state.lists };
      JOB_TABS.forEach(tab => {
        lists[tab] = {
          ...lists[tab],
          items: lists[tab].items.map(item =>
            item.id === job.id ? job : item,
          ),
        };
      });
      return { jobs: { ...state.jobs, [job.id]: job }, lists };
    });

  /** After an action, a job may belong to another tab now. */
  const afterChange = (job?: Job) => {
    if (job) {
      remember(job);
    }
    get().refreshAll();
  };

  const handleGone = (id: string, err: unknown) => {
    if (err instanceof ApiError && err.status === 404) {
      get().forget(id);
    }
    if (err instanceof ApiError && err.code === 'trip_status_changed') {
      get().fetchJob(id);
    }
  };

  return {
    lists: emptyLists(),
    counts: { new: 0, today: 0, upcoming: 0 },
    jobs: {},

    fetchJobs: async (tab, more = false) => {
      const list = get().lists[tab];
      if (list.isLoading || (more && !list.nextCursor)) {
        return;
      }
      patchList(tab, { isLoading: true, error: null });
      try {
        const page = await apiClient.get<JobsPage>(ENDPOINTS.JOBS.LIST, {
          params: {
            tab,
            limit: 20,
            cursor: more ? list.nextCursor : undefined,
          },
        });
        const items = more
          ? [...get().lists[tab].items, ...page.data]
          : page.data;
        const jobs = { ...get().jobs };
        page.data.forEach(job => {
          jobs[job.id] = job;
        });
        set(state => ({
          jobs,
          counts: page.counts ?? state.counts,
          lists: {
            ...state.lists,
            [tab]: {
              items,
              nextCursor: page.nextCursor,
              isLoading: false,
              isLoaded: true,
              error: null,
            },
          },
        }));
      } catch (err: unknown) {
        patchList(tab, {
          isLoading: false,
          isLoaded: true,
          error: describeJobError(err, 'Could not load your jobs.'),
        });
      }
    },

    refreshAll: async () => {
      const { lists } = get();
      const opened = JOB_TABS.filter(tab => lists[tab].isLoaded);
      // "new" gives the badge counts even when it was never opened.
      const tabs = opened.length ? opened : (['new'] as JobTab[]);
      await Promise.all(tabs.map(tab => get().fetchJobs(tab)));
    },

    fetchJob: async id => {
      try {
        const response = await apiClient.get<{ data: Job }>(
          ENDPOINTS.JOBS.one(id),
        );
        remember(response.data);
        return response.data;
      } catch (err: unknown) {
        if (err instanceof ApiError && err.status === 404) {
          get().forget(id);
        }
        throw err;
      }
    },

    accept: async id => {
      try {
        const response = await apiClient.post<{ data: Job }>(
          ENDPOINTS.JOBS.accept(id),
        );
        afterChange(response.data);
        return { ok: true };
      } catch (err: unknown) {
        handleGone(id, err);
        return failure(err, 'Could not accept the job.');
      }
    },

    decline: async (id, reason) => {
      try {
        await apiClient.post<void>(ENDPOINTS.JOBS.decline(id), { reason });
        get().forget(id);
        afterChange();
        return { ok: true };
      } catch (err: unknown) {
        handleGone(id, err);
        return failure(err, 'Could not decline the job.');
      }
    },

    setStopsDone: async (id, done) => {
      try {
        const response = await apiClient.post<{ data: Job }>(
          ENDPOINTS.JOBS.stopsDone(id),
          { done },
        );
        remember(response.data);
        return { ok: true };
      } catch (err: unknown) {
        handleGone(id, err);
        return failure(err, 'Could not save the stop.');
      }
    },

    setStatus: async (id, status, extra) => {
      try {
        const response = await apiClient.post<{ data: Job }>(
          ENDPOINTS.JOBS.status(id),
          { status, ...extra },
        );
        afterChange(response.data);
        return { ok: true };
      } catch (err: unknown) {
        handleGone(id, err);
        return failure(err, 'Could not update the job.');
      }
    },

    markPaymentReceived: async (id, amount, method) => {
      try {
        const response = await apiClient.post<{ data: Job }>(
          ENDPOINTS.JOBS.paymentReceived(id),
          { amount, method },
        );
        afterChange(response.data);
        return { ok: true };
      } catch (err: unknown) {
        handleGone(id, err);
        return failure(err, 'Could not mark the payment.');
      }
    },

    finishPreview: async (id, tolls, parking) => {
      try {
        const response = await apiClient.post<{ data: FinishPreview }>(
          ENDPOINTS.JOBS.finishPreview(id),
          { tolls, parking },
        );
        return { ok: true, preview: response.data };
      } catch (err: unknown) {
        handleGone(id, err);
        return failure(
          err,
          'Could not check the amount to collect.',
        ) as Extract<ActionResult, { ok: false }>;
      }
    },

    requestLive: async id => {
      const response = await apiClient.post<{ data: LiveAccess }>(
        ENDPOINTS.JOBS.live(id),
      );
      return response.data;
    },

    loadRoute: async (id, car) => {
      const query = car ? `?lat=${car.lat}&lng=${car.lng}` : '';
      const response = await apiClient.get<{ data: TripRoute }>(
        `${ENDPOINTS.JOBS.route(id)}${query}`,
      );
      return response.data;
    },

    forget: id =>
      set(state => {
        const jobs = { ...state.jobs };
        delete jobs[id];
        const lists = { ...state.lists };
        JOB_TABS.forEach(tab => {
          lists[tab] = {
            ...lists[tab],
            items: lists[tab].items.filter(item => item.id !== id),
          };
        });
        return { jobs, lists };
      }),

    reset: () =>
      set({
        lists: emptyLists(),
        counts: { new: 0, today: 0, upcoming: 0 },
        jobs: {},
      }),
  };
});
