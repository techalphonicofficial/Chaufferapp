import { create } from 'zustand';
import { apiClient, ApiError, ENDPOINTS } from '../api';
import type {
  ActionResult,
  AgreementState,
  NextStep,
  SignedAgreement,
} from './types';
import { getDeviceInfo, useAuthStore } from './useAuthStore';

export type SignAgreementInput = {
  agreementId: string;
  name: string;
  /** PNG, base64. */
  signature: string;
};

/** Text for a signing error, from its API code (driver guide 14). */
export const describeAgreementError = (
  err: unknown,
  fallback: string,
): string => {
  if (!(err instanceof ApiError)) {
    return err instanceof Error && err.message ? err.message : fallback;
  }
  switch (err.code) {
    case 'agree_required':
      return 'Please tick “I have read and agree”.';
    case 'signature_empty':
      return 'Please sign in the box.';
    case 'signature_invalid':
      return 'The signature could not be read. Please clear it and sign again.';
    case 'signature_too_big':
      return 'The signature is too big. Please clear it and sign again.';
    case 'agreement_changed':
      return 'A newer version came out. Please read it and sign again.';
    default:
      return err.message || fallback;
  }
};

type AgreementStoreState = {
  state: AgreementState | null;
  isLoading: boolean;
  error: string | null;

  signed: SignedAgreement[];
  isLoadingSigned: boolean;
  signedError: string | null;

  isSigning: boolean;

  fetchAgreement: () => Promise<void>;
  sign: (input: SignAgreementInput) => Promise<ActionResult>;
  fetchSigned: () => Promise<void>;
  reset: () => void;
};

const EMPTY = {
  state: null,
  isLoading: false,
  error: null,
  signed: [],
  isLoadingSigned: false,
  signedError: null,
  isSigning: false,
};

// Answers that arrive after a sign-out or account switch are dropped.
let generation = 0;

export const useAgreementStore = create<AgreementStoreState>((set, get) => ({
  ...EMPTY,

  fetchAgreement: async () => {
    const run = generation;
    set({ isLoading: true, error: null });
    try {
      const response = await apiClient.get<{ data: AgreementState }>(
        ENDPOINTS.AGREEMENT.CURRENT,
      );
      if (run === generation) {
        set({ state: response.data, isLoading: false });
      }
    } catch (err: unknown) {
      if (run === generation) {
        set({
          isLoading: false,
          error: describeAgreementError(err, 'Could not load the agreement.'),
        });
      }
    }
  },

  sign: async ({ agreementId, name, signature }) => {
    const run = generation;
    set({ isSigning: true });
    try {
      const response = await apiClient.post<{
        data: SignedAgreement;
        nextStep: NextStep;
      }>(ENDPOINTS.AGREEMENT.SIGN, {
        agreementId,
        agree: true,
        name,
        signature,
        device: getDeviceInfo().deviceName,
      });
      if (run !== generation) {
        return { ok: true };
      }
      const copy = response.data;
      const before = get().state;
      set({
        isSigning: false,
        state: before
          ? { ...before, mustSign: false, newVersion: false, lastSigned: copy }
          : before,
        signed: [copy, ...get().signed.filter(item => item.id !== copy.id)],
      });
      if (response.nextStep) {
        useAuthStore.setState({ nextStep: response.nextStep });
      }
      useAuthStore.getState().loadAccount();
      return { ok: true };
    } catch (err: unknown) {
      if (run === generation) {
        set({ isSigning: false });
      }
      const code = err instanceof ApiError ? err.code ?? null : null;
      if (code === 'agreement_changed' && run === generation) {
        get().fetchAgreement();
      }
      return {
        ok: false,
        code,
        message: describeAgreementError(err, 'Could not sign the agreement.'),
        details: err instanceof ApiError ? err.details : null,
      };
    }
  },

  fetchSigned: async () => {
    const run = generation;
    set({ isLoadingSigned: true, signedError: null });
    try {
      const response = await apiClient.get<{ data: SignedAgreement[] }>(
        ENDPOINTS.ME.AGREEMENTS,
      );
      if (run === generation) {
        set({ signed: response.data, isLoadingSigned: false });
      }
    } catch (err: unknown) {
      if (run === generation) {
        set({
          isLoadingSigned: false,
          signedError: describeAgreementError(
            err,
            'Could not load your signed copies.',
          ),
        });
      }
    }
  },

  reset: () => {
    generation += 1;
    set(EMPTY);
  },
}));

// A new account (or signing out) must not see the last one's agreement.
useAuthStore.subscribe((auth, previous) => {
  const accountChanged =
    (auth.account?.id ?? null) !== (previous.account?.id ?? null);
  const signedOut = previous.isAuthenticated && !auth.isAuthenticated;
  if (accountChanged || signedOut) {
    useAgreementStore.getState().reset();
  }
});
