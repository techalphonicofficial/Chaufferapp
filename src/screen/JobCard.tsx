import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatClock, formatDayLabel } from '../api';
import { Job, useAppConfigStore, useAuthStore } from '../store';
import {
  collectSummary,
  JOB_STATUS_LABELS,
  JOB_TYPE_LABELS,
  jobTone,
  paidState,
  RatingStars,
  RouteView,
  StatusPill,
} from './parts';
import { meetGreetOf } from './MeetGreetCard';
import { COLORS, EnterView, PressScale } from './ui';

/** A job in a list: when, where, status and the money to collect. */
const JobCard = ({
  job,
  index = 0,
  onPress,
  showDriver = false,
}: {
  job: Job;
  index?: number;
  onPress: () => void;
  /** Lead's Team → Jobs: who drives it. */
  showDriver?: boolean;
}) => {
  const timezone = useAppConfigStore(state => state.config.timezone);
  const myId = useAuthStore(state => state.account?.id ?? null);
  const lead = job.team?.lead ?? null;
  const fromLead = lead && lead.id !== myId ? lead.name : null;
  const driver = showDriver ? job.team?.driver?.name ?? null : null;
  const isNew = job.actions.includes('accept');
  const status = job.bookingCancelled
    ? 'Cancelled'
    : JOB_STATUS_LABELS[job.status];
  const money = collectSummary(job.payment);
  /** Paid to the office: a tag in the place of the price. */
  const paid = paidState(job.payment);

  return (
    <EnterView fromY={22} delay={Math.min(index, 5) * 60}>
      <PressScale
        style={[styles.card, isNew && styles.cardNew]}
        onPress={onPress}
        accessibilityLabel={`Job ${job.bookingNumber}, ${status}`}
      >
        <View style={styles.top}>
          <View style={styles.when}>
            <Text style={styles.day}>
              {formatDayLabel(job.pickupAt, timezone)}
            </Text>
            <Text style={styles.time}>
              {formatClock(job.pickupAt, timezone)}
            </Text>
          </View>
          <StatusPill
            label={status}
            tone={jobTone(job.status, job.bookingCancelled)}
          />
        </View>

        <Text style={styles.number}>
          {job.bookingNumber} · {JOB_TYPE_LABELS[job.type]}
          {job.legs > 1 ? ` · Leg ${job.leg} of ${job.legs}` : ''}
          {job.airportPickup ? ' · Airport' : ''}
        </Text>

        {meetGreetOf(job) ? (
          <Text style={styles.meetGreet}>★ Meet &amp; Greet</Text>
        ) : null}

        {driver || fromLead ? (
          <Text style={styles.team} numberOfLines={1}>
            {driver ? `Driver: ${driver}` : `From your Lead ${fromLead}`}
          </Text>
        ) : null}

        <RouteView
          pickup={job.pickup}
          stops={job.stops}
          dropoff={job.dropoff}
          hourly={job.hours}
        />

        <View style={styles.footer}>
          <Text style={styles.meta} numberOfLines={1}>
            {job.passengers} pax · {job.suitcases} bags
            {job.car ? ` · ${job.car.make} ${job.car.model}` : ''}
          </Text>
          {paid ? (
            <StatusPill label={paid.tag} tone="success" />
          ) : (
            <Text
              style={[
                styles.money,
                money.collect ? styles.collect : styles.paid,
              ]}
              numberOfLines={2}
            >
              {money.text}
            </Text>
          )}
        </View>

        {job.rating ? (
          <View style={styles.rating}>
            <Text style={styles.ratingLabel}>Customer rating</Text>
            <RatingStars stars={job.rating.stars} />
          </View>
        ) : null}

        {isNew && job.answerBy ? (
          <View style={styles.answer}>
            <Text style={styles.answerText}>
              Please answer by {formatClock(job.answerBy, timezone)}
            </Text>
          </View>
        ) : null}
      </PressScale>
    </EnterView>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  cardNew: { borderColor: COLORS.brandBorder, borderWidth: 1.5 },
  top: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  when: { flexShrink: 1 },
  day: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.brandDark,
    letterSpacing: 0.3,
  },
  time: { fontSize: 24, fontWeight: '800', color: COLORS.ink, marginTop: 1 },
  number: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.muted,
    marginTop: 6,
    marginBottom: 14,
  },
  meetGreet: {
    alignSelf: 'flex-start',
    marginTop: -4,
    marginBottom: 12,
    borderRadius: 8,
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 5,
    fontSize: 12.5,
    fontWeight: '800',
    color: COLORS.goldLight,
    backgroundColor: COLORS.brand,
  },
  team: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.ink,
    marginTop: -6,
    marginBottom: 12,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: '#ECEEF3',
    marginTop: 14,
    paddingTop: 14,
  },
  meta: { flex: 1, fontSize: 13, color: COLORS.muted },
  money: { flexShrink: 1, maxWidth: '62%', textAlign: 'right' },
  collect: { fontSize: 14.5, fontWeight: '800', color: COLORS.ink },
  paid: { fontSize: 13, fontWeight: '600', color: COLORS.muted },
  rating: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  ratingLabel: { fontSize: 12.5, fontWeight: '600', color: COLORS.muted },
  answer: {
    marginTop: 12,
    backgroundColor: COLORS.brandTint,
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  answerText: { fontSize: 12.5, fontWeight: '700', color: COLORS.brandDark },
});

export default JobCard;
