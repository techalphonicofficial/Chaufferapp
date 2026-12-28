// Small pieces shared by the chauffeur screens, in the same look as ui.tsx.
import React, { ReactNode, useState } from 'react';
import {
  Linking,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { formatMoney } from '../api';
import type {
  ComplianceState,
  JobStatus,
  MoneyInCar,
  PaymentMethod,
  PaymentState,
  Place,
} from '../store';
import { COLORS } from './ui';

export const callNumber = (phone?: string | null) => {
  const clean = phone?.replace(/[^+\d]/g, '');
  if (clean) {
    Linking.openURL(`tel:${clean}`).catch(() => {});
  }
};

export const textNumber = (phone?: string | null) => {
  const clean = phone?.replace(/[^+\d]/g, '');
  if (clean) {
    Linking.openURL(`sms:${clean}`).catch(() => {});
  }
};

/** Opens Google Maps (or the browser) with directions to the place. */
export const openDirections = (place: Place) => {
  const destination = `${place.lat},${place.lng}`;
  Linking.openURL(
    `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
      destination,
    )}&travelmode=driving`,
  ).catch(() => {});
};

export const JOB_STATUS_LABELS: Record<JobStatus, string> = {
  scheduled: 'Scheduled',
  assigned: 'New job',
  accepted: 'Accepted',
  on_the_way: 'On the way',
  arrived: 'Arrived',
  on_board: 'On board',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_show: 'No-show',
};

export const JOB_TYPE_LABELS = {
  one_way: 'One way',
  round_trip: 'Round trip',
  hourly: 'Hourly',
} as const;

export type Tone = 'gold' | 'dark' | 'success' | 'warning' | 'error' | 'muted';

export const jobTone = (status: JobStatus, cancelled = false): Tone => {
  if (cancelled || status === 'cancelled' || status === 'no_show') {
    return 'error';
  }
  if (status === 'assigned' || status === 'scheduled') {
    return 'gold';
  }
  if (
    status === 'on_the_way' ||
    status === 'arrived' ||
    status === 'on_board'
  ) {
    return 'success';
  }
  if (status === 'completed') {
    return 'muted';
  }
  return 'dark';
};

export const COMPLIANCE_TEXT: Record<
  ComplianceState,
  { label: string; tone: Tone }
> = {
  missing: { label: 'Missing', tone: 'gold' },
  pending: { label: 'Being checked', tone: 'dark' },
  rejected: { label: 'Rejected', tone: 'error' },
  expired: { label: 'Expired', tone: 'error' },
  expiring: { label: 'Expiring soon', tone: 'warning' },
  ok: { label: 'Approved', tone: 'success' },
};

export const TONES: Record<Tone, { bg: string; fg: string }> = {
  gold: { bg: COLORS.brandTint, fg: COLORS.brandDark },
  dark: { bg: '#ECEBE8', fg: COLORS.ink },
  success: { bg: '#E7F6EC', fg: COLORS.success },
  warning: { bg: '#FFF4E0', fg: '#B45309' },
  error: { bg: COLORS.errorTint, fg: COLORS.error },
  muted: { bg: COLORS.fill, fg: COLORS.muted },
};

export const toneColor = (tone: Tone) => TONES[tone].fg;

export const StatusPill = ({
  label,
  tone,
  style,
}: {
  label: string;
  tone: Tone;
  style?: StyleProp<ViewStyle>;
}) => (
  <View style={[styles.pill, { backgroundColor: TONES[tone].bg }, style]}>
    <View style={[styles.pillDot, { backgroundColor: TONES[tone].fg }]} />
    <Text style={[styles.pillText, { color: TONES[tone].fg }]}>{label}</Text>
  </View>
);

/** A labelled text box that lights up while typing. */
export const Field = ({
  label,
  hint,
  style,
  ...props
}: TextInputProps & { label: string; hint?: string }) => {
  const [focused, setFocused] = useState(false);
  return (
    <View style={style as StyleProp<ViewStyle>}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        placeholderTextColor={COLORS.placeholder}
        accessibilityLabel={label}
        {...props}
        onFocus={event => {
          setFocused(true);
          props.onFocus?.(event);
        }}
        onBlur={event => {
          setFocused(false);
          props.onBlur?.(event);
        }}
        style={[styles.field, focused && styles.fieldFocused]}
      />
      {hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}
    </View>
  );
};

export const SectionTitle = ({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) => (
  <View style={style}>
    <Text style={styles.sectionTitle}>{children}</Text>
  </View>
);

export const Card = ({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) => <View style={[styles.card, style]}>{children}</View>;

/** Pickup dot, line, drop-off square. */
export const RouteView = ({
  pickup,
  stops = [],
  dropoff,
  lines = 1,
  hourly,
}: {
  pickup: Place;
  stops?: Place[];
  dropoff: Place | null;
  lines?: number;
  hourly?: number | null;
}) => {
  const places = [pickup, ...stops, ...(dropoff ? [dropoff] : [])];
  return (
    <View style={styles.route}>
      {places.map((place, index) => {
        const last = index === places.length - 1;
        const first = index === 0;
        return (
          <View key={`${place.address}-${index}`} style={styles.routeRow}>
            <View style={styles.timeline}>
              {first ? (
                <View style={styles.dot} />
              ) : last ? (
                <View style={styles.square} />
              ) : (
                <View style={styles.stopDot} />
              )}
              {!last ? <View style={styles.routeLine} /> : null}
            </View>
            <Text
              style={[styles.address, !last && styles.addressGap]}
              numberOfLines={lines}
            >
              {place.address}
            </Text>
          </View>
        );
      })}
      {!dropoff && hourly ? (
        <Text style={styles.hourly}>Hourly hire · {hourly} h</Text>
      ) : null}
    </View>
  );
};

export const ChevronRight = ({ color = '#9AA0AC' }: { color?: string }) => (
  <View style={[styles.chevronRight, { borderColor: color }]} />
);

export const PhoneIcon = ({ color = COLORS.ink }: { color?: string }) => (
  <View style={styles.phoneIcon}>
    <View style={[styles.phoneBody, { borderColor: color }]}>
      <View style={[styles.phoneSpeaker, { backgroundColor: color }]} />
      <View style={[styles.phoneButton, { backgroundColor: color }]} />
    </View>
  </View>
);

export const NavIcon = ({ color = COLORS.ink }: { color?: string }) => (
  <View style={styles.navIcon}>
    <View style={[styles.navArrow, { borderBottomColor: color }]} />
  </View>
);

export const PlusIcon = ({ color = COLORS.ink }: { color?: string }) => (
  <View style={styles.plusIcon}>
    <View style={[styles.plusH, { backgroundColor: color }]} />
    <View style={[styles.plusV, { backgroundColor: color }]} />
  </View>
);

export const CheckIcon = ({ color = COLORS.success }: { color?: string }) => (
  <View style={[styles.check, { borderColor: color }]} />
);

/** The customer's stars for a finished job (never their comment). */
export const RatingStars = ({
  stars,
  size = 15,
  style,
}: {
  stars: number;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) => {
  const full = Math.max(0, Math.min(5, Math.round(stars)));
  return (
    <View
      style={[styles.stars, style]}
      accessible
      accessibilityLabel={`Rated ${full} out of 5`}
    >
      <Text style={[styles.starsOn, { fontSize: size }]}>
        {'★'.repeat(full)}
        <Text style={styles.starsOff}>{'★'.repeat(5 - full)}</Text>
      </Text>
    </View>
  );
};

export const initialsOf = (name?: string | null) =>
  (name?.trim() || 'Chauffeur')
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() || '')
    .join('');

/** How the customer pays a job (driver guide 11f). */
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  card: 'Card',
  in_car: 'Pay in car',
  invoice: 'Company invoice',
};

/** Trips the office is paid for (payment.state); pay_in_car has none. */
export const PAID_STATES: Partial<
  Record<PaymentState, { tag: string; title: string; big: boolean }>
> = {
  paid_online: { tag: 'Paid online', title: 'Paid online ✓', big: true },
  card_pending: { tag: 'Card', title: 'Paying by card', big: false },
  company_account: {
    tag: 'Company account',
    title: 'Company account ✓',
    big: true,
  },
};

type JobPayment = {
  method: PaymentMethod;
  state?: PaymentState;
  collectTotal: number;
  inCar?: MoneyInCar | null;
};

/**
 * Nothing to collect because the office is paid. Money in the car always
 * comes first, also on card trips (extras in cash): then this is null.
 */
export const paidState = (payment: JobPayment) => {
  const collects = payment.inCar
    ? payment.inCar.status !== 'nothing'
    : payment.collectTotal > 0;
  return collects || !payment.state ? null : PAID_STATES[payment.state] ?? null;
};

/**
 * One line about the money of a job: what to collect and how.
 * collect = the driver must take money from the passenger.
 */
export const collectSummary = (
  payment: JobPayment,
): { collect: boolean; text: string } => {
  // Guide 11g: what is still to collect, or what was received, as sent.
  const inCar = payment.inCar;
  if (inCar?.status === 'to_collect') {
    const how = inCar.methods.includes('card_machine')
      ? 'Pay in car (cash or card machine)'
      : inCar.methods.includes('in_car')
      ? 'Pay in car'
      : 'Cash';
    return {
      collect: true,
      text: `Collect ${formatMoney(inCar.remaining)} · ${how}`,
    };
  }
  if (inCar?.status === 'received') {
    return {
      collect: false,
      text: `Received ✓ ${formatMoney(inCar.received)}`,
    };
  }
  const paid = paidState(payment);
  if (paid) {
    return { collect: false, text: paid.tag };
  }
  if (inCar?.status === 'nothing') {
    return {
      collect: false,
      text:
        payment.method === 'invoice'
          ? 'Company invoice · Nothing to collect'
          : payment.method === 'card'
          ? 'Paid by card · Nothing to collect'
          : 'Nothing to collect',
    };
  }
  if (payment.method === 'invoice') {
    return { collect: false, text: 'Company invoice · Nothing to collect' };
  }
  if (payment.collectTotal > 0) {
    const amount = `Collect ${formatMoney(payment.collectTotal)}`;
    if (payment.method === 'cash') {
      return { collect: true, text: `${amount} · Cash` };
    }
    if (payment.method === 'in_car') {
      return { collect: true, text: `${amount} · Pay in car (card or cash)` };
    }
    return { collect: true, text: amount };
  }
  return {
    collect: false,
    text: payment.method === 'card' ? 'Paid by card' : 'Nothing to collect',
  };
};

export const formatBytes = (bytes: number) =>
  bytes >= 1048576
    ? `${(bytes / 1048576).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const styles = StyleSheet.create({
  stars: { flexDirection: 'row', alignItems: 'center' },
  starsOn: { color: COLORS.gold, letterSpacing: 1.5 },
  starsOff: { color: COLORS.line },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  pillDot: { width: 6, height: 6, borderRadius: 3 },
  pillText: { fontSize: 11.5, fontWeight: '700' },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.muted,
    marginBottom: 6,
    marginLeft: 2,
  },
  field: {
    height: 54,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: 'transparent',
    backgroundColor: COLORS.fill,
    paddingHorizontal: 16,
    fontSize: 16,
    fontWeight: '500',
    color: COLORS.ink,
  },
  fieldFocused: { borderColor: COLORS.brand, backgroundColor: COLORS.card },
  fieldHint: { fontSize: 12, color: COLORS.muted, marginTop: 6, marginLeft: 2 },
  sectionTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#737987',
    letterSpacing: 1.3,
    marginLeft: 4,
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 16,
  },
  route: {},
  routeRow: { flexDirection: 'row' },
  timeline: { width: 12, alignItems: 'center', paddingTop: 5, marginRight: 10 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: COLORS.brand },
  stopDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: COLORS.muted,
  },
  square: {
    width: 8,
    height: 8,
    borderRadius: 2,
    backgroundColor: COLORS.gold,
  },
  routeLine: {
    flex: 1,
    width: 1.5,
    backgroundColor: '#D5D9E2',
    marginVertical: 4,
  },
  address: { flex: 1, fontSize: 14, lineHeight: 19, color: COLORS.text },
  addressGap: { marginBottom: 12 },
  hourly: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.brandDark,
    marginTop: 8,
    marginLeft: 22,
  },
  chevronRight: {
    width: 8,
    height: 8,
    borderTopWidth: 2,
    borderRightWidth: 2,
    transform: [{ rotate: '45deg' }],
  },
  phoneIcon: {
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  phoneBody: {
    width: 11,
    height: 17,
    borderRadius: 3,
    borderWidth: 1.8,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 1.5,
  },
  phoneSpeaker: { width: 4, height: 1.5, borderRadius: 1 },
  phoneButton: { width: 3, height: 3, borderRadius: 1.5 },
  navIcon: {
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '45deg' }],
  },
  navArrow: {
    width: 0,
    height: 0,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderBottomWidth: 15,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  plusIcon: {
    width: 14,
    height: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusH: { position: 'absolute', width: 14, height: 2.2, borderRadius: 1 },
  plusV: { position: 'absolute', width: 2.2, height: 14, borderRadius: 1 },
  check: {
    width: 7,
    height: 12,
    borderRightWidth: 2.4,
    borderBottomWidth: 2.4,
    transform: [{ rotate: '45deg' }],
    marginTop: -3,
  },
});
