import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAppConfigStore, useAuthStore } from '../store';
import OtpInput from './OtpInput';
import { Field } from './parts';
import {
  Button,
  COLORS,
  EnterView,
  ErrorCard,
  PressScale,
  PrimaryButton,
} from './ui';

/**
 * Adds or changes the signed-in chauffeur's mobile number:
 * POST me/phone/send-code -> code boxes -> POST me/phone/verify.
 */
const PhoneVerifyForm = ({
  onVerified,
  onUseOtherAccount,
}: {
  onVerified?: () => void;
  /** phone_in_use: the number has its own account. */
  onUseOtherAccount?: () => void;
}) => {
  const config = useAppConfigStore(state => state.config);
  const otpSession = useAuthStore(state => state.otpSession);
  const isSendingOtp = useAuthStore(state => state.isSendingOtp);
  const isVerifyingOtp = useAuthStore(state => state.isVerifyingOtp);
  const apiError = useAuthStore(state => state.error);
  const errorCode = useAuthStore(state => state.errorCode);
  const otpCooldown = useAuthStore(state => state.otpCooldown);
  const sendOtp = useAuthStore(state => state.sendOtp);
  const verifyOtp = useAuthStore(state => state.verifyOtp);
  const clearOtpSession = useAuthStore(state => state.clearOtpSession);
  const clearError = useAuthStore(state => state.clearError);

  const [phone, setPhone] = useState(
    config.defaultCountry === 'IN' ? '+91 ' : '+1 ',
  );
  const [code, setCode] = useState('');
  const [localError, setLocalError] = useState('');
  const [resendIn, setResendIn] = useState(0);

  const session = otpSession?.purpose === 'link_phone' ? otpSession : null;
  const otpId = session?.otpId;
  const resendInSeconds = session?.resendInSeconds ?? 0;

  // otp_cooldown: wait as long as the API says before the next resend.
  useEffect(() => {
    if (otpCooldown) {
      setResendIn(otpCooldown.seconds);
    }
  }, [otpCooldown]);

  // Leaving the page forgets a half-finished code request.
  useEffect(() => () => clearOtpSession(), [clearOtpSession]);

  useEffect(() => {
    if (!otpId) {
      return;
    }
    setCode('');
    setResendIn(resendInSeconds);
    const timer = setInterval(
      () => setResendIn(seconds => Math.max(0, seconds - 1)),
      1000,
    );
    return () => clearInterval(timer);
  }, [otpId, resendInSeconds]);

  const handleSend = () => {
    if (phone.replace(/\D/g, '').length < 8) {
      setLocalError('Please enter a valid mobile number.');
      return;
    }
    setLocalError('');
    clearError();
    sendOtp(session?.phone ?? phone, 'link_phone');
  };

  const handleVerify = async (value = code) => {
    if (!session || value.length < session.codeLength) {
      return;
    }
    const ok = await verifyOtp(value);
    if (ok) {
      onVerified?.();
    } else {
      setCode('');
    }
  };

  const error = localError || apiError;

  if (!session) {
    return (
      <EnterView key="phone" fromX={28} style={styles.gap}>
        <Field
          label="Mobile number"
          value={phone}
          onChangeText={text => {
            setPhone(text);
            setLocalError('');
            if (apiError) {
              clearError();
            }
          }}
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          hint="We will text you a code to confirm it."
        />
        {error ? <ErrorCard message={error} /> : null}
        {errorCode === 'phone_in_use' && onUseOtherAccount ? (
          <Button
            variant="text"
            size="sm"
            label="Sign out and continue with this number"
            onPress={onUseOtherAccount}
          />
        ) : null}
        <PrimaryButton
          tone="gold"
          label="Send code"
          loading={isSendingOtp}
          onPress={handleSend}
        />
      </EnterView>
    );
  }

  return (
    <EnterView key="code" fromX={28} style={styles.gap}>
      <Text style={styles.sentTo}>Code sent to {session.phone}</Text>
      {session.devCode ? (
        <PressScale
          style={styles.devCode}
          onPress={() => {
            setCode(session.devCode || '');
            handleVerify(session.devCode || '');
          }}
        >
          <Text style={styles.devCodeLabel}>TEST CODE</Text>
          <Text style={styles.devCodeValue}>
            {session.devCode} (tap to use)
          </Text>
        </PressScale>
      ) : null}
      <OtpInput
        length={session.codeLength}
        value={code}
        onChange={value => {
          setCode(value);
          if (apiError) {
            clearError();
          }
        }}
        onComplete={handleVerify}
        error={error}
      />
      {error ? <ErrorCard message={error} /> : null}
      <PrimaryButton
        tone="gold"
        label="Verify"
        loading={isVerifyingOtp}
        disabled={code.length < session.codeLength}
        onPress={() => handleVerify()}
      />
      <View style={styles.row}>
        <Button
          variant="text"
          size="sm"
          label={resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code'}
          // Grey while it counts down, as before.
          labelColor={resendIn > 0 ? COLORS.placeholder : undefined}
          style={resendIn > 0 && styles.waiting}
          disabled={resendIn > 0 || isSendingOtp}
          onPress={handleSend}
        />
        <Button
          variant="text"
          size="sm"
          label="Change number"
          onPress={clearOtpSession}
        />
      </View>
    </EnterView>
  );
};

const styles = StyleSheet.create({
  gap: { gap: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  waiting: { opacity: 1 },
  sentTo: { fontSize: 14, color: COLORS.muted },
  devCode: {
    alignItems: 'center',
    padding: 12,
    borderRadius: 16,
    backgroundColor: COLORS.brandTint,
  },
  devCodeLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: COLORS.brandDark,
    marginBottom: 2,
  },
  devCodeValue: { fontSize: 17, fontWeight: '700', color: COLORS.ink },
});

export default PhoneVerifyForm;
