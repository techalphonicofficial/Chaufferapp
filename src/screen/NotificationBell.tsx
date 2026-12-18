import React, { useEffect, useRef } from 'react';
import {
  Animated,
  StyleProp,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { useNotificationsStore } from '../store';
import { Pop } from './motion';
import { COLORS } from './ui';

export const BellIcon = ({
  color = COLORS.ink,
  size = 1,
}: {
  color?: string;
  size?: number;
}) => (
  <View style={[styles.bell, { transform: [{ scale: size }] }]}>
    <View style={[styles.bellKnob, { backgroundColor: color }]} />
    <View style={[styles.bellDome, { borderColor: color }]} />
    <View style={[styles.bellRim, { backgroundColor: color }]} />
    <View style={[styles.bellClapper, { backgroundColor: color }]} />
  </View>
);

/** Round bell button with the unread count; it rings when the count goes up. */
const NotificationBell = ({
  onPress,
  dark = false,
  style,
}: {
  onPress: () => void;
  /** On a dark photo or header: glass look with a light bell. */
  dark?: boolean;
  style?: StyleProp<ViewStyle>;
}) => {
  const unread = useNotificationsStore(state => state.unread);
  const swing = useRef(new Animated.Value(0)).current;
  const last = useRef(unread);

  useEffect(() => {
    if (unread > last.current) {
      swing.setValue(0);
      Animated.sequence(
        [1, -1, 0.7, -0.7, 0.35, 0].map(toValue =>
          Animated.timing(swing, {
            toValue,
            duration: 110,
            useNativeDriver: true,
          }),
        ),
      ).start();
    }
    last.current = unread;
  }, [swing, unread]);

  const rotate = swing.interpolate({
    inputRange: [-1, 1],
    outputRange: ['-18deg', '18deg'],
  });

  return (
    <TouchableOpacity
      style={[styles.button, dark ? styles.buttonDark : null, style]}
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={
        unread ? `Notifications, ${unread} unread` : 'Notifications'
      }
    >
      <Animated.View style={{ transform: [{ rotate }] }}>
        <BellIcon color={dark ? '#FFFFFF' : COLORS.ink} />
      </Animated.View>
      {unread > 0 ? (
        <Pop active={unread > 0} style={styles.badge}>
          <Text style={styles.badgeText}>{unread > 99 ? '99+' : unread}</Text>
        </Pop>
      ) : null}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.card,
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonDark: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
  },
  bell: { width: 20, height: 22, alignItems: 'center' },
  bellKnob: { width: 3, height: 3, borderRadius: 1.5 },
  bellDome: {
    width: 14,
    height: 12,
    borderWidth: 1.8,
    borderBottomWidth: 0,
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7,
  },
  bellRim: { width: 18, height: 2, borderRadius: 1 },
  bellClapper: {
    width: 5,
    height: 3,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
    marginTop: 1,
  },
  badge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    backgroundColor: COLORS.error,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgeText: { fontSize: 10, fontWeight: '800', color: '#FFFFFF' },
});

export default NotificationBell;
