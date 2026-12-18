import { create } from 'zustand';
import { apiClient, ENDPOINTS, errorMessage } from '../api';
import type {
  HistoryFilters,
  HistoryRow,
  HistoryScope,
  HistoryTotals,
  TeamMember,
} from './types';

type HistoryPage = {
  data: HistoryRow[];
  totals: HistoryTotals;
  scope: HistoryScope;
  nextCursor: string | null;
};

const PAGE_SIZE = 20;

/** Bumped by every first-page fetch and reset: older answers are dropped. */
let requestId = 0;

type HistoryStoreState = {
  filters: HistoryFilters;
  rows: HistoryRow[];
  totals: HistoryTotals | null;
  scope: HistoryScope | null;
  nextCursor: string | null;
  isLoading: boolean;
  isLoadingMore: boolean;
  /** The first page has come back (or failed) at least once. */
  isLoaded: boolean;
  error: string | null;
  /** Lead only: team members for the "who drove" filter. */
  members: { id: string; name: string }[];

  fetchHistory: () => Promise<void>;
  loadMore: () => Promise<void>;
  setFilters: (partial: Partial<HistoryFilters>) => Promise<void>;
  fetchMembers: () => Promise<void>;
  reset: () => void;
};

const params = (filters: HistoryFilters, cursor?: string | null) => ({
  from: filters.from || undefined,
  to: filters.to || undefined,
  status: filters.status,
  paid: filters.paid,
  scope: filters.scope,
  memberId: filters.memberId || undefined,
  limit: PAGE_SIZE,
  cursor: cursor || undefined,
});

const initial = {
  filters: {} as HistoryFilters,
  rows: [] as HistoryRow[],
  totals: null,
  scope: null,
  nextCursor: null,
  isLoading: false,
  isLoadingMore: false,
  isLoaded: false,
  error: null,
  members: [] as { id: string; name: string }[],
};

export const useHistoryStore = create<HistoryStoreState>((set, get) => ({
  ...initial,

  fetchHistory: async () => {
    const id = ++requestId;
    set({ isLoading: true, isLoadingMore: false, error: null });
    try {
      const page = await apiClient.get<HistoryPage>(ENDPOINTS.HISTORY, {
        params: params(get().filters),
      });
      if (id !== requestId) {
        return;
      }
      set({
        rows: page.data,
        totals: page.totals,
        scope: page.scope,
        nextCursor: page.nextCursor,
        isLoading: false,
        isLoaded: true,
      });
    } catch (err: unknown) {
      if (id !== requestId) {
        return;
      }
      set({
        isLoading: false,
        isLoaded: true,
        error: errorMessage(err, 'Could not load your trip history.'),
      });
    }
  },

  loadMore: async () => {
    const { nextCursor, isLoading, isLoadingMore, filters } = get();
    if (!nextCursor || isLoading || isLoadingMore) {
      return;
    }
    const id = requestId;
    set({ isLoadingMore: true, error: null });
    try {
      const page = await apiClient.get<HistoryPage>(ENDPOINTS.HISTORY, {
        params: params(filters, nextCursor),
      });
      if (id !== requestId) {
        return;
      }
      set(state => ({
        rows: [...state.rows, ...page.data],
        totals: page.totals ?? state.totals,
        nextCursor: page.nextCursor,
        isLoadingMore: false,
      }));
    } catch (err: unknown) {
      if (id !== requestId) {
        return;
      }
      set({
        isLoadingMore: false,
        error: errorMessage(err, 'Could not load more trips.'),
      });
    }
  },

  setFilters: async partial => {
    set(state => ({
      filters: { ...state.filters, ...partial },
      rows: [],
      totals: null,
      nextCursor: null,
      isLoaded: false,
    }));
    await get().fetchHistory();
  },

  fetchMembers: async () => {
    try {
      const response = await apiClient.get<{ data: TeamMember[] }>(
        ENDPOINTS.TEAM.LIST,
      );
      set({
        members: response.data.map(member => ({
          id: member.id,
          name: member.name,
        })),
      });
    } catch {
      // The member picker just stays empty.
    }
  },

  reset: () => {
    requestId += 1;
    set({ ...initial });
  },
}));
