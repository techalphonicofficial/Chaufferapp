import React, { useEffect, useState } from 'react';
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
import {
  Job,
  JobTab,
  TeamMember,
  TeamMemberDetail,
  useAppConfigStore,
  useTeamStore,
} from '../store';
import JobCard from './JobCard';
import { Segmented, SoftHeader } from './motion';
import { ChevronRight, initialsOf, PlusIcon } from './parts';
import MemberForm from './team/MemberForm';
import TeamSchedule from './team/TeamSchedule';
import {
  DeleteRequestedBadge,
  MemberStateDetails,
  MemberStatePill,
} from './team/teamParts';
import {
  BottomSheet,
  COLORS,
  EnterView,
  ErrorCard,
  Button,
  PressScale,
  PrimaryButton,
  Skeleton,
  wideColumn,
} from './ui';

export type TeamSection = 'members' | 'jobs' | 'schedule';

const JOBS_EMPTY: Record<JobTab, { title: string; text: string }> = {
  new: {
    title: 'No unanswered jobs',
    text: 'Jobs you gave that the member has not accepted yet show up here.',
  },
  today: {
    title: 'Nothing for today',
    text: 'Team jobs for today show up here.',
  },
  upcoming: {
    title: 'No upcoming team jobs',
    text: 'Team jobs for later days show up here.',
  },
  past: {
    title: 'No past team jobs',
    text: 'Finished and cancelled team jobs show up here.',
  },
};

const MemberCard = ({
  member,
  index,
  onPress,
}: {
  member: TeamMember;
  index: number;
  onPress: () => void;
}) => (
  <EnterView fromY={22} delay={Math.min(index, 5) * 60}>
    <PressScale
      style={styles.card}
      onPress={onPress}
      accessibilityLabel={`${member.name}, open`}
    >
      <View style={styles.cardTop}>
        <View
          style={[
            styles.avatar,
            member.state === 'approved' && styles.avatarReady,
          ]}
        >
          <Text style={styles.avatarText}>{initialsOf(member.name)}</Text>
        </View>
        <View style={styles.flex}>
          <Text style={styles.name} numberOfLines={1}>
            {member.name}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {member.phone ?? 'No phone'}
          </Text>
        </View>
        <ChevronRight />
      </View>
      <View style={styles.pills}>
        <MemberStatePill member={member} />
        {member.deleteRequest ? <DeleteRequestedBadge /> : null}
      </View>
      <Text style={styles.car} numberOfLines={1}>
        {member.car ? `Car: ${member.car.label}` : 'No car given yet'}
      </Text>
      <MemberStateDetails member={member} />
    </PressScale>
  </EnterView>
);

/** Lead Chauffeur: the team members and the jobs given to them. */
const TeamScreen = ({
  section,
  onSectionChange,
  onOpenMember,
  onOpenTeamJob,
  onOpenJob,
}: {
  section: TeamSection;
  onSectionChange: (section: TeamSection) => void;
  onOpenMember: (id: string) => void;
  onOpenTeamJob: (id: string) => void;
  /** Schedule: a job the Lead drives (the normal job screen). */
  onOpenJob: (id: string) => void;
}) => {
  const insets = useSafeAreaInsets();
  const businessName = useAppConfigStore(state => state.config.businessName);
  const members = useTeamStore(state => state.members);
  const membersLoaded = useTeamStore(state => state.membersLoaded);
  const isLoadingMembers = useTeamStore(state => state.isLoadingMembers);
  const membersError = useTeamStore(state => state.membersError);
  const fetchMembers = useTeamStore(state => state.fetchMembers);
  const addMember = useTeamStore(state => state.addMember);
  const jobLists = useTeamStore(state => state.jobLists);
  const jobCounts = useTeamStore(state => state.jobCounts);
  const fetchTeamJobs = useTeamStore(state => state.fetchTeamJobs);

  const [tab, setTab] = useState<JobTab>('today');
  const [addOpen, setAddOpen] = useState(false);
  const [added, setAdded] = useState<TeamMemberDetail | null>(null);
  const list = jobLists[tab];

  useEffect(() => {
    fetchMembers();
  }, [fetchMembers]);

  useEffect(() => {
    if (section === 'jobs') {
      fetchTeamJobs(tab);
    }
  }, [fetchTeamJobs, section, tab]);

  const badge = (count: number) =>
    count > 0 ? ` ${count > 99 ? '99+' : count}` : '';
  const jobTabs: { key: JobTab; label: string }[] = [
    { key: 'new', label: `New${badge(jobCounts.new)}` },
    { key: 'today', label: `Today${badge(jobCounts.today)}` },
    { key: 'upcoming', label: 'Later' },
    { key: 'past', label: 'Past' },
  ];
  const listPadding = {
    paddingBottom: Math.max(insets.bottom, 20) + 112,
  };

  const closeAdd = () => {
    setAddOpen(false);
    setAdded(null);
  };

  const renderMembers = () => (
    <FlatList
      key="members"
      data={members}
      keyExtractor={item => item.id}
      renderItem={({ item, index }) => (
        <MemberCard
          member={item}
          index={index}
          onPress={() => onOpenMember(item.id)}
        />
      )}
      contentContainerStyle={[styles.list, listPadding]}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={isLoadingMembers && membersLoaded}
          onRefresh={fetchMembers}
          tintColor={COLORS.brandDark}
          colors={[COLORS.brandDark]}
        />
      }
      ListHeaderComponent={
        <View style={styles.headerItems}>
          {membersError ? (
            <ErrorCard message={membersError} onAction={fetchMembers} />
          ) : null}
          <Button
            variant="secondary"
            fullWidth
            style={styles.add}
            icon={<PlusIcon color={COLORS.brandDark} />}
            label="Add chauffeur"
            onPress={() => setAddOpen(true)}
          />
        </View>
      }
      ListEmptyComponent={
        !membersLoaded ? (
          <View style={styles.skeletons}>
            <Skeleton style={styles.skeleton} />
            <Skeleton style={styles.skeleton} />
          </View>
        ) : membersError ? undefined : (
          <EnterView fromY={16} style={styles.empty}>
            <View style={styles.emptyIcon}>
              <Text style={styles.emptyIconText}>+</Text>
            </View>
            <Text style={styles.emptyTitle}>No team members yet</Text>
            <Text style={styles.emptyText}>
              Add your chauffeurs. Upload their documents, give them a car, and
              they sign in with their own phone.
            </Text>
          </EnterView>
        )
      }
    />
  );

  const renderJobs = () => (
    <FlatList
      key={`jobs-${tab}`}
      data={list.items}
      keyExtractor={item => item.id}
      renderItem={({ item, index }: { item: Job; index: number }) => (
        <JobCard
          job={item}
          index={index}
          showDriver
          onPress={() => onOpenTeamJob(item.id)}
        />
      )}
      contentContainerStyle={[styles.list, listPadding]}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={list.isLoading && list.isLoaded}
          onRefresh={() => fetchTeamJobs(tab)}
          tintColor={COLORS.brandDark}
          colors={[COLORS.brandDark]}
        />
      }
      onEndReached={() => fetchTeamJobs(tab, true)}
      onEndReachedThreshold={0.4}
      ListHeaderComponent={
        <View style={styles.headerItems}>
          <Segmented items={jobTabs} value={tab} onChange={setTab} />
          {list.error ? (
            <ErrorCard
              message={list.error}
              onAction={() => fetchTeamJobs(tab)}
            />
          ) : null}
        </View>
      }
      ListEmptyComponent={
        !list.isLoaded ? (
          <View style={styles.skeletons}>
            <Skeleton style={styles.skeletonJob} />
            <Skeleton style={styles.skeletonJob} />
          </View>
        ) : list.error ? undefined : (
          <EnterView fromY={16} style={styles.empty}>
            <Text style={styles.emptyTitle}>{JOBS_EMPTY[tab].title}</Text>
            <Text style={styles.emptyText}>{JOBS_EMPTY[tab].text}</Text>
          </EnterView>
        )
      }
      ListFooterComponent={
        list.isLoading && list.nextCursor ? (
          <ActivityIndicator color={COLORS.brandDark} />
        ) : undefined
      }
    />
  );

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <SoftHeader>
        <Text style={styles.eyebrow}>{businessName.toUpperCase()}</Text>
        <View style={styles.titleRow}>
          <Text style={styles.pageTitle}>My team</Text>
          {membersLoaded && members.length ? (
            <Text style={styles.count}>
              {members.length} member{members.length === 1 ? '' : 's'}
            </Text>
          ) : null}
        </View>
        <Segmented
          onBrand
          items={[
            { key: 'members', label: 'Members' },
            { key: 'jobs', label: `Jobs${badge(jobCounts.new)}` },
            { key: 'schedule', label: 'Schedule' },
          ]}
          value={section}
          onChange={onSectionChange}
        />
      </SoftHeader>

      {section === 'members' ? (
        renderMembers()
      ) : section === 'jobs' ? (
        renderJobs()
      ) : (
        <TeamSchedule
          contentStyle={[styles.list, listPadding]}
          onOpenJob={onOpenJob}
          onOpenTeamJob={onOpenTeamJob}
        />
      )}

      <BottomSheet visible={addOpen} onBack={closeAdd} scroll>
        {added ? (
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>{added.name} is added</Text>
            <Text style={styles.sheetText}>Next steps:</Text>
            {[
              'Upload their documents.',
              'Give them one of your cars.',
              `Ask them to install the app and sign in with ${
                added.phone ?? 'their phone'
              }. They sign the agreement on their own phone.`,
            ].map((line, index) => (
              <View key={line} style={styles.step}>
                <View style={styles.stepNumber}>
                  <Text style={styles.stepNumberText}>{index + 1}</Text>
                </View>
                <Text style={styles.stepText}>{line}</Text>
              </View>
            ))}
            <PrimaryButton
              tone="gold"
              label={`Open ${added.name}`}
              onPress={() => {
                const id = added.id;
                closeAdd();
                onOpenMember(id);
              }}
            />
            <Button variant="text" size="sm" label="Later" onPress={closeAdd} />
          </View>
        ) : addOpen ? (
          <MemberForm
            title="Add chauffeur"
            text="Their account is made now. The office checks it before they can get jobs."
            submitLabel="Add to my team"
            onCancel={closeAdd}
            onSubmit={async input => {
              const result = await addMember(input);
              if (result.ok) {
                setAdded(result.member);
                return null;
              }
              return result.message;
            }}
          />
        ) : null}
      </BottomSheet>
    </View>
  );
};

const styles = StyleSheet.create({
  // The white, dashed "add" button it always was.
  add: { backgroundColor: COLORS.card, borderStyle: 'dashed' },
  root: { flex: 1, backgroundColor: COLORS.page },
  flex: { flex: 1 },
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
  count: { fontSize: 13, fontWeight: '600', color: '#D9D6CF' },
  list: { paddingHorizontal: 18, paddingTop: 16, gap: 14, ...wideColumn(18) },
  headerItems: { gap: 14 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.line,
    gap: 10,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: COLORS.muted,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarReady: { backgroundColor: COLORS.brand },
  avatarText: { fontSize: 15, fontWeight: '800', color: COLORS.goldLight },
  name: { fontSize: 16.5, fontWeight: '700', color: COLORS.ink },
  meta: { fontSize: 13, color: COLORS.muted, marginTop: 2 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  car: { fontSize: 13, fontWeight: '600', color: COLORS.text },
  skeletons: { gap: 14 },
  skeleton: { height: 150, borderRadius: 20 },
  skeletonJob: { height: 200, borderRadius: 20 },
  empty: {
    alignItems: 'center',
    paddingTop: 40,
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
  emptyIconText: { fontSize: 30, fontWeight: '300', color: COLORS.brandDark },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: COLORS.ink },
  emptyText: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.muted,
    textAlign: 'center',
  },
  sheet: { gap: 14 },
  sheetTitle: { fontSize: 21, fontWeight: '700', color: COLORS.ink },
  sheetText: { fontSize: 14.5, lineHeight: 21, color: COLORS.muted },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  stepNumber: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: COLORS.brandTint,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepNumberText: { fontSize: 13, fontWeight: '800', color: COLORS.brandDark },
  stepText: { flex: 1, fontSize: 14.5, lineHeight: 21, color: COLORS.text },
});

export default TeamScreen;
