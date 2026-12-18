import React, { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { MONTHS } from '../api';
import { COLORS } from './ui';

const WEEKDAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const pad = (n: number) => String(n).padStart(2, '0');
const toYmd = (year: number, month: number, day: number) =>
  `${year}-${pad(month + 1)}-${pad(day)}`;

/** A month calendar for a calendar date (YYYY-MM-DD), e.g. an expiry date. */
const DatePicker = ({
  value,
  minimum,
  onChange,
  years = 12,
}: {
  value: string | null;
  /** First date that can be chosen, YYYY-MM-DD. */
  minimum: string;
  onChange: (ymd: string) => void;
  years?: number;
}) => {
  const [minYear, minMonth] = minimum.split('-').map(Number);
  const start = (value ?? minimum).split('-').map(Number);
  const [month, setMonth] = useState({ year: start[0], index: start[1] - 1 });

  const firstWeekday = new Date(
    Date.UTC(month.year, month.index, 1),
  ).getUTCDay();
  const daysInMonth = new Date(
    Date.UTC(month.year, month.index + 1, 0),
  ).getUTCDate();
  const cells: (number | null)[] = [
    ...Array<null>(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length < 42) {
    cells.push(null);
  }

  const canGoBack =
    month.year > minYear ||
    (month.year === minYear && month.index + 1 > minMonth);
  const lastYear = minYear + years;
  const canGoForward = month.year < lastYear || month.index < 11;

  const shift = (by: number) =>
    setMonth(current => {
      const total = current.year * 12 + current.index + by;
      return { year: Math.floor(total / 12), index: total % 12 };
    });

  return (
    <View style={styles.root}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.years}
      >
        {Array.from({ length: years + 1 }, (_, i) => minYear + i).map(year => {
          const selected = year === month.year;
          return (
            <TouchableOpacity
              key={year}
              style={[styles.year, selected && styles.yearSelected]}
              onPress={() =>
                setMonth(current => ({
                  year,
                  index:
                    year === minYear
                      ? Math.max(current.index, minMonth - 1)
                      : current.index,
                }))
              }
              activeOpacity={0.8}
              hitSlop={5}
              accessibilityRole="button"
              accessibilityState={{ selected }}
            >
              <Text
                style={[styles.yearText, selected && styles.yearTextSelected]}
              >
                {year}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <View style={styles.monthRow}>
        <TouchableOpacity
          style={[styles.arrow, !canGoBack && styles.disabled]}
          onPress={() => shift(-1)}
          disabled={!canGoBack}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel="Previous month"
        >
          <Text style={styles.arrowText}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.monthTitle}>
          {MONTHS[month.index]} {month.year}
        </Text>
        <TouchableOpacity
          style={[styles.arrow, !canGoForward && styles.disabled]}
          onPress={() => shift(1)}
          disabled={!canGoForward}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel="Next month"
        >
          <Text style={styles.arrowText}>›</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.grid}>
        {WEEKDAY_LETTERS.map((letter, i) => (
          <Text key={`w${i}`} style={styles.weekday}>
            {letter}
          </Text>
        ))}
        {cells.map((day, i) => {
          if (!day) {
            return <View key={`e${i}`} style={styles.cell} />;
          }
          const ymd = toYmd(month.year, month.index, day);
          const disabled = ymd < minimum;
          const selected = ymd === value;
          return (
            <TouchableOpacity
              key={ymd}
              style={styles.cell}
              onPress={() => onChange(ymd)}
              disabled={disabled}
              activeOpacity={0.8}
              accessibilityState={{ selected, disabled }}
            >
              <View style={[styles.day, selected && styles.daySelected]}>
                <Text
                  style={[
                    styles.dayText,
                    disabled && styles.dayDisabled,
                    selected && styles.dayTextSelected,
                  ]}
                >
                  {day}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { gap: 10 },
  years: { gap: 8, paddingVertical: 5 },
  year: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: COLORS.line,
    justifyContent: 'center',
  },
  yearSelected: { backgroundColor: COLORS.brand, borderColor: COLORS.brand },
  yearText: { fontSize: 13, fontWeight: '600', color: COLORS.text },
  yearTextSelected: { color: '#FFFFFF' },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  arrow: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.fill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  arrowText: { fontSize: 24, lineHeight: 28, color: COLORS.ink },
  disabled: { opacity: 0.3 },
  monthTitle: { fontSize: 16, fontWeight: '700', color: COLORS.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: {
    width: `${100 / 7}%`,
    textAlign: 'center',
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.muted,
    paddingVertical: 4,
  },
  cell: {
    width: `${100 / 7}%`,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  day: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  daySelected: { backgroundColor: COLORS.brand },
  dayText: { fontSize: 14.5, fontWeight: '600', color: COLORS.ink },
  dayDisabled: { color: '#CFCAC0' },
  dayTextSelected: { color: '#FFFFFF' },
});

export default DatePicker;
