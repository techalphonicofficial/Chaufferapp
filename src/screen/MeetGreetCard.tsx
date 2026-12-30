/** Meet & Greet stands out: go inside, hold up this name. */
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { Job } from '../store';
import NameSignScreen from './NameSignScreen';
import { COLORS } from './ui';

type MeetGreetJob = Pick<
  Job,
  'meetGreet' | 'nameSign' | 'notes' | 'pickup' | 'passenger'
>;

/** The customer app writes this line for airports the API has no fee for. */
const REQUEST =
  /^Meet & Greet requested(?: \([^)]*\))?(?:, name sign: (.+))?$/m;
const AIRPORT = /\b(airport|aéroport)\b/i;

/** null = no Meet & Greet. `sign` = the name to hold up. */
export const meetGreetOf = (job: MeetGreetJob) => {
  if (job.meetGreet) {
    return { sign: job.nameSign ?? job.passenger.name, isRequest: false };
  }
  // On a round trip the note is on both rides; only one starts at an airport.
  const asked = AIRPORT.test(job.pickup.address)
    ? REQUEST.exec(job.notes ?? '')
    : null;
  return asked
    ? {
        sign: asked[1]?.trim() || job.nameSign || job.passenger.name,
        isRequest: true,
      }
    : null;
};

const MeetGreetCard = ({ job }: { job: MeetGreetJob }) => {
  const meet = meetGreetOf(job);
  const [isOpen, setIsOpen] = useState(false);
  if (!meet) {
    return null;
  }
  return (
    <View style={styles.card}>
      <Text style={styles.title}>
        ★ {meet.isRequest ? 'MEET & GREET REQUESTED' : 'MEET & GREET'}
      </Text>
      <Text style={styles.text}>
        {meet.isRequest
          ? 'The customer asked for it. Check with the office, then wait inside at arrivals with this name sign.'
          : 'Wait inside at arrivals and hold up this name sign.'}
      </Text>
      <TouchableOpacity
        style={styles.sign}
        onPress={() => setIsOpen(true)}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={`Name sign: ${meet.sign}. Show full screen`}
      >
        <Text style={styles.signLabel}>NAME SIGN</Text>
        <Text style={styles.signText}>{meet.sign}</Text>
        <Text style={styles.signHint}>Tap to show it full screen</Text>
      </TouchableOpacity>
      <NameSignScreen
        name={meet.sign}
        visible={isOpen}
        onClose={() => setIsOpen(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: 2,
    borderColor: COLORS.gold,
    backgroundColor: COLORS.brandTint,
    padding: 16,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: COLORS.brandDark,
  },
  text: { fontSize: 14, lineHeight: 20, color: COLORS.text, marginTop: 4 },
  sign: {
    marginTop: 12,
    borderRadius: 14,
    backgroundColor: COLORS.brand,
    paddingVertical: 14,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  signLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: COLORS.goldLight,
  },
  signText: {
    fontSize: 26,
    fontWeight: '800',
    textAlign: 'center',
    color: '#FFFFFF',
    marginTop: 2,
  },
  signHint: { fontSize: 12.5, color: COLORS.gold, marginTop: 6 },
});

export default MeetGreetCard;
