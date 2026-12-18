import React, { useCallback, useEffect, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAgreementStore, useAppConfigStore } from '../store';
import AgreementScreen, { formatSignedDate } from './AgreementScreen';
import { CheckIcon, ChevronRight, SectionTitle } from './parts';
import {
  COLORS,
  EnterView,
  ErrorCard,
  PageHeader,
  PageTransition,
  Skeleton,
  wideColumn,
} from './ui';

/** Profile → Agreement: what I signed, a new version, my signed copies. */
const AgreementPage = ({ onBack }: { onBack: () => void }) => {
  const insets = useSafeAreaInsets();
  const timezone = useAppConfigStore(state => state.config.timezone);
  const agreementState = useAgreementStore(state => state.state);
  const isLoading = useAgreementStore(state => state.isLoading);
  const error = useAgreementStore(state => state.error);
  const signed = useAgreementStore(state => state.signed);
  const isLoadingSigned = useAgreementStore(state => state.isLoadingSigned);
  const signedError = useAgreementStore(state => state.signedError);
  const fetchAgreement = useAgreementStore(state => state.fetchAgreement);
  const fetchSigned = useAgreementStore(state => state.fetchSigned);

  const [reading, setReading] = useState(false);
  const [signedLoaded, setSignedLoaded] = useState(false);

  const refresh = useCallback(() => {
    fetchAgreement();
    fetchSigned().finally(() => setSignedLoaded(true));
  }, [fetchAgreement, fetchSigned]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const closeReading = () => setReading(false);
  const lastSigned = agreementState?.lastSigned ?? null;
  const showNewVersion = Boolean(
    agreementState?.newVersion && !agreementState.mustSign,
  );
  const mustSign = Boolean(agreementState?.mustSign);

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <PageHeader title="Agreement" eyebrow="My account" onBack={onBack} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 20) + 24 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={
              (isLoading && agreementState !== null) ||
              (isLoadingSigned && signedLoaded)
            }
            onRefresh={refresh}
            tintColor={COLORS.brandDark}
            colors={[COLORS.brandDark]}
          />
        }
      >
        {error ? <ErrorCard message={error} onAction={fetchAgreement} /> : null}

        {!agreementState && !error ? (
          <Skeleton style={styles.skeletonStatus} />
        ) : null}

        {agreementState ? (
          <EnterView fromY={18} style={styles.sections}>
            <View style={styles.status}>
              <View
                style={[styles.statusIcon, lastSigned && styles.statusIconOk]}
              >
                {lastSigned ? (
                  <CheckIcon />
                ) : (
                  <Text style={styles.statusMark}>!</Text>
                )}
              </View>
              <View style={styles.flex}>
                <Text style={styles.statusTitle}>
                  {lastSigned
                    ? `Signed ${formatSignedDate(
                        lastSigned.signedAt,
                        timezone,
                      )}, version ${lastSigned.agreement.version}`
                    : 'Not signed'}
                </Text>
                {lastSigned ? (
                  <Text style={styles.statusText} numberOfLines={2}>
                    {lastSigned.agreement.title} · {lastSigned.signedName}
                  </Text>
                ) : mustSign ? (
                  <Text style={styles.statusText}>
                    Trips wait until you sign it.
                  </Text>
                ) : null}
              </View>
            </View>

            <View style={styles.group}>
              {showNewVersion ? (
                <>
                  <TouchableOpacity
                    style={[styles.row, styles.rowHighlight]}
                    onPress={() => setReading(true)}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                  >
                    <View style={styles.dot} />
                    <View style={styles.flex}>
                      <Text style={styles.rowTitleStrong}>
                        New version — read and sign
                      </Text>
                      {agreementState.agreement ? (
                        <Text style={styles.rowText}>
                          Version {agreementState.agreement.version} · signing
                          is optional
                        </Text>
                      ) : null}
                    </View>
                    <ChevronRight color={COLORS.brandDark} />
                  </TouchableOpacity>
                  <View style={styles.divider} />
                </>
              ) : null}
              <TouchableOpacity
                style={styles.row}
                onPress={() => setReading(true)}
                activeOpacity={0.75}
                accessibilityRole="button"
              >
                <View style={styles.flex}>
                  <Text style={styles.rowTitle}>
                    {mustSign
                      ? 'Read and sign the agreement'
                      : 'Read the agreement'}
                  </Text>
                </View>
                <ChevronRight />
              </TouchableOpacity>
            </View>
          </EnterView>
        ) : null}

        <View style={styles.section}>
          <SectionTitle>MY SIGNED COPIES</SectionTitle>
          {signedError ? (
            <ErrorCard message={signedError} onAction={fetchSigned} />
          ) : null}
          {!signedLoaded && isLoadingSigned ? (
            <Skeleton style={styles.skeletonList} />
          ) : null}
          {signedLoaded && !signedError && !signed.length ? (
            <Text style={styles.empty}>No signed copies yet.</Text>
          ) : null}
          {signed.length ? (
            <View style={styles.group}>
              {signed.map((copy, index) => (
                <View key={copy.id}>
                  {index > 0 ? <View style={styles.divider} /> : null}
                  <View style={styles.row}>
                    <View style={styles.flex}>
                      <Text style={styles.rowTitle} numberOfLines={2}>
                        {copy.agreement.title}
                      </Text>
                      <Text style={styles.rowText}>
                        Version {copy.agreement.version} · Signed{' '}
                        {formatSignedDate(copy.signedAt, timezone)}
                      </Text>
                      <Text style={styles.rowText} numberOfLines={1}>
                        {copy.signedName}
                      </Text>
                    </View>
                  </View>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </ScrollView>

      <PageTransition visible={reading} onBack={closeReading}>
        <AgreementScreen onBack={closeReading} onSigned={fetchSigned} />
      </PageTransition>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.page },
  flex: { flex: 1 },
  content: { padding: 18, gap: 22, ...wideColumn(18) },
  sections: { gap: 14 },
  section: { gap: 10 },
  skeletonStatus: { height: 84, borderRadius: 20 },
  skeletonList: { height: 140, borderRadius: 20 },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: COLORS.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 16,
  },
  statusIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.brandTint,
    justifyContent: 'center',
    alignItems: 'center',
  },
  statusIconOk: { backgroundColor: '#E7F6EC' },
  statusMark: { fontSize: 18, fontWeight: '800', color: COLORS.brandDark },
  statusTitle: { fontSize: 15.5, fontWeight: '700', color: COLORS.ink },
  statusText: { fontSize: 12.5, color: COLORS.muted, marginTop: 3 },
  group: {
    backgroundColor: COLORS.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.line,
    overflow: 'hidden',
  },
  divider: { height: 1, backgroundColor: '#EFEAE0', marginHorizontal: 18 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  rowHighlight: { backgroundColor: COLORS.brandTint },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: COLORS.gold,
  },
  rowTitle: { fontSize: 15.5, fontWeight: '600', color: COLORS.ink },
  rowTitleStrong: {
    fontSize: 15.5,
    fontWeight: '700',
    color: COLORS.brandDark,
  },
  rowText: { fontSize: 12.5, color: COLORS.muted, marginTop: 2 },
  empty: { fontSize: 14, color: COLORS.muted, paddingHorizontal: 4 },
});

export default AgreementPage;
