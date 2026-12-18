// Lead Chauffeur: Team → Schedule. One day, one row per person, a block per
// job and the free time between them (GET /v1/driver/team/schedule).
import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  StyleProp,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { formatClock, MONTHS, todayYmd } from '../../api';
import {
  JobStatus,
  ScheduleJob,
  SchedulePerson,
  TeamSchedule as Schedule,
  useAppConfigStore,
  useTeamStore,
} from '../../store';
import { initialsOf, JOB_STATUS_LABELS } from '../parts';
import { COLORS, EnterView, ErrorCard, PressScale, Skeleton } from '../ui';
import { formatLoad } from './teamParts';

const WEEKDAYS = 'Sun Mon Tue Wed Thu Fri Sat'.split(' ');
const FINISHED = ['completed', 'no_show'];

/** "2026-12-16" + n days, as YYYY-MM-DD (a calendar date, no time zone). */
const addDays = (ymd: string, days: number) => {
  const [year, month, day] = ymd.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
};

const dayLabel = (ymd: string, today: string) => {
  if (ymd === today) {
    return 'Today';
  }
  if (ymd === addDays(today, 1)) {
    return 'Tomorrow';
  }
  if (ymd === addDays(today, -1)) {
    return 'Yesterday';
  }
  const [year, month, day] = ymd.split('-').map(Number);
  const weekday =
    WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return `${weekday}, ${MONTHS[month - 1]} ${day}`;
};

const dateLine = (ymd: string) => {
  const [year, month, day] = ymd.split('-').map(Number);
  const weekday =
    WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return `${weekday}, ${MONTHS[month - 1]} ${day}, ${year}`;
};

const JobBlock = ({
  job,
  timezone,
  onPress,
}: {
  job: ScheduleJob;
  timezone: string;
  onPress?: () => void;
}) => {
  const finished = FINISHED.includes(job.status);
  return (
    <PressScale
      style={[styles.block, finished && styles.blockDone]}
      disabled={!onPress}
      onPress={onPress}
      accessibilityLabel={`Job ${job.bookingNumber}, ${formatClock(
        job.pickupAt,
        timezone,
      )}`}
    >
      <View style={styles.blockTop}>
        <Text style={[styles.blockTime, finished && styles.textDone]}>
          {formatClock(job.pickupAt, timezone)} –{' '}
          {formatClock(job.endsAt, timezone)}
        </Text>
        <Text style={styles.blockStatus}>
          {JOB_STATUS_LABELS[job.status as JobStatus] ?? job.status}
        </Text>
      </View>
      <Text style={styles.blockMeta} numberOfLines={1}>
        #{job.bookingNumber}
        {job.leg > 1 ? ' · return' : ''} · {job.vehicleType} · {job.passengers}{' '}
        pax
      </Text>
      <Text style={styles.blockRoute} numberOfLines={2}>
        {job.from}
        {job.to ? ` → ${job.to}` : ''}
      </Text>
    </PressScale>
  );
};

const PersonRow = ({
  person,
  index,
  timezone,
  onOpen,
}: {
  person: SchedulePerson;
  index: number;
  timezone: string;
  onOpen: (job: ScheduleJob) => void;
}) => {
  const greyed = !person.canTakeJobs;
  const jobs = [...person.jobs].sort(
    (a, b) => new Date(a.pickupAt).getTime() - new Date(b.pickupAt).getTime(),
  );
  return (
    <EnterView fromY={22} delay={Math.min(index, 5) * 60}>
      <View style={[styles.card, greyed && styles.cardOff]}>
        <View style={styles.cardTop}>
          <View style={[styles.avatar, greyed && styles.avatarOff]}>
            <Text style={styles.avatarText}>{initialsOf(person.name)}</Text>
          </View>
          <View style={styles.flex}>
            <Text style={styles.name} numberOfLines={1}>
              {person.isMe ? 'You' : person.name}
            </Text>
            <Text style={styles.meta} numberOfLines={1}>
              {person.car ? person.car.label : 'No car'} ·{' '}
              {formatLoad(person.totals)}
            </Text>
          </View>
          {person.teamStatus === 'paused' ? (
            <Text style={[styles.tag, styles.tagMuted]}>Switched off</Text>
          ) : greyed ? (
            <Text style={[styles.tag, styles.tagMuted]}>Can’t take jobs</Text>
          ) : (
            <Text
              style={[
                styles.tag,
                person.onDuty ? styles.tagGreen : styles.tagMuted,
              ]}
            >
              {person.onDuty ? 'On duty' : 'Off duty'}
            </Text>
          )}
        </View>

        {!jobs.length ? (
          <Text style={styles.free}>Free all day</Text>
        ) : (
          <View style={styles.timeline}>
            {jobs.map((job, jobIndex) => {
              const previous = jobIndex > 0 ? jobs[jobIndex - 1] : null;
              const gap =
                previous &&
                new Date(job.pickupAt).getTime() -
                  new Date(previous.endsAt).getTime() >=
                  60000;
              return (
                <React.Fragment key={`${job.id}-${job.leg}`}>
                  {gap && previous ? (
                    <Text style={styles.free}>
                      Free {formatClock(previous.endsAt, timezone)}–
                      {formatClock(job.pickupAt, timezone)}
                    </Text>
                  ) : null}
                  <JobBlock
                    job={job}
                    timezone={timezone}
                    onPress={job.open ? () => onOpen(job) : undefined}
                  />
                </React.Fragment>
              );
            })}
          </View>
        )}
      </View>
    </EnterView>
  );
};

/** Team → Schedule: who is busy and who is free on one day. */
const TeamSchedule = ({
  contentStyle,
  onOpenJob,
  onOpenTeamJob,
}: {
  contentStyle?: StyleProp<ViewStyle>;
  /** open = job: the Lead's own job (GET /v1/driver/jobs/{id}). */
  onOpenJob: (id: string) => void;
  /** open = team_job: a member's job (GET /v1/driver/team/jobs/{id}). */
  onOpenTeamJob: (id: string) => void;
}) => {
  const timezone = useAppConfigStore(state => state.config.timezone);
  const fetchSchedule = useTeamStore(state => state.fetchSchedule);
  const [today] = useState(() => todayYmd(timezone));
  const [day, setDay] = useState(today);
  const [loaded, setLoaded] = useState<{
    day: string;
    schedule: Schedule;
  } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setIsLoading(true);
    setError('');
    const result = await fetchSchedule(day, 1);
    setIsLoading(false);
    if (result.ok) {
      setLoaded({ day, schedule: result.schedule });
    } else {
      setError(result.message);
    }
  }, [day, fetchSchedule]);

  useEffect(() => {
    load();
  }, [load]);

  const open = (job: ScheduleJob) => {
    if (job.open === 'job') {
      onOpenJob(job.id);
    } else if (job.open === 'team_job') {
      onOpenTeamJob(job.id);
    }
  };

  // Only the day on screen (a slow answer for another day is not shown).
  const shown = loaded && loaded.day === day ? loaded.schedule : null;
  const shownTimezone = shown?.timezone || timezone;

  return (
    <FlatList
      key="schedule"
      data={shown?.data ?? []}
      keyExtractor={item => item.id}
      renderItem={({ item, index }) => (
        <PersonRow
          person={item}
          index={index}
          timezone={shownTimezone}
          onOpen={open}
        />
      )}
      contentContainerStyle={contentStyle}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={isLoading && !!shown}
          onRefresh={load}
          tintColor={COLORS.brandDark}
          colors={[COLORS.brandDark]}
        />
      }
      ListHeaderComponent={
        <View style={styles.headerItems}>
          <View style={styles.dayBar}>
            <TouchableOpacity
              style={styles.arrow}
              onPress={() => setDay(value => addDays(value, -1))}
              accessibilityRole="button"
              accessibilityLabel="Previous day"
            >
              <Text style={styles.arrowText}>‹</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.dayCenter}
              onPress={() => setDay(today)}
              disabled={day === today}
              accessibilityLabel="Go to today"
            >
              <Text style={styles.dayTitle}>{dayLabel(day, today)}</Text>
              <Text style={styles.daySub}>{dateLine(day)}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.arrow}
              onPress={() => setDay(value => addDays(value, 1))}
              accessibilityRole="button"
              accessibilityLabel="Next day"
            >
              <Text style={styles.arrowText}>›</Text>
            </TouchableOpacity>
          </View>
          {error ? <ErrorCard message={error} onAction={load} /> : null}
        </View>
      }
      ListEmptyComponent={
        !shown && !error ? (
          <View style={styles.skeletons}>
            <Skeleton style={styles.skeleton} />
            <Skeleton style={styles.skeleton} />
          </View>
        ) : shown ? (
          <EnterView fromY={16} style={styles.empty}>
            <Text style={styles.emptyTitle}>Nobody to show</Text>
            <Text style={styles.emptyText}>
              Add team members to see who is free.
            </Text>
          </EnterView>
        ) : undefined
      }
    />
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headerItems: { gap: 14 },
  dayBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 6,
  },
  arrow: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: COLORS.brandTint,
    justifyContent: 'center',
    alignItems: 'center',
  },
  arrowText: {
    fontSize: 26,
    lineHeight: 30,
    fontWeight: '600',
    color: COLORS.brandDark,
  },
  dayCenter: { flex: 1, alignItems: 'center' },
  dayTitle: { fontSize: 16, fontWeight: '800', color: COLORS.ink },
  daySub: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 20,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.line,
    gap: 12,
  },
  cardOff: { opacity: 0.6, backgroundColor: COLORS.fill },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.brand,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarOff: { backgroundColor: COLORS.muted },
  avatarText: { fontSize: 13.5, fontWeight: '800', color: COLORS.goldLight },
  name: { fontSize: 15.5, fontWeight: '700', color: COLORS.ink },
  meta: { fontSize: 12.5, color: COLORS.muted, marginTop: 2 },
  tag: {
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    overflow: 'hidden',
  },
  tagGreen: { backgroundColor: '#E7F6EC', color: COLORS.success },
  tagMuted: { backgroundColor: COLORS.fill, color: COLORS.muted },
  timeline: {
    gap: 8,
    borderLeftWidth: 2,
    borderLeftColor: COLORS.brandBorder,
    paddingLeft: 10,
    marginLeft: 18,
  },
  free: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.success,
    paddingVertical: 2,
  },
  block: {
    backgroundColor: COLORS.brandTint,
    borderRadius: 14,
    padding: 10,
    gap: 3,
    borderWidth: 1,
    borderColor: COLORS.brandBorder,
  },
  blockDone: { backgroundColor: COLORS.fill, borderColor: COLORS.line },
  blockTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  blockTime: { fontSize: 14, fontWeight: '800', color: COLORS.ink },
  textDone: { color: COLORS.muted },
  blockStatus: { fontSize: 11.5, fontWeight: '700', color: COLORS.muted },
  blockMeta: { fontSize: 12, color: COLORS.muted },
  blockRoute: { fontSize: 12.5, color: COLORS.text },
  skeletons: { gap: 14 },
  skeleton: { height: 140, borderRadius: 20 },
  empty: {
    alignItems: 'center',
    paddingTop: 40,
    gap: 8,
    paddingHorizontal: 24,
  },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: COLORS.ink },
  emptyText: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.muted,
    textAlign: 'center',
  },
});

export default TeamSchedule;
