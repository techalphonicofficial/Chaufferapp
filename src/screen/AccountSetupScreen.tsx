import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthStore } from '../store';
import { SoftHeader } from './motion';
import { Field } from './parts';
import PhoneVerifyForm from './PhoneVerifyForm';
import {
  Button,
  COLORS,
  EnterView,
  ErrorCard,
  PrimaryButton,
  StatusBarCover,
  wideColumn,
} from './ui';

const STEPS = ['verify_phone', 'complete_profile', 'awaiting_approval'];

/** The sign-up step the API asks for: verify_phone or complete_profile. */
const AccountSetupScreen = () => {
  const insets = useSafeAreaInsets();
  const nextStep = useAuthStore(state => state.nextStep);
  const account = useAuthStore(state => state.account);
  const isNewAccount = useAuthStore(state => state.isNewAccount);
  const isSavingProfile = useAuthStore(state => state.isSavingProfile);
  const apiError = useAuthStore(state => state.error);
  const updateProfile = useAuthStore(state => state.updateProfile);
  const logout = useAuthStore(state => state.logout);

  const [name, setName] = useState(account?.name ?? '');
  const [email, setEmail] = useState(account?.email ?? '');
  const [localError, setLocalError] = useState('');

  const isPhoneStep = nextStep === 'verify_phone';
  const stepIndex = Math.max(0, STEPS.indexOf(nextStep ?? ''));

  const handleSaveProfile = () => {
    if (!name.trim()) {
      setLocalError('Please enter your full name.');
      return;
    }
    if (email.trim() && !/^\S+@\S+\.\S+$/.test(email.trim())) {
      setLocalError('Please enter a valid email, or leave it empty.');
      return;
    }
    setLocalError('');
    updateProfile({ name: name.trim(), email: email.trim() || null });
  };

  const error = localError || apiError;

  return (
    <KeyboardAvoidingView style={styles.root} behavior="padding">
      <StatusBar barStyle="light-content" />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 32 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <SoftHeader style={styles.hero}>
          <EnterView key={nextStep} fromX={-30}>
            <Text style={styles.eyebrow}>
              {isNewAccount ? 'WELCOME ABOARD' : 'ALMOST THERE'} · STEP{' '}
              {stepIndex + 1} OF {STEPS.length}
            </Text>
            <Text style={styles.title}>
              {isPhoneStep ? 'Add your mobile number' : 'Tell us about you'}
            </Text>
            <Text style={styles.subtitle}>
              {isPhoneStep
                ? 'The office and your passengers use it to reach you.'
                : 'Your name is shown to the office and to your passengers.'}
            </Text>
          </EnterView>
          <View style={styles.progress}>
            {STEPS.map((step, index) => (
              <View
                key={step}
                style={[
                  styles.progressBar,
                  index <= stepIndex && styles.progressBarDone,
                ]}
              />
            ))}
          </View>
        </SoftHeader>

        <EnterView
          key={`form-${nextStep}`}
          fromY={30}
          delay={120}
          style={wideColumn()}
        >
          {isPhoneStep ? (
            <PhoneVerifyForm onUseOtherAccount={logout} />
          ) : (
            <View style={styles.form}>
              <Field
                label="Full name"
                value={name}
                onChangeText={text => {
                  setName(text);
                  setLocalError('');
                }}
                autoComplete="name"
                autoCapitalize="words"
                maxLength={120}
                placeholder="As on your driver's licence"
              />
              <Field
                label="Email (optional)"
                value={email}
                onChangeText={text => {
                  setEmail(text);
                  setLocalError('');
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                maxLength={190}
                placeholder="name@example.com"
              />
              {error ? <ErrorCard message={error} /> : null}
              <PrimaryButton
                tone="gold"
                label="Continue"
                loading={isSavingProfile}
                onPress={handleSaveProfile}
              />
            </View>
          )}
        </EnterView>

        <Button
          variant="text"
          size="sm"
          tone="muted"
          style={styles.link}
          label="Sign out"
          onPress={logout}
        />
      </ScrollView>
      <StatusBarCover />
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.page },
  content: { paddingHorizontal: 22 },
  form: { gap: 16 },
  link: { marginTop: 16 },
  hero: { marginHorizontal: -22, paddingHorizontal: 22, marginBottom: 26 },
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: COLORS.goldLight,
    marginTop: 18,
  },
  title: { fontSize: 32, fontWeight: '800', color: '#FFFFFF', marginTop: 8 },
  subtitle: {
    fontSize: 15,
    lineHeight: 21,
    color: '#D9D6CF',
    marginTop: 8,
  },
  progress: { flexDirection: 'row', gap: 6, marginTop: 20 },
  progressBar: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
  },
  progressBarDone: { backgroundColor: COLORS.gold },
});

export default AccountSetupScreen;
