// Small pieces shared by the Lead Chauffeur's team screens.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { TeamMember, TeamMemberState } from '../../store';
import { StatusPill, Tone } from '../parts';
import { COLORS } from '../ui';

export const MEMBER_STATE: Record<
  TeamMemberState,
  { label: string; tone: Tone }
> = {
  needs_documents: { label: 'Documents needed', tone: 'gold' },
  needs_agreement: {
    label: 'Must sign the agreement on their own phone',
    tone: 'gold',
  },
  needs_car: { label: 'Give them a car', tone: 'gold' },
  waiting_for_office: { label: 'The office is checking', tone: 'dark' },
  approved: { label: 'Ready', tone: 'success' },
  paused: { label: 'Switched off', tone: 'muted' },
  rejected: { label: 'Rejected', tone: 'error' },
  deactivated: { label: 'Deactivated', tone: 'error' },
};

/** 90 -> "1 h 30 min", 45 -> "45 min", 120 -> "2 h". */
export const formatMinutes = (minutes: number) => {
  const total = Math.max(0, Math.round(minutes));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (!hours) {
    return `${rest} min`;
  }
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
};

/** "3 jobs · 5 h" (how busy someone is). */
export const formatLoad = (load: { jobs: number; minutes: number }) =>
  load.jobs
    ? `${load.jobs} job${load.jobs === 1 ? '' : 's'} · ${formatMinutes(
        load.minutes,
      )}`
    : 'no jobs';

/** The state as one short sentence (the office's reason when refused). */
export const memberStateLabel = (member: TeamMember) => {
  if (member.state === 'rejected' || member.state === 'deactivated') {
    return member.rejectionReason || MEMBER_STATE[member.state].label;
  }
  return MEMBER_STATE[member.state].label;
};

export const MemberStatePill = ({ member }: { member: TeamMember }) => (
  <StatusPill
    label={
      member.state === 'rejected' || member.state === 'deactivated'
        ? MEMBER_STATE[member.state].label
        : memberStateLabel(member)
    }
    tone={MEMBER_STATE[member.state].tone}
  />
);

/** State, missing sentences, the office's reason, not signed in yet. */
export const MemberStateDetails = ({
  member,
  showReason = true,
}: {
  member: TeamMember;
  showReason?: boolean;
}) => (
  <View style={styles.details}>
    {showReason &&
    (member.state === 'rejected' || member.state === 'deactivated') &&
    member.rejectionReason ? (
      <Text style={styles.reason}>Office: “{member.rejectionReason}”</Text>
    ) : null}
    {member.missing.map(line => (
      <View key={line} style={styles.missingRow}>
        <View style={styles.bullet} />
        <Text style={styles.missing}>{line}</Text>
      </View>
    ))}
    {!member.signedIn ? (
      <Text style={styles.hint}>
        Has not opened the app yet. Ask them to install it and sign in with{' '}
        {member.phone ?? 'their phone number'}.
      </Text>
    ) : null}
  </View>
);

export const DeleteRequestedBadge = () => (
  <StatusPill label="Delete requested" tone="error" />
);

const styles = StyleSheet.create({
  details: { gap: 6 },
  reason: { fontSize: 13, lineHeight: 19, color: COLORS.error },
  missingRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  bullet: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: COLORS.brandDark,
    marginTop: 7,
  },
  missing: { flex: 1, fontSize: 13, lineHeight: 19, color: COLORS.text },
  hint: {
    fontSize: 12.5,
    lineHeight: 18,
    color: COLORS.brandDark,
    backgroundColor: COLORS.brandTint,
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    overflow: 'hidden',
  },
});
