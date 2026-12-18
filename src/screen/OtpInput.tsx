import React, { ComponentRef, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, TextInput } from 'react-native';
import { Pop, Shake } from './motion';
import { COLORS } from './ui';

/** One box per digit; fills itself from the SMS on phones that offer it. */
const OtpInput = ({
  length,
  value,
  onChange,
  onComplete,
  error,
  autoFocus = true,
}: {
  length: number;
  value: string;
  onChange: (code: string) => void;
  onComplete: (code: string) => void;
  error?: string | null;
  autoFocus?: boolean;
}) => {
  const inputRef = useRef<ComponentRef<typeof TextInput> | null>(null);

  useEffect(() => {
    if (!autoFocus) {
      return;
    }
    const timer = setTimeout(() => inputRef.current?.focus(), 450);
    return () => clearTimeout(timer);
  }, [autoFocus]);

  return (
    <Shake message={error ?? null}>
      <Pressable style={styles.row} onPress={() => inputRef.current?.focus()}>
        {Array.from({ length }).map((_, index) => {
          const digit = value[index] || '';
          const isCurrent = index === Math.min(value.length, length - 1);
          return (
            <Pop
              key={index}
              active={digit !== ''}
              style={[
                styles.box,
                digit ? styles.boxFilled : null,
                isCurrent && styles.boxCurrent,
              ]}
            >
              <Text style={styles.digit}>{digit}</Text>
            </Pop>
          );
        })}
        <TextInput
          ref={inputRef}
          style={styles.hidden}
          value={value}
          onChangeText={text => {
            const digits = text.replace(/\D/g, '').slice(0, length);
            onChange(digits);
            if (digits.length === length) {
              onComplete(digits);
            }
          }}
          keyboardType="number-pad"
          maxLength={length}
          textContentType="oneTimeCode"
          autoComplete="sms-otp"
          caretHidden
          accessibilityLabel="Code"
        />
      </Pressable>
    </Shake>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  box: {
    flex: 1,
    maxWidth: 52,
    height: 56,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'transparent',
    backgroundColor: COLORS.fill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  boxFilled: { backgroundColor: COLORS.card, borderColor: COLORS.brandDark },
  boxCurrent: { borderColor: COLORS.brand },
  digit: { fontSize: 24, fontWeight: '700', color: COLORS.ink },
  hidden: { ...StyleSheet.absoluteFill, opacity: 0.01 },
});

export default OtpInput;
