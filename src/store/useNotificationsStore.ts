import { create } from 'zustand';
import { apiClient, ApiError, ENDPOINTS } from '../api';
import type { AppNotification, NotificationScreen } from './types';

type NotificationsPage = {
  data: AppNotification[];
  nextCursor: string | null;
  unread: number;
};

export type NotificationFilter = 'all' | 'unread';

/** What to open for a notification, from its `data` (same keys as a push). */
export type NotificationTarget = {
  screen: NotificationScreen;
  jobId?: string;
  documentId?: string;
  carId?: string;
  /** screen team: that member (none = the Team tab). */
  memberId?: string;
  /** screen team_job: GET /v1/driver/team/jobs/{teamJobId}. */
  teamJobId?: string;
  /** screen wallet: the wallet (one per Lead or chauffeur on their own). */
  walletId?: string;
  /** Wallet money changed: reload GET /v1/driver/wallet. */
  walletChanged: boolean;
  /** Team members or team jobs changed: reload the Team tab. */
  teamChanged: boolean;
  /** The office approved or rejected the account: load /me again. */
  accountChanged: boolean;
  /** Something about jobs changed: reload them from the API. */
  jobsChanged: boolean;
};

const SCREENS: NotificationScreen[] = [
  'job',
  'jobs',
  'documents',
  'cars',
  'chat',
  'agreement',
  'team',
  'team_job',
  'wallet',
  'home',
];

export const notificationTarget = (
  data: Record<string, string> | null | undefined,
  event?: string,
): NotificationTarget => {
  const kind = event ?? data?.event ?? '';
  const screen = SCREENS.includes(data?.screen as NotificationScreen)
    ? (data?.screen as NotificationScreen)
    : 'home';
  return {
    // A job or chat screen without an id can only show the list.
    screen:
      (screen === 'job' || screen === 'chat') && !data?.jobId ? 'jobs' : screen,
    jobId: data?.jobId || undefined,
    documentId: data?.documentId || undefined,
    carId: data?.carId || undefined,
    memberId: data?.memberId || undefined,
    teamJobId: data?.teamJobId || undefined,
    walletId: data?.walletId || undefined,
    walletChanged: kind.startsWith('chauffeur.wallet_') || screen === 'wallet',
    teamChanged:
      kind.startsWith('chauffeur.team_') || screen.startsWith('team'),
    // Agreement to sign or switched off by the Lead: GET me routes by nextStep.
    accountChanged:
      kind.startsWith('chauffeur.account_') ||
      kind === 'chauffeur.agreement_to_sign' ||
      kind === 'chauffeur.team_paused',
    jobsChanged:
      kind.startsWith('chauffeur.job_') ||
      kind.startsWith('chauffeur.team_job_') ||
      screen.startsWith('job'),
  };
};

const PAGE_SIZE = 20;

type NotificationsState = {
  items: AppNotification[];
  nextCursor: string | null;
  filter: NotificationFilter;
  unread: number;
  isLoading: boolean;
  isLoaded: boolean;
  error: string | null;

  fetchNotifications: (more?: boolean) => Promise<void>;
  setFilter: (filter: NotificationFilter) => void;
  /** Only the bell count (one row is enough to get `unread`). */
  fetchUnread: () => Promise<void>;
  /** With ids: those rows. Without: all of them. */
  markRead: (ids?: string[]) => Promise<void>;
  reset: () => void;
};

const describe = (err: unknown) =>
  err instanceof ApiError || err instanceof Error
    ? err.message || 'Could not load your notifications.'
    : 'Could not load your notifications.';

const INITIAL = {
  items: [] as AppNotification[],
  nextCursor: null as string | null,
  filter: 'all' as NotificationFilter,
  unread: 0,
  isLoading: false,
  isLoaded: false,
  error: null as string | null,
};

export const useNotificationsStore = create<NotificationsState>()(
  (set, get) => ({
    ...INITIAL,

    fetchNotifications: async (more = false) => {
      const { isLoading, nextCursor, filter } = get();
      if (more && (isLoading || !nextCursor)) {
        return;
      }
      set({ isLoading: true, error: null });
      try {
        const page = await apiClient.get<NotificationsPage>(
          ENDPOINTS.NOTIFICATIONS.LIST,
          {
            params: {
              limit: PAGE_SIZE,
              cursor: more ? nextCursor : undefined,
              unread: filter === 'unread' ? 'true' : undefined,
            },
          },
        );
        // The filter was changed while this page was loading.
        if (get().filter !== filter) {
          return;
        }
        set(state => ({
          items: more ? [...state.items, ...page.data] : page.data,
          nextCursor: page.nextCursor,
          unread: page.unread,
          isLoading: false,
          isLoaded: true,
          error: null,
        }));
      } catch (err: unknown) {
        set({ isLoading: false, isLoaded: true, error: describe(err) });
      }
    },

    setFilter: filter => {
      if (filter === get().filter) {
        return;
      }
      set({
        filter,
        items: [],
        nextCursor: null,
        isLoaded: false,
        isLoading: false,
      });
      get().fetchNotifications();
    },

    fetchUnread: async () => {
      try {
        const page = await apiClient.get<NotificationsPage>(
          ENDPOINTS.NOTIFICATIONS.LIST,
          { params: { limit: 1, unread: 'true' } },
        );
        set({ unread: page.unread });
      } catch {
        // The bell keeps its last count.
      }
    },

    markRead: async ids => {
      const all = !ids;
      const marked = new Set(ids ?? []);
      const before = get();
      const newlyRead = all
        ? before.unread
        : before.items.filter(n => !n.read && marked.has(n.id)).length;
      if (!all && !marked.size) {
        return;
      }
      // Looks read straight away; the API answers the real count.
      set(state => ({
        unread: Math.max(0, state.unread - newlyRead),
        items:
          state.filter === 'unread'
            ? state.items.filter(n => !all && !marked.has(n.id))
            : state.items.map(n =>
                all || marked.has(n.id) ? { ...n, read: true } : n,
              ),
      }));
      try {
        const response = await apiClient.post<{ unread: number }>(
          ENDPOINTS.NOTIFICATIONS.READ,
          all ? {} : { ids: [...marked].slice(0, 100) },
        );
        set({ unread: response.unread });
      } catch {
        set({ unread: before.unread, items: before.items });
      }
    },

    reset: () => set({ ...INITIAL }),
  }),
);
