/**
 * The card step of "Pay now" (driver guide 17): the Stripe PaymentSheet with
 * the clientSecret + publishableKey of POST /v1/driver/wallet/pay. The key
 * comes from the API every time: there is no Stripe key in the app.
 * Whatever the sheet answers, PayNowSheet always asks the API for the result
 * (POST /v1/driver/wallet/pay/{paymentId}/check).
 */
import { Linking } from 'react-native';
import {
  handleURLCallback,
  initPaymentSheet,
  initStripe,
  PaymentSheetError,
  presentPaymentSheet,
} from '@stripe/stripe-react-native';
import type { WalletPayStart } from '../../store';
import { COLORS } from '../ui';

/** The card sheet is in the app. */
export const CARD_SHEET_AVAILABLE = true;

export type CardSheetOutcome =
  | 'completed'
  | 'canceled'
  | 'failed'
  | 'unavailable';

/** For 3-D Secure: the bank's page sends the chauffeur back to the app. */
const URL_SCHEME = 'valiantchauffeur';
const RETURN_URL = `${URL_SCHEME}://stripe-redirect`;

let isListeningForLinks = false;
const listenForStripeLinks = () => {
  if (isListeningForLinks) {
    return;
  }
  isListeningForLinks = true;
  Linking.addEventListener('url', ({ url }) => {
    if (url.startsWith(`${URL_SCHEME}://`)) {
      handleURLCallback(url).catch(() => {});
    }
  });
};

const SHEET_APPEARANCE = {
  colors: {
    primary: COLORS.brand,
    background: '#FFFFFF',
    componentBackground: '#FFFFFF',
    componentBorder: '#DCD4C6',
    componentDivider: COLORS.line,
    primaryText: COLORS.ink,
    secondaryText: COLORS.muted,
    componentText: COLORS.ink,
    placeholderText: COLORS.placeholder,
    icon: COLORS.muted,
    error: COLORS.error,
  },
  shapes: { borderRadius: 14, borderWidth: 1 },
  primaryButton: {
    colors: { background: COLORS.gold, text: '#1B1309', border: COLORS.gold },
    shapes: { borderRadius: 12 },
  },
};

/** The sheet's last error, shown when the outcome is 'failed'. */
let lastCardSheetError: string | null = null;
export const getLastCardSheetError = () => lastCardSheetError;

/** Shows the card sheet for this payment. */
export const openWalletCardSheet = async (
  answer: WalletPayStart,
): Promise<CardSheetOutcome> => {
  lastCardSheetError = null;
  if (!answer.clientSecret || !answer.publishableKey) {
    return 'unavailable';
  }
  try {
    listenForStripeLinks();
    await initStripe({
      publishableKey: answer.publishableKey,
      urlScheme: URL_SCHEME,
    });
    const { error: initError } = await initPaymentSheet({
      paymentIntentClientSecret: answer.clientSecret,
      merchantDisplayName: answer.merchantName || 'Valiant',
      allowsDelayedPaymentMethods: false,
      returnURL: RETURN_URL,
      style: 'alwaysLight',
      appearance: SHEET_APPEARANCE,
    });
    if (initError) {
      lastCardSheetError = initError.message;
      return 'failed';
    }
    const { error } = await presentPaymentSheet();
    if (!error) {
      return 'completed';
    }
    if (error.code === PaymentSheetError.Canceled) {
      return 'canceled';
    }
    lastCardSheetError = error.message;
    return 'failed';
  } catch (err: unknown) {
    lastCardSheetError =
      err instanceof Error ? err.message : 'The payment did not open.';
    return 'failed';
  }
};
