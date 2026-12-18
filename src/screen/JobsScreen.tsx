import React, { useEffect } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Job, JobTab, useAppConfigStore, useJobsStore } from '../store';
import JobCard from './JobCard';
import { Segmented, SoftHeader } from './motion';
import { COLORS, EnterView, ErrorCard, Skeleton, wideColumn } from './ui';

const EMPTY: Record<JobTab, { title: string; text: string }> = {
  new: {
    title: 'No new jobs',
    text: 'New jobs from the office show up here. Stay on duty to get more.',
  },
  today: {
    title: 'Nothing for today',
    text: 'Accepted jobs for today show up here.',
  },
  upcoming: {
    title: 'No upcoming jobs',
    text: 'Accepted jobs for later days show up here.',
  },
  past: {
    title: 'No past jobs',
    text: 'Finished and cancelled jobs show up here.',
  },
};

const JobsScreen = ({
  tab,
  onTabChange,
  onOpenJob,
}: {
  tab: JobTab;
  onTabChange: (tab: JobTab) => void;
  onOpenJob: (id: string) => void;
}) => {
  const insets = useSafeAreaInsets();
  const businessName = useAppConfigStore(state => state.config.businessName);
  const list = useJobsStore(state => state.lists[tab]);
  const counts = useJobsStore(state => state.counts);
  const fetchJobs = useJobsStore(state => state.fetchJobs);

  useEffect(() => {
    fetchJobs(tab);
  }, [fetchJobs, tab]);

  const badge = (count: number) =>
    count > 0 ? ` ${count > 99 ? '99+' : count}` : '';
  const tabs: { key: JobTab; label: string }[] = [
    { key: 'new', label: `New${badge(counts.new)}` },
    { key: 'today', label: `Today${badge(counts.today)}` },
    { key: 'upcoming', label: 'Later' },
    { key: 'past', label: 'Past' },
  ];

  const renderJob = ({ item, index }: { item: Job; index: number }) => (
    <JobCard job={item} index={index} onPress={() => onOpenJob(item.id)} />
  );

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <SoftHeader>
        <Text style={styles.eyebrow}>{businessName.toUpperCase()}</Text>
        <View style={styles.titleRow}>
          <Text style={styles.pageTitle}>My jobs</Text>
          {counts.upcoming > 0 ? (
            <Text style={styles.later}>{counts.upcoming} later</Text>
          ) : null}
        </View>
        <Segmented onBrand items={tabs} value={tab} onChange={onTabChange} />
      </SoftHeader>

      <FlatList
        key={tab}
        data={list.items}
        keyExtractor={item => item.id}
        renderItem={renderJob}
        contentContainerStyle={[
          styles.list,
          { paddingBottom: Math.max(insets.bottom, 20) + 112 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={list.isLoading && list.isLoaded}
            onRefresh={() => fetchJobs(tab)}
            tintColor={COLORS.brandDark}
            colors={[COLORS.brandDark]}
          />
        }
        onEndReached={() => fetchJobs(tab, true)}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={
          list.error ? (
            <ErrorCard message={list.error} onAction={() => fetchJobs(tab)} />
          ) : undefined
        }
        ListEmptyComponent={
          !list.isLoaded ? (
            <View style={styles.skeletons}>
              <Skeleton style={styles.skeleton} />
              <Skeleton style={styles.skeleton} />
            </View>
          ) : list.error ? undefined : (
            <EnterView fromY={16} style={styles.empty}>
              <View style={styles.emptyIcon}>
                <View style={styles.emptyRoad} />
              </View>
              <Text style={styles.emptyTitle}>{EMPTY[tab].title}</Text>
              <Text style={styles.emptyText}>{EMPTY[tab].text}</Text>
            </EnterView>
          )
        }
        ListFooterComponent={
          list.isLoading && list.nextCursor ? (
            <ActivityIndicator color={COLORS.brandDark} />
          ) : undefined
        }
      />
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
  titleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  pageTitle: { fontSize: 30, fontWeight: '800', color: '#FFFFFF' },
  later: { fontSize: 13, fontWeight: '600', color: '#D9D6CF' },
  list: { paddingHorizontal: 18, paddingTop: 16, gap: 14, ...wideColumn(18) },
  skeletons: { gap: 14 },
  skeleton: { height: 200, borderRadius: 20 },
  empty: {
    alignItems: 'center',
    paddingTop: 52,
    gap: 8,
    paddingHorizontal: 24,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: COLORS.brandTint,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  emptyRoad: {
    width: 6,
    height: 30,
    borderRadius: 3,
    borderLeftWidth: 2,
    borderRightWidth: 2,
    borderStyle: 'dashed',
    borderColor: COLORS.brandDark,
  },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: COLORS.ink },
  emptyText: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.muted,
    textAlign: 'center',
  },
});

export default JobsScreen;
