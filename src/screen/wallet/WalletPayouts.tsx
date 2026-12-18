import React, { useEffect } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { formatMoney } from '../../api';
import { useAppConfigStore, useWalletStore, WalletPayout } from '../../store';
import { COLORS, EnterView, ErrorCard, Skeleton } from '../ui';
import { formatWalletDate, payoutMethodLabel } from './walletParts';

const PayoutRow = ({
  payout,
  index,
  timeZone,
}: {
  payout: WalletPayout;
  index: number;
  timeZone: string;
}) => (
  <EnterView fromY={14} delay={Math.min(index, 5) * 40}>
    <View style={styles.row}>
      <View style={styles.rowTop}>
        <View style={styles.rowTexts}>
          <Text style={styles.date}>
            {formatWalletDate(payout.paidOn || payout.createdAt, timeZone)}
          </Text>
          <Text style={styles.method}>{payoutMethodLabel(payout.method)}</Text>
        </View>
        <Text style={styles.amount}>{formatMoney(payout.amount)}</Text>
      </View>
      {payout.reference ? (
        <Text style={styles.meta}>Reference: {payout.reference}</Text>
      ) : null}
      {payout.note ? <Text style={styles.note}>{payout.note}</Text> : null}
    </View>
  </EnterView>
);

/** GET /v1/driver/wallet/payouts: money the office sent. */
const WalletPayouts = ({
  contentStyle,
}: {
  contentStyle: StyleProp<ViewStyle>;
}) => {
  const timeZone = useAppConfigStore(state => state.config.timezone);
  const payouts = useWalletStore(state => state.payouts);
  const cursor = useWalletStore(state => state.payoutsCursor);
  const isLoading = useWalletStore(state => state.isLoadingPayouts);
  const isLoadingMore = useWalletStore(state => state.isLoadingMorePayouts);
  const isLoaded = useWalletStore(state => state.payoutsLoaded);
  const error = useWalletStore(state => state.payoutsError);
  const fetchPayouts = useWalletStore(state => state.fetchPayouts);
  const loadMore = useWalletStore(state => state.loadMorePayouts);

  useEffect(() => {
    fetchPayouts();
  }, [fetchPayouts]);

  return (
    <FlatList
      data={payouts}
      keyExtractor={item => item.id}
      renderItem={({ item, index }) => (
        <PayoutRow payout={item} index={index} timeZone={timeZone} />
      )}
      contentContainerStyle={contentStyle}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={isLoading && isLoaded}
          onRefresh={fetchPayouts}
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
      ListHeaderComponent={
        error ? (
          <ErrorCard
            message={error}
            onAction={payouts.length ? loadMore : fetchPayouts}
          />
        ) : undefined
      }
      ListEmptyComponent={
        !isLoaded ? (
          <View style={styles.skeletons}>
            <Skeleton style={styles.skeleton} />
            <Skeleton style={styles.skeleton} />
          </View>
        ) : error ? undefined : (
          <EnterView fromY={16} style={styles.empty}>
            <Text style={styles.emptyTitle}>No payouts yet</Text>
            <Text style={styles.emptyText}>
              Money the office sends you shows here.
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
  );
};

const styles = StyleSheet.create({
  row: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 14,
    gap: 6,
  },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowTexts: { flex: 1, gap: 2 },
  date: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  method: { fontSize: 13, fontWeight: '600', color: COLORS.brandDark },
  amount: { fontSize: 16, fontWeight: '800', color: COLORS.success },
  meta: { fontSize: 12.5, color: COLORS.muted },
  note: { fontSize: 13.5, lineHeight: 19, color: COLORS.text },
  skeletons: { gap: 12 },
  skeleton: { height: 80, borderRadius: 18 },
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
});

export default WalletPayouts;
