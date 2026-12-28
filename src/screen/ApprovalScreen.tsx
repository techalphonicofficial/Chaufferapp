import React, { useCallback, useEffect, useState } from 'react';
import {
  Animated,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AppNotification,
  notificationTarget,
  useAppConfigStore,
  useAuthStore,
  useDocumentsStore,
  useNotificationsStore,
} from '../store';
import CarsScreen from './CarsScreen';
import DocumentsScreen from './DocumentsScreen';
import { SoftHeader, useLoop } from './motion';
import NotificationBell from './NotificationBell';
import NotificationsScreen from './NotificationsScreen';
import { callNumber, CheckIcon, ChevronRight, SectionTitle } from './parts';
import ProfilePhotoScreen, { profilePhotoState } from './ProfilePhotoScreen';
import {
  Button,
  COLORS,
  EnterView,
  PageTransition,
  PrimaryButton,
  StatusBarCover,
  wideColumn,
} from './ui';

/** A soft ring that keeps growing, like a radar: "we are on it". */
const Pulse = ({ color }: { color: string }) => {
  const wave = useLoop(1800, false, 200);
  return (
    <View style={styles.pulseBox}>
      <Animated.View
        style={[
          styles.pulseRing,
          {
            borderColor: color,
            opacity: wave.interpolate({
              inputRange: [0, 1],
              outputRange: [0.7, 0],
            }),
            transform: [
              {
                scale: wave.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.6, 1.6],
                }),
              },
            ],
          },
        ]}
      />
      <View style={[styles.pulseCore, { backgroundColor: color }]}>
        <View style={styles.hourglass}>
          <View style={styles.hourTop} />
          <View style={styles.hourBottom} />
        </View>
      </View>
    </View>
  );
};

/** Shown while the office checks a new chauffeur, or when it said no. */
const ApprovalScreen = () => {
  const insets = useSafeAreaInsets();
  const config = useAppConfigStore(state => state.config);
  const nextStep = useAuthStore(state => state.nextStep);
  const account = useAuthStore(state => state.account);
  const isLoadingAccount = useAuthStore(state => state.isLoadingAccount);
  const loadAccount = useAuthStore(state => state.loadAccount);
  const logout = useAuthStore(state => state.logout);
  const isLoggingOut = useAuthStore(state => state.isLoggingOut);
  const compliance = useDocumentsStore(state => state.compliance);
  const documents = useDocumentsStore(state => state.documents);
  const cars = useDocumentsStore(state => state.cars);
  const carsLoaded = useDocumentsStore(state => state.carsLoaded);
  const fetchDocuments = useDocumentsStore(state => state.fetchDocuments);
  const fetchCars = useDocumentsStore(state => state.fetchCars);

  const fetchUnread = useNotificationsStore(state => state.fetchUnread);

  const [page, setPage] = useState<'photo' | 'documents' | 'cars' | null>(null);
  const [carId, setCarId] = useState<string | null>(null);
  const [showNotifications, setShowNotifications] = useState(false);

  const refresh = useCallback(() => {
    loadAccount();
    fetchDocuments();
    fetchCars();
    fetchUnread();
  }, [fetchCars, fetchDocuments, fetchUnread, loadAccount]);

  useEffect(() => {
    refresh();
    // The office may approve at any moment: look again now and then.
    const timer = setInterval(() => {
      loadAccount();
      fetchUnread();
    }, 60000);
    return () => clearInterval(timer);
  }, [fetchUnread, loadAccount, refresh]);

  /** Documents and cars open here; anything else means a new `nextStep`. */
  const openNotification = (item: AppNotification) => {
    const target = notificationTarget(item.data, item.event);
    if (target.screen === 'documents') {
      fetchDocuments();
      setPage('documents');
    } else if (target.screen === 'cars') {
      fetchCars();
      setCarId(target.carId ?? null);
      setPage('cars');
    } else {
      setShowNotifications(false);
      loadAccount();
    }
  };

  const closePage = () => {
    setPage(null);
    setCarId(null);
  };

  const isWaiting = nextStep === 'awaiting_approval';
  const isRejected = nextStep === 'rejected';
  const firstName = account?.name?.trim().split(/\s+/)[0];

  const docsDone = compliance?.ok ?? false;
  const docsMissing =
    compliance?.items.filter(
      item => item.state !== 'ok' && item.state !== 'pending',
    ).length ?? 0;
  const hasCar = cars.length > 0;
  const carsDone = cars.some(
    car => car.status === 'approved' && car.compliance.ok,
  );

  const title = isWaiting
    ? 'We are checking your details'
    : isRejected
    ? 'Application not approved'
    : 'Your account is paused';
  const text = isWaiting
    ? 'The office reviews every new chauffeur. Upload your documents and add your car so they can approve you faster.'
    : isRejected
    ? account?.chauffeur?.rejectionReason
      ? `Reason from the office: “${account.chauffeur.rejectionReason}”`
      : 'The office could not approve your account. Please call them for details.'
    : 'The office has paused your account. Please call the office.';

  const photo = profilePhotoState(documents, account?.avatarUrl);

  const steps = [
    {
      key: 'photo' as const,
      title: 'My photo',
      text: photo.text,
      done: photo.state === 'approved',
    },
    {
      key: 'documents' as const,
      title: 'My documents',
      text: !compliance
        ? 'Licence, permits and more'
        : docsDone
        ? 'All required documents approved'
        : docsMissing
        ? `${docsMissing} to upload`
        : 'Being checked by the office',
      done: docsDone,
    },
    {
      key: 'cars' as const,
      title: 'My cars',
      text: !carsLoaded
        ? 'Your car, its papers and photos'
        : !hasCar
        ? 'Add the car you drive'
        : carsDone
        ? 'Car approved'
        : 'Being checked by the office',
      done: carsDone,
    },
  ];

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 24) + 24 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isLoadingAccount}
            onRefresh={refresh}
            tintColor={COLORS.goldLight}
            colors={[COLORS.brandDark]}
          />
        }
      >
        <SoftHeader style={styles.hero}>
          <View style={styles.bellRow}>
            <NotificationBell dark onPress={() => setShowNotifications(true)} />
          </View>
          <EnterView fromY={-16} style={styles.heroInner}>
            <Pulse color={isWaiting ? COLORS.gold : COLORS.error} />
            <Text style={styles.eyebrow}>
              {firstName ? `HI ${firstName.toUpperCase()}` : 'WELCOME'}
            </Text>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.text}>{text}</Text>
            {isWaiting ? (
              <Text style={styles.hint}>Pull down to check again</Text>
            ) : null}
          </EnterView>
        </SoftHeader>

        {isWaiting ? (
          <EnterView
            fromY={30}
            delay={140}
            style={[styles.section, wideColumn()]}
          >
            <SectionTitle>WHILE YOU WAIT</SectionTitle>
            <View style={styles.group}>
              {steps.map((step, index) => (
                <View key={step.key}>
                  {index > 0 ? <View style={styles.divider} /> : null}
                  <TouchableOpacity
                    style={styles.row}
                    onPress={() => setPage(step.key)}
                    activeOpacity={0.75}
                  >
                    <View
                      style={[styles.stepBadge, step.done && styles.stepDone]}
                    >
                      {step.done ? (
                        <CheckIcon />
                      ) : (
                        <Text style={styles.stepNumber}>{index + 1}</Text>
                      )}
                    </View>
                    <View style={styles.flex}>
                      <Text style={styles.rowTitle}>{step.title}</Text>
                      <Text style={styles.rowText}>{step.text}</Text>
                    </View>
                    <ChevronRight />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          </EnterView>
        ) : null}

        <EnterView
          fromY={30}
          delay={220}
          style={[styles.section, wideColumn()]}
        >
          {config.supportPhone ? (
            <PrimaryButton
              tone={isWaiting ? 'plain' : 'gold'}
              label={`Call the office · ${config.supportPhone}`}
              onPress={() => callNumber(config.supportPhone)}
            />
          ) : null}
          <Button
            variant="secondary"
            tone="danger"
            labelColor="#B91C1C"
            style={styles.signOut}
            fullWidth
            label="Sign out"
            loading={isLoggingOut}
            onPress={logout}
          />
        </EnterView>
      </ScrollView>
      <StatusBarCover />

      <PageTransition
        visible={showNotifications}
        onBack={() => setShowNotifications(false)}
      >
        <NotificationsScreen
          visible={showNotifications}
          onBack={() => setShowNotifications(false)}
          onOpen={openNotification}
        />
      </PageTransition>
      <PageTransition visible={page === 'photo'} onBack={closePage}>
        {page === 'photo' ? <ProfilePhotoScreen onBack={closePage} /> : null}
      </PageTransition>
      <PageTransition visible={page === 'documents'} onBack={closePage}>
        <DocumentsScreen onBack={closePage} />
      </PageTransition>
      <PageTransition visible={page === 'cars'} onBack={closePage}>
        <CarsScreen onBack={closePage} openCarId={carId} />
      </PageTransition>
    </View>
  );
};

const styles = StyleSheet.create({
  // The light red sign-out button it always was.
  signOut: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  root: { flex: 1, backgroundColor: COLORS.page },
  flex: { flex: 1 },
  content: { paddingHorizontal: 18, gap: 22 },
  hero: { marginHorizontal: -18, paddingBottom: 30 },
  heroInner: { alignItems: 'center', paddingTop: 10 },
  bellRow: { alignItems: 'flex-end', marginBottom: -44, zIndex: 1 },
  pulseBox: {
    width: 96,
    height: 96,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 18,
  },
  pulseRing: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 2,
  },
  pulseCore: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  hourglass: { alignItems: 'center' },
  hourTop: {
    width: 0,
    height: 0,
    borderLeftWidth: 9,
    borderRightWidth: 9,
    borderTopWidth: 11,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: '#1B1309',
  },
  hourBottom: {
    width: 0,
    height: 0,
    borderLeftWidth: 9,
    borderRightWidth: 9,
    borderBottomWidth: 11,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: '#1B1309',
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: COLORS.goldLight,
    marginBottom: 6,
  },
  title: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '800',
    color: '#FFFFFF',
    textAlign: 'center',
  },
  text: {
    fontSize: 14.5,
    lineHeight: 21,
    color: '#D9D6CF',
    textAlign: 'center',
    marginTop: 10,
    paddingHorizontal: 8,
  },
  hint: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.55)',
    marginTop: 14,
  },
  section: { gap: 12 },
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
    gap: 14,
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  stepBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.brandTint,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepDone: { backgroundColor: '#E7F6EC' },
  stepNumber: { fontSize: 15, fontWeight: '800', color: COLORS.brandDark },
  rowTitle: { fontSize: 15.5, fontWeight: '600', color: COLORS.ink },
  rowText: { fontSize: 12.5, color: COLORS.muted, marginTop: 2 },
});

export default ApprovalScreen;
