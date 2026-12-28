import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  formatClock,
  formatDateTime,
  formatDayLabel,
  formatFromNow,
} from '../api';
import { useAppConfigStore, useTeamStore } from '../store';
import { PaidTripCard } from './collect';
import HandOffSheet from './HandOffSheet';
import {
  callNumber,
  Card,
  JOB_STATUS_LABELS,
  JOB_TYPE_LABELS,
  jobTone,
  PhoneIcon,
  RouteView,
  StatusPill,
  collectSummary,
  paidState,
} from './parts';
import {
  BottomSheet,
  COLORS,
  EnterView,
  ErrorCard,
  PageHeader,
  Button,
  PrimaryButton,
  Skeleton,
  wideColumn,
} from './ui';

/** Lead: a job given to a team member — who drives it, take back, give again. */
const TeamJobScreen = ({
  jobId,
  onBack,
  onOpenJob,
}: {
  jobId: string;
  onBack: () => void;
  /** After "Take back": the job is the Lead's own again. */
  onOpenJob: (id: string) => void;
}) => {
  const insets = useSafeAreaInsets();
  const { timezone } = useAppConfigStore(state => state.config);
  const job = useTeamStore(state => state.jobs[jobId] ?? null);
  const fetchTeamJob = useTeamStore(state => state.fetchTeamJob);
  const takeBack = useTeamStore(state => state.takeBack);

  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [sheet, setSheet] = useState<'take_back' | 'hand_off' | null>(null);
  const [reason, setReason] = useState('');
  const [sheetError, setSheetError] = useState('');
  const [isTaking, setIsTaking] = useState(false);
  const onBackRef = useRef(onBack);
  useEffect(() => {
    onBackRef.current = onBack;
  });

  const load = useCallback(async () => {
    setIsLoading(true);
    const result = await fetchTeamJob(jobId);
    setIsLoading(false);
    if (result.ok) {
      setLoadError('');
    } else if (result.notFound) {
      // Back with the Lead, or the office took it.
      onBackRef.current();
    } else {
      setLoadError(result.message);
    }
  }, [fetchTeamJob, jobId]);

  useEffect(() => {
    load();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        load();
      }
    });
    return () => sub.remove();
  }, [load]);

  const handleTakeBack = async () => {
    setSheetError('');
    setIsTaking(true);
    const result = await takeBack(jobId, reason);
    setIsTaking(false);
    if (result.ok) {
      setSheet(null);
      onOpenJob(jobId);
      return;
    }
    if (result.code === 'trip_status_changed' || result.code === 'not_found') {
      setSheet(null);
      setActionError(result.message);
      if (result.code === 'not_found') {
        onBack();
      }
      return;
    }
    setSheetError(result.message);
  };

  const teamActions = job?.teamActions ?? [];
  const paid = job && !job.bookingCancelled ? paidState(job.payment) : null;
  const driver = job?.team?.driver ?? null;
  const statusLabel = job
    ? job.bookingCancelled
      ? 'Cancelled by the customer or office'
      : JOB_STATUS_LABELS[job.status]
    : '';
  /** Done, no-show or cancelled: no more call buttons. */
  const isOver = job
    ? job.status === 'completed' ||
      job.status === 'no_show' ||
      job.status === 'cancelled' ||
      job.bookingCancelled
    : false;

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <PageHeader
        title={job?.bookingNumber ?? 'Team job'}
        eyebrow={job ? `Team · ${JOB_TYPE_LABELS[job.type]}` : 'Team job'}
        onBack={onBack}
      />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 20) + 24 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isLoading && job !== null}
            onRefresh={load}
            tintColor={COLORS.brandDark}
            colors={[COLORS.brandDark]}
          />
        }
      >
        {loadError && !job ? (
          <ErrorCard message={loadError} onAction={load} />
        ) : null}
        {!job && !loadError ? (
          <>
            <Skeleton style={styles.skeletonTall} />
            <Skeleton style={styles.skeletonShort} />
          </>
        ) : null}

        {job ? (
          <EnterView fromY={18} style={styles.sections}>
            <View style={styles.hero}>
              <View style={styles.rowBetween}>
                <StatusPill
                  label={statusLabel}
                  tone={jobTone(job.status, job.bookingCancelled)}
                />
                {job.legs > 1 ? (
                  <Text style={styles.leg}>
                    Leg {job.leg} of {job.legs}
                  </Text>
                ) : null}
              </View>
              <Text style={styles.heroDay}>
                {formatDayLabel(job.pickupAt, timezone)}
              </Text>
              <Text style={styles.heroTime}>
                {formatClock(job.pickupAt, timezone)}
              </Text>
              <Text style={styles.meta}>
                Pickup {formatFromNow(job.pickupAt)} ·{' '}
                {formatDateTime(job.pickupAt, timezone)}
              </Text>
              {paid ? null : (
                <Text style={styles.collect}>
                  {collectSummary(job.payment).text}
                </Text>
              )}
            </View>

            {paid ? <PaidTripCard title={paid.title} big={paid.big} /> : null}

            {actionError ? (
              <ErrorCard
                message={actionError}
                onAction={load}
                actionLabel="Reload"
              />
            ) : null}

            <Card>
              <Text style={styles.label}>DRIVER</Text>
              <View style={styles.personRow}>
                <View style={styles.flex}>
                  <Text style={styles.value}>
                    {driver?.name ?? 'Not given to anyone'}
                  </Text>
                  {driver?.phone ? (
                    <Text style={styles.meta}>{driver.phone}</Text>
                  ) : null}
                  {job.status === 'assigned' ? (
                    <Text style={styles.waiting}>
                      Waiting for them to accept
                      {job.answerBy
                        ? ` (by ${formatClock(job.answerBy, timezone)})`
                        : ''}
                    </Text>
                  ) : null}
                </View>
                {driver?.phone && !isOver ? (
                  <TouchableOpacity
                    style={styles.roundButton}
                    onPress={() => callNumber(driver.phone)}
                    accessibilityLabel={`Call ${driver.name}`}
                  >
                    <PhoneIcon color="#FFFFFF" />
                  </TouchableOpacity>
                ) : null}
              </View>
              {job.car ? (
                <Text style={styles.meta}>Car: {job.car.label}</Text>
              ) : null}
            </Card>

            <Card>
              <Text style={styles.label}>PASSENGER</Text>
              <View style={styles.personRow}>
                <View style={styles.flex}>
                  <Text style={styles.value}>{job.passenger.name}</Text>
                  <Text style={styles.meta}>
                    {job.passengers} pax · {job.suitcases} bags
                  </Text>
                </View>
                {job.passenger.phone && !isOver ? (
                  <TouchableOpacity
                    style={styles.roundButton}
                    onPress={() => callNumber(job.passenger.phone)}
                    accessibilityLabel="Call the passenger"
                  >
                    <PhoneIcon color="#FFFFFF" />
                  </TouchableOpacity>
                ) : null}
              </View>
            </Card>

            <Card>
              <Text style={[styles.label, styles.routeLabel]}>ROUTE</Text>
              <RouteView
                pickup={job.pickup}
                stops={job.stops}
                dropoff={job.dropoff}
                hourly={job.hours}
              />
            </Card>

            {job.notes ? (
              <Card>
                <Text style={styles.label}>NOTES FROM THE BOOKING</Text>
                <Text style={styles.notes}>{job.notes}</Text>
              </Card>
            ) : null}

            {teamActions.includes('hand_off') ? (
              <PrimaryButton
                tone="gold"
                label="Give to another team member"
                onPress={() => setSheet('hand_off')}
              />
            ) : null}
            {teamActions.includes('take_back') ? (
              <Button
                variant="danger"
                fullWidth
                label="Take back"
                onPress={() => {
                  setReason('');
                  setSheetError('');
                  setSheet('take_back');
                }}
              />
            ) : null}
          </EnterView>
        ) : null}
      </ScrollView>

      <BottomSheet
        visible={sheet === 'take_back'}
        onBack={() => setSheet(null)}
        scroll
      >
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Take this job back?</Text>
          <Text style={styles.sheetText}>
            It becomes your own job again and {driver?.name ?? 'the member'} is
            told.
          </Text>
          {sheet === 'take_back' ? (
            <TextInput
              style={styles.sheetInput}
              value={reason}
              onChangeText={setReason}
              placeholder="Reason (optional)"
              placeholderTextColor={COLORS.placeholder}
              maxLength={500}
            />
          ) : null}
          {sheetError ? <ErrorCard message={sheetError} /> : null}
          <PrimaryButton
            tone="danger"
            label="Take back"
            loading={isTaking}
            onPress={handleTakeBack}
          />
          <Button
            variant="text"
            size="sm"
            label="Leave it with them"
            onPress={() => setSheet(null)}
          />
        </View>
      </BottomSheet>

      <HandOffSheet
        visible={sheet === 'hand_off'}
        jobId={jobId}
        onClose={() => setSheet(null)}
        onDone={() => {
          setSheet(null);
          load();
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.page },
  flex: { flex: 1 },
  content: { padding: 18, gap: 18, ...wideColumn(18) },
  sections: { gap: 16 },
  skeletonTall: { height: 200, borderRadius: 22 },
  skeletonShort: { height: 120, borderRadius: 20 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  hero: {
    backgroundColor: COLORS.brandTint,
    borderWidth: 1,
    borderColor: COLORS.brandBorder,
    borderRadius: 22,
    padding: 18,
  },
  leg: { fontSize: 12.5, fontWeight: '700', color: COLORS.brandDark },
  heroDay: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.brandDark,
    marginTop: 14,
  },
  heroTime: { fontSize: 34, fontWeight: '800', color: COLORS.ink },
  collect: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.ink,
    marginTop: 10,
  },
  label: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1,
    color: COLORS.muted,
    marginBottom: 3,
  },
  routeLabel: { marginBottom: 12 },
  value: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: COLORS.ink },
  meta: { fontSize: 13, color: COLORS.muted, marginTop: 3 },
  waiting: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.brandDark,
    marginTop: 6,
  },
  notes: { fontSize: 14.5, lineHeight: 21, color: COLORS.text },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  roundButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.brand,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sheet: { gap: 14 },
  sheetTitle: { fontSize: 21, fontWeight: '700', color: COLORS.ink },
  sheetText: { fontSize: 14.5, lineHeight: 21, color: COLORS.muted },
  sheetInput: {
    height: 54,
    borderRadius: 16,
    backgroundColor: COLORS.fill,
    paddingHorizontal: 16,
    fontSize: 16,
    color: COLORS.ink,
  },
});

export default TeamJobScreen;
