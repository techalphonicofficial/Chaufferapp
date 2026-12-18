import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { dollarsToCents, formatMoney } from '../../api';
import { useWalletStore, Wallet } from '../../store';
import { BottomSheet, Button, COLORS } from '../ui';
import {
  CARD_SHEET_AVAILABLE,
  getLastCardSheetError,
  openWalletCardSheet,
} from './cardSheet';
import { percentFromBps } from './walletParts';

/** A pending card payment is asked about again after this long. */
const RECHECK_MS = 4000;

type Phase = 'form' | 'paying' | 'checking' | 'thanks' | 'later';

const centsToText = (cents: number) => (cents / 100).toFixed(2);

const PayNowForm = ({
  wallet,
  onClose,
}: {
  wallet: Wallet;
  onClose: () => void;
}) => {
  const payWallet = useWalletStore(state => state.payWallet);
  const checkPayment = useWalletStore(state => state.checkPayment);
  const fetchWallet = useWalletStore(state => state.fetchWallet);

  const { owed, pay } = wallet;
  const [text, setText] = useState(centsToText(owed));
  const [phase, setPhase] = useState<Phase>('form');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);

  useEffect(
    () => () => {
      alive.current = false;
      if (timer.current) {
        clearTimeout(timer.current);
      }
    },
    [],
  );

  const amount = dollarsToCents(text);
  // Paying everything owed is always allowed; the API checks the rest too.
  const hint =
    amount === null || amount <= 0
      ? 'Enter an amount, like 25.00.'
      : amount > owed
      ? `That is more than you owe (${formatMoney(owed)}).`
      : amount < pay.minAmount && amount !== owed
      ? `The smallest payment is ${formatMoney(pay.minAmount)}.`
      : '';

  const showResult = (status: string, message?: string | null) => {
    if (status === 'succeeded') {
      setPhase('thanks');
      setNote('');
      setError('');
      return;
    }
    if (status === 'failed') {
      setPhase('form');
      setError(message || 'The card payment did not go through.');
      return;
    }
    if (status === 'cancelled') {
      setPhase('form');
      setError('');
      setNote('The payment was cancelled. Nothing was charged.');
      return;
    }
    setPhase('checking');
  };

  /** The answer of the card sheet does not count: the API decides. */
  const check = async (
    paymentId: string,
    again: boolean,
    sheetError: string | null = null,
  ) => {
    const result = await checkPayment(paymentId);
    if (!alive.current) {
      return;
    }
    // The card sheet itself failed (did not open, card refused…) and the
    // API has nothing better: show the sheet's message.
    if (sheetError && (!result.ok || result.check.status !== 'succeeded')) {
      fetchWallet();
      setPhase('form');
      setError(sheetError);
      return;
    }
    fetchWallet();
    if (!result.ok) {
      setPhase('form');
      setError(result.message);
      return;
    }
    showResult(result.check.status, result.check.error);
    if (result.check.status === 'pending' || !result.check.status) {
      if (again) {
        timer.current = setTimeout(() => check(paymentId, false), RECHECK_MS);
      } else {
        setPhase('later');
      }
    }
  };

  const submit = async () => {
    if (!CARD_SHEET_AVAILABLE || hint || amount === null) {
      return;
    }
    setError('');
    setNote('');
    setPhase('paying');
    const start = await payWallet(amount === owed ? undefined : amount);
    if (!alive.current) {
      return;
    }
    if (!start.ok) {
      setPhase('form');
      setError(start.message);
      if (start.code === 'nothing_owed') {
        fetchWallet();
      }
      return;
    }
    const outcome = await openWalletCardSheet(start.payment);
    if (!alive.current) {
      return;
    }
    // Completed, cancelled or failed: always ask the API.
    setPhase('checking');
    await check(
      start.payment.paymentId,
      true,
      outcome === 'failed' ? getLastCardSheetError() : null,
    );
  };

  if (phase === 'thanks' || phase === 'later') {
    return (
      <View style={styles.sheet}>
        <Text style={styles.title}>
          {phase === 'thanks' ? 'Thank you' : 'Checking…'}
        </Text>
        <Text style={styles.text}>
          {phase === 'thanks'
            ? 'Your payment went through. Your wallet is updated.'
            : 'The payment is still being checked. Your wallet updates when it goes through.'}
        </Text>
        <Button label="Done" onPress={onClose} fullWidth />
      </View>
    );
  }

  const busy = phase === 'paying' || phase === 'checking';

  return (
    <View style={styles.sheet}>
      <Text style={styles.title}>Pay the office</Text>
      <Text style={styles.text}>You owe {formatMoney(owed)}.</Text>

      <View>
        <Text style={styles.label}>Amount</Text>
        <View style={styles.inputRow}>
          <Text style={styles.currency}>$</Text>
          <TextInput
            value={text}
            onChangeText={setText}
            keyboardType="decimal-pad"
            editable={!busy}
            style={styles.input}
            accessibilityLabel="Amount to pay, in dollars"
            selectTextOnFocus
          />
        </View>
        {hint ? <Text style={styles.hint}>{hint}</Text> : null}
        {pay.minAmount > 0 ? (
          <Text style={styles.small}>
            At least {formatMoney(Math.min(pay.minAmount, owed))}.
          </Text>
        ) : null}
        {pay.cardFeeBps > 0 ? (
          <Text style={styles.small}>
            A card fee of {percentFromBps(pay.cardFeeBps)} is added on top. The
            total is shown before you pay.
          </Text>
        ) : null}
      </View>

      {!CARD_SHEET_AVAILABLE ? (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>
            Card payment needs an app update. Please contact the office to pay.
          </Text>
        </View>
      ) : null}
      {phase === 'checking' ? <Text style={styles.text}>Checking…</Text> : null}
      {note ? <Text style={styles.text}>{note}</Text> : null}
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}

      <Button
        label={
          amount && !hint ? `Pay ${formatMoney(amount)}` : 'Pay with a card'
        }
        onPress={submit}
        loading={busy}
        disabled={!CARD_SHEET_AVAILABLE || !!hint}
        fullWidth
      />
      <Button
        label="Close"
        variant="text"
        onPress={onClose}
        fullWidth
        disabled={phase === 'paying'}
      />
    </View>
  );
};

/** "Pay now" (driver guide 17): amount → card sheet → check with the API. */
const PayNowSheet = ({
  visible,
  wallet,
  onClose,
}: {
  visible: boolean;
  wallet: Wallet | null;
  onClose: () => void;
}) => (
  <BottomSheet visible={visible} onBack={onClose} scroll>
    {visible && wallet ? (
      <PayNowForm wallet={wallet} onClose={onClose} />
    ) : null}
  </BottomSheet>
);

const styles = StyleSheet.create({
  sheet: { gap: 14 },
  title: { fontSize: 21, fontWeight: '700', color: COLORS.ink },
  text: { fontSize: 14.5, lineHeight: 21, color: COLORS.text },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.muted,
    marginBottom: 6,
    marginLeft: 2,
  },
  inputRow: {
    height: 52,
    borderRadius: 14,
    backgroundColor: COLORS.fill,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  currency: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.muted,
    marginRight: 6,
  },
  input: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.ink,
    paddingVertical: 0,
  },
  hint: { fontSize: 13, color: COLORS.error, marginTop: 6, marginLeft: 2 },
  small: { fontSize: 12.5, color: COLORS.muted, marginTop: 6, marginLeft: 2 },
  notice: {
    borderRadius: 14,
    backgroundColor: '#FFF4E0',
    padding: 12,
  },
  noticeText: { fontSize: 13.5, lineHeight: 19, color: '#8A4B0A' },
  error: { fontSize: 13.5, lineHeight: 19, color: COLORS.error },
});

export default PayNowSheet;
