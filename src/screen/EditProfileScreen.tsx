import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthStore } from '../store';
import { Card, Field } from './parts';
import PhoneVerifyForm from './PhoneVerifyForm';
import {
  COLORS,
  EnterView,
  ErrorCard,
  PageHeader,
  PrimaryButton,
  wideColumn,
} from './ui';

/** Name and email (PATCH me), or a new mobile number (me/phone). */
const EditProfileScreen = ({
  mode,
  onClose,
}: {
  mode: 'profile' | 'phone';
  onClose: () => void;
}) => {
  const insets = useSafeAreaInsets();
  const account = useAuthStore(state => state.account);
  const isSaving = useAuthStore(state => state.isSavingProfile);
  const apiError = useAuthStore(state => state.error);
  const updateProfile = useAuthStore(state => state.updateProfile);
  const clearError = useAuthStore(state => state.clearError);

  const [name, setName] = useState(account?.name ?? '');
  const [email, setEmail] = useState(account?.email ?? '');
  const [localError, setLocalError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    clearError();
  }, [clearError]);

  const handleSave = async () => {
    if (!name.trim()) {
      setLocalError('Please enter your full name.');
      return;
    }
    if (email.trim() && !/^\S+@\S+\.\S+$/.test(email.trim())) {
      setLocalError('Please enter a valid email, or leave it empty.');
      return;
    }
    setLocalError('');
    const ok = await updateProfile({
      name: name.trim(),
      email: email.trim() || null,
    });
    if (ok) {
      setSaved(true);
      setTimeout(onClose, 600);
    }
  };

  const error = localError || apiError;

  return (
    <KeyboardAvoidingView style={styles.root} behavior="padding">
      <StatusBar barStyle="light-content" />
      <PageHeader
        title={mode === 'phone' ? 'Mobile number' : 'Name & email'}
        eyebrow="My account"
        onBack={onClose}
      />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          wideColumn(18),
          { paddingBottom: Math.max(insets.bottom, 20) + 24 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {mode === 'phone' ? (
          <>
            {account?.phone ? (
              <Card>
                <Text style={styles.label}>CURRENT NUMBER</Text>
                <Text style={styles.value}>{account.phone}</Text>
                <Text style={styles.meta}>
                  After you confirm a new number, the old one can no longer sign
                  in.
                </Text>
              </Card>
            ) : null}
            <PhoneVerifyForm onVerified={onClose} />
          </>
        ) : (
          <EnterView fromY={18} style={styles.form}>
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
              label={saved ? 'Saved ✓' : 'Save'}
              loading={isSaving}
              onPress={handleSave}
            />
          </EnterView>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.page },
  content: { padding: 18, gap: 18 },
  form: { gap: 16 },
  label: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1,
    color: COLORS.muted,
    marginBottom: 3,
  },
  value: { fontSize: 17, fontWeight: '700', color: COLORS.ink },
  meta: { fontSize: 12.5, lineHeight: 18, color: COLORS.muted, marginTop: 6 },
});

export default EditProfileScreen;
