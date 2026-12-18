import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { formatClock, formatDayLabel } from '../api';
import {
  BusyJob,
  TeamChoice,
  TeamChoices,
  useAppConfigStore,
  useTeamStore,
} from '../store';
import { initialsOf } from './parts';
import { formatLoad } from './team/teamParts';
import {
  BottomSheet,
  Button,
  COLORS,
  ErrorCard,
  PressScale,
  PrimaryButton,
} from './ui';

/** Why a member cannot take the job (team-choices blockers[].code). */
const BLOCKER_TEXT: Record<string, string> = {
  not_approved: 'Not approved by the office yet.',
  paused: 'Switched off.',
  must_sign: 'Must sign the agreement on their own phone.',
  no_car: 'Has no car. Give them one of your cars first.',
  car_not_approved: 'Their car is not approved by the office yet.',
};

const blockerText = (blocker: { code: string; message: string }) =>
  BLOCKER_TEXT[blocker.code] ??
  (blocker.message || 'Cannot take this job now.');

const busyLine = (busy: BusyJob[], timezone: string) =>
  busy
    .map(job => `${formatClock(job.pickupAt, timezone)} #${job.bookingNumber}`)
    .join(' · ');

/** Lead: "Who is free?", then give the job to a team member. */
const HandOffSheet = ({
  visible,
  jobId,
  onClose,
  onDone,
}: {
  visible: boolean;
  jobId: string;
  onClose: () => void;
  /** The job was given (it left the Lead's own list). */
  onDone: () => void;
}) => {
  const timezone = useAppConfigStore(state => state.config.timezone);
  const fetchTeamChoices = useTeamStore(state => state.fetchTeamChoices);
  const handOff = useTeamStore(state => state.handOff);

  const [choices, setChoices] = useState<TeamChoices | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [warned, setWarned] = useState<{
    member: TeamChoice;
    warnings: string[];
  } | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setLoadError('');
    const result = await fetchTeamChoices(jobId);
    setIsLoading(false);
    if (result.ok) {
      setChoices(result.choices);
    } else {
      setLoadError(result.message);
    }
  }, [fetchTeamChoices, jobId]);

  useEffect(() => {
    if (visible) {
      setError('');
      setWarned(null);
      setChoices(null);
      load();
    }
  }, [visible, load]);

  const give = async (member: TeamChoice, force = false) => {
    setBusyId(member.id);
    setError('');
    const result = await handOff(jobId, member.id, force);
    setBusyId(null);
    if (result.ok) {
      setWarned(null);
      onDone();
      return;
    }
    if (result.code === 'assignment_warnings') {
      setWarned({ member, warnings: result.warnings });
      return;
    }
    setWarned(null);
    setError(result.message);
    if (
      result.code === 'member_not_available' ||
      result.code === 'member_must_sign' ||
      result.code === 'member_no_car' ||
      result.code === 'vehicle_not_approved' ||
      result.code === 'trip_status_changed'
    ) {
      load();
    }
  };

  const close = () => {
    if (busyId) {
      return;
    }
    onClose();
  };

  const renderHeader = (data: TeamChoices) => {
    const { job, me } = data;
    return (
      <View style={styles.jobBox}>
        <Text style={styles.jobWhen}>
          {formatDayLabel(job.pickupAt, timezone)} ·{' '}
          {formatClock(job.pickupAt, timezone)} –{' '}
          {formatClock(job.endsAt, timezone)}
        </Text>
        <Text style={styles.jobMeta}>
          #{job.bookingNumber} · {job.vehicleType} · {job.passengers} pax ·{' '}
          {job.suitcases} bags
        </Text>
        <View style={styles.meRow}>
          <Text style={styles.meLabel}>You</Text>
          <Text
            style={[styles.freeText, !me.free && styles.busyText]}
            numberOfLines={2}
          >
            {me.free
              ? 'Free then'
              : `Busy then${
                  me.busy.length ? `: ${busyLine(me.busy, timezone)}` : ''
                }`}
          </Text>
        </View>
        <Text style={styles.jobMeta}>
          That day: {formatLoad(me.sameDay)} · Next 7 days:{' '}
          {formatLoad(me.next7Days)}
        </Text>
      </View>
    );
  };

  const renderMember = (
    member: TeamChoice,
    recommended: boolean,
    canHandOff: boolean,
  ) => {
    const enabled =
      canHandOff && member.canTake && !member.current && busyId === null;
    const greyed = !member.canTake;
    const carNotes = member.car
      ? [
          !member.car.rightType ? 'other car type' : '',
          !member.car.fits ? 'too small for this trip' : '',
        ].filter(Boolean)
      : [];
    return (
      <PressScale
        key={member.id}
        style={[
          styles.member,
          recommended && styles.memberRecommended,
          greyed && styles.memberOff,
        ]}
        disabled={!enabled}
        onPress={() => give(member)}
        accessibilityState={{ disabled: !enabled }}
        accessibilityLabel={`${member.name}, ${
          member.canTake ? (member.free ? 'free' : 'busy') : 'cannot take it'
        }${recommended ? ', recommended' : ''}`}
      >
        <View style={styles.memberTop}>
          <View style={[styles.avatar, greyed && styles.avatarOff]}>
            <Text style={styles.avatarText}>{initialsOf(member.name)}</Text>
          </View>
          <View style={styles.flex}>
            <Text style={styles.name} numberOfLines={1}>
              {member.name}
            </Text>
            <View style={styles.tags}>
              {recommended ? (
                <Text style={[styles.tag, styles.tagGold]}>Recommended</Text>
              ) : null}
              {member.current ? (
                <Text style={[styles.tag, styles.tagDark]}>Has it now</Text>
              ) : null}
              <Text
                style={[
                  styles.tag,
                  member.onDuty ? styles.tagGreen : styles.tagMuted,
                ]}
              >
                {member.onDuty ? 'On duty' : 'Off duty'}
              </Text>
            </View>
          </View>
          {busyId === member.id ? (
            <ActivityIndicator color={COLORS.brandDark} />
          ) : enabled ? (
            <Text style={styles.give}>Give</Text>
          ) : null}
        </View>

        <Text
          style={[styles.freeText, !member.free && styles.busyText]}
          numberOfLines={3}
        >
          {member.free
            ? 'Free then'
            : `Busy then${
                member.busy.length ? `: ${busyLine(member.busy, timezone)}` : ''
              }`}
        </Text>
        <Text style={styles.meta} numberOfLines={2}>
          {member.car
            ? `${member.car.label}${
                carNotes.length ? ` (${carNotes.join(', ')})` : ''
              }`
            : 'No car'}
        </Text>
        <Text style={styles.meta}>
          That day: {formatLoad(member.sameDay)} · Next 7 days:{' '}
          {formatLoad(member.next7Days)}
        </Text>
        {!member.canTake
          ? member.blockers.map((blocker, index) => (
              <Text key={`${blocker.code}-${index}`} style={styles.blocker}>
                {blockerText(blocker)}
              </Text>
            ))
          : null}
        {!member.canTake && !member.blockers.length ? (
          <Text style={styles.blocker}>Cannot take this job now.</Text>
        ) : null}
        {member.warnings.map((warning, index) => (
          <Text key={`${warning.code}-${index}`} style={styles.warningLine}>
            {warning.message}
          </Text>
        ))}
      </PressScale>
    );
  };

  return (
    // The list scrolls itself; the warning page scrolls in the sheet.
    <BottomSheet visible={visible} onBack={close} scroll={warned !== null}>
      {warned ? (
        <View style={styles.sheet}>
          <Text style={styles.title}>Give it to {warned.member.name}?</Text>
          <Text style={styles.text}>Please check this first:</Text>
          <View style={styles.warnings}>
            {(warned.warnings.length
              ? warned.warnings
              : ['The office has a warning about this member.']
            ).map(line => (
              <View key={line} style={styles.warningRow}>
                <View style={styles.warningDot} />
                <Text style={styles.warningText}>{line}</Text>
              </View>
            ))}
          </View>
          {error ? <ErrorCard message={error} /> : null}
          <PrimaryButton
            tone="gold"
            label="Give anyway"
            loading={busyId === warned.member.id}
            onPress={() => give(warned.member, true)}
          />
          <Button
            variant="text"
            size="sm"
            label="Choose someone else"
            disabled={busyId !== null}
            onPress={() => setWarned(null)}
          />
        </View>
      ) : (
        <View style={styles.sheet}>
          <Text style={styles.title}>Who is free?</Text>
          <Text style={styles.text}>
            They get a “New job” notification and must accept it. If they
            decline, the job comes back to you.
          </Text>
          {error ? <ErrorCard message={error} /> : null}
          {loadError ? <ErrorCard message={loadError} onAction={load} /> : null}
          {!choices ? (
            isLoading ? (
              <ActivityIndicator
                color={COLORS.brandDark}
                style={styles.loader}
              />
            ) : null
          ) : (
            <ScrollView
              style={styles.list}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.listInner}>
                {renderHeader(choices)}
                {!choices.job.canHandOff ? (
                  <Text style={styles.readOnly}>
                    This job can’t be given to a team member now.
                  </Text>
                ) : null}
                {!choices.data.length ? (
                  <Text style={styles.empty}>
                    You have no team members yet. Add them in the Team tab.
                  </Text>
                ) : (
                  choices.data.map(member =>
                    renderMember(
                      member,
                      member.id === choices.recommendedId,
                      choices.job.canHandOff,
                    ),
                  )
                )}
              </View>
            </ScrollView>
          )}
          <Button
            variant="text"
            size="sm"
            label="Keep the job"
            onPress={close}
          />
        </View>
      )}
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // Shrinks with its list on a short screen, so the link stays in view.
  sheet: { gap: 14, flexShrink: 1 },
  title: { fontSize: 21, fontWeight: '700', color: COLORS.ink },
  text: { fontSize: 14.5, lineHeight: 21, color: COLORS.muted },
  loader: { paddingVertical: 24 },
  empty: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.muted,
    textAlign: 'center',
    paddingVertical: 16,
  },
  readOnly: {
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '600',
    color: '#B45309',
    backgroundColor: '#FFF4E0',
    borderRadius: 14,
    padding: 12,
  },
  list: { maxHeight: 440 },
  listInner: { gap: 10 },
  jobBox: {
    gap: 4,
    padding: 14,
    borderRadius: 18,
    backgroundColor: COLORS.brandTint,
    borderWidth: 1,
    borderColor: COLORS.brandBorder,
  },
  jobWhen: { fontSize: 16, fontWeight: '800', color: COLORS.ink },
  jobMeta: { fontSize: 12.5, lineHeight: 18, color: COLORS.muted },
  meRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  meLabel: { fontSize: 13, fontWeight: '800', color: COLORS.brandDark },
  member: {
    gap: 6,
    padding: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.card,
  },
  memberRecommended: { borderWidth: 2, borderColor: COLORS.gold },
  memberOff: { opacity: 0.55, backgroundColor: COLORS.fill },
  memberTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: COLORS.brand,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarOff: { backgroundColor: COLORS.muted },
  avatarText: { fontSize: 14, fontWeight: '800', color: COLORS.goldLight },
  name: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 3 },
  tag: {
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    overflow: 'hidden',
  },
  tagGold: { backgroundColor: COLORS.brandTint, color: COLORS.brandDark },
  tagDark: { backgroundColor: '#ECEBE8', color: COLORS.ink },
  tagGreen: { backgroundColor: '#E7F6EC', color: COLORS.success },
  tagMuted: { backgroundColor: COLORS.fill, color: COLORS.muted },
  freeText: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.success,
  },
  busyText: { color: '#B45309' },
  meta: { fontSize: 12.5, lineHeight: 18, color: COLORS.muted },
  blocker: { fontSize: 13, lineHeight: 18, color: COLORS.ink },
  warningLine: {
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: '600',
    color: '#B45309',
  },
  give: { fontSize: 14, fontWeight: '800', color: COLORS.brandDark },
  warnings: {
    gap: 8,
    backgroundColor: '#FFF4E0',
    borderRadius: 16,
    padding: 14,
  },
  warningRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  warningDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#B45309',
    marginTop: 7,
  },
  warningText: { flex: 1, fontSize: 14, lineHeight: 20, color: '#7C3A06' },
});

export default HandOffSheet;
