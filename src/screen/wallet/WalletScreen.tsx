import React, { useCallback, useEffect, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDateTime, formatMoney } from '../../api';
import {
  useAppConfigStore,
  useWalletStore,
  Wallet,
  WalletEntry,
} from '../../store';
import { Segmented, SoftHeader } from '../motion';
import { Card } from '../parts';
import {
  Button,
  COLORS,
  EnterView,
  ErrorCard,
  Skeleton,
  wideColumn,
} from '../ui';
import EntrySheet from './EntrySheet';
import PayNowSheet from './PayNowSheet';
import WalletEntries from './WalletEntries';
import WalletPayouts from './WalletPayouts';
import { commissionText, formatWalletDate, WalletLine } from './walletParts';

export type WalletSection = 'overview' | 'entries' | 'payouts';

const SECTIONS: { key: WalletSection; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'entries', label: 'Entries' },
  { key: 'payouts', label: 'Payouts' },
];

const HowItWorks = ({ commission }: { commission?: Wallet['commission'] }) => (
  <Card style={styles.card}>
    <Text style={styles.cardTitle}>How it works</Text>
    {commission ? (
      <WalletLine
        label="Office commission on cash trips"
        value={commissionText(commission.inCar)}
      />
    ) : null}
    {commission?.online ? (
      <WalletLine
        label="Office commission on card and company trips"
        value={commissionText(commission.online)}
      />
    ) : null}
    <Text style={styles.text}>The gratuity is always all yours.</Text>
    <Text style={styles.text}>
      Card and company-invoice trips: your share is added to your balance. It
      can stay on hold while waiting for the customer's payment.
    </Text>
    <Text style={styles.text}>
      Cash and pay-in-car trips: you already have the money, so the office share
      is added to what you owe.
    </Text>
  </Card>
);

const Overview = ({ wallet, onPay }: { wallet: Wallet; onPay: () => void }) => {
  const timeZone = useAppConfigStore(state => state.config.timezone);
  const canPay = wallet.owed > 0 && wallet.pay.canPay;
  const month = wallet.thisMonth;
  // Trips that show only your share are not in commission and tips.
  const shareOnly = month.shareOnlyTrips ?? 0;
  const hideShared = shareOnly > 0 && shareOnly >= month.trips;
  const sharedHint = shareOnly > 0 ? 'Cash trips only' : undefined;
  const monthItems: { label: string; value: string; hint?: string }[] = [
    { label: 'Trips', value: String(month.trips) },
    { label: 'Earned', value: formatMoney(month.earned) },
    ...(hideShared
      ? []
      : [
          {
            label: 'Commission',
            value: formatMoney(month.commission),
            hint: sharedHint,
          },
          { label: 'Tips', value: formatMoney(month.tips), hint: sharedHint },
        ]),
    { label: 'Collected', value: formatMoney(month.collected) },
    { label: 'You paid', value: formatMoney(month.payments) },
    { label: 'Paid out to you', value: formatMoney(month.payouts) },
  ];

  return (
    <>
      {wallet.blocked ? (
        <EnterView fromY={10} style={styles.blocked}>
          <Text style={styles.blockedTitle}>
            You owe more than the limit. Pay to get new trips.
          </Text>
          {wallet.payBy ? (
            <Text style={styles.blockedText}>
              Pay by {formatDateTime(wallet.payBy, timeZone)}.
            </Text>
          ) : null}
          {canPay ? (
            <Button
              label="Pay now"
              variant="danger"
              size="sm"
              onPress={onPay}
            />
          ) : (
            <Text style={styles.blockedText}>
              Please contact the office to pay.
            </Text>
          )}
        </EnterView>
      ) : null}

      <View style={styles.tiles}>
        <EnterView fromY={12} style={[styles.tile, styles.tileDark]}>
          <Text style={styles.tileLabelDark}>Balance</Text>
          <Text style={styles.tileAmountDark}>
            {formatMoney(wallet.balance)}
          </Text>
          <Text style={styles.tileTextDark}>
            The office holds this for you; sent on{' '}
            {formatWalletDate(wallet.nextPayoutOn, timeZone)}.
          </Text>
        </EnterView>
        <EnterView fromY={12} delay={60} style={styles.tile}>
          <Text style={styles.tileLabel}>Owed</Text>
          <Text
            style={[
              styles.tileAmount,
              wallet.owed > 0 && { color: COLORS.error },
            ]}
          >
            {formatMoney(wallet.owed)}
          </Text>
          <Text style={styles.tileText}>You owe the office</Text>
          {canPay && !wallet.blocked ? (
            <Button
              label="Pay now"
              size="sm"
              onPress={onPay}
              style={styles.tileButton}
            />
          ) : null}
          {wallet.owed > 0 && !wallet.pay.canPay && !wallet.blocked ? (
            <Text style={styles.tileText}>Contact the office to pay.</Text>
          ) : null}
        </EnterView>
      </View>

      <EnterView fromY={12} delay={100}>
        <Card style={styles.card}>
          <WalletLine
            label="On hold"
            hint={
              wallet.onHold.trips
                ? `Waiting for the customer's payment · ${
                    wallet.onHold.trips
                  } trip${wallet.onHold.trips === 1 ? '' : 's'}`
                : "Waiting for the customer's payment"
            }
            value={formatMoney(wallet.onHold.amount)}
          />
          <WalletLine
            label="Last payout"
            value={
              wallet.lastPayoutAt
                ? formatWalletDate(wallet.lastPayoutAt, timeZone)
                : 'None yet'
            }
          />
          <WalletLine
            label="Next payout"
            hint={
              !wallet.dueForPayout && wallet.minPayout > 0
                ? `Sent once the balance reaches ${formatMoney(
                    wallet.minPayout,
                  )}`
                : undefined
            }
            value={formatWalletDate(wallet.nextPayoutOn, timeZone)}
          />
        </Card>
      </EnterView>

      <EnterView fromY={12} delay={140}>
        <Card style={styles.card}>
          <Text style={styles.cardTitle}>This month</Text>
          <View style={styles.grid}>
            {monthItems.map(item => (
              <View key={item.label} style={styles.gridItem}>
                <Text style={styles.gridLabel}>{item.label}</Text>
                <Text style={styles.gridValue}>{item.value}</Text>
                {item.hint ? (
                  <Text style={styles.gridHint}>{item.hint}</Text>
                ) : null}
              </View>
            ))}
          </View>
        </Card>
      </EnterView>

      <EnterView fromY={12} delay={180}>
        <HowItWorks commission={wallet.commission} />
      </EnterView>
    </>
  );
};

/**
 * The Wallet tab (driver guide 17): a Lead, or a chauffeur without a Lead.
 * `onSheetChange` tells the tabs that a sheet is open (the tab bar steps aside).
 */
const WalletScreen = ({
  onSheetChange,
}: {
  onSheetChange: (open: boolean) => void;
}) => {
  const insets = useSafeAreaInsets();
  const businessName = useAppConfigStore(state => state.config.businessName);
  const wallet = useWalletStore(state => state.wallet);
  const isLoading = useWalletStore(state => state.isLoading);
  const isLoaded = useWalletStore(state => state.isLoaded);
  const error = useWalletStore(state => state.error);
  const noWallet = useWalletStore(state => state.noWallet);
  const fetchWallet = useWalletStore(state => state.fetchWallet);

  const [section, setSection] = useState<WalletSection>('overview');
  const [payOpen, setPayOpen] = useState(false);
  const [entry, setEntry] = useState<WalletEntry | null>(null);
  const [dateSheet, setDateSheet] = useState(false);

  useEffect(() => {
    fetchWallet();
  }, [fetchWallet]);

  useEffect(() => {
    onSheetChange(payOpen || entry !== null || dateSheet);
  }, [dateSheet, entry, onSheetChange, payOpen]);

  useEffect(() => () => onSheetChange(false), [onSheetChange]);

  const onDateSheet = useCallback((open: boolean) => setDateSheet(open), []);

  const listStyle = [
    styles.list,
    wideColumn(18),
    { paddingBottom: Math.max(insets.bottom, 20) + 112 },
  ];

  const renderOverview = () => {
    let body: React.ReactNode;
    if (noWallet) {
      body = (
        <Card style={styles.card}>
          <Text style={styles.cardTitle}>No wallet</Text>
          <Text style={styles.text}>
            Your Lead has the wallet of your team. Ask them about your trips'
            money.
          </Text>
        </Card>
      );
    } else if (!wallet && !isLoaded) {
      body = (
        <>
          <Skeleton style={styles.skeletonTiles} />
          <Skeleton style={styles.skeletonCard} />
          <Skeleton style={styles.skeletonCard} />
        </>
      );
    } else if (!wallet) {
      body = (
        <>
          <ErrorCard
            message={error ?? 'Could not load your wallet.'}
            onAction={fetchWallet}
          />
          <HowItWorks />
        </>
      );
    } else if (!wallet.enabled) {
      body = (
        <Card style={styles.card}>
          <Text style={styles.cardTitle}>The wallet is off</Text>
          <Text style={styles.text}>
            The office has not switched on the wallet. Please contact the office
            about your trips' money.
          </Text>
        </Card>
      );
    } else {
      body = (
        <>
          {error ? <ErrorCard message={error} onAction={fetchWallet} /> : null}
          <Overview wallet={wallet} onPay={() => setPayOpen(true)} />
        </>
      );
    }
    return (
      <ScrollView
        contentContainerStyle={listStyle}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isLoading && isLoaded}
            onRefresh={fetchWallet}
            tintColor={COLORS.brandDark}
            colors={[COLORS.brandDark]}
          />
        }
      >
        {body}
      </ScrollView>
    );
  };

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <SoftHeader>
        <Text style={styles.eyebrow}>{businessName.toUpperCase()}</Text>
        <Text style={styles.pageTitle}>Wallet</Text>
        {!noWallet ? (
          <Segmented
            onBrand
            items={SECTIONS}
            value={section}
            onChange={setSection}
          />
        ) : null}
      </SoftHeader>

      {section === 'entries' && !noWallet ? (
        <WalletEntries
          contentStyle={listStyle}
          onOpenEntry={setEntry}
          onSheetChange={onDateSheet}
        />
      ) : section === 'payouts' && !noWallet ? (
        <WalletPayouts contentStyle={listStyle} />
      ) : (
        renderOverview()
      )}

      <PayNowSheet
        visible={payOpen}
        wallet={wallet}
        onClose={() => setPayOpen(false)}
      />
      <EntrySheet entry={entry} onClose={() => setEntry(null)} />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.page },
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.goldLight,
    letterSpacing: 1.5,
    marginBottom: 4,
  },
  pageTitle: {
    fontSize: 30,
    fontWeight: '800',
    color: '#FFFFFF',
    marginBottom: 16,
  },
  list: { paddingHorizontal: 18, paddingTop: 16, gap: 14 },
  card: { gap: 10 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: COLORS.ink },
  text: { fontSize: 14, lineHeight: 20, color: COLORS.text },
  blocked: {
    borderRadius: 18,
    backgroundColor: COLORS.errorTint,
    borderWidth: 1,
    borderColor: '#F3C5C5',
    padding: 14,
    gap: 8,
  },
  blockedTitle: { fontSize: 15, fontWeight: '700', color: COLORS.error },
  blockedText: { fontSize: 13.5, color: COLORS.error },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: {
    flexGrow: 1,
    flexBasis: 150,
    borderRadius: 20,
    padding: 16,
    gap: 4,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  tileDark: { backgroundColor: COLORS.brand, borderColor: COLORS.brand },
  tileLabel: { fontSize: 12.5, fontWeight: '700', color: COLORS.muted },
  tileLabelDark: { fontSize: 12.5, fontWeight: '700', color: COLORS.goldLight },
  tileAmount: { fontSize: 24, fontWeight: '800', color: COLORS.ink },
  tileAmountDark: { fontSize: 24, fontWeight: '800', color: '#FFFFFF' },
  tileText: { fontSize: 12.5, lineHeight: 17, color: COLORS.muted },
  tileTextDark: { fontSize: 12.5, lineHeight: 17, color: '#D9D6CF' },
  tileButton: { marginTop: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 },
  gridItem: { width: '50%' },
  gridLabel: { fontSize: 12, fontWeight: '600', color: COLORS.muted },
  gridValue: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.ink,
    marginTop: 2,
  },
  gridHint: { fontSize: 11.5, color: COLORS.muted, marginTop: 1 },
  skeletonTiles: { height: 130, borderRadius: 20 },
  skeletonCard: { height: 150, borderRadius: 20 },
});

export default WalletScreen;
