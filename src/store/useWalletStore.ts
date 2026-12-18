import { create } from 'zustand';
import { apiClient, ApiError, ENDPOINTS, formatMoney } from '../api';
import type {
  ActionResult,
  Wallet,
  WalletEntry,
  WalletEntryFilters,
  WalletPayCheck,
  WalletPayout,
  WalletPayStart,
} from './types';
import { useAuthStore } from './useAuthStore';

type Failure = Extract<ActionResult, { ok: false }>;

export type WalletEntryResult = { ok: true; entry: WalletEntry } | Failure;
export type WalletPayResult = { ok: true; payment: WalletPayStart } | Failure;
export type WalletCheckResult = { ok: true; check: WalletPayCheck } | Failure;

type Page<T> = { data: T[]; nextCursor: string | null };

const PAGE_SIZE = 20;

/** The text to show for a wallet error; decided by `error.code`. */
export const describeWalletError = (
  code: string | null | undefined,
  message: string,
  details?: Record<string, unknown> | null,
): string => {
  switch (code) {
    case 'nothing_owed':
      return 'You owe nothing right now.';
    case 'amount_too_high':
      return 'That is more than you owe.';
    case 'amount_too_low':
      return typeof details?.min === 'number'
        ? `The smallest payment is ${formatMoney(details.min)}.`
        : 'That amount is too small.';
    case 'card_payments_off':
      return 'Card payments are off right now. Please contact the office to pay.';
    case 'team_member_no_wallet':
      return 'Your Lead has the wallet of your team.';
    default:
      return message;
  }
};

const failure = (err: unknown, fallback: string): Failure => {
  if (err instanceof ApiError) {
    return {
      ok: false,
      code: err.code ?? null,
      message: describeWalletError(
        err.code,
        err.message || fallback,
        err.details,
      ),
      details: err.details,
    };
  }
  return {
    ok: false,
    code: null,
    message: err instanceof Error && err.message ? err.message : fallback,
    details: null,
  };
};

const isNoWallet = (err: unknown) =>
  err instanceof ApiError && err.code === 'team_member_no_wallet';

const entryParams = (filters: WalletEntryFilters, cursor?: string | null) => ({
  type: filters.type,
  from: filters.from || undefined,
  to: filters.to || undefined,
  memberId: filters.memberId || undefined,
  limit: PAGE_SIZE,
  cursor: cursor || undefined,
});

/** Bumped by first-page loads and reset: older answers are dropped. */
let walletRequest = 0;
let entriesRequest = 0;
let payoutsRequest = 0;

type WalletStoreState = {
  wallet: Wallet | null;
  isLoading: boolean;
  isLoaded: boolean;
  error: string | null;
  /** 403 team_member_no_wallet: a team member (their Lead has the wallet). */
  noWallet: boolean;

  entries: WalletEntry[];
  entryFilters: WalletEntryFilters;
  entriesCursor: string | null;
  isLoadingEntries: boolean;
  isLoadingMoreEntries: boolean;
  entriesLoaded: boolean;
  entriesError: string | null;

  payouts: WalletPayout[];
  payoutsCursor: string | null;
  isLoadingPayouts: boolean;
  isLoadingMorePayouts: boolean;
  payoutsLoaded: boolean;
  payoutsError: string | null;

  /** GET /v1/driver/wallet. */
  fetchWallet: () => Promise<void>;
  fetchEntries: () => Promise<void>;
  loadMoreEntries: () => Promise<void>;
  setEntryFilters: (partial: Partial<WalletEntryFilters>) => Promise<void>;
  /** GET /v1/driver/wallet/entries/{id} (with "how it was shared"). */
  fetchEntry: (id: string) => Promise<WalletEntryResult>;
  fetchPayouts: () => Promise<void>;
  loadMorePayouts: () => Promise<void>;
  /** POST /v1/driver/wallet/pay. No amount = everything owed. */
  payWallet: (amount?: number) => Promise<WalletPayResult>;
  /** POST /v1/driver/wallet/pay/{id}/check, always after the card sheet. */
  checkPayment: (paymentId: string) => Promise<WalletCheckResult>;
  reset: () => void;
};

const INITIAL = {
  wallet: null as Wallet | null,
  isLoading: false,
  isLoaded: false,
  error: null as string | null,
  noWallet: false,
  entries: [] as WalletEntry[],
  entryFilters: {} as WalletEntryFilters,
  entriesCursor: null as string | null,
  isLoadingEntries: false,
  isLoadingMoreEntries: false,
  entriesLoaded: false,
  entriesError: null as string | null,
  payouts: [] as WalletPayout[],
  payoutsCursor: null as string | null,
  isLoadingPayouts: false,
  isLoadingMorePayouts: false,
  payoutsLoaded: false,
  payoutsError: null as string | null,
};

export const useWalletStore = create<WalletStoreState>((set, get) => ({
  ...INITIAL,

  fetchWallet: async () => {
    const id = ++walletRequest;
    set({ isLoading: true, error: null });
    try {
      const wallet = await apiClient.get<Wallet>(ENDPOINTS.WALLET.HOME);
      if (id !== walletRequest) {
        return;
      }
      set({ wallet, isLoading: false, isLoaded: true, noWallet: false });
    } catch (err: unknown) {
      if (id !== walletRequest) {
        return;
      }
      set({
        isLoading: false,
        isLoaded: true,
        noWallet: isNoWallet(err),
        error: failure(err, 'Could not load your wallet.').message,
      });
    }
  },

  fetchEntries: async () => {
    const id = ++entriesRequest;
    set({
      isLoadingEntries: true,
      isLoadingMoreEntries: false,
      entriesError: null,
    });
    try {
      const page = await apiClient.get<Page<WalletEntry>>(
        ENDPOINTS.WALLET.ENTRIES,
        { params: entryParams(get().entryFilters) },
      );
      if (id !== entriesRequest) {
        return;
      }
      set({
        entries: page.data,
        entriesCursor: page.nextCursor,
        isLoadingEntries: false,
        entriesLoaded: true,
      });
    } catch (err: unknown) {
      if (id !== entriesRequest) {
        return;
      }
      set({
        isLoadingEntries: false,
        entriesLoaded: true,
        noWallet: isNoWallet(err) || get().noWallet,
        entriesError: failure(err, 'Could not load the wallet entries.')
          .message,
      });
    }
  },

  loadMoreEntries: async () => {
    const { entriesCursor, isLoadingEntries, isLoadingMoreEntries } = get();
    if (!entriesCursor || isLoadingEntries || isLoadingMoreEntries) {
      return;
    }
    const id = entriesRequest;
    set({ isLoadingMoreEntries: true, entriesError: null });
    try {
      const page = await apiClient.get<Page<WalletEntry>>(
        ENDPOINTS.WALLET.ENTRIES,
        { params: entryParams(get().entryFilters, entriesCursor) },
      );
      if (id !== entriesRequest) {
        return;
      }
      set(state => ({
        entries: [...state.entries, ...page.data],
        entriesCursor: page.nextCursor,
        isLoadingMoreEntries: false,
      }));
    } catch (err: unknown) {
      if (id !== entriesRequest) {
        return;
      }
      set({
        isLoadingMoreEntries: false,
        entriesError: failure(err, 'Could not load more entries.').message,
      });
    }
  },

  setEntryFilters: async partial => {
    set(state => ({
      entryFilters: { ...state.entryFilters, ...partial },
      entries: [],
      entriesCursor: null,
      entriesLoaded: false,
    }));
    await get().fetchEntries();
  },

  fetchEntry: async id => {
    try {
      const entry = await apiClient.get<WalletEntry>(
        ENDPOINTS.WALLET.entry(id),
      );
      return { ok: true, entry };
    } catch (err: unknown) {
      return failure(err, 'Could not load this entry.');
    }
  },

  fetchPayouts: async () => {
    const id = ++payoutsRequest;
    set({
      isLoadingPayouts: true,
      isLoadingMorePayouts: false,
      payoutsError: null,
    });
    try {
      const page = await apiClient.get<Page<WalletPayout>>(
        ENDPOINTS.WALLET.PAYOUTS,
        { params: { limit: PAGE_SIZE } },
      );
      if (id !== payoutsRequest) {
        return;
      }
      set({
        payouts: page.data,
        payoutsCursor: page.nextCursor,
        isLoadingPayouts: false,
        payoutsLoaded: true,
      });
    } catch (err: unknown) {
      if (id !== payoutsRequest) {
        return;
      }
      set({
        isLoadingPayouts: false,
        payoutsLoaded: true,
        payoutsError: failure(err, 'Could not load your payouts.').message,
      });
    }
  },

  loadMorePayouts: async () => {
    const { payoutsCursor, isLoadingPayouts, isLoadingMorePayouts } = get();
    if (!payoutsCursor || isLoadingPayouts || isLoadingMorePayouts) {
      return;
    }
    const id = payoutsRequest;
    set({ isLoadingMorePayouts: true, payoutsError: null });
    try {
      const page = await apiClient.get<Page<WalletPayout>>(
        ENDPOINTS.WALLET.PAYOUTS,
        { params: { limit: PAGE_SIZE, cursor: payoutsCursor } },
      );
      if (id !== payoutsRequest) {
        return;
      }
      set(state => ({
        payouts: [...state.payouts, ...page.data],
        payoutsCursor: page.nextCursor,
        isLoadingMorePayouts: false,
      }));
    } catch (err: unknown) {
      if (id !== payoutsRequest) {
        return;
      }
      set({
        isLoadingMorePayouts: false,
        payoutsError: failure(err, 'Could not load more payouts.').message,
      });
    }
  },

  payWallet: async amount => {
    try {
      const payment = await apiClient.post<WalletPayStart>(
        ENDPOINTS.WALLET.PAY,
        amount ? { amount } : {},
      );
      return { ok: true, payment };
    } catch (err: unknown) {
      return failure(err, 'Could not start the payment.');
    }
  },

  checkPayment: async paymentId => {
    try {
      const check = await apiClient.post<WalletPayCheck>(
        ENDPOINTS.WALLET.payCheck(paymentId),
        {},
      );
      return { ok: true, check };
    } catch (err: unknown) {
      return failure(err, 'Could not check the payment.');
    }
  },

  reset: () => {
    walletRequest += 1;
    entriesRequest += 1;
    payoutsRequest += 1;
    set({ ...INITIAL });
  },
}));

// A new account (or signing out) must not see the last one's wallet.
useAuthStore.subscribe((auth, previous) => {
  const accountChanged =
    (auth.account?.id ?? null) !== (previous.account?.id ?? null);
  const signedOut = previous.isAuthenticated && !auth.isAuthenticated;
  if (accountChanged || signedOut) {
    useWalletStore.getState().reset();
  }
});
