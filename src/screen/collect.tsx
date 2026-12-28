/**
 * The "Collect" card and "Payment received" (driver guide 11g). The app never
 * adds or splits money: it shows `remaining` and sends that same number back.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { formatClock, formatMoney } from '../api';
import type { InCarMethod, MoneyInCar } from '../store';
import { TONES } from './parts';
import { BUTTON_MAX_FONT_SCALE, Button, COLORS } from './ui';

export const IN_CAR_METHOD_LABELS: Record<InCarMethod, string> = {
  cash: 'Cash',
  card_machine: 'Card machine',
  in_car: 'Pay in car',
};

/** "Cash" / "Pay in car — cash or card machine" / "Pay in car". */
export const inCarMethodsText = (methods: InCarMethod[]) => {
  if (methods.includes('card_machine')) {
    return methods.includes('cash')
      ? 'Pay in car — cash or card machine'
      : 'Pay in car — card machine';
  }
  if (methods.includes('in_car')) {
    return 'Pay in car';
  }
  return 'Cash';
};

/** One method: no question. Two: the chauffeur picks one. */
export const onlyMethod = (methods: InCarMethod[]): InCarMethod | null =>
  methods.length === 1 ? methods[0] : null;

const AMBER = TONES.warning;
const GREEN = TONES.success;

/**
 * On the job screen, near the top: amber "Collect $X" (with the button),
 * or green "Received ✓" with one line per payment marked.
 * Nothing to collect is a grey line in the hero, not this card.
 */
export const InCarCard = ({
  inCar,
  timezone,
  onMark,
  disabled,
}: {
  inCar: MoneyInCar;
  timezone: string;
  onMark: () => void;
  disabled?: boolean;
}) => {
  if (inCar.status === 'nothing') {
    return null;
  }
  const marks = inCar.marks.map((mark, index) => (
    <Text key={`${mark.at}-${index}`} style={styles.mark}>
      {formatMoney(mark.amount)} · {IN_CAR_METHOD_LABELS[mark.method]} ·{' '}
      {formatClock(mark.at, timezone)}
      {mark.by === 'office' ? ' · recorded by the office' : ''}
    </Text>
  ));

  if (inCar.status === 'received') {
    return (
      <View
        style={[styles.card, styles.received]}
        accessible
        accessibilityLabel={`Received ${formatMoney(inCar.received)}`}
      >
        <Text style={[styles.title, { color: GREEN.fg }]}>
          Received ✓ {formatMoney(inCar.received)}
        </Text>
        {marks}
      </View>
    );
  }

  return (
    <View style={[styles.card, styles.toCollect]}>
      <Text style={[styles.label, { color: AMBER.fg }]}>COLLECT</Text>
      <Text
        style={styles.amount}
        accessibilityLabel={`Collect ${formatMoney(inCar.remaining)}`}
      >
        Collect {formatMoney(inCar.remaining)}
      </Text>
      <Text style={styles.method}>{inCarMethodsText(inCar.methods)}</Text>
      {inCar.extrasAtEnd ? (
        <Text style={styles.small}>
          Waiting, tolls and parking are added when you finish
        </Text>
      ) : null}
      {inCar.received > 0 ? (
        <View style={styles.marks}>
          <Text style={styles.small}>
            Already received {formatMoney(inCar.received)}
          </Text>
          {marks}
        </View>
      ) : null}
      {inCar.canMark ? (
        <Button
          fullWidth
          style={styles.button}
          label="Mark payment received"
          onPress={onMark}
          disabled={disabled}
        />
      ) : null}
    </View>
  );
};

/** Card and company trips: the green card, "Nothing to collect". */
export const PaidTripCard = ({
  title,
  big,
}: {
  title: string;
  big: boolean;
}) => (
  <View
    style={[styles.card, styles.received]}
    accessible
    accessibilityLabel={`${title}. Nothing to collect from the customer`}
  >
    <Text style={[styles.title, big && styles.titleBig, { color: GREEN.fg }]}>
      {title}
    </Text>
    <Text style={styles.method}>Nothing to collect from the customer</Text>
  </View>
);

/** Two big choices: "Cash" and "Card machine". */
export const MethodChoice = ({
  methods,
  value,
  onChange,
}: {
  methods: InCarMethod[];
  value: InCarMethod | null;
  onChange: (method: InCarMethod) => void;
}) => (
  <View style={styles.choices} accessibilityRole="radiogroup">
    {methods.map(method => {
      const selected = value === method;
      return (
        <TouchableOpacity
          key={method}
          style={[styles.choice, selected && styles.choiceSelected]}
          onPress={() => onChange(method)}
          activeOpacity={0.8}
          accessibilityRole="radio"
          accessibilityState={{ selected }}
        >
          <Text
            style={[styles.choiceText, selected && styles.choiceTextSelected]}
            maxFontSizeMultiplier={BUTTON_MAX_FONT_SCALE}
          >
            {IN_CAR_METHOD_LABELS[method]}
          </Text>
        </TouchableOpacity>
      );
    })}
  </View>
);

const styles = StyleSheet.create({
  card: { borderRadius: 20, borderWidth: 1, padding: 18 },
  toCollect: { backgroundColor: AMBER.bg, borderColor: AMBER.fg },
  received: { backgroundColor: GREEN.bg, borderColor: GREEN.fg },
  label: { fontSize: 11, fontWeight: '800', letterSpacing: 1.3 },
  amount: {
    fontSize: 32,
    fontWeight: '800',
    color: COLORS.ink,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  title: { fontSize: 22, fontWeight: '800' },
  titleBig: { fontSize: 28 },
  method: { fontSize: 15, fontWeight: '700', color: COLORS.text, marginTop: 4 },
  small: { fontSize: 13, lineHeight: 18, color: COLORS.muted, marginTop: 6 },
  marks: { marginTop: 2 },
  mark: { fontSize: 13, lineHeight: 18, color: COLORS.text, marginTop: 6 },
  button: { marginTop: 14 },
  choices: { flexDirection: 'row', gap: 10 },
  choice: {
    flex: 1,
    minHeight: 56,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: COLORS.line,
    backgroundColor: COLORS.card,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  choiceSelected: {
    borderColor: COLORS.brandDark,
    backgroundColor: COLORS.brandTint,
  },
  choiceText: { fontSize: 16, fontWeight: '700', color: COLORS.text },
  choiceTextSelected: { color: COLORS.ink },
});
