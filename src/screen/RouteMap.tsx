import React, { useEffect, useState } from 'react';
import {
  AppState,
  PermissionsAndroid,
  Platform,
  StyleSheet,
  View,
} from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import type { JobStatus, Place } from '../store';
import { COLORS } from './ui';

type Pin = { key: string; title: string; color: string; place: Place };

const hasPosition = (place: Place) =>
  Number.isFinite(place.lat) &&
  Number.isFinite(place.lng) &&
  !(place.lat === 0 && place.lng === 0);

/** The area that shows every pin, with some room around them. */
const regionOf = (pins: Pin[]) => {
  const lats = pins.map(pin => pin.place.lat);
  const lngs = pins.map(pin => pin.place.lng);
  const [south, north] = [Math.min(...lats), Math.max(...lats)];
  const [west, east] = [Math.min(...lngs), Math.max(...lngs)];
  return {
    latitude: (south + north) / 2,
    longitude: (west + east) / 2,
    latitudeDelta: Math.max((north - south) * 1.6, 0.02),
    longitudeDelta: Math.max((east - west) * 1.4, 0.02),
  };
};

/**
 * True when location is already allowed. Never asks: live tracking does that,
 * with its reason, when the chauffeur starts driving.
 */
const useLocationAllowed = (status: JobStatus) => {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'android') {
      return;
    }
    let active = true;
    const check = () => {
      PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      )
        .then(result => active && setAllowed(result))
        .catch(() => {});
    };
    check();
    // Closing the permission question makes the app active again.
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        check();
      }
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [status]);
  return allowed;
};

/** Pickup, stops and drop-off on a map, and the chauffeur's own position. */
const RouteMap = ({
  pickup,
  stops,
  dropoff,
  status,
}: {
  pickup: Place;
  stops: Place[];
  dropoff?: Place | null;
  status: JobStatus;
}) => {
  const locationAllowed = useLocationAllowed(status);
  const pins: Pin[] = [
    { key: 'pickup', title: 'Pickup', color: COLORS.success, place: pickup },
    ...stops.map((place, index) => ({
      key: `stop-${index}`,
      title: `Stop ${index + 1}`,
      color: COLORS.gold,
      place,
    })),
    ...(dropoff
      ? [
          {
            key: 'dropoff',
            title: 'Drop-off',
            color: COLORS.error,
            place: dropoff,
          },
        ]
      : []),
  ].filter(pin => hasPosition(pin.place));

  if (pins.length === 0) {
    return null;
  }
  return (
    <View style={styles.frame}>
      <MapView
        // A changed route opens again on the new places.
        key={pins.map(pin => `${pin.place.lat},${pin.place.lng}`).join('|')}
        style={StyleSheet.absoluteFill}
        provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
        initialRegion={regionOf(pins)}
        showsUserLocation={locationAllowed}
        showsMyLocationButton={locationAllowed}
        zoomControlEnabled
        rotateEnabled={false}
        pitchEnabled={false}
        toolbarEnabled={false}
      >
        {pins.map(pin => (
          <Marker
            key={pin.key}
            coordinate={{ latitude: pin.place.lat, longitude: pin.place.lng }}
            title={pin.title}
            description={pin.place.address}
            pinColor={pin.color}
          />
        ))}
      </MapView>
    </View>
  );
};

const styles = StyleSheet.create({
  frame: {
    height: 280,
    // Card has 16 of padding: the map reaches both of its edges.
    marginHorizontal: -16,
    marginTop: 10,
    marginBottom: 6,
    overflow: 'hidden',
    backgroundColor: COLORS.fill,
  },
});

export default RouteMap;
