import React from 'react';
import { StyleSheet, View } from 'react-native';
import {
  clockIn,
  distanceText,
  isOnTime,
  minutesText,
  useTripRoute,
} from '../location/useTripRoute';
import { useJobsStore, useLiveShareStore } from '../store';
import type { JobStatus, Place } from '../store';
import TripMap, { MapInfo, MapPin } from './TripMap';

/**
 * The chauffeur's map: on the way only the road to the pickup, after that the
 * ride to the drop-off. Never both at once.
 */
const RouteMap = ({
  jobId,
  pickup,
  stops,
  dropoff,
  status,
  pickupAt,
}: {
  jobId: string;
  pickup: Place;
  stops: Place[];
  dropoff?: Place | null;
  status: JobStatus;
  pickupAt: string;
}) => {
  const car = useLiveShareStore(state =>
    state.jobId === jobId ? state.position : null,
  );
  const loadRoute = useJobsStore(state => state.loadRoute);
  const step = `${jobId}:${status}`;
  const { ride, toTarget, live } = useTripRoute(
    point => loadRoute(jobId, point),
    step,
    car,
  );

  const toPickup = status === 'on_the_way';
  const onBoard = status === 'on_board';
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
          ...stops.map((place, index) => ({
            key: `stop-${index}`,
            label: `Stop ${index + 1}`,
            kind: 'stop' as const,
            place,
          })),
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
          live.to === 'pickup' ? 'pickup' : 'drop-off'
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
      return { title: 'Ride in progress', text: dropoff?.address };
    }
    return null;
  })();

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
      />
    </View>
  );
};

const styles = StyleSheet.create({
  space: { marginTop: 12, marginBottom: 10 },
});

export default RouteMap;
