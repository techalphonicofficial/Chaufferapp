import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDateTime, formatDay, formatMoney, todayYmd } from '../api';
import {
  HistoryFilters,
  HistoryPaid,
  HistoryRow,
  HistoryScope,
  HistoryStatus,
  HistoryTotals,
  useAppConfigStore,
  useAuthStore,
  useHistoryStore,
} from '../store';
import DatePicker from './DatePicker';
import { Card, PAID_STATES, SectionTitle, StatusPill, Tone } from './parts';
import {
  BottomSheet,
  Chip,
  COLORS,
  EnterView,
  ErrorCard,
  PageHeader,
  PressScale,
  PrimaryButton,
  Skeleton,
} from './ui';

const STATUS: Record<HistoryStatus, { label: string; tone: Tone }> = {
  completed: { label: 'Completed', tone: 'success' },
  no_show: { label: 'No-show', tone: 'warning' },
  cancelled: { label: 'Cancelled', tone: 'muted' },
};

const PAID_LABELS: Record<HistoryPaid, string> = {
  card: 'Card',
  cash: 'Cash',
  in_car: 'Pay in car',
  invoice: 'Company invoice',
};

const STATUS_CHIPS: { label: string; value?: HistoryStatus }[] = [
  { label: 'All' },
  { label: 'Completed', value: 'completed' },
  { label: 'No-show', value: 'no_show' },
  { label: 'Cancelled', value: 'cancelled' },
];

const PAID_CHIPS: { label: string; value?: HistoryPaid }[] = [
  { label: 'All' },
  { label: 'Card', value: 'card' },
  { label: 'Cash', value: 'cash' },
  { label: 'Pay in car', value: 'in_car' },
  { label: 'Company invoice', value: 'invoice' },
];

const SCOPE_CHIPS: { label: string; value: HistoryScope }[] = [
  { label: 'Mine', value: 'mine' },
  { label: 'Team', value: 'team' },
  { label: 'All', value: 'all' },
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

const MoneyLine = ({
  label,
  cents,
  minus = false,
  strong = false,
}: {
  label: string;
  cents: number;
  minus?: boolean;
  strong?: boolean;
}) => (
  <View style={styles.moneyLine}>
    <Text style={[styles.moneyLabel, strong && styles.moneyStrong]}>
      {label}
    </Text>
    <Text style={[styles.moneyValue, strong && styles.moneyStrong]}>
      {minus && cents ? '-' : ''}
      {formatMoney(cents)}
    </Text>
  </View>
);

const HistoryCard = ({
  row,
  index,
  timeZone,
  showDriver,
  onPress,
}: {
  row: HistoryRow;
  index: number;
  timeZone: string;
  showDriver: boolean;
  onPress: () => void;
}) => {
  const status = STATUS[row.status];
  const { payment } = row;
  // Wallet owners only; null / none = not counted in a wallet.
  const share = row.share ?? null;
  // The office does not show this trip's money: say how it is paid instead.
  const hiddenText = payment.amountsHidden
    ? (payment.state && PAID_STATES[payment.state]?.tag) ??
      (payment.method === 'invoice' ? 'Company account' : 'Paid online')
    : null;
  const extras = [
    { label: 'Waiting', cents: payment.extras?.waitingFee ?? 0 },
    { label: 'Overtime', cents: payment.extras?.overtimeFee ?? 0 },
    { label: 'Tolls', cents: payment.extras?.tolls ?? 0 },
    { label: 'Parking', cents: payment.extras?.parking ?? 0 },
    { label: 'No-show fee', cents: payment.extras?.noShowFee ?? 0 },
    { label: 'Cancellation fee', cents: payment.cancellationFee },
  ].filter(line => line.cents);
  const driver = row.driver
    ? row.driver.isMe
      ? 'You'
      : row.driver.name
    : 'No driver';

  return (
    <EnterView fromY={18} delay={Math.min(index, 5) * 50}>
      <PressScale style={styles.row} onPress={onPress}>
        <View style={styles.rowBetween}>
          <StatusPill label={status.label} tone={status.tone} />
          <Text style={styles.booking}>
            #{row.bookingNumber}
            {row.type === 'round_trip' ? ` · Leg ${row.leg}` : ''}
          </Text>
        </View>
        <Text style={styles.when}>
          {formatDateTime(row.pickupAt, timeZone)}
        </Text>
        <Text style={styles.route} numberOfLines={2}>
          {row.from}
          {row.to ? ` → ${row.to}` : ''}
        </Text>
        <Text style={styles.meta}>
          {row.passengerName}
          {showDriver ? ` · Driven by ${driver}` : ''} ·{' '}
          {PAID_LABELS[payment.method]}
        </Text>

        {hiddenText ? (
          <View style={styles.hidden}>
            <StatusPill label={hiddenText} tone="success" />
            {payment.collected > 0 ? (
              // Extras paid in the car: that money is always shown.
              <MoneyLine label="Collected" cents={payment.collected} strong />
            ) : null}
          </View>
        ) : (
          <View style={styles.money}>
            <MoneyLine label="Fare" cents={payment.fare} />
            {payment.tip ? <MoneyLine label="Tip" cents={payment.tip} /> : null}
            {payment.discount ? (
              <MoneyLine label="Discount" cents={payment.discount} minus />
            ) : null}
            {payment.refund ? (
              <MoneyLine label="Refund" cents={payment.refund} minus />
            ) : null}
            {extras.map(line => (
              <MoneyLine
                key={line.label}
                label={line.label}
                cents={line.cents}
              />
            ))}
            <MoneyLine label="Collected" cents={payment.collected} strong />
          </View>
        )}
        {share && share.status !== 'none' ? (
          <View style={styles.share}>
            <MoneyLine
              label={share.amountsHidden ? 'Your earnings' : 'Your share'}
              cents={share.yourShare}
              strong
            />
            {share.status === 'on_hold' ? (
              <Text style={styles.shareNote}>
                Waiting for the customer's payment
              </Text>
            ) : null}
          </View>
        ) : null}
      </PressScale>
    </EnterView>
  );
};

const TotalsCard = ({ totals }: { totals: HistoryTotals }) => {
  const items = [
    { label: 'Trips', value: String(totals.trips) },
    { label: 'Completed', value: String(totals.completed) },
    { label: 'Fare', value: formatMoney(totals.fare) },
    { label: 'Tips', value: formatMoney(totals.tips) },
    { label: 'Extras', value: formatMoney(totals.extras) },
    { label: 'Discounts', value: formatMoney(totals.discounts) },
    { label: 'Refunds', value: formatMoney(totals.refunds) },
    { label: 'Collected', value: formatMoney(totals.collected) },
  ];
  return (
    <Card style={styles.totals}>
      {items.map(item => (
        <View key={item.label} style={styles.total}>
          <Text style={styles.totalLabel}>{item.label}</Text>
          <Text style={styles.totalValue}>{item.value}</Text>
        </View>
      ))}
      {totals.hiddenTrips ? (
        <Text style={styles.totalsNote}>
          Fares and tips of {totals.hiddenTrips} paid trip
          {totals.hiddenTrips === 1 ? ' is' : 's are'} not included
        </Text>
      ) : null}
    </Card>
  );
};

/** Finished trips with their money, filters on top (driver guide 16). */
const HistoryScreen = ({
  onBack,
  onOpenJob,
}: {
  onBack: () => void;
  onOpenJob: (id: string) => void;
}) => {
  const insets = useSafeAreaInsets();
  const timeZone = useAppConfigStore(state => state.config.timezone);
  const isLead = useAuthStore(
    state => state.account?.chauffeur?.role === 'lead',
  );
  const filters = useHistoryStore(state => state.filters);
  const rows = useHistoryStore(state => state.rows);
  const totals = useHistoryStore(state => state.totals);
  const nextCursor = useHistoryStore(state => state.nextCursor);
  const isLoading = useHistoryStore(state => state.isLoading);
  const isLoadingMore = useHistoryStore(state => state.isLoadingMore);
  const isLoaded = useHistoryStore(state => state.isLoaded);
  const error = useHistoryStore(state => state.error);
  const members = useHistoryStore(state => state.members);
  const fetchHistory = useHistoryStore(state => state.fetchHistory);
  const loadMore = useHistoryStore(state => state.loadMore);
  const setFilters = useHistoryStore(state => state.setFilters);
  const fetchMembers = useHistoryStore(state => state.fetchMembers);

  const [picking, setPicking] = useState<'from' | 'to' | null>(null);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  useEffect(() => {
    if (isLead) {
      fetchMembers();
    }
  }, [fetchMembers, isLead]);

  const today = todayYmd(timeZone);
  const thisYear = Number(today.slice(0, 4));
  const earliest = `${thisYear - YEARS_BACK}-01-01`;

  const change = (partial: Partial<HistoryFilters>) => {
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

  const scope = filters.scope ?? 'all';

  const header = (
    <View style={styles.header}>
      <View style={styles.filterBlock}>
        <SectionTitle>DATES</SectionTitle>
        <View style={styles.dates}>
          <TouchableOpacity
            style={styles.dateButton}
            onPress={() => setPicking('from')}
            activeOpacity={0.8}
          >
            <Text style={styles.dateLabel}>From</Text>
            <Text style={styles.dateValue}>
              {filters.from ? formatDay(filters.from) : 'Any day'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.dateButton}
            onPress={() => setPicking('to')}
            activeOpacity={0.8}
          >
            <Text style={styles.dateLabel}>To</Text>
            <Text style={styles.dateValue}>
              {filters.to ? formatDay(filters.to) : 'Any day'}
            </Text>
          </TouchableOpacity>
        </View>
        {filters.from || filters.to ? (
          <TouchableOpacity
            onPress={() => change({ from: undefined, to: undefined })}
            hitSlop={8}
          >
            <Text style={styles.link}>Clear dates</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.filterBlock}>
        <SectionTitle>STATUS</SectionTitle>
        <ChipRow>
          {STATUS_CHIPS.map(chip => (
            <Chip
              key={chip.label}
              label={chip.label}
              selected={filters.status === chip.value}
              onPress={() => change({ status: chip.value })}
            />
          ))}
        </ChipRow>
      </View>

      <View style={styles.filterBlock}>
        <SectionTitle>PAID BY</SectionTitle>
        <ChipRow>
          {PAID_CHIPS.map(chip => (
            <Chip
              key={chip.label}
              label={chip.label}
              selected={filters.paid === chip.value}
              onPress={() => change({ paid: chip.value })}
            />
          ))}
        </ChipRow>
      </View>

      {isLead ? (
        <View style={styles.filterBlock}>
          <SectionTitle>WHO DROVE</SectionTitle>
          <ChipRow>
            {SCOPE_CHIPS.map(chip => (
              <Chip
                key={chip.value}
                label={chip.label}
                selected={scope === chip.value}
                onPress={() =>
                  change(
                    chip.value === 'mine'
                      ? { scope: chip.value, memberId: undefined }
                      : { scope: chip.value },
                  )
                }
              />
            ))}
          </ChipRow>
          {scope !== 'mine' && members.length ? (
            <ChipRow>
              <Chip
                label="Every member"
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
          ) : null}
        </View>
      ) : null}

      {error ? (
        <ErrorCard
          message={error}
          onAction={rows.length ? loadMore : fetchHistory}
        />
      ) : null}

      {totals ? (
        <EnterView fromY={12}>
          <TotalsCard totals={totals} />
        </EnterView>
      ) : !isLoaded ? (
        <Skeleton style={styles.totalsSkeleton} />
      ) : null}
    </View>
  );

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <PageHeader title="Trip history" eyebrow="History" onBack={onBack} />
      <FlatList
        data={rows}
        keyExtractor={item => item.id}
        renderItem={({ item, index }) => (
          <HistoryCard
            row={item}
            index={index}
            timeZone={timeZone}
            showDriver={isLead}
            onPress={() => onOpenJob(item.id)}
          />
        )}
        contentContainerStyle={[
          styles.list,
          { paddingBottom: Math.max(insets.bottom, 20) + 24 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isLoading && isLoaded}
            onRefresh={fetchHistory}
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
            </View>
          ) : error ? undefined : (
            <EnterView fromY={16} style={styles.empty}>
              <Text style={styles.emptyTitle}>No trips found</Text>
              <Text style={styles.emptyText}>
                Finished, no-show and cancelled trips show here. Try other
                filters.
              </Text>
            </EnterView>
          )
        }
        ListFooterComponent={
          isLoadingMore && nextCursor ? (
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
          value={
            (picking === 'from' ? filters.from : filters.to) ??
            (picking === 'to' && filters.from && filters.from > today
              ? filters.from
              : today)
          }
          minimum={
            picking === 'to' && filters.from && filters.from > earliest
              ? filters.from
              : earliest
          }
          years={YEARS_BACK}
          onChange={pickDate}
        />
        <PrimaryButton
          label="Any day"
          style={styles.sheetButton}
          onPress={() => {
            change(
              picking === 'from' ? { from: undefined } : { to: undefined },
            );
            setPicking(null);
          }}
        />
      </BottomSheet>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.page },
  list: { paddingHorizontal: 18, paddingTop: 16, gap: 14 },
  header: { gap: 16 },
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
    paddingVertical: 10,
  },
  dateLabel: { fontSize: 11.5, fontWeight: '600', color: COLORS.muted },
  dateValue: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.ink,
    marginTop: 2,
  },
  link: { fontSize: 13.5, fontWeight: '600', color: COLORS.brandDark },
  totals: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 },
  total: { width: '50%' },
  totalLabel: { fontSize: 12, fontWeight: '600', color: COLORS.muted },
  totalValue: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.ink,
    marginTop: 2,
  },
  totalsNote: { width: '100%', fontSize: 12.5, color: COLORS.muted },
  hidden: { marginTop: 8, gap: 8 },
  totalsSkeleton: { height: 170, borderRadius: 20 },
  skeletons: { gap: 14 },
  skeleton: { height: 190, borderRadius: 20 },
  row: {
    backgroundColor: COLORS.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 16,
    gap: 6,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  booking: { fontSize: 12.5, fontWeight: '600', color: COLORS.muted },
  when: { fontSize: 15, fontWeight: '700', color: COLORS.ink, marginTop: 4 },
  route: { fontSize: 14, lineHeight: 20, color: COLORS.text },
  meta: { fontSize: 12.5, color: COLORS.muted },
  money: {
    borderTopWidth: 1,
    borderTopColor: '#EFEAE0',
    marginTop: 6,
    paddingTop: 10,
    gap: 4,
  },
  moneyLine: { flexDirection: 'row', justifyContent: 'space-between' },
  moneyLabel: { fontSize: 13.5, color: COLORS.muted },
  moneyValue: { fontSize: 13.5, fontWeight: '600', color: COLORS.text },
  moneyStrong: { fontWeight: '800', color: COLORS.ink },
  share: {
    borderRadius: 12,
    backgroundColor: COLORS.brandTint,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 4,
    gap: 2,
  },
  shareNote: { fontSize: 12.5, fontWeight: '600', color: COLORS.brandDark },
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

export default HistoryScreen;
