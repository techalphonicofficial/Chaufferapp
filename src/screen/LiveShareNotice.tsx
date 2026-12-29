/** On the job screen while driving: is the customer seeing the car, and if not, why. */
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { retrySharing } from '../location/liveTracking';
import { LiveShareStatus, useLiveShareStore } from '../store';
import { Button, COLORS } from './ui';

type Notice = { title: string; text?: string; action?: string };

const NOTICES: Record<LiveShareStatus, Notice> = {
  idle: { title: 'Location is not shared', action: 'Share location' },
  connecting: { title: 'Starting the live map…' },
  waiting_gps: {
    title: 'Finding your position…',
    text: 'This can take a minute indoors.',
  },
  sharing: { title: 'Your live location is shared' },
  off: {
    title: 'Live map is off',
    text: 'The office has not switched it on. You can drive normally.',
    action: 'Try again',
  },
  no_permission: {
    title: 'Location is not allowed',
    text: 'Your passenger cannot see your car. Allow location for this app.',
    action: 'Allow location',
  },
  approximate: {
    title: 'Precise location is off',
    text: 'Switch on "Use precise location" for this app.',
    action: 'Allow precise location',
  },
  gps_off: {
    title: 'No GPS signal',
    text: 'Switch on Location on your phone. We keep trying.',
    action: 'Try again',
  },
  no_network: {
    title: 'No internet',
    text: 'Your position is sent as soon as you are online.',
    action: 'Try again',
  },
  refused: {
    title: 'The live map did not accept your position',
    text: 'Please tell the office. We keep trying.',
    action: 'Try again',
  },
};

const LiveShareNotice = ({ jobId }: { jobId: string }) => {
  const share = useLiveShareStore();
  const [busy, setBusy] = useState(false);
  const status = share.jobId === jobId ? share.status : 'idle';
  const notice = NOTICES[status];
  const good = status === 'sharing';
  const quiet = status === 'connecting' || status === 'waiting_gps';

  const retry = () => {
    setBusy(true);
    retrySharing()
      .catch(() => {})
      .finally(() => setBusy(false));
  };

  return (
    <View
      style={[styles.box, good && styles.good, !good && !quiet && styles.bad]}
      accessibilityLiveRegion="polite"
    >
      <View style={styles.row}>
        <View
          style={[
            styles.dot,
            good && styles.dotGood,
            !good && !quiet && styles.dotBad,
          ]}
        />
        <Text style={styles.title}>{notice.title}</Text>
      </View>
      {notice.text ? <Text style={styles.text}>{notice.text}</Text> : null}
      {status === 'refused' && share.detail ? (
        <Text style={styles.detail}>{share.detail}</Text>
      ) : null}
      {notice.action ? (
        <Button
          size="sm"
          variant="secondary"
          style={styles.button}
          label={notice.action}
          disabled={busy}
          onPress={retry}
        />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  box: {
    marginTop: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: COLORS.fill,
  },
  good: { backgroundColor: '#EAF6EE' },
  bad: { backgroundColor: COLORS.errorTint },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: COLORS.gold,
  },
  dotGood: { backgroundColor: COLORS.success },
  dotBad: { backgroundColor: COLORS.error },
  title: { flex: 1, fontSize: 14, fontWeight: '700', color: COLORS.ink },
  text: { marginTop: 4, fontSize: 13, lineHeight: 19, color: COLORS.text },
  detail: { marginTop: 4, fontSize: 11.5, color: COLORS.muted },
  button: { marginTop: 10, alignSelf: 'flex-start' },
});

export default LiveShareNotice;
