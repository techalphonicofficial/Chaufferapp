import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatDay, formatMoney, MONTHS, toLocalTime } from '../../api';
import type { CommissionRule, WalletEntry } from '../../store';
import { COLORS } from '../ui';

/** How the office sent a payout; unknown methods are shown as sent. */
export const PAYOUT_METHOD_LABELS: Record<string, string> = {
  bank_transfer: 'Bank transfer',
  interac: 'Interac',
  cheque: 'Cheque',
  cash: 'Cash',
};

export const payoutMethodLabel = (method?: string | null) =>
  method ? PAYOUT_METHOD_LABELS[method] ?? method : '';

/** Wallet entry types for the filter chips (unknown types still list). */
export const ENTRY_TYPE_LABELS: Record<string, string> = {
  trip: 'Trip',
  trip_change: 'Trip change',
  payment: 'Your payment',
  payout: 'Payout',
  adjustment: 'Adjustment',
};

/** bps → "20%" / "12.5%" (2000 = 20%). */
export const percentFromBps = (bps: number) =>
  `${Number((bps / 100).toFixed(2))}%`;

/** "15%" or "$25.00 per trip". */
export const commissionText = (rule: CommissionRule) =>
  rule.type === 'fixed'
    ? `${formatMoney(rule.amount)} per trip`
    : percentFromBps(rule.bps);

/**
 * How an entry reads. A trip the office is paid for shows only your share;
 * a trip change shows your share before and now. null = as the API wrote it.
 */
export const entryView = (entry: WalletEntry) => {
  const { details, trip } = entry;
  const number = trip?.bookingNumber ?? '';
  const before = details?.before;
  const after = details?.after;
  const isChange =
    entry.type === 'trip_change' &&
    typeof before === 'number' &&
    typeof after === 'number';
  if (isChange) {
    return {
      kind: 'change' as const,
      title: number ? `Trip changed · ${number}` : 'Trip changed',
      before,
      after,
    };
  }
  if (details?.amountsHidden) {
    const paid =
      trip?.paymentMethod === 'invoice' ? 'Company account' : 'Paid online';
    return {
      kind: 'share' as const,
      title: `Trip ${number}`.trim() + ` · ${paid}`,
      earned: details.yourShare ?? entry.amount,
    };
  }
  return null;
};

/** +$12.00 / −$4.50: what the office owes you more (+) or less (−). */
export const signedMoney = (cents: number) =>
  cents > 0
    ? `+${formatMoney(cents)}`
    : cents < 0
    ? `−${formatMoney(-cents)}`
    : formatMoney(0);

export const amountColor = (cents: number) =>
  cents > 0 ? COLORS.success : cents < 0 ? COLORS.error : COLORS.text;

/** A calendar day ("2026-12-21") or an instant (shown in the business zone). */
export const formatWalletDate = (value: string, timeZone: string) => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return formatDay(value);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  const t = toLocalTime(date, timeZone);
  return `${MONTHS[t.month - 1]} ${t.day}, ${t.year}`;
};

/** label ........ value, used in tiles, sheets and lists. */
export const WalletLine = ({
  label,
  value,
  strong = false,
  color,
  hint,
}: {
  label: string;
  value: string;
  strong?: boolean;
  color?: string;
  hint?: string;
}) => (
  <View style={styles.line}>
    <View style={styles.lineTexts}>
      <Text style={[styles.lineLabel, strong && styles.strong]}>{label}</Text>
      {hint ? <Text style={styles.lineHint}>{hint}</Text> : null}
    </View>
    <Text
      style={[
        styles.lineValue,
        strong && styles.strong,
        color ? { color } : null,
      ]}
    >
      {value}
    </Text>
  </View>
);

/** A wallet icon drawn with views (no icon font in the app). */
export const WalletIcon = ({ color }: { color: string }) => (
  <View style={styles.iconBox}>
    <View style={[styles.iconBody, { borderColor: color }]}>
      <View style={[styles.iconClasp, { borderColor: color }]} />
    </View>
  </View>
);

const styles = StyleSheet.create({
  line: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  lineTexts: { flex: 1 },
  lineLabel: { fontSize: 14, color: COLORS.muted },
  lineHint: { fontSize: 12, color: COLORS.placeholder, marginTop: 1 },
  lineValue: { fontSize: 14, fontWeight: '600', color: COLORS.text },
  strong: { fontWeight: '800', color: COLORS.ink },
  iconBox: {
    width: 24,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 3,
  },
  iconBody: {
    width: 19,
    height: 14,
    borderRadius: 3,
    borderWidth: 1.8,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  iconClasp: {
    width: 7,
    height: 6,
    borderRadius: 2,
    borderWidth: 1.6,
    marginRight: -1.8,
  },
});
