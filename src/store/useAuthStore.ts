import { Platform } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  apiClient,
  ApiError,
  ENDPOINTS,
  setAuthToken,
  setRefreshToken,
  setSessionHandlers,
} from '../api';
import {
  getGoogleIdToken,
  logGoogle,
  logGoogleError,
} from '../auth/googleSignIn';
import { zustandMmkvStorage } from '../storage';
import { useAppConfigStore } from './useAppConfigStore';
import type {
  AccountInfo,
  AccountView,
  ActionResult,
  DutyStatus,
  NextStep,
} from './types';

export type OtpChannel = 'sms' | 'voice';

/** Signing in with a phone, or adding a number to a signed-in account. */
export type OtpPurpose = 'sign_in' | 'link_phone';

export type OtpSession = {
  otpId: string;
  purpose: OtpPurpose;
  phone: string;
  channel: OtpChannel;
  expiresInSeconds: number;
  resendInSeconds: number;
  codeLength: number;
  devCode?: string;
  sentAt: number;
};

export type DeviceInfo = {
  platform: 'ios' | 'android';
  deviceName: string;
};

type AuthResponse = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  isNewAccount: boolean;
  account: AccountInfo;
  nextStep: NextStep;
};

/** Error codes after which the code boxes are emptied and a new code is needed. */
const CODE_GONE = [
  'otp_expired',
  'otp_used',
  'otp_too_many_attempts',
  'otp_not_found',
];

/** Text for an API error, using the codes the API documents. */
export const describeAuthError = (err: unknown, fallback: string): string => {
  if (!(err instanceof ApiError)) {
    return err instanceof Error && err.message ? err.message : fallback;
  }
  const details = err.details ?? {};
  const seconds = Number(details.retryAfterSeconds);
  switch (err.code) {
    case 'phone_invalid':
      return 'Please enter a valid mobile number.';
    case 'otp_invalid': {
      const left = Number(details.attemptsLeft);
      return Number.isFinite(left)
        ? `Wrong code. ${left} ${left === 1 ? 'try' : 'tries'} left.`
        : 'Wrong code. Please try again.';
    }
    case 'otp_expired':
    case 'otp_used':
    case 'otp_too_many_attempts':
    case 'otp_not_found':
      return `${err.message} Tap “Resend code” to get a new one.`;
    case 'otp_cooldown':
    case 'otp_limit':
    case 'rate_limited':
      return Number.isFinite(seconds) && seconds > 0
        ? `Too many tries. Please wait ${seconds}s and try again.`
        : 'Too many tries. Please wait a moment and try again.';
    case 'method_disabled':
      return 'This way of signing in is switched off. Please use another one.';
    case 'sms_not_configured':
    case 'provider_not_configured':
      return 'Sign-in by text message is not available right now. Please call the office.';
    case 'chauffeur_not_registered':
      return 'This number is not registered as a chauffeur. Please contact the office.';
    case 'account_blocked':
      return 'Your account is blocked. Please call the office.';
    case 'phone_in_use':
      return 'This number already has its own chauffeur account. Sign out and sign in with this number instead.';
    default:
      return err.message || fallback;
  }
};

// A refresh token works only once, so parallel calls must share one refresh.
let pendingRefresh: Promise<string | null> | null = null;

export const getDeviceInfo = (): DeviceInfo => {
  const platform: 'ios' | 'android' = Platform.OS === 'ios' ? 'ios' : 'android';
  const constants = Platform.constants as
    | { Brand?: string; Model?: string; systemName?: string }
    | undefined;

  if (platform === 'android') {
    const model = constants?.Model?.trim();
    const brand = constants?.Brand?.trim();
    const deviceName =
      brand && model
        ? model.toLowerCase().startsWith(brand.toLowerCase())
          ? model
          : `${brand} ${model}`
        : model || brand || 'Android Device';
    return { platform, deviceName: deviceName.slice(0, 150) };
  }

  return {
    platform,
    deviceName: constants?.systemName?.trim() || 'iPhone',
  };
};

type AuthStoreState = {
  otpSession: OtpSession | null;
  accessToken: string | null;
  refreshToken: string | null;
  tokenExpiresAt: number | null;
  isNewAccount: boolean;
  account: AccountInfo | null;
  nextStep: NextStep | null;
  isAuthenticated: boolean;
  /** Shown on the sign-in screen after the office blocked the account. */
  blockedMessage: string | null;
  isSendingOtp: boolean;
  isVerifyingOtp: boolean;
  isGoogleSigningIn: boolean;
  isSavingProfile: boolean;
  isLoadingAccount: boolean;
  isChangingDuty: boolean;
  isLoggingOut: boolean;
  error: string | null;
  errorCode: string | null;
  /**
   * Set on otp_cooldown: restart the resend countdown from `seconds`
   * (a new object each time, so screens can react to it).
   */
  otpCooldown: { seconds: number } | null;

  sendOtp: (
    phone: string,
    purpose?: OtpPurpose,
    channel?: OtpChannel,
  ) => Promise<OtpSession | null>;
  /** True when the code was right. */
  verifyOtp: (code: string) => Promise<boolean>;
  /** Google account picker, then POST /auth/google. True when signed in. */
  signInWithGoogle: () => Promise<boolean>;
  updateProfile: (profile: {
    name?: string;
    email?: string | null;
  }) => Promise<boolean>;
  /** GET /me: the account and the screen to show. */
  loadAccount: () => Promise<boolean>;
  setDuty: (on: boolean) => Promise<ActionResult>;
  savePushToken: (token: string) => Promise<void>;
  deleteAccount: () => Promise<ActionResult>;
  /** New access token, or null when the session could not be renewed. */
  refreshSession: () => Promise<string | null>;
  clearSession: () => void;
  logout: () => Promise<void>;
  clearOtpSession: () => void;
  clearError: () => void;
};

const SIGNED_OUT = {
  otpSession: null,
  accessToken: null,
  refreshToken: null,
  tokenExpiresAt: null,
  isNewAccount: false,
  account: null,
  nextStep: null,
  isAuthenticated: false,
  isLoggingOut: false,
  isChangingDuty: false,
  error: null,
  errorCode: null,
  otpCooldown: null,
};

/** Why the account cannot be deleted yet: the office has to act first. */
const DELETE_BLOCKED: Record<string, string> = {
  has_upcoming_bookings:
    'You still have upcoming jobs. Please ask the office to move them first.',
  has_upcoming_jobs:
    'You still have upcoming jobs. Please call the office so they can give them to someone else.',
  has_team: 'You still have team members. Please call the office.',
};

export const isDeleteBlocked = (code: string | null | undefined) =>
  !!code && code in DELETE_BLOCKED;

const failure = (err: unknown, fallback: string): ActionResult => ({
  ok: false,
  code: err instanceof ApiError ? err.code ?? null : null,
  message: describeAuthError(err, fallback),
  details: err instanceof ApiError ? err.details : null,
});

export const useAuthStore = create<AuthStoreState>()(
  persist(
    (set, get) => {
      const applySession = (session: AuthResponse) => {
        setAuthToken(session.accessToken);
        setRefreshToken(session.refreshToken);
        set({
          accessToken: session.accessToken,
          refreshToken: session.refreshToken,
          tokenExpiresAt: Date.now() + session.expiresIn * 1000,
          isNewAccount: Boolean(session.isNewAccount),
          account: session.account,
          nextStep: session.nextStep ?? null,
          isAuthenticated: true,
          blockedMessage: null,
          error: null,
          errorCode: null,
        });
      };

      const toErrorState = (err: unknown, fallback: string) => ({
        error: describeAuthError(err, fallback),
        errorCode: err instanceof ApiError ? err.code ?? null : null,
      });

      const renewTokens = async (): Promise<string | null> => {
        const savedToken = get().refreshToken;
        if (!savedToken) {
          return null;
        }
        try {
          const response = await apiClient.post<AuthResponse>(
            ENDPOINTS.AUTH.REFRESH,
            { refreshToken: savedToken },
            { token: null },
          );
          if (get().refreshToken !== savedToken) {
            return null; // signed out while the refresh was running
          }
          applySession(response);
          return response.accessToken;
        } catch (err: unknown) {
          // Only a clear "no" ends the session. Offline keeps the user in.
          if (err instanceof ApiError && err.code === 'account_blocked') {
            get().clearSession();
            set({ blockedMessage: describeAuthError(err, '') });
          } else if (
            err instanceof ApiError &&
            (err.status === 401 || err.status === 403)
          ) {
            get().clearSession();
          }
          return null;
        }
      };

      return {
        ...SIGNED_OUT,
        blockedMessage: null,
        isSendingOtp: false,
        isVerifyingOtp: false,
        isGoogleSigningIn: false,
        isSavingProfile: false,
        isLoadingAccount: false,

        sendOtp: async (phone, purpose = 'sign_in', channel = 'sms') => {
          set({
            isSendingOtp: true,
            error: null,
            errorCode: null,
            otpCooldown: null,
          });
          try {
            const response = await apiClient.post<Omit<OtpSession, 'purpose'>>(
              purpose === 'link_phone'
                ? ENDPOINTS.ME.SEND_PHONE_CODE
                : ENDPOINTS.AUTH.SEND_OTP,
              { phone: phone.trim(), channel },
              purpose === 'link_phone' ? undefined : { token: null },
            );
            const otpSession: OtpSession = {
              ...response,
              channel: response.channel ?? channel,
              purpose,
              sentAt: Date.now(),
            };
            set({ otpSession, isSendingOtp: false, blockedMessage: null });
            return otpSession;
          } catch (err: unknown) {
            const state = toErrorState(
              err,
              'Failed to send the code. Please try again.',
            );
            const retryAfter =
              err instanceof ApiError
                ? Number(err.details?.retryAfterSeconds)
                : NaN;
            set({
              isSendingOtp: false,
              ...state,
              otpCooldown:
                state.errorCode === 'otp_cooldown' &&
                Number.isFinite(retryAfter) &&
                retryAfter > 0
                  ? { seconds: Math.ceil(retryAfter) }
                  : null,
            });
            // The office switched this sign-in off: the new config hides it.
            if (state.errorCode === 'method_disabled') {
              useAppConfigStore.getState().fetchAppConfig();
            }
            return null;
          }
        },

        verifyOtp: async code => {
          const session = get().otpSession;
          if (!session || get().isVerifyingOtp) {
            return false;
          }
          const { otpId, purpose } = session;
          set({ isVerifyingOtp: true, error: null, errorCode: null });
          try {
            if (purpose === 'link_phone') {
              const view = await apiClient.post<AccountView>(
                ENDPOINTS.ME.VERIFY_PHONE,
                { otpId, code },
              );
              set({ ...view, otpSession: null, isVerifyingOtp: false });
              return true;
            }
            const response = await apiClient.post<AuthResponse>(
              ENDPOINTS.AUTH.VERIFY_OTP,
              { otpId, code, device: getDeviceInfo() },
              { token: null },
            );
            applySession(response);
            set({ otpSession: null, isVerifyingOtp: false });
            return true;
          } catch (err: unknown) {
            const state = toErrorState(
              err,
              'Verification failed. Please try again.',
            );
            set({ isVerifyingOtp: false, ...state });
            if (state.errorCode && CODE_GONE.includes(state.errorCode)) {
              // The code request is finished: resend at once is allowed.
              set(current => ({
                otpSession: current.otpSession
                  ? { ...current.otpSession, resendInSeconds: 0 }
                  : null,
              }));
            }
            return false;
          }
        },

        signInWithGoogle: async () => {
          if (get().isGoogleSigningIn) {
            return false;
          }
          set({ isGoogleSigningIn: true, error: null, errorCode: null });
          try {
            const google = await getGoogleIdToken();
            if (google.type !== 'success') {
              if (google.type === 'error') {
                set({ error: google.message });
              }
              return false;
            }
            logGoogle('5. sending to backend', ENDPOINTS.AUTH.GOOGLE);
            const response = await apiClient.post<AuthResponse>(
              ENDPOINTS.AUTH.GOOGLE,
              { idToken: google.idToken, device: getDeviceInfo() },
              { token: null },
            );
            applySession(response);
            logGoogle('6. signed in', {
              isNewAccount: response.isNewAccount,
              nextStep: response.nextStep,
            });
            return true;
          } catch (err: unknown) {
            logGoogleError(
              'FAILED at backend',
              err instanceof ApiError
                ? {
                    status: err.status,
                    code: err.code,
                    message: err.message,
                    details: err.details,
                  }
                : String(err),
            );
            const state = toErrorState(
              err,
              'Google sign-in failed. Please try again.',
            );
            if (state.errorCode === 'provider_not_configured') {
              // The shared text is about SMS: say it is Google here.
              state.error =
                'Google sign-in is not set up on the server yet. Please use your phone number.';
            }
            set(state);
            if (state.errorCode === 'method_disabled') {
              useAppConfigStore.getState().fetchAppConfig();
            }
            return false;
          } finally {
            set({ isGoogleSigningIn: false });
          }
        },

        updateProfile: async profile => {
          set({ isSavingProfile: true, error: null, errorCode: null });
          try {
            const view = await apiClient.patch<AccountView>(
              ENDPOINTS.ME.PROFILE,
              profile,
            );
            set({ ...view, isSavingProfile: false });
            return true;
          } catch (err: unknown) {
            set({
              isSavingProfile: false,
              ...toErrorState(err, 'Could not save your details.'),
            });
            return false;
          }
        },

        loadAccount: async () => {
          if (!get().isAuthenticated) {
            return false;
          }
          set({ isLoadingAccount: true });
          try {
            const view = await apiClient.get<AccountView>(ENDPOINTS.ME.PROFILE);
            set({ ...view, isLoadingAccount: false });
            return true;
          } catch {
            // Keep the saved account; the next request will show the problem.
            set({ isLoadingAccount: false });
            return false;
          }
        },

        setDuty: async on => {
          const before = get().account;
          const optimistic: DutyStatus = on ? 'on' : 'off';
          set({
            isChangingDuty: true,
            account:
              before && before.chauffeur
                ? {
                    ...before,
                    chauffeur: { ...before.chauffeur, dutyStatus: optimistic },
                  }
                : before,
          });
          try {
            const response = await apiClient.put<{
              data: { dutyStatus: DutyStatus; since: string };
            }>(ENDPOINTS.ME.DUTY, { on });
            const account = get().account;
            set({
              isChangingDuty: false,
              account:
                account && account.chauffeur
                  ? {
                      ...account,
                      chauffeur: {
                        ...account.chauffeur,
                        dutyStatus: response.data.dutyStatus,
                      },
                    }
                  : account,
            });
            return { ok: true };
          } catch (err: unknown) {
            set({ isChangingDuty: false, account: before });
            return failure(err, 'Could not change your duty status.');
          }
        },

        savePushToken: async token => {
          try {
            await apiClient.put<void>(ENDPOINTS.ME.PUSH_TOKEN, {
              token,
              platform: Platform.OS === 'ios' ? 'ios' : 'android',
            });
          } catch {
            // Next sign-in or token refresh tries again.
          }
        },

        deleteAccount: async () => {
          try {
            await apiClient.delete<void>(ENDPOINTS.ME.PROFILE);
            get().clearSession();
            return { ok: true };
          } catch (err: unknown) {
            const blocked =
              err instanceof ApiError && err.code
                ? DELETE_BLOCKED[err.code]
                : undefined;
            if (err instanceof ApiError && blocked) {
              return {
                ok: false,
                code: err.code ?? null,
                message: blocked,
                details: err.details,
              };
            }
            return failure(err, 'Could not delete your account.');
          }
        },

        refreshSession: () => {
          pendingRefresh ??= renewTokens().finally(() => {
            pendingRefresh = null;
          });
          return pendingRefresh;
        },

        clearSession: () => {
          setAuthToken(null);
          setRefreshToken(null);
          set(SIGNED_OUT);
        },

        logout: async () => {
          const savedToken = get().refreshToken;
          set({ isLoggingOut: true });
          try {
            if (savedToken) {
              await apiClient.post<void>(
                ENDPOINTS.AUTH.LOGOUT,
                { refreshToken: savedToken },
                { token: null },
              );
            }
          } catch {
            // Always signs out on this phone, even offline.
          }
          get().clearSession();
        },

        clearOtpSession: () =>
          set({ otpSession: null, error: null, errorCode: null }),

        clearError: () => set({ error: null, errorCode: null }),
      };
    },
    {
      name: 'chauffeur-auth-session',
      storage: createJSONStorage(() => zustandMmkvStorage),
      partialize: state => ({
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        tokenExpiresAt: state.tokenExpiresAt,
        isNewAccount: state.isNewAccount,
        account: state.account,
        nextStep: state.nextStep,
        isAuthenticated: state.isAuthenticated,
      }),
      onRehydrateStorage: () => state => {
        if (state) {
          setAuthToken(state.accessToken);
          setRefreshToken(state.refreshToken);
        }
      },
    },
  ),
);

setSessionHandlers({
  refresh: () => useAuthStore.getState().refreshSession(),
  onSessionEnded: () => useAuthStore.getState().clearSession(),
  onBlocked: message => {
    useAuthStore.getState().clearSession();
    useAuthStore.setState({ blockedMessage: message });
  },
  onAccountNotReady: nextStep =>
    useAuthStore.setState({ nextStep: nextStep as NextStep }),
});
