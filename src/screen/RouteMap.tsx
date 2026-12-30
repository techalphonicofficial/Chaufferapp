import React, { ReactNode, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  clockIn,
  distanceText,
  isOnTime,
  minutesText,
  useTripRoute,
} from '../location/useTripRoute';
import { useJobsStore, useLiveShareStore } from '../store';
import type { JobStatus, Place } from '../store';
import { openDirections } from './parts';
import TripMap, { MapInfo, MapPin, MapTurn } from './TripMap';
import { Button, ButtonRow, COLORS } from './ui';

/**
 * The chauffeur's map: on the way only the road to the pickup, after that the
 * ride: next stop, then the drop-off. Shows the next turn and the speed;
 * "Navigate" opens Google Maps with voice.
 */
const RouteMap = ({
  jobId,
  pickup,
  stops,
  stopsDone,
  dropoff,
  status,
  pickupAt,
  canDrive,
  passenger,
  contact,
}: {
  jobId: string;
  pickup: Place;
  stops: Place[];
  stopsDone: number;
  dropoff?: Place | null;
  status: JobStatus;
  pickupAt: string;
  /** false: finished, cancelled, or someone else drives. */
  canDrive: boolean;
  /** "Anna Lee · 2 passengers · 1 suitcase" */
  passenger: string;
  /** Message and call; `before` runs first (it closes the full screen). */
  contact: (before: () => void) => ReactNode;
}) => {
  const car = useLiveShareStore(state =>
    state.jobId === jobId ? state.position : null,
  );
  const loadRoute = useJobsStore(state => state.loadRoute);
  const setStopsDone = useJobsStore(state => state.setStopsDone);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const step = `${jobId}:${status}:${stopsDone}`;
  const { ride, toTarget, live, turn } = useTripRoute(
    point => loadRoute(jobId, point),
    step,
    car,
    true,
  );

  const toPickup = status === 'on_the_way';
  const onBoard = status === 'on_board';
  const nextStop = onBoard ? stops[stopsDone] : undefined;
  /** The place the car has to reach now. */
  const target = toPickup ? pickup : onBoard ? nextStop ?? dropoff : null;
  const pins: MapPin[] = [
    ...(onBoard
      ? []
      : [
          {
            key: 'pickup',
            label: 'Pickup',
            kind: 'pickup' as const,
            place: pickup,
          },
        ]),
    ...(toPickup
      ? []
      : [
          ...stops
            .map((place, index) => ({
              key: `stop-${index}`,
              label: `Stop ${index + 1}`,
              kind: 'stop' as const,
              place,
            }))
            .slice(onBoard ? stopsDone : 0),
          ...(dropoff
            ? [
                {
                  key: 'dropoff',
                  label: 'Drop-off',
                  kind: 'dropoff' as const,
                  place: dropoff,
                },
              ]
            : []),
        ]),
  ];
  // An hourly ride without a drop-off still has its pickup to show.
  const shownPins: MapPin[] = pins.length
    ? pins
    : [{ key: 'pickup', label: 'Pickup', kind: 'pickup', place: pickup }];

  const info = ((): MapInfo | null => {
    if (live) {
      return {
        title: `${minutesText(live.minutes)} to ${
          live.to === 'pickup'
            ? 'pickup'
            : live.to === 'stop'
            ? `stop ${stopsDone + 1}`
            : 'drop-off'
        }`,
        text: `${distanceText(live.km)} · arriving ${clockIn(live.minutes)}`,
        badge:
          live.to === 'pickup'
            ? isOnTime(live.minutes, pickupAt)
              ? { text: 'On time', tone: 'good' }
              : { text: 'Running late', tone: 'warn' }
            : undefined,
      };
    }
    if (toPickup) {
      return { title: 'Drive to the pickup', text: pickup.address };
    }
    if (status === 'arrived') {
      return { title: 'You are at the pickup', text: pickup.address };
    }
    if (onBoard) {
      return { title: 'Ride in progress', text: target?.address };
    }
    return null;
  })();

  const mapTurn: MapTurn | null =
    canDrive && turn
      ? {
          type: turn.type,
          distance:
            turn.metres < 30 ? 'Now' : `In ${distanceText(turn.metres / 1000)}`,
          text: turn.text,
        }
      : null;

  const handleStopDone = async () => {
    setSaving(true);
    setError('');
    const result = await setStopsDone(jobId, stopsDone + 1);
    setSaving(false);
    if (!result.ok) {
      setError(result.message);
    }
  };

  return (
    <View style={styles.space}>
      <TripMap
        step={step}
        pins={shownPins}
        road={toPickup || (onBoard && live) ? toTarget : ride}
        car={car}
        drivesRoad={toPickup || onBoard}
        info={info}
        carTitle="You"
        headingUp
        renderFullInfo={close => (
          <View style={styles.fullInfo}>
            <Text style={styles.passenger} numberOfLines={1}>
              {passenger}
            </Text>
            {target ? (
              <Text style={styles.address} numberOfLines={2}>
                {toPickup
                  ? 'Pickup: '
                  : nextStop
                  ? `Stop ${stopsDone + 1}: `
                  : 'Drop-off: '}
                {target.address}
              </Text>
            ) : null}
            {contact(close)}
          </View>
        )}
        turn={mapTurn}
        speed={
          canDrive && car && (toPickup || onBoard)
            ? Math.round((car.speed ?? 0) * 3.6)
            : undefined
        }
        footer={
          canDrive && target ? (
            <View style={styles.footer}>
              <ButtonRow>
                {nextStop ? (
                  <Button
                    variant="secondary"
                    label={`Stop ${stopsDone + 1} done`}
                    loading={saving}
                    onPress={handleStopDone}
                  />
                ) : null}
                <Button
                  variant="dark"
                  label="Navigate"
                  accessibilityLabel="Open Google Maps with voice directions"
                  onPress={() => openDirections(target)}
                />
              </ButtonRow>
              {error ? <Text style={styles.error}>{error}</Text> : null}
            </View>
          ) : null
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  space: { marginTop: 12, marginBottom: 10 },
  footer: { padding: 12, gap: 8 },
  fullInfo: { paddingHorizontal: 12, paddingTop: 12 },
  passenger: { fontSize: 15.5, fontWeight: '700', color: COLORS.ink },
  address: {
    marginTop: 3,
    fontSize: 13.5,
    lineHeight: 19,
    color: COLORS.muted,
  },
  error: { fontSize: 13, color: COLORS.error },
});

export default RouteMap;
