import React, { useCallback, useEffect, useState } from 'react';
import {
  Animated,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatClock, formatDay, formatFromNow, toLocalTime } from '../api';
import {
  JobTab,
  useAppConfigStore,
  useAuthStore,
  useDocumentsStore,
  useJobsStore,
} from '../store';
import JobCard from './JobCard';
import NotificationBell from './NotificationBell';
import { KenBurns, Pop, useLoop, useSpring } from './motion';
import {
  ChevronRight,
  initialsOf,
  JOB_STATUS_LABELS,
  RouteView,
  SectionTitle,
} from './parts';
import {
  Button,
  COLORS,
  EnterView,
  ErrorCard,
  PressScale,
  wideColumn,
} from './ui';

const TRACK_WIDTH = 64;
const KNOB = 28;

/** The big on / off duty switch. */
const DutySwitch = ({ on, busy }: { on: boolean; busy: boolean }) => {
  const progress = useSpring(on);
  return (
    <View
      style={[styles.track, on && styles.trackOn, busy && styles.trackBusy]}
    >
      <Animated.View
        style={[
          styles.knob,
          {
            transform: [
              {
                translateX: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, TRACK_WIDTH - KNOB - 8],
                }),
              },
            ],
          },
        ]}
      />
    </View>
  );
};

/** A dot that breathes while the chauffeur is on duty or driving. */
const LiveDot = ({ color }: { color: string }) => {
  const breath = useLoop(1100, true);
  return (
    <View style={styles.liveDotBox}>
      <Animated.View
        style={[
          styles.liveHalo,
          {
            backgroundColor: color,
            opacity: breath.interpolate({
              inputRange: [0, 1],
              outputRange: [0.35, 0],
            }),
            transform: [
              {
                scale: breath.interpolate({
                  inputRange: [0, 1],
                  outputRange: [1, 2.4],
                }),
              },
            ],
          },
        ]}
      />
      <View style={[styles.liveDot, { backgroundColor: color }]} />
    </View>
  );
};

const greeting = (timezone: string) => {
  const hour = toLocalTime(new Date(), timezone).hour;
  return hour < 12
    ? 'Good morning'
    : hour < 17
    ? 'Good afternoon'
    : 'Good evening';
};

const HomeScreen = ({
  onOpenJob,
  onOpenJobs,
  onOpenAccount,
  onOpenDocuments,
  onOpenNotifications,
}: {
  onOpenJob: (id: string) => void;
  onOpenJobs: (tab: JobTab) => void;
  onOpenAccount: () => void;
  onOpenDocuments: () => void;
  onOpenNotifications: () => void;
}) => {
  const insets = useSafeAreaInsets();
  const config = useAppConfigStore(state => state.config);
  const account = useAuthStore(state => state.account);
  const isChangingDuty = useAuthStore(state => state.isChangingDuty);
  const setDuty = useAuthStore(state => state.setDuty);
  const loadAccount = useAuthStore(state => state.loadAccount);
  const counts = useJobsStore(state => state.counts);
  const newList = useJobsStore(state => state.lists.new);
  const todayList = useJobsStore(state => state.lists.today);
  const fetchJobs = useJobsStore(state => state.fetchJobs);
  const compliance = useDocumentsStore(state => state.compliance);
  const fetchDocuments = useDocumentsStore(state => state.fetchDocuments);

  const [dutyError, setDutyError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    await Promise.all([
      fetchJobs('new'),
      fetchJobs('today'),
      loadAccount(),
      fetchDocuments(),
    ]);
  }, [fetchDocuments, fetchJobs, loadAccount]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const onDuty = account?.chauffeur?.dutyStatus === 'on';
  const toggleDuty = async () => {
    if (isChangingDuty) {
      return;
    }
    setDutyError('');
    const result = await setDuty(!onDuty);
    if (!result.ok) {
      setDutyError(result.message);
    }
  };

  const driving = todayList.items.find(
    job =>
      job.status === 'on_the_way' ||
      job.status === 'arrived' ||
      job.status === 'on_board',
  );
  const nextJob =
    driving ??
    todayList.items.find(
      job =>
        job.status === 'accepted' &&
        new Date(job.pickupAt).getTime() > Date.now() - 3600000,
    );
  const firstName = account?.name?.trim().split(/\s+/)[0];
  const alerts =
    compliance?.items.filter(
      item =>
        item.state === 'expired' ||
        item.state === 'expiring' ||
        item.state === 'rejected' ||
        item.state === 'missing',
    ) ?? [];

  const tiles: { tab: JobTab; label: string; count: number; hint: string }[] = [
    { tab: 'new', label: 'New', count: counts.new, hint: 'to answer' },
    { tab: 'today', label: 'Today', count: counts.today, hint: 'accepted' },
    {
      tab: 'upcoming',
      label: 'Later',
      count: counts.upcoming,
      hint: 'upcoming',
    },
  ];

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <ScrollView
        contentContainerStyle={{
          paddingBottom: Math.max(insets.bottom, 20) + 112,
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await refresh();
              setRefreshing(false);
            }}
            tintColor={COLORS.goldLight}
            colors={[COLORS.brandDark]}
          />
        }
      >
        <View
          style={[styles.hero, { paddingTop: Math.max(insets.top, 16) + 14 }]}
        >
          <KenBurns source={require('../assest/images/homecar.jpg')} />
          <View style={styles.heroShade} />
          <EnterView fromY={-18} style={styles.heroTop}>
            <View style={styles.flex}>
              <Text style={styles.eyebrow}>
                {config.businessName.toUpperCase()}
              </Text>
              <Text style={styles.hello}>
                {greeting(config.timezone)}
                {firstName ? `,\n${firstName}` : ''}
              </Text>
            </View>
            <NotificationBell dark onPress={onOpenNotifications} />
            <TouchableOpacity
              style={styles.avatar}
              onPress={onOpenAccount}
              activeOpacity={0.8}
              accessibilityLabel="My account"
            >
              <Text style={styles.avatarText}>{initialsOf(account?.name)}</Text>
            </TouchableOpacity>
          </EnterView>
        </View>

        <View style={styles.body}>
          <EnterView fromY={40} delay={100}>
            <Pressable
              style={[styles.duty, onDuty && styles.dutyOn]}
              onPress={toggleDuty}
              accessibilityRole="switch"
              accessibilityState={{ checked: onDuty, busy: isChangingDuty }}
              accessibilityLabel="On duty"
            >
              <View style={styles.flex}>
                <View style={styles.dutyTitleRow}>
                  {onDuty ? (
                    <LiveDot color="#4ADE80" />
                  ) : (
                    <View style={styles.offDot} />
                  )}
                  <Text
                    style={[styles.dutyTitle, onDuty && styles.dutyTitleOn]}
                    numberOfLines={1}
                  >
                    {onDuty ? 'You are on duty' : 'You are off duty'}
                  </Text>
                </View>
                {/* Two lines kept for both texts: the card keeps its height. */}
                <Text
                  style={[styles.dutyText, onDuty && styles.dutyTextOn]}
                  numberOfLines={2}
                >
                  {onDuty
                    ? 'The office sees you as available for jobs.'
                    : 'Go on duty so the office can give you jobs.'}
                </Text>
              </View>
              <DutySwitch on={onDuty} busy={isChangingDuty} />
            </Pressable>
          </EnterView>
          {dutyError ? (
            <View style={styles.gapTop}>
              <ErrorCard message={dutyError} />
            </View>
          ) : null}

          {nextJob ? (
            <EnterView fromY={30} delay={160} style={styles.section}>
              <SectionTitle>{driving ? 'NOW DRIVING' : 'NEXT UP'}</SectionTitle>
              <PressScale
                style={[styles.current, driving && styles.currentDriving]}
                onPress={() => onOpenJob(nextJob.id)}
              >
                <View style={styles.currentTop}>
                  <View style={styles.currentBadge}>
                    {driving ? <LiveDot color={COLORS.goldLight} /> : null}
                    <Text style={styles.currentStatus}>
                      {JOB_STATUS_LABELS[nextJob.status]}
                    </Text>
                  </View>
                  <Text style={styles.currentTime}>
                    {formatClock(nextJob.pickupAt, config.timezone)}
                  </Text>
                </View>
                <Text style={styles.currentName}>{nextJob.passenger.name}</Text>
                <Text style={styles.currentMeta}>
                  {nextJob.bookingNumber} · pickup{' '}
                  {formatFromNow(nextJob.pickupAt)}
                </Text>
                <View style={styles.currentRoute}>
                  <RouteView
                    pickup={nextJob.pickup}
                    stops={nextJob.stops}
                    dropoff={nextJob.dropoff}
                    hourly={nextJob.hours}
                  />
                </View>
                <View style={styles.currentFooter}>
                  <Text style={styles.currentOpen}>
                    {driving ? 'Continue the drive' : 'Open job'}
                  </Text>
                  <ChevronRight color={COLORS.goldLight} />
                </View>
              </PressScale>
            </EnterView>
          ) : null}

          <EnterView fromY={30} delay={220} style={styles.tiles}>
            {tiles.map(tile => (
              <PressScale
                key={tile.tab}
                style={[
                  styles.tile,
                  tile.tab === 'new' && tile.count > 0 && styles.tileHot,
                ]}
                onPress={() => onOpenJobs(tile.tab)}
                accessibilityLabel={`${tile.count} ${tile.label} jobs`}
              >
                <Pop active={tile.count > 0}>
                  <Text style={styles.tileCount}>{tile.count}</Text>
                </Pop>
                <Text style={styles.tileLabel}>{tile.label}</Text>
                <Text style={styles.tileHint}>{tile.hint}</Text>
              </PressScale>
            ))}
          </EnterView>

          {alerts.length ? (
            <EnterView fromY={30} delay={260} style={styles.section}>
              <PressScale style={styles.alert} onPress={onOpenDocuments}>
                <View style={styles.alertIcon}>
                  <Text style={styles.alertMark}>!</Text>
                </View>
                <View style={styles.flex}>
                  <Text style={styles.alertTitle}>
                    {alerts.length === 1
                      ? `${alerts[0].label}: ${
                          alerts[0].state === 'expiring'
                            ? `expires ${
                                alerts[0].expiresOn
                                  ? formatDay(alerts[0].expiresOn)
                                  : 'soon'
                              }`
                            : alerts[0].state === 'expired'
                            ? 'expired'
                            : alerts[0].state === 'rejected'
                            ? 'rejected'
                            : 'missing'
                        }`
                      : `${alerts.length} documents need your attention`}
                  </Text>
                  <Text style={styles.alertText}>Tap to upload a new one</Text>
                </View>
                <ChevronRight />
              </PressScale>
            </EnterView>
          ) : null}

          <EnterView fromY={30} delay={300} style={styles.section}>
            <View style={styles.sectionHead}>
              <SectionTitle>NEW JOBS</SectionTitle>
              {counts.new > 0 ? (
                <Button
                  variant="text"
                  size="sm"
                  style={styles.seeAll}
                  label="See all"
                  onPress={() => onOpenJobs('new')}
                />
              ) : null}
            </View>
            {newList.error ? (
              <ErrorCard
                message={newList.error}
                onAction={() => fetchJobs('new')}
              />
            ) : newList.items.length ? (
              newList.items
                .slice(0, 3)
                .map((job, index) => (
                  <JobCard
                    key={job.id}
                    job={job}
                    index={index}
                    onPress={() => onOpenJob(job.id)}
                  />
                ))
            ) : newList.isLoaded ? (
              <View style={styles.quiet}>
                <Text style={styles.quietTitle}>All caught up</Text>
                <Text style={styles.quietText}>
                  {onDuty
                    ? 'New jobs from the office will show up here.'
                    : 'Go on duty to get new jobs from the office.'}
                </Text>
              </View>
            ) : null}
          </EnterView>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.page },
  flex: { flex: 1 },
  hero: {
    height: 300,
    paddingHorizontal: 22,
    overflow: 'hidden',
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    backgroundColor: COLORS.brand,
  },
  heroShade: {
    ...StyleSheet.absoluteFill,
    backgroundImage:
      'linear-gradient(180deg, rgba(10, 10, 11, 0.78) 0%, rgba(10, 10, 11, 0.35) 55%, rgba(10, 10, 11, 0.85) 100%)',
  },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.goldLight,
    letterSpacing: 1.5,
    marginBottom: 6,
  },
  hello: { fontSize: 30, lineHeight: 36, fontWeight: '800', color: '#FFFFFF' },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.gold,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.6)',
  },
  avatarText: { fontSize: 17, fontWeight: '800', color: COLORS.ink },
  body: { paddingHorizontal: 18, marginTop: -84, ...wideColumn(18) },
  duty: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: COLORS.card,
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: COLORS.line,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.14,
    shadowRadius: 18,
    elevation: 8,
  },
  dutyOn: {
    backgroundColor: COLORS.brand,
    borderColor: COLORS.brand,
    backgroundImage:
      'linear-gradient(150deg, #2C2C32 0%, #1C1C21 60%, #141417 100%)',
  },
  dutyTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 24,
  },
  dutyTitle: { fontSize: 18, fontWeight: '800', color: COLORS.ink },
  dutyTitleOn: { color: '#FFFFFF' },
  dutyText: {
    fontSize: 13,
    lineHeight: 18,
    minHeight: 36,
    color: COLORS.muted,
    marginTop: 4,
  },
  dutyTextOn: { color: '#D9D6CF' },
  offDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#C9C4BA',
  },
  track: {
    width: TRACK_WIDTH,
    height: KNOB + 8,
    borderRadius: (KNOB + 8) / 2,
    backgroundColor: '#DDD8CE',
    padding: 4,
    justifyContent: 'center',
    flexShrink: 0,
  },
  trackOn: {
    backgroundColor: COLORS.gold,
    backgroundImage:
      'linear-gradient(180deg, #EDCD82 0%, #D2AB5C 45%, #A9802F 100%)',
  },
  trackBusy: { opacity: 0.6 },
  knob: {
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    backgroundColor: '#FFFFFF',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  liveDotBox: {
    width: 10,
    height: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  liveHalo: { position: 'absolute', width: 10, height: 10, borderRadius: 5 },
  liveDot: { width: 10, height: 10, borderRadius: 5 },
  gapTop: { marginTop: 12 },
  section: { marginTop: 24, gap: 12 },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  seeAll: { marginVertical: -8, marginRight: -12 },
  current: {
    backgroundColor: COLORS.brand,
    backgroundImage:
      'linear-gradient(160deg, #2C2C32 0%, #212126 55%, #18181C 100%)',
    borderRadius: 22,
    padding: 18,
  },
  currentDriving: { borderWidth: 1.5, borderColor: COLORS.gold },
  currentTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  currentBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  currentStatus: { fontSize: 12, fontWeight: '700', color: COLORS.goldLight },
  currentTime: { fontSize: 22, fontWeight: '800', color: '#FFFFFF' },
  currentName: {
    fontSize: 19,
    fontWeight: '700',
    color: '#FFFFFF',
    marginTop: 14,
  },
  currentMeta: { fontSize: 13, color: '#B9B5AD', marginTop: 3 },
  currentRoute: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    padding: 14,
    marginTop: 14,
  },
  currentFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
  },
  currentOpen: { fontSize: 14, fontWeight: '700', color: COLORS.goldLight },
  tiles: { flexDirection: 'row', gap: 10, marginTop: 24 },
  tile: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.line,
    paddingVertical: 16,
    paddingHorizontal: 14,
  },
  tileHot: {
    backgroundColor: COLORS.brandTint,
    borderColor: COLORS.brandBorder,
  },
  tileCount: { fontSize: 28, fontWeight: '800', color: COLORS.ink },
  tileLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.ink,
    marginTop: 2,
  },
  tileHint: { fontSize: 11.5, color: COLORS.muted, marginTop: 1 },
  alert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFF4E0',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#F7D9A4',
    padding: 14,
  },
  alertIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#B45309',
    justifyContent: 'center',
    alignItems: 'center',
  },
  alertMark: { fontSize: 17, fontWeight: '800', color: '#FFFFFF' },
  alertTitle: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  alertText: { fontSize: 12.5, color: '#8A5A12', marginTop: 2 },
  quiet: {
    backgroundColor: COLORS.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 20,
    alignItems: 'center',
  },
  quietTitle: { fontSize: 16, fontWeight: '700', color: COLORS.ink },
  quietText: {
    fontSize: 13.5,
    lineHeight: 19,
    color: COLORS.muted,
    textAlign: 'center',
    marginTop: 4,
  },
});

export default HomeScreen;
