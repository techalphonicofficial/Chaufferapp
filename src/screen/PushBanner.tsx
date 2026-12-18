/**
 * In-app popup for a push that arrives while the app is open (replaces the
 * plain system Alert). Slides down from the top, hides by itself, and can be
 * swiped up. "View" opens what the push is about.
 */
import React, { useCallback, useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  PanResponder,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { notificationTarget, usePushBannerStore } from '../store';
import { Button, COLORS } from './ui';

/** How long the popup stays when nobody touches it. */
const SHOW_MS = 9000;

const EVENT_LABELS: [prefix: string, label: string][] = [
  ['chauffeur.job_new', 'New job'],
  ['chauffeur.job_changed', 'Job changed'],
  ['chauffeur.job_updated', 'Job updated'],
  ['chauffeur.job_removed', 'Job removed'],
  ['chauffeur.job_cancelled', 'Job cancelled'],
  ['chauffeur.job_reminder', 'Reminder'],
  ['chauffeur.chat_message', 'Message'],
  ['chauffeur.account_', 'Your account'],
  ['chauffeur.document_', 'Documents'],
  ['chauffeur.car_', 'My cars'],
  ['chauffeur.wallet_', 'Wallet'],
];

const labelFor = (event: string) =>
  EVENT_LABELS.find(([prefix]) => event.startsWith(prefix))?.[1] ??
  'Notification';

const actionFor = (screen: string) => {
  switch (screen) {
    case 'job':
      return 'View job';
    case 'jobs':
      return 'Open jobs';
    case 'chat':
      return 'Open chat';
    case 'documents':
      return 'Open';
    case 'cars':
      return 'Open';
    case 'agreement':
      return 'Read and sign';
    case 'team':
    case 'team_job':
      return 'Open team';
    case 'wallet':
      return 'Open wallet';
    default:
      return null;
  }
};

/** Bell drawn with views (no icon font in the app). */
const BellIcon = () => (
  <View style={styles.bell}>
    <View style={styles.bellBody} />
    <View style={styles.bellRim} />
    <View style={styles.bellClapper} />
  </View>
);

const PushBanner = () => {
  const insets = useSafeAreaInsets();
  const item = usePushBannerStore(state => state.current);
  const hide = usePushBannerStore(state => state.hide);
  const open = usePushBannerStore(state => state.open);

  const slide = useRef(new Animated.Value(0)).current; // 0 hidden · 1 shown
  const drag = useRef(new Animated.Value(0)).current; // finger, up only
  const countdown = useRef(new Animated.Value(1)).current;
  const pop = useRef(new Animated.Value(1)).current;
  const shownId = useRef<string | null>(null);

  const leave = useCallback(
    (then: () => void) => {
      countdown.stopAnimation();
      Animated.timing(slide, {
        toValue: 0,
        duration: 220,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }).start(() => {
        drag.setValue(0);
        then();
      });
    },
    [countdown, drag, slide],
  );

  // A new push: drop in with a spring, then count down to hide.
  useEffect(() => {
    if (!item || item.id === shownId.current) {
      return;
    }
    shownId.current = item.id;
    drag.setValue(0);
    countdown.setValue(1);
    pop.setValue(0.6);
    Animated.parallel([
      Animated.spring(slide, {
        toValue: 1,
        speed: 14,
        bounciness: 7,
        useNativeDriver: true,
      }),
      Animated.spring(pop, {
        toValue: 1,
        speed: 10,
        bounciness: 14,
        useNativeDriver: true,
      }),
    ]).start();
    Animated.timing(countdown, {
      toValue: 0,
      duration: SHOW_MS,
      easing: Easing.linear,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        leave(hide);
      }
    });
  }, [item, slide, drag, countdown, pop, leave, hide]);

  useEffect(() => {
    if (!item) {
      shownId.current = null;
    }
  }, [item]);

  // Swipe up to put it away.
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) =>
        Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => drag.setValue(Math.min(g.dy, 0)),
      onPanResponderRelease: (_, g) => {
        if (g.dy < -40 || g.vy < -0.6) {
          leave(() => usePushBannerStore.getState().hide());
        } else {
          Animated.spring(drag, {
            toValue: 0,
            bounciness: 8,
            useNativeDriver: true,
          }).start();
        }
      },
    }),
  ).current;

  if (!item) {
    return null;
  }

  const target = notificationTarget(item.data, item.event);
  const action = actionFor(target.screen);

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrap,
        { paddingTop: insets.top + 8 },
        {
          opacity: slide.interpolate({
            inputRange: [0, 0.4, 1],
            outputRange: [0, 1, 1],
          }),
          transform: [
            {
              translateY: Animated.add(
                slide.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-180, 0],
                }),
                drag,
              ),
            },
            {
              scale: slide.interpolate({
                inputRange: [0, 1],
                outputRange: [0.94, 1],
              }),
            },
          ],
        },
      ]}
    >
      <View
        style={styles.card}
        {...pan.panHandlers}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
      >
        <View style={styles.top}>
          <Animated.View
            style={[styles.iconWrap, { transform: [{ scale: pop }] }]}
          >
            <BellIcon />
          </Animated.View>
          <View style={styles.texts}>
            <View style={styles.eyebrowRow}>
              <Text style={styles.eyebrow}>{labelFor(item.event)}</Text>
              <Text style={styles.now}>now</Text>
            </View>
            <Text style={styles.title} numberOfLines={1}>
              {item.title}
            </Text>
            {item.body ? (
              <Text style={styles.body} numberOfLines={3}>
                {item.body}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={styles.actions}>
          <Button
            variant="text"
            size="sm"
            onDark
            labelColor="rgba(255,255,255,0.7)"
            label={action ? 'Later' : 'OK'}
            onPress={() => leave(hide)}
          />
          {action ? (
            <Button
              variant="secondary"
              size="sm"
              // Flat gold with a dark label, as before.
              labelColor={COLORS.brand}
              style={styles.view}
              label={action}
              onPress={() => leave(open)}
            />
          ) : null}
        </View>

        <View style={styles.track}>
          <Animated.View
            style={[
              styles.bar,
              {
                transform: [
                  {
                    scaleX: countdown,
                  },
                ],
              },
            ]}
          />
        </View>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 12,
    zIndex: 1000,
    elevation: 1000,
  },
  card: {
    backgroundColor: COLORS.brand,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(201,164,106,0.45)',
    paddingTop: 16,
    paddingHorizontal: 16,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 14,
  },
  top: { flexDirection: 'row', gap: 14 },
  iconWrap: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bell: { width: 20, height: 22, alignItems: 'center' },
  bellBody: {
    width: 15,
    height: 14,
    marginTop: 2,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    backgroundColor: COLORS.brand,
  },
  bellRim: {
    width: 20,
    height: 3,
    borderRadius: 2,
    backgroundColor: COLORS.brand,
  },
  bellClapper: {
    width: 6,
    height: 3,
    marginTop: 1,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: COLORS.brand,
  },
  texts: { flex: 1 },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: COLORS.gold,
    textTransform: 'uppercase',
  },
  now: { fontSize: 11.5, color: 'rgba(255,255,255,0.45)' },
  title: {
    fontSize: 16.5,
    fontWeight: '700',
    color: '#FFFFFF',
    marginTop: 3,
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
    color: 'rgba(255,255,255,0.78)',
    marginTop: 3,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    marginBottom: 14,
  },
  view: { backgroundColor: COLORS.gold, borderWidth: 0 },
  track: {
    height: 3,
    marginHorizontal: -16,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  bar: {
    height: 3,
    width: '100%',
    backgroundColor: COLORS.gold,
    transformOrigin: 'left',
  },
});

export default PushBanner;
