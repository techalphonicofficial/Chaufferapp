import React, { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDay, toLocalTime } from '../api';
import { useAgreementStore, useAppConfigStore, useAuthStore } from '../store';
import { SoftHeader } from './motion';
import { Card, CheckIcon, Field } from './parts';
import SignaturePad, { SignaturePadHandle } from './signature/SignaturePad';
import {
  Button,
  COLORS,
  EnterView,
  ErrorCard,
  PageHeader,
  PrimaryButton,
  Skeleton,
  StatusBarCover,
  wideColumn,
} from './ui';

/** "May 31, 2027" in the business timezone. */
export const formatSignedDate = (iso: string, timeZone: string) => {
  const t = toLocalTime(new Date(iso), timeZone);
  return formatDay(
    `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(
      2,
      '0',
    )}`,
  );
};

/** Plain text; a line starting with "#" is a heading, empty lines are space. */
const AgreementBody = ({ body }: { body: string }) => (
  <View>
    {body.split(/\r?\n/).map((line, i) => {
      const text = line.trim();
      if (!text) {
        return <View key={i} style={styles.gap} />;
      }
      if (text.startsWith('#')) {
        return (
          <Text key={i} style={styles.heading} accessibilityRole="header">
            {text.replace(/^#+\s*/, '')}
          </Text>
        );
      }
      return (
        <Text key={i} style={styles.paragraph}>
          {line}
        </Text>
      );
    })}
  </View>
);

/**
 * The agreement to read and sign with a finger (driver guide 14).
 * Without `onBack` it is the required step (`nextStep = sign_agreement`):
 * the app moves on by itself once it is signed.
 */
const AgreementScreen = ({
  onBack,
  onSigned,
}: {
  onBack?: () => void;
  onSigned?: () => void;
}) => {
  const insets = useSafeAreaInsets();
  const timezone = useAppConfigStore(state => state.config.timezone);
  const account = useAuthStore(state => state.account);
  const logout = useAuthStore(state => state.logout);
  const isLoggingOut = useAuthStore(state => state.isLoggingOut);
  const isLoadingAccount = useAuthStore(state => state.isLoadingAccount);
  const agreementState = useAgreementStore(state => state.state);
  const isLoading = useAgreementStore(state => state.isLoading);
  const loadError = useAgreementStore(state => state.error);
  const isSigning = useAgreementStore(state => state.isSigning);
  const fetchAgreement = useAgreementStore(state => state.fetchAgreement);
  const sign = useAgreementStore(state => state.sign);

  const required = !onBack;
  const agreement = agreementState?.agreement ?? null;

  const padRef = useRef<SignaturePadHandle>(null);
  const [agreed, setAgreed] = useState(false);
  const [name, setName] = useState(account?.name ?? '');
  const [hasInk, setHasInk] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchAgreement();
  }, [fetchAgreement]);

  // A different version must be read and ticked again.
  const agreementId = agreement?.id;
  useEffect(() => {
    setAgreed(false);
  }, [agreementId]);

  const canSign = agreed && Boolean(name.trim()) && hasInk;

  const handleSign = async () => {
    if (!agreement) {
      return;
    }
    const signature = padRef.current?.toBase64() ?? null;
    if (!signature) {
      setError('Please sign in the box.');
      return;
    }
    setError('');
    const result = await sign({
      agreementId: agreement.id,
      name: name.trim(),
      signature,
    });
    if (result.ok) {
      if (onBack) {
        onSigned?.();
        onBack();
      }
      return;
    }
    setError(result.message);
    if (
      result.code === 'signature_invalid' ||
      result.code === 'signature_too_big' ||
      result.code === 'signature_empty'
    ) {
      padRef.current?.clear();
    }
    if (result.code === 'agreement_changed') {
      setAgreed(false);
      padRef.current?.clear();
    }
  };

  const lastSigned = agreementState?.lastSigned ?? null;
  const alreadySigned =
    Boolean(agreement && lastSigned) &&
    lastSigned?.agreement.id === agreement?.id;

  return (
    <KeyboardAvoidingView style={styles.root} behavior="padding">
      <StatusBar barStyle="light-content" />
      {onBack ? (
        <PageHeader title="Agreement" eyebrow="My account" onBack={onBack} />
      ) : (
        <SoftHeader style={styles.hero}>
          <Text style={styles.heroEyebrow}>BEFORE YOUR FIRST TRIP</Text>
          <Text style={styles.heroTitle}>Sign the agreement</Text>
          <Text style={styles.heroText}>
            Please read it, tick the box and sign with your finger.
          </Text>
        </SoftHeader>
      )}
      <ScrollView
        contentContainerStyle={[
          styles.content,
          wideColumn(18),
          { paddingBottom: Math.max(insets.bottom, 20) + 24 },
        ]}
        scrollEnabled={!drawing}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isLoading && agreementState !== null}
            onRefresh={fetchAgreement}
            tintColor={COLORS.brandDark}
            colors={[COLORS.brandDark]}
          />
        }
      >
        {loadError ? (
          <ErrorCard message={loadError} onAction={fetchAgreement} />
        ) : null}

        {!agreementState && !loadError ? (
          <>
            <Skeleton style={styles.skeletonShort} />
            <Skeleton style={styles.skeletonTall} />
            <Skeleton style={styles.skeletonShort} />
          </>
        ) : null}

        {agreementState && !agreement ? (
          <Card style={styles.nothing}>
            <Text style={styles.nothingTitle}>Nothing to sign right now.</Text>
            {required ? (
              <Button
                label="Check again"
                loading={isLoadingAccount}
                onPress={() => {
                  useAuthStore.getState().loadAccount();
                  fetchAgreement();
                }}
                style={styles.nothingButton}
              />
            ) : null}
          </Card>
        ) : null}

        {agreement ? (
          <EnterView fromY={18} style={styles.sections}>
            <Card>
              <Text style={styles.title}>{agreement.title}</Text>
              <Text style={styles.version}>Version {agreement.version}</Text>
              <View style={styles.divider} />
              <AgreementBody body={agreement.body} />
            </Card>

            {alreadySigned && lastSigned ? (
              <Text style={styles.signedNote}>
                You signed this version on{' '}
                {formatSignedDate(lastSigned.signedAt, timezone)} as{' '}
                {lastSigned.signedName}.
              </Text>
            ) : null}

            <TouchableOpacity
              style={styles.tick}
              onPress={() => {
                setAgreed(value => !value);
                setError('');
              }}
              activeOpacity={0.8}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: agreed }}
            >
              <View style={[styles.box, agreed && styles.boxOn]}>
                {agreed ? <CheckIcon color="#FFFFFF" /> : null}
              </View>
              <Text style={styles.tickText}>I have read and agree</Text>
            </TouchableOpacity>

            <Field
              label="Your full name"
              value={name}
              onChangeText={value => {
                setName(value);
                setError('');
              }}
              placeholder="Name as it should appear"
              autoCapitalize="words"
              autoComplete="name"
              maxLength={150}
              returnKeyType="done"
            />

            <View style={styles.padSection}>
              <Text style={styles.label}>Your signature</Text>
              <SignaturePad
                ref={padRef}
                onChange={value => {
                  setHasInk(value);
                  setError('');
                }}
                onDrawingChange={setDrawing}
              />
            </View>

            {error ? (
              <Text style={styles.error} accessibilityLiveRegion="polite">
                {error}
              </Text>
            ) : null}

            <PrimaryButton
              tone="gold"
              label="Sign"
              onPress={handleSign}
              loading={isSigning}
              disabled={!canSign}
            />
          </EnterView>
        ) : null}

        {required ? (
          <Button
            variant="text"
            size="sm"
            tone="muted"
            label="Sign out"
            loading={isLoggingOut}
            onPress={logout}
          />
        ) : null}
      </ScrollView>
      {required ? <StatusBarCover /> : null}
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.page },
  hero: { alignItems: 'center', paddingBottom: 26 },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: COLORS.goldLight,
    marginBottom: 6,
  },
  heroTitle: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '800',
    color: '#FFFFFF',
    textAlign: 'center',
  },
  heroText: {
    fontSize: 14,
    lineHeight: 20,
    color: '#D9D6CF',
    textAlign: 'center',
    marginTop: 8,
  },
  content: { padding: 18, gap: 18 },
  sections: { gap: 18 },
  skeletonShort: { height: 80, borderRadius: 20 },
  skeletonTall: { height: 300, borderRadius: 20 },
  nothing: { alignItems: 'center', paddingVertical: 28, gap: 14 },
  nothingTitle: { fontSize: 15.5, fontWeight: '600', color: COLORS.ink },
  nothingButton: { alignSelf: 'center' },
  title: { fontSize: 19, lineHeight: 25, fontWeight: '800', color: COLORS.ink },
  version: { fontSize: 13, color: COLORS.muted, marginTop: 4 },
  divider: { height: 1, backgroundColor: COLORS.line, marginVertical: 14 },
  heading: {
    fontSize: 15.5,
    lineHeight: 22,
    fontWeight: '700',
    color: COLORS.ink,
    marginTop: 4,
    marginBottom: 2,
  },
  paragraph: { fontSize: 14.5, lineHeight: 22, color: COLORS.text },
  gap: { height: 10 },
  signedNote: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.success,
    paddingHorizontal: 4,
  },
  tick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  box: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: COLORS.brandBorder,
    backgroundColor: COLORS.card,
    justifyContent: 'center',
    alignItems: 'center',
  },
  boxOn: { backgroundColor: COLORS.brandDark, borderColor: COLORS.brandDark },
  tickText: { flex: 1, fontSize: 15.5, fontWeight: '600', color: COLORS.ink },
  padSection: { gap: 8 },
  label: { fontSize: 13, fontWeight: '600', color: COLORS.muted },
  error: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.error,
    backgroundColor: COLORS.errorTint,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
});

export default AgreementScreen;
