import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { TeamMemberInput, useAppConfigStore } from '../../store';
import { Field } from '../parts';
import { Button, ButtonRow, COLORS, ErrorCard } from '../ui';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Name, phone and optional email of a team member (add or edit). */
const MemberForm = ({
  title,
  text,
  initial,
  phoneLocked = false,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  title: string;
  text?: string;
  initial?: { name: string; phone: string | null; email: string | null };
  /** They signed in already: the phone cannot change. */
  phoneLocked?: boolean;
  submitLabel: string;
  /** Returns the error to show, or null when it worked. */
  onSubmit: (input: TeamMemberInput) => Promise<string | null>;
  onCancel: () => void;
}) => {
  const defaultCountry = useAppConfigStore(
    state => state.config.defaultCountry,
  );
  const [name, setName] = useState(initial?.name ?? '');
  const [phone, setPhone] = useState(
    initial?.phone ?? (defaultCountry === 'IN' ? '+91 ' : '+1 '),
  );
  const [email, setEmail] = useState(initial?.email ?? '');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const submit = async () => {
    if (name.trim().length < 2) {
      setError('Please enter their name.');
      return;
    }
    if (phone.replace(/\D/g, '').length < 8) {
      setError('Please enter their mobile number.');
      return;
    }
    if (email.trim() && !EMAIL.test(email.trim())) {
      setError('Please check the email address.');
      return;
    }
    setError('');
    setIsSaving(true);
    const message = await onSubmit({
      name: name.trim(),
      phone: phone.trim(),
      email: email.trim() || null,
    });
    setIsSaving(false);
    if (message) {
      setError(message);
    }
  };

  return (
    // Inside a BottomSheet with scroll: the sheet keeps above the keyboard.
    <View style={styles.sheet}>
      <Text style={styles.title}>{title}</Text>
      {text ? <Text style={styles.text}>{text}</Text> : null}
      <Field
        label="Full name"
        value={name}
        onChangeText={value => {
          setName(value);
          setError('');
        }}
        autoCapitalize="words"
        autoComplete="name"
        maxLength={120}
        placeholder="As on their licence"
      />
      <Field
        label="Mobile number"
        value={phone}
        onChangeText={value => {
          setPhone(value);
          setError('');
        }}
        editable={!phoneLocked}
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        hint={
          phoneLocked
            ? "The phone can't change after they signed in."
            : 'They sign in with this number (one-time code).'
        }
      />
      <Field
        label="Email (optional)"
        value={email}
        onChangeText={value => {
          setEmail(value);
          setError('');
        }}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        maxLength={160}
        placeholder="name@example.com"
      />
      {error ? <ErrorCard message={error} /> : null}
      <ButtonRow style={styles.buttons}>
        <Button
          variant="text"
          label="Cancel"
          disabled={isSaving}
          onPress={onCancel}
        />
        <Button label={submitLabel} loading={isSaving} onPress={submit} />
      </ButtonRow>
    </View>
  );
};

const styles = StyleSheet.create({
  sheet: { gap: 14 },
  title: { fontSize: 21, fontWeight: '700', color: COLORS.ink },
  text: { fontSize: 14.5, lineHeight: 21, color: COLORS.muted },
  buttons: { marginTop: 10 },
});

export default MemberForm;
