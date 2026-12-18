import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { apiClient, ENDPOINTS, errorMessage, resolveMediaUrl } from '../api';
import { zustandMmkvStorage } from '../storage';

export type AppConfigRawData = Record<string, unknown>;

export type AppConfig = {
  businessName: string;
  logo: string | null;
  loginImage: string | null;
  supportPhone: string;
  supportEmail: string;
  timezone: string;
  currency: string;
  defaultCountry: string;
  auth: {
    chauffeurMethods: string[];
    chauffeurSelfSignup: boolean;
  };
  otp: {
    length: number;
    resendCooldownSeconds: number;
    voiceFallbackEnabled: boolean;
  };
  policy: {
    noShowAfterMinutes: number;
    startWindowHours: number;
    waitingFee: number;
    waitingBlockMinutes: number;
    freeWaitingMinutes: number;
  };
  /** Chauffeur wallet (driver guide 17). Money in cents. */
  payout: {
    /** false = hide the Wallet tab. */
    enabled: boolean;
    /** Office commission on the fare, 2000 = 20% (a Lead can have their own). */
    commissionBps: number;
    /** Owed above this blocks new trips; 0 = no limit. */
    owedLimit: number;
    minPayAmount: number;
    cardSurchargeBps: number;
    minPayout: number;
    /** weekly · monthly … */
    cycle: string;
    /** bank_transfer · interac · cheque · cash … */
    methods: string[];
  };
};

export const DEFAULT_APP_CONFIG: AppConfig = {
  businessName: 'Valiant Limo Toronto',
  logo: null,
  loginImage: null,
  supportPhone: '+1 437-833-5100',
  supportEmail: '',
  timezone: 'America/Toronto',
  currency: 'CAD',
  defaultCountry: 'CA',
  auth: { chauffeurMethods: ['phone'], chauffeurSelfSignup: true },
  otp: { length: 6, resendCooldownSeconds: 60, voiceFallbackEnabled: false },
  policy: {
    noShowAfterMinutes: 30,
    startWindowHours: 3,
    waitingFee: 1000,
    waitingBlockMinutes: 15,
    freeWaitingMinutes: 0,
  },
  payout: {
    enabled: false,
    commissionBps: 0,
    owedLimit: 0,
    minPayAmount: 0,
    cardSurchargeBps: 0,
    minPayout: 0,
    cycle: '',
    methods: [],
  },
};

const str = (value: unknown, fallback: string) =>
  typeof value === 'string' && value.trim() ? value.trim() : fallback;
const num = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const bool = (value: unknown, fallback: boolean) =>
  typeof value === 'boolean' ? value : fallback;
const list = (value: unknown, fallback: string[]) =>
  Array.isArray(value) ? value.filter(v => typeof v === 'string') : fallback;

const mapRawAppConfig = (raw: AppConfigRawData): AppConfig => {
  const d = DEFAULT_APP_CONFIG;
  return {
    businessName: str(raw['general.business_name'], d.businessName),
    logo: resolveMediaUrl(raw['branding.logo'] as string | null),
    loginImage: resolveMediaUrl(raw['branding.login_image'] as string | null),
    supportPhone: str(raw['general.support_phone'], d.supportPhone),
    supportEmail: str(raw['general.support_email'], d.supportEmail),
    timezone: str(raw['general.timezone'], d.timezone),
    currency: str(raw['general.currency'], d.currency),
    defaultCountry: str(raw['general.default_country'], d.defaultCountry),
    auth: {
      chauffeurMethods: list(
        raw['auth.chauffeur_methods'],
        d.auth.chauffeurMethods,
      ),
      chauffeurSelfSignup: bool(
        raw['auth.chauffeur_self_signup'],
        d.auth.chauffeurSelfSignup,
      ),
    },
    otp: {
      length: num(raw['otp.length'], d.otp.length),
      resendCooldownSeconds: num(
        raw['otp.resend_cooldown_seconds'],
        d.otp.resendCooldownSeconds,
      ),
      voiceFallbackEnabled: bool(
        raw['otp.voice_fallback_enabled'],
        d.otp.voiceFallbackEnabled,
      ),
    },
    policy: {
      noShowAfterMinutes: num(
        raw['policy.no_show_after_minutes'],
        d.policy.noShowAfterMinutes,
      ),
      startWindowHours: num(
        raw['dispatch.start_window_hours'],
        d.policy.startWindowHours,
      ),
      waitingFee: num(raw['policy.waiting_fee'], d.policy.waitingFee),
      waitingBlockMinutes: num(
        raw['policy.waiting_block_minutes'],
        d.policy.waitingBlockMinutes,
      ),
      freeWaitingMinutes: num(
        raw['policy.free_waiting_minutes'],
        d.policy.freeWaitingMinutes,
      ),
    },
    payout: {
      enabled: bool(raw['payout.enabled'], d.payout.enabled),
      commissionBps: num(raw['payout.commission_bps'], d.payout.commissionBps),
      owedLimit: num(raw['payout.owed_limit'], d.payout.owedLimit),
      minPayAmount: num(raw['payout.min_pay_amount'], d.payout.minPayAmount),
      cardSurchargeBps: num(
        raw['payout.card_surcharge_bps'],
        d.payout.cardSurchargeBps,
      ),
      minPayout: num(raw['payout.min_payout'], d.payout.minPayout),
      cycle: str(raw['payout.cycle'], d.payout.cycle),
      methods: list(raw['payout.methods'], d.payout.methods),
    },
  };
};

/** A question and answer of Help & support (GET /v1/public/faqs). */
export type Faq = { id: string; question: string; answer: string };

type AppConfigStoreState = {
  config: AppConfig;
  isLoading: boolean;
  isLoaded: boolean;
  error: string | null;
  fetchAppConfig: () => Promise<AppConfig | null>;
  /** Help & support questions (not kept on the phone: loaded each time). */
  faqs: Faq[];
  faqsLoaded: boolean;
  isLoadingFaqs: boolean;
  faqsError: string | null;
  fetchFaqs: () => Promise<void>;
};

/** Cached on the phone, so the app still knows the office phone offline. */
export const useAppConfigStore = create<AppConfigStoreState>()(
  persist(
    set => ({
      config: DEFAULT_APP_CONFIG,
      isLoading: false,
      isLoaded: false,
      error: null,
      faqs: [],
      faqsLoaded: false,
      isLoadingFaqs: false,
      faqsError: null,

      fetchFaqs: async () => {
        set({ isLoadingFaqs: true, faqsError: null });
        try {
          const response = await apiClient.get<{ data: Faq[] }>(
            ENDPOINTS.PUBLIC.FAQS,
            { token: null, params: { for: 'chauffeur' } },
          );
          set({
            faqs: Array.isArray(response?.data) ? response.data : [],
            faqsLoaded: true,
            isLoadingFaqs: false,
          });
        } catch (err: unknown) {
          set({
            isLoadingFaqs: false,
            faqsLoaded: true,
            faqsError: errorMessage(err, 'Could not load the questions.'),
          });
        }
      },

      fetchAppConfig: async () => {
        set({ isLoading: true, error: null });
        try {
          const response = await apiClient.get<{ data: AppConfigRawData }>(
            ENDPOINTS.PUBLIC.APP_CONFIG,
            { token: null },
          );
          const config = mapRawAppConfig(response?.data ?? {});
          set({ config, isLoading: false, isLoaded: true });
          return config;
        } catch (err: unknown) {
          set({
            isLoading: false,
            error: errorMessage(err, 'Failed to load app configuration.'),
          });
          return null;
        }
      },
    }),
    {
      name: 'chauffeur-app-config',
      storage: createJSONStorage(() => zustandMmkvStorage),
      partialize: state => ({ config: state.config }),
      merge: (saved, current) => ({
        ...current,
        config: {
          ...DEFAULT_APP_CONFIG,
          ...((saved as Partial<AppConfigStoreState>)?.config ?? {}),
        },
      }),
    },
  ),
);
