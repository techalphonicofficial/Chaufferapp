import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { formatDateTime, formatDay, formatMoney, todayYmd } from '../../api';
import {
  useAppConfigStore,
  useAuthStore,
  useHistoryStore,
  useWalletStore,
  WalletEntry,
  WalletEntryFilters,
  WalletEntryType,
} from '../../store';
import DatePicker from '../DatePicker';
import { SectionTitle } from '../parts';
import {
  BottomSheet,
  Button,
  Chip,
  COLORS,
  EnterView,
  ErrorCard,
  PressScale,
  Skeleton,
} from '../ui';
import { amountColor, entryView, signedMoney } from './walletParts';

const TYPE_CHIPS: { label: string; value?: WalletEntryType }[] = [
  { label: 'All' },
  { label: 'Trips', value: 'trip' },
  { label: 'Trip changes', value: 'trip_change' },
  { label: 'Your payments', value: 'payment' },
  { label: 'Payouts', value: 'payout' },
  { label: 'Adjustments', value: 'adjustment' },
];

/** How many years back the date filter goes. */
const YEARS_BACK = 4;

const ChipRow = ({ children }: { children: React.ReactNode }) => (
  <ScrollView
    horizontal
    showsHorizontalScrollIndicator={false}
    contentContainerStyle={styles.chipRow}
  >
    {children}
  </ScrollView>
);

const EntryRow = ({
  entry,
  index,
  timeZone,
  onPress,
}: {
  entry: WalletEntry;
  index: number;
  timeZone: string;
  onPress: () => void;
}) => {
  const driver = entry.driver
    ? entry.driver.isMe
      ? 'You'
      : entry.driver.name
    : null;
  const view = entryView(entry);
  const label = view?.title ?? entry.label;
  const amountText =
    view?.kind === 'share'
      ? formatMoney(view.earned)
      : signedMoney(entry.amount);
  return (
    <EnterView fromY={14} delay={Math.min(index, 5) * 40}>
      <PressScale
        style={styles.row}
        onPress={onPress}
        accessibilityLabel={`${label}, ${amountText}`}
      >
        <View style={styles.rowTexts}>
          <Text style={styles.rowLabel} numberOfLines={2}>
            {label}
          </Text>
          {view?.kind === 'change' ? (
            <Text style={styles.rowMeta} numberOfLines={1}>
              Before {formatMoney(view.before)} · now {formatMoney(view.after)}
            </Text>
          ) : null}
          <Text style={styles.rowMeta} numberOfLines={1}>
            {formatDateTime(entry.createdAt, timeZone)}
            {driver ? ` · ${driver}` : ''}
          </Text>
        </View>
        <View style={styles.rowMoney}>
          {view?.kind === 'share' ? (
            <Text style={styles.rowBalance}>Your earnings</Text>
          ) : null}
          <Text
            style={[styles.rowAmount, { color: amountColor(entry.amount) }]}
          >
            {amountText}
          </Text>
          <Text style={styles.rowBalance}>
            Balance {formatMoney(entry.balanceAfter)}
          </Text>
          {entry.owedAfter ? (
            <Text style={styles.rowBalance}>
              Owed {formatMoney(entry.owedAfter)}
            </Text>
          ) : null}
        </View>
      </PressScale>
    </EnterView>
  );
};

/** GET /v1/driver/wallet/entries with filters and cursor paging. */
const WalletEntries = ({
  contentStyle,
  onOpenEntry,
  onSheetChange,
}: {
  contentStyle: StyleProp<ViewStyle>;
  onOpenEntry: (entry: WalletEntry) => void;
  /** The date sheet is open (the tab bar steps aside). */
  onSheetChange: (open: boolean) => void;
}) => {
  const timeZone = useAppConfigStore(state => state.config.timezone);
  const isLead = useAuthStore(
    state => state.account?.chauffeur?.role === 'lead',
  );
  const entries = useWalletStore(state => state.entries);
  const filters = useWalletStore(state => state.entryFilters);
  const cursor = useWalletStore(state => state.entriesCursor);
  const isLoading = useWalletStore(state => state.isLoadingEntries);
  const isLoadingMore = useWalletStore(state => state.isLoadingMoreEntries);
  const isLoaded = useWalletStore(state => state.entriesLoaded);
  const error = useWalletStore(state => state.entriesError);
  const fetchEntries = useWalletStore(state => state.fetchEntries);
  const loadMore = useWalletStore(state => state.loadMoreEntries);
  const setFilters = useWalletStore(state => state.setEntryFilters);
  const members = useHistoryStore(state => state.members);
  const fetchMembers = useHistoryStore(state => state.fetchMembers);

  const [picking, setPicking] = useState<'from' | 'to' | null>(null);

  useEffect(() => {
    onSheetChange(picking !== null);
  }, [onSheetChange, picking]);

  useEffect(() => {
    fetchEntries();
  }, [fetchEntries]);

  useEffect(() => {
    if (isLead) {
      fetchMembers();
    }
  }, [fetchMembers, isLead]);

  const today = todayYmd(timeZone);
  const earliest = `${Number(today.slice(0, 4)) - YEARS_BACK}-01-01`;

  const change = (partial: Partial<WalletEntryFilters>) => {
    setFilters(partial);
  };

  const pickDate = (ymd: string) => {
    if (picking === 'from') {
      change(
        filters.to && filters.to < ymd
          ? { from: ymd, to: undefined }
          : { from: ymd },
      );
    } else {
      change({ to: ymd });
    }
    setPicking(null);
  };

  const header = (
    <View style={styles.header}>
      <ChipRow>
        {TYPE_CHIPS.map(chip => (
          <Chip
            key={chip.label}
            label={chip.label}
            selected={filters.type === chip.value}
            onPress={() => change({ type: chip.value })}
          />
        ))}
      </ChipRow>
      <View style={styles.dates}>
        {(['from', 'to'] as const).map(key => (
          <TouchableOpacity
            key={key}
            style={styles.dateButton}
            onPress={() => setPicking(key)}
            activeOpacity={0.8}
            accessibilityRole="button"
          >
            <Text style={styles.dateLabel}>
              {key === 'from' ? 'From' : 'To'}
            </Text>
            <Text style={styles.dateValue}>
              {filters[key] ? formatDay(filters[key] as string) : 'Any day'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      {filters.from || filters.to ? (
        <TouchableOpacity
          onPress={() => change({ from: undefined, to: undefined })}
          hitSlop={8}
        >
          <Text style={styles.link}>Clear dates</Text>
        </TouchableOpacity>
      ) : null}
      {isLead && members.length ? (
        <View style={styles.filterBlock}>
          <SectionTitle>WHO DROVE</SectionTitle>
          <ChipRow>
            <Chip
              label="Everyone"
              selected={!filters.memberId}
              onPress={() => change({ memberId: undefined })}
            />
            {members.map(member => (
              <Chip
                key={member.id}
                label={member.name}
                selected={filters.memberId === member.id}
                onPress={() => change({ memberId: member.id })}
              />
            ))}
          </ChipRow>
        </View>
      ) : null}
      {error ? (
        <ErrorCard
          message={error}
          onAction={entries.length ? loadMore : fetchEntries}
        />
      ) : null}
    </View>
  );

  return (
    <>
      <FlatList
        data={entries}
        keyExtractor={item => item.id}
        renderItem={({ item, index }) => (
          <EntryRow
            entry={item}
            index={index}
            timeZone={timeZone}
            onPress={() => onOpenEntry(item)}
          />
        )}
        contentContainerStyle={contentStyle}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isLoading && isLoaded}
            onRefresh={fetchEntries}
            tintColor={COLORS.brandDark}
            colors={[COLORS.brandDark]}
          />
        }
        onEndReached={() => {
          if (!error) {
            loadMore();
          }
        }}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={header}
        ListEmptyComponent={
          !isLoaded ? (
            <View style={styles.skeletons}>
              <Skeleton style={styles.skeleton} />
              <Skeleton style={styles.skeleton} />
              <Skeleton style={styles.skeleton} />
            </View>
          ) : error ? undefined : (
            <EnterView fromY={16} style={styles.empty}>
              <Text style={styles.emptyTitle}>No entries</Text>
              <Text style={styles.emptyText}>
                Trips, payments and payouts show here. Try other filters.
              </Text>
            </EnterView>
          )
        }
        ListFooterComponent={
          isLoadingMore && cursor ? (
            <ActivityIndicator color={COLORS.brandDark} />
          ) : undefined
        }
      />

      <BottomSheet
        visible={picking !== null}
        onBack={() => setPicking(null)}
        scroll
      >
        <Text style={styles.sheetTitle}>
          {picking === 'from' ? 'From which day?' : 'Until which day?'}
        </Text>
        <DatePicker
          key={picking ?? 'closed'}
          value={(picking === 'from' ? filters.from : filters.to) ?? today}
          minimum={
            picking === 'to' && filters.from && filters.from > earliest
              ? filters.from
              : earliest
          }
          years={YEARS_BACK}
          onChange={pickDate}
        />
        <Button
          label="Any day"
          variant="secondary"
          fullWidth
          style={styles.sheetButton}
          onPress={() => {
            change(
              picking === 'from' ? { from: undefined } : { to: undefined },
            );
            setPicking(null);
          }}
        />
      </BottomSheet>
    </>
  );
};

const styles = StyleSheet.create({
  header: { gap: 12, marginBottom: 2 },
  filterBlock: { gap: 8 },
  chipRow: { gap: 8, paddingRight: 18 },
  dates: { flexDirection: 'row', gap: 10 },
  dateButton: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.card,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  dateLabel: { fontSize: 11.5, fontWeight: '600', color: COLORS.muted },
  dateValue: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.ink,
    marginTop: 2,
  },
  link: { fontSize: 13.5, fontWeight: '600', color: COLORS.brandDark },
  row: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 14,
    flexDirection: 'row',
    gap: 12,
  },
  rowTexts: { flex: 1, gap: 3 },
  rowLabel: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  rowMeta: { fontSize: 12.5, color: COLORS.muted },
  rowMoney: { alignItems: 'flex-end', gap: 2 },
  rowAmount: { fontSize: 15.5, fontWeight: '800' },
  rowBalance: { fontSize: 12, color: COLORS.muted },
  skeletons: { gap: 12 },
  skeleton: { height: 76, borderRadius: 18 },
  empty: {
    alignItems: 'center',
    paddingTop: 36,
    gap: 8,
    paddingHorizontal: 24,
  },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: COLORS.ink },
  emptyText: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.muted,
    textAlign: 'center',
  },
  sheetTitle: {
    fontSize: 21,
    fontWeight: '700',
    color: COLORS.ink,
    marginBottom: 12,
  },
  sheetButton: { marginTop: 16 },
});

export default WalletEntries;
