import React, { useEffect } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatClock, formatDayLabel, formatFromNow } from '../api';
import {
  AppNotification,
  NotificationFilter,
  useAppConfigStore,
  useNotificationsStore,
} from '../store';
import { Segmented } from './motion';
import { BellIcon } from './NotificationBell';
import { CheckIcon, ChevronRight, Tone, TONES } from './parts';
import {
  COLORS,
  EnterView,
  ErrorCard,
  PageHeader,
  PressScale,
  Skeleton,
  wideColumn,
} from './ui';

/** Colour of a row from its event, never from its (editable) text. */
const toneOf = (event: string): Tone => {
  if (/(approved)$/.test(event)) {
    return 'success';
  }
  if (/(rejected|cancelled|removed)$/.test(event)) {
    return 'error';
  }
  if (/(expiring|reminder|changed)$/.test(event)) {
    return 'warning';
  }
  if (event.startsWith('chauffeur.job_')) {
    return 'gold';
  }
  return 'dark';
};

const whenText = (iso: string, timeZone: string) => {
  const minutes = (Date.now() - new Date(iso).getTime()) / 60000;
  if (minutes < 1) {
    return 'Just now';
  }
  if (minutes < 60 * 6) {
    return formatFromNow(iso);
  }
  return `${formatDayLabel(iso, timeZone)} · ${formatClock(iso, timeZone)}`;
};

const Row = ({
  item,
  index,
  timeZone,
  onPress,
}: {
  item: AppNotification;
  index: number;
  timeZone: string;
  onPress: () => void;
}) => {
  const tone = TONES[toneOf(item.event)];
  return (
    <EnterView fromY={18} delay={Math.min(index, 8) * 45}>
      <PressScale
        style={[styles.row, !item.read && styles.rowUnread]}
        onPress={onPress}
        accessibilityLabel={`${item.read ? '' : 'Unread. '}${item.title}. ${
          item.body
        }`}
      >
        <View style={[styles.icon, { backgroundColor: tone.bg }]}>
          <BellIcon color={tone.fg} size={0.9} />
        </View>
        <View style={styles.flex}>
          <View style={styles.titleRow}>
            <Text
              style={[styles.title, !item.read && styles.titleUnread]}
              numberOfLines={2}
            >
              {item.title}
            </Text>
            {!item.read ? <View style={styles.dot} /> : null}
          </View>
          {item.body ? (
            <Text style={styles.body} numberOfLines={3}>
              {item.body}
            </Text>
          ) : null}
          <Text style={styles.when}>{whenText(item.createdAt, timeZone)}</Text>
        </View>
        <ChevronRight />
      </PressScale>
    </EnterView>
  );
};

const FILTERS: { key: NotificationFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'unread', label: 'Unread' },
];

const NotificationsScreen = ({
  visible,
  onBack,
  onOpen,
}: {
  /** Loads again each time the page is opened. */
  visible: boolean;
  onBack: () => void;
  onOpen: (item: AppNotification) => void;
}) => {
  const insets = useSafeAreaInsets();
  const timeZone = useAppConfigStore(state => state.config.timezone);
  const items = useNotificationsStore(state => state.items);
  const unread = useNotificationsStore(state => state.unread);
  const filter = useNotificationsStore(state => state.filter);
  const isLoading = useNotificationsStore(state => state.isLoading);
  const isLoaded = useNotificationsStore(state => state.isLoaded);
  const error = useNotificationsStore(state => state.error);
  const nextCursor = useNotificationsStore(state => state.nextCursor);
  const fetchNotifications = useNotificationsStore(
    state => state.fetchNotifications,
  );
  const setFilter = useNotificationsStore(state => state.setFilter);
  const markRead = useNotificationsStore(state => state.markRead);

  useEffect(() => {
    if (visible) {
      fetchNotifications();
    }
  }, [fetchNotifications, visible]);

  const open = (item: AppNotification) => {
    if (!item.read) {
      markRead([item.id]);
    }
    onOpen(item);
  };

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <PageHeader
        title="Notifications"
        eyebrow={unread ? `${unread} unread` : 'All caught up'}
        onBack={onBack}
        action={
          <TouchableOpacity
            style={[styles.markAll, !unread && styles.markAllOff]}
            onPress={() => markRead()}
            disabled={!unread}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Mark all as read"
          >
            <CheckIcon color={unread ? COLORS.brandDark : COLORS.placeholder} />
          </TouchableOpacity>
        }
      />

      <FlatList
        data={items}
        keyExtractor={item => item.id}
        renderItem={({ item, index }) => (
          <Row
            item={item}
            index={index}
            timeZone={timeZone}
            onPress={() => open(item)}
          />
        )}
        contentContainerStyle={[
          styles.list,
          { paddingBottom: Math.max(insets.bottom, 20) + 24 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isLoading && isLoaded && !nextCursor}
            onRefresh={() => fetchNotifications()}
            tintColor={COLORS.brandDark}
            colors={[COLORS.brandDark]}
          />
        }
        onEndReached={() => fetchNotifications(true)}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={
          <View style={styles.header}>
            <Segmented items={FILTERS} value={filter} onChange={setFilter} />
            {error ? (
              <ErrorCard
                message={error}
                onAction={() => fetchNotifications()}
              />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          !isLoaded ? (
            <View style={styles.skeletons}>
              {[0, 1, 2, 3].map(key => (
                <Skeleton key={key} style={styles.skeleton} />
              ))}
            </View>
          ) : error ? undefined : (
            <EnterView fromY={16} style={styles.empty}>
              <View style={styles.emptyIcon}>
                <BellIcon color={COLORS.brandDark} size={1.3} />
              </View>
              <Text style={styles.emptyTitle}>
                {filter === 'unread' ? 'Nothing unread' : 'No notifications'}
              </Text>
              <Text style={styles.emptyText}>
                New jobs, changes from the office and document updates show up
                here.
              </Text>
            </EnterView>
          )
        }
        ListFooterComponent={
          isLoading && isLoaded && nextCursor ? (
            <ActivityIndicator color={COLORS.brandDark} />
          ) : undefined
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.page },
  flex: { flex: 1 },
  markAll: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.card,
    justifyContent: 'center',
    alignItems: 'center',
  },
  markAllOff: { opacity: 0.55 },
  list: { paddingHorizontal: 18, paddingTop: 16, gap: 10, ...wideColumn(18) },
  header: { gap: 12, marginBottom: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 18,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  rowUnread: {
    borderColor: COLORS.brandBorder,
    backgroundColor: '#FFFDF8',
  },
  icon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    justifyContent: 'center',
    alignItems: 'center',
    alignSelf: 'flex-start',
  },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  title: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    color: COLORS.text,
  },
  titleUnread: { fontWeight: '800', color: COLORS.ink },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    marginTop: 6,
    backgroundColor: COLORS.error,
  },
  body: { fontSize: 13.5, lineHeight: 19, color: COLORS.muted, marginTop: 2 },
  when: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.placeholder,
    marginTop: 6,
  },
  skeletons: { gap: 10 },
  skeleton: { height: 86, borderRadius: 18 },
  empty: {
    alignItems: 'center',
    paddingTop: 52,
    gap: 8,
    paddingHorizontal: 24,
  },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: COLORS.brandTint,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: COLORS.ink },
  emptyText: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.muted,
    textAlign: 'center',
  },
});

export default NotificationsScreen;
