// What a car has inside (WiFi, water …), as the customer sees it.
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { COLORS } from './ui';

/** The names as chips with a check mark; nothing when the list is empty. */
export const FacilityChips = ({ items }: { items?: string[] | null }) =>
  items?.length ? (
    <View style={styles.chips}>
      {items.map(item => (
        <View key={item} style={[styles.chip, styles.chipOn]}>
          <View style={styles.check} />
          <Text style={[styles.text, styles.textOn]}>{item}</Text>
        </View>
      ))}
    </View>
  ) : null;

/** Tick what this car has. */
export const FacilityPicker = ({
  options,
  selected,
  onChange,
}: {
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
}) => (
  <View style={styles.chips}>
    {options.map(item => {
      const on = selected.includes(item);
      return (
        <TouchableOpacity
          key={item}
          style={[styles.chip, styles.chipTouch, on && styles.chipOn]}
          onPress={() =>
            onChange(
              on ? selected.filter(name => name !== item) : [...selected, item],
            )
          }
          activeOpacity={0.75}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: on }}
          accessibilityLabel={item}
        >
          <View style={on ? styles.check : styles.box} />
          <Text style={[styles.text, on && styles.textOn]}>{item}</Text>
        </TouchableOpacity>
      );
    })}
  </View>
);

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    maxWidth: '100%',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.card,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipTouch: { minHeight: 44 },
  chipOn: {
    borderColor: COLORS.brandBorder,
    backgroundColor: COLORS.brandTint,
  },
  box: {
    width: 12,
    height: 12,
    borderRadius: 3,
    borderWidth: 1.5,
    borderColor: COLORS.muted,
  },
  // As wide as the empty box, so the chip does not jump when ticked.
  check: {
    width: 6,
    height: 10,
    marginHorizontal: 3,
    marginTop: -2,
    borderRightWidth: 2,
    borderBottomWidth: 2,
    borderColor: COLORS.brandDark,
    transform: [{ rotate: '45deg' }],
  },
  text: {
    flexShrink: 1,
    fontSize: 13.5,
    fontWeight: '600',
    color: COLORS.muted,
  },
  textOn: { color: COLORS.ink },
});
