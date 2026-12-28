import React, { useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { formatDateTime, formatMoney } from '../../api';
import {
  useAppConfigStore,
  useWalletStore,
  WalletEntry,
  WalletFigures,
} from '../../store';
import { BottomSheet, Button, COLORS, ErrorCard, Skeleton } from '../ui';
import {
  amountColor,
  entryView,
  formatWalletDate,
  payoutMethodLabel,
  signedMoney,
  WalletLine,
} from './walletParts';

const TO_LABELS: Record<string, string> = {
  commission: 'Shared',
  chauffeur: 'All yours',
  office: 'Office',
};

const minus = (cents: number) => (cents ? `−${formatMoney(cents)}` : '$0.00');
const plus = (cents: number) => (cents ? `+${formatMoney(cents)}` : '$0.00');

/** "How it was shared" of a trip entry (details.figures). */
const Shared = ({ figures }: { figures: WalletFigures }) => (
  <View style={styles.block}>
    <Text style={styles.blockTitle}>How it was shared</Text>
    {(figures.lines ?? []).map((line, index) => (
      <View key={`${line.code}-${index}`} style={styles.figureLine}>
        <Text style={styles.figureLabel} numberOfLines={2}>
          {line.label}
        </Text>
        <Text style={styles.figureTo}>{TO_LABELS[line.to] ?? line.to}</Text>
        <Text style={styles.figureAmount}>{formatMoney(line.amount)}</Text>
      </View>
    ))}
    <View style={styles.divider} />
    <WalletLine
      label="Shared amount"
      value={formatMoney(figures.commissionable)}
    />
    <WalletLine label="Office commission" value={minus(figures.commission)} />
    <WalletLine
      label="Tips and items all yours"
      value={plus(figures.toChauffeur)}
    />
    <WalletLine
      label="Your share"
      value={formatMoney(figures.chauffeurShare)}
      strong
    />
    <WalletLine label="Collected in the car" value={minus(figures.collected)} />
    <WalletLine
      label={figures.net < 0 ? 'Owed to the office' : 'Into the wallet'}
      value={formatMoney(Math.abs(figures.net))}
      color={amountColor(figures.net)}
      strong
    />
  </View>
);

const EntryBody = ({ entry }: { entry: WalletEntry }) => {
  const timeZone = useAppConfigStore(state => state.config.timezone);
  const fetchEntry = useWalletStore(state => state.fetchEntry);
  const [full, setFull] = useState<WalletEntry | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setError('');
    fetchEntry(entry.id).then(result => {
      if (!active) {
        return;
      }
      if (result.ok) {
        setFull(result.entry);
      } else {
        setError(result.message);
      }
    });
    return () => {
      active = false;
    };
  }, [attempt, entry.id, fetchEntry]);

  const shown = full ?? entry;
  const details = shown.details;
  const view = entryView(shown);
  /** Only your share is shown: no fare, commission, tax or sharing. */
  const shareOnly = view?.kind === 'share';
  const driver = shown.driver
    ? shown.driver.isMe
      ? 'You'
      : shown.driver.name
    : null;

  return (
    <>
      <Text style={styles.title}>{view?.title ?? shown.label}</Text>
      <Text style={styles.meta}>
        {formatDateTime(shown.createdAt, timeZone)}
        {driver ? ` · ${driver}` : ''}
      </Text>
      {view?.kind === 'share' ? (
        <Text style={[styles.text, styles.earnings]}>Your earnings</Text>
      ) : null}
      <Text style={[styles.amount, { color: amountColor(shown.amount) }]}>
        {view?.kind === 'share'
          ? formatMoney(view.earned)
          : signedMoney(shown.amount)}
      </Text>

      <View style={styles.block}>
        {shown.trip?.bookingNumber ? (
          <WalletLine
            label="Booking"
            value={`#${shown.trip.bookingNumber}${
              shown.trip.leg > 1 ? ` · Leg ${shown.trip.leg}` : ''
            }`}
          />
        ) : null}
        {shown.trip?.pickupAt ? (
          <WalletLine
            label="Pickup"
            value={formatDateTime(shown.trip.pickupAt, timeZone)}
          />
        ) : null}
        {shareOnly ? (
          driver ? (
            <WalletLine label="Driver" value={driver} />
          ) : null
        ) : (
          <>
            <WalletLine
              label="Balance after"
              value={formatMoney(shown.balanceAfter)}
            />
            <WalletLine
              label="Owed after"
              value={formatMoney(shown.owedAfter)}
            />
          </>
        )}
      </View>

      {view?.kind === 'change' ? (
        <View style={styles.block}>
          <WalletLine
            label="Your share before"
            value={formatMoney(view.before)}
          />
          <WalletLine label="Your share now" value={formatMoney(view.after)} />
          <WalletLine
            label="Difference"
            value={signedMoney(shown.amount)}
            color={amountColor(shown.amount)}
            strong
          />
        </View>
      ) : null}

      {shown.type === 'payment' &&
      (typeof details?.cardFee === 'number' ||
        typeof details?.charged === 'number') ? (
        <View style={styles.block}>
          {typeof details?.cardFee === 'number' ? (
            <WalletLine label="Card fee" value={formatMoney(details.cardFee)} />
          ) : null}
          {typeof details?.charged === 'number' ? (
            <WalletLine
              label="Charged to the card"
              value={formatMoney(details.charged)}
            />
          ) : null}
        </View>
      ) : null}

      {shown.type === 'payout' && details ? (
        <View style={styles.block}>
          {details.method ? (
            <WalletLine label="How" value={payoutMethodLabel(details.method)} />
          ) : null}
          {details.paidOn ? (
            <WalletLine
              label="Sent on"
              value={formatWalletDate(details.paidOn, timeZone)}
            />
          ) : null}
          {details.reference ? (
            <WalletLine label="Reference" value={details.reference} />
          ) : null}
        </View>
      ) : null}

      {details?.amountsHidden ? null : details?.figures ? (
        <Shared figures={details.figures} />
      ) : shown.type === 'trip' && !full && !error ? (
        <Skeleton style={styles.skeleton} />
      ) : null}

      {shown.note ? (
        <View style={styles.noteBox}>
          <Text style={styles.noteLabel}>
            {shown.type === 'adjustment' ? 'Note from the office' : 'Note'}
          </Text>
          <Text style={styles.text}>{shown.note}</Text>
        </View>
      ) : null}

      {error ? (
        <ErrorCard message={error} onAction={() => setAttempt(a => a + 1)} />
      ) : null}
    </>
  );
};

/** One wallet entry: GET /v1/driver/wallet/entries/{id}. */
const EntrySheet = ({
  entry,
  onClose,
}: {
  entry: WalletEntry | null;
  onClose: () => void;
}) => {
  const { height } = useWindowDimensions();
  return (
    <BottomSheet visible={entry !== null} onBack={onClose}>
      {entry ? (
        <View style={styles.sheet}>
          <ScrollView
            style={{ maxHeight: height * 0.7 }}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
          >
            <EntryBody key={entry.id} entry={entry} />
          </ScrollView>
          <Button
            label="Close"
            variant="secondary"
            onPress={onClose}
            fullWidth
          />
        </View>
      ) : null}
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  // Shrinks with its list on a short screen, so Close stays in view.
  sheet: { gap: 16, flexShrink: 1 },
  content: { gap: 14 },
  title: { fontSize: 21, fontWeight: '700', color: COLORS.ink },
  meta: { fontSize: 13, color: COLORS.muted, marginTop: -8 },
  amount: { fontSize: 26, fontWeight: '800' },
  text: { fontSize: 14.5, lineHeight: 21, color: COLORS.text },
  earnings: { fontWeight: '700' },
  block: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 14,
    gap: 8,
  },
  blockTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.ink,
    marginBottom: 2,
  },
  figureLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  figureLabel: { flex: 1, fontSize: 14, color: COLORS.text },
  figureTo: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.brandDark,
    backgroundColor: COLORS.brandTint,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  figureAmount: {
    minWidth: 72,
    textAlign: 'right',
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text,
  },
  divider: { height: 1, backgroundColor: COLORS.line, marginVertical: 2 },
  skeleton: { height: 180, borderRadius: 16 },
  noteBox: {
    borderRadius: 14,
    backgroundColor: COLORS.fill,
    padding: 12,
    gap: 4,
  },
  noteLabel: { fontSize: 12, fontWeight: '700', color: COLORS.muted },
});

export default EntrySheet;
