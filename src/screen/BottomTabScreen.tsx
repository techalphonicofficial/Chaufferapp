import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  AppState,
  Keyboard,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AppNotification,
  JobTab,
  notificationTarget,
  useAppConfigStore,
  useAuthStore,
  useJobsStore,
  useNotificationsStore,
  usePushBannerStore,
  useTeamStore,
  useWalletStore,
} from '../store';
import AccountScreen, { AccountPage } from './AccountScreen';
import AgreementPage from './AgreementPage';
import CarsScreen from './CarsScreen';
import ChatScreen from './ChatScreen';
import DocumentsScreen from './DocumentsScreen';
import EditProfileScreen from './EditProfileScreen';
import HistoryScreen from './HistoryScreen';
import HomeScreen from './HomeScreen';
import JobDetailScreen from './JobDetailScreen';
import JobsScreen from './JobsScreen';
import NotificationsScreen from './NotificationsScreen';
import TeamJobScreen from './TeamJobScreen';
import TeamMemberScreen from './TeamMemberScreen';
import TeamScreen, { TeamSection } from './TeamScreen';
import { Pop, Recede } from './motion';
import ProfilePhotoScreen from './ProfilePhotoScreen';
import { EnterView, PageTransition, useBackHandler } from './ui';
import WalletScreen from './wallet/WalletScreen';
import { WalletIcon } from './wallet/walletParts';

type TabKey = 'Home' | 'Jobs' | 'Team' | 'Wallet' | 'Account';

const ACTIVE_COLOR = '#87632C';
const INACTIVE_COLOR = '#8E95A2';
/** Without push notifications yet, new jobs are looked for this often. */
const NEW_JOBS_POLL_MS = 45000;
/** The bell count is looked at this often (push only says it changed). */
const UNREAD_POLL_MS = 60000;

const HomeTabIcon = ({ color }: { color: string }) => (
  <View style={styles.iconBox}>
    <View
      style={[
        styles.homeRoof,
        { borderTopColor: color, borderLeftColor: color },
      ]}
    />
    <View style={[styles.homeBase, { borderColor: color }]}>
      <View style={[styles.homeDoor, { backgroundColor: color }]} />
    </View>
  </View>
);

const JobsTabIcon = ({ color }: { color: string }) => (
  <View style={styles.iconBox}>
    {[styles.journeyLine, styles.journeyLineShort, styles.journeyLine].map(
      (lineStyle, index) => (
        <View key={index} style={styles.journeyRow}>
          <View style={[styles.journeyDot, { backgroundColor: color }]} />
          <View style={[lineStyle, { backgroundColor: color }]} />
        </View>
      ),
    )}
  </View>
);

const AccountTabIcon = ({ color }: { color: string }) => (
  <View style={styles.iconBox}>
    <View style={[styles.personHead, { borderColor: color }]} />
    <View style={[styles.personBody, { borderColor: color }]} />
  </View>
);

/** Two people: the Team tab of a Lead Chauffeur. */
const TeamTabIcon = ({ color }: { color: string }) => (
  <View style={[styles.iconBox, styles.teamIcon]}>
    {[0, 1].map(index => (
      <View key={index} style={styles.teamPerson}>
        <View style={[styles.teamHead, { borderColor: color }]} />
        <View style={[styles.teamBody, { borderColor: color }]} />
      </View>
    ))}
  </View>
);

/**
 * Only a Lead Chauffeur has a team. The wallet is for a Lead or a chauffeur
 * without a Lead (not a team member), while app-config payout.enabled is on.
 */
const tabsFor = (isLead: boolean, hasWallet: boolean): TabKey[] => [
  'Home',
  'Jobs',
  ...(isLead ? (['Team'] as TabKey[]) : []),
  ...(hasWallet ? (['Wallet'] as TabKey[]) : []),
  'Account',
];

const BottomTabScreen = () => {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const [activeTab, setActiveTab] = useState<TabKey>('Home');
  const [slideFrom, setSlideFrom] = useState(0);
  const tabAnim = useRef(new Animated.Value(0)).current;
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [jobsTab, setJobsTab] = useState<JobTab>('new');
  const [jobId, setJobId] = useState<string | null>(null);
  const [chatJobId, setChatJobId] = useState<string | null>(null);
  const [page, setPage] = useState<AccountPage | null>(null);
  const [carId, setCarId] = useState<string | null>(null);
  const [showNotifications, setShowNotifications] = useState(false);
  const [teamSection, setTeamSection] = useState<TeamSection>('members');
  const [memberId, setMemberId] = useState<string | null>(null);
  const [teamJobId, setTeamJobId] = useState<string | null>(null);
  const isLead = useAuthStore(
    state => state.account?.chauffeur?.role === 'lead',
  );
  const hasLead = useAuthStore(state => !!state.account?.chauffeur?.lead);
  const payoutEnabled = useAppConfigStore(
    state => state.config.payout?.enabled === true,
  );
  const noWallet = useWalletStore(state => state.noWallet);
  const hasWallet = payoutEnabled && !hasLead && !noWallet;
  const [walletSheetOpen, setWalletSheetOpen] = useState(false);
  const tabOrder = useMemo(
    () => tabsFor(isLead, hasWallet),
    [hasWallet, isLead],
  );
  const tabOrderRef = useRef(tabOrder);
  tabOrderRef.current = tabOrder;

  const newCount = useJobsStore(state => state.counts.new);
  const refreshAll = useJobsStore(state => state.refreshAll);
  const fetchJobs = useJobsStore(state => state.fetchJobs);
  const loadAccount = useAuthStore(state => state.loadAccount);
  const fetchUnread = useNotificationsStore(state => state.fetchUnread);
  const onDuty = useAuthStore(
    state => state.account?.chauffeur?.dutyStatus === 'on',
  );

  useEffect(() => {
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () =>
      setIsKeyboardVisible(true),
    );
    const hideSub = Keyboard.addListener(hideEvent, () =>
      setIsKeyboardVisible(false),
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // Back in front: jobs and approval may have changed meanwhile.
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        refreshAll();
        loadAccount();
        fetchUnread();
      }
    });
    return () => sub.remove();
  }, [fetchUnread, loadAccount, refreshAll]);

  useEffect(() => {
    fetchUnread();
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') {
        fetchUnread();
      }
    }, UNREAD_POLL_MS);
    return () => clearInterval(timer);
  }, [fetchUnread]);

  useEffect(() => {
    if (!onDuty) {
      return;
    }
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') {
        fetchJobs('new');
      }
    }, NEW_JOBS_POLL_MS);
    return () => clearInterval(timer);
  }, [fetchJobs, onDuty]);

  const handleTabPress = useCallback(
    (tab: TabKey) => {
      setActiveTab(current => {
        // Screens come in from the side the tab is on.
        const order = tabOrderRef.current;
        setSlideFrom(
          Math.sign(order.indexOf(tab) - order.indexOf(current)) * 56,
        );
        return tab;
      });
      Animated.spring(tabAnim, {
        toValue: Math.max(tabOrderRef.current.indexOf(tab), 0),
        damping: 18,
        stiffness: 220,
        mass: 0.8,
        useNativeDriver: true,
      }).start();
    },
    [tabAnim],
  );

  const openJobs = useCallback(
    (tab: JobTab) => {
      setJobsTab(tab);
      handleTabPress('Jobs');
    },
    [handleTabPress],
  );

  // No longer a Lead (the office changed it): the Team tab goes away.
  useEffect(() => {
    if (!isLead) {
      setMemberId(null);
      setTeamJobId(null);
      if (activeTab === 'Team') {
        handleTabPress('Home');
      }
    }
  }, [activeTab, handleTabPress, isLead]);

  // No wallet any more (payout off, now in a team): the Wallet tab goes away.
  useEffect(() => {
    if (!hasWallet && activeTab === 'Wallet') {
      handleTabPress('Home');
    }
  }, [activeTab, handleTabPress, hasWallet]);

  // The pill keeps its place when the number of tabs changes.
  useEffect(() => {
    tabAnim.setValue(Math.max(tabOrder.indexOf(activeTab), 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabOrder]);

  /** A tapped notification opens what its `data.screen` names. */
  const openNotification = useCallback(
    (item: AppNotification) => {
      const target = notificationTarget(item.data, item.event);
      if (target.accountChanged) {
        loadAccount();
      }
      if (target.jobsChanged) {
        refreshAll();
      }
      if (target.teamChanged && isLead) {
        useTeamStore.getState().refreshTeam();
      }
      if (target.walletChanged && hasWallet) {
        useWalletStore.getState().fetchWallet();
      }
      switch (target.screen) {
        case 'job':
          setJobId(target.jobId ?? null);
          break;
        case 'chat':
          // The chat opens on top of its job, so Back lands on the job.
          setJobId(target.jobId ?? null);
          setChatJobId(target.jobId ?? null);
          break;
        case 'jobs':
          setShowNotifications(false);
          openJobs('new');
          break;
        case 'documents':
          setPage('documents');
          break;
        case 'cars':
          setCarId(target.carId ?? null);
          setPage('cars');
          break;
        case 'agreement':
          // A version that must be signed comes as nextStep (App shows it).
          setPage('agreement');
          break;
        case 'team':
          if (!isLead) {
            setShowNotifications(false);
            handleTabPress('Home');
            break;
          }
          setShowNotifications(false);
          setTeamSection('members');
          handleTabPress('Team');
          setMemberId(target.memberId ?? null);
          break;
        case 'team_job':
          if (isLead && target.teamJobId) {
            setTeamJobId(target.teamJobId);
          } else if (isLead) {
            setShowNotifications(false);
            setTeamSection('jobs');
            handleTabPress('Team');
          }
          break;
        case 'wallet':
          setShowNotifications(false);
          handleTabPress(hasWallet ? 'Wallet' : 'Home');
          break;
        default:
          setShowNotifications(false);
          handleTabPress('Home');
      }
    },
    [handleTabPress, hasWallet, isLead, loadAccount, openJobs, refreshAll],
  );

  // "View" on the in-app popup opens the same screen as the bell list does.
  const pushToOpen = usePushBannerStore(state => state.toOpen);
  useEffect(() => {
    if (!pushToOpen) {
      return;
    }
    usePushBannerStore.getState().clearOpen();
    openNotification(pushToOpen);
    if (pushToOpen.data.notificationId) {
      useNotificationsStore
        .getState()
        .markRead([pushToOpen.data.notificationId]);
    }
  }, [pushToOpen, openNotification]);

  const closePage = useCallback(() => {
    setPage(null);
    setCarId(null);
  }, []);

  useBackHandler(activeTab !== 'Home', () => handleTabPress('Home'));

  const renderScreen = () => {
    if (activeTab === 'Jobs') {
      return (
        <JobsScreen
          tab={jobsTab}
          onTabChange={setJobsTab}
          onOpenJob={setJobId}
        />
      );
    }
    if (activeTab === 'Team' && isLead) {
      return (
        <TeamScreen
          section={teamSection}
          onSectionChange={setTeamSection}
          onOpenMember={setMemberId}
          onOpenTeamJob={setTeamJobId}
          onOpenJob={setJobId}
        />
      );
    }
    if (activeTab === 'Wallet' && hasWallet) {
      return <WalletScreen onSheetChange={setWalletSheetOpen} />;
    }
    if (activeTab === 'Account') {
      return <AccountScreen onOpenPage={setPage} />;
    }
    return (
      <HomeScreen
        onOpenJob={setJobId}
        onOpenJobs={openJobs}
        onOpenAccount={() => handleTabPress('Account')}
        onOpenDocuments={() => setPage('documents')}
        onOpenNotifications={() => setShowNotifications(true)}
      />
    );
  };

  const pillWidth = Math.min(
    windowWidth - 36,
    tabOrder.length > 4 ? 440 : tabOrder.length > 3 ? 380 : 320,
  );
  const indicatorWidth = (pillWidth - 22) / tabOrder.length;
  const tabs: { key: TabKey; label: string }[] = tabOrder.map(key => ({
    key,
    label: key,
  }));

  return (
    <View style={styles.container}>
      <Recede
        active={
          jobId !== null ||
          page !== null ||
          showNotifications ||
          memberId !== null ||
          teamJobId !== null
        }
        style={styles.base}
      >
        <EnterView
          key={activeTab}
          style={styles.screenContainer}
          fromX={slideFrom}
        >
          {renderScreen()}
        </EnterView>

        {!isKeyboardVisible && !(walletSheetOpen && activeTab === 'Wallet') ? (
          <View
            style={[
              styles.tabBarWrapper,
              { bottom: Math.max(insets.bottom, 12) + 8 },
            ]}
            pointerEvents="box-none"
          >
            <View style={[styles.tabBarPill, { width: pillWidth }]}>
              <Animated.View
                style={[
                  styles.tabIndicator,
                  {
                    width: indicatorWidth,
                    transform: [
                      {
                        translateX: Animated.multiply(tabAnim, indicatorWidth),
                      },
                    ],
                  },
                ]}
              />
              {tabs.map(tab => {
                const isActive = activeTab === tab.key;
                const color = isActive ? ACTIVE_COLOR : INACTIVE_COLOR;
                return (
                  <TouchableOpacity
                    key={tab.key}
                    style={styles.tabItem}
                    onPress={() => handleTabPress(tab.key)}
                    activeOpacity={0.75}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: isActive }}
                    accessibilityLabel={
                      tab.key === 'Jobs' && newCount
                        ? `Jobs, ${newCount} new`
                        : tab.label
                    }
                  >
                    <Pop active={isActive}>
                      {tab.key === 'Home' ? (
                        <HomeTabIcon color={color} />
                      ) : null}
                      {tab.key === 'Jobs' ? (
                        <JobsTabIcon color={color} />
                      ) : null}
                      {tab.key === 'Team' ? (
                        <TeamTabIcon color={color} />
                      ) : null}
                      {tab.key === 'Wallet' ? (
                        <WalletIcon color={color} />
                      ) : null}
                      {tab.key === 'Account' ? (
                        <AccountTabIcon color={color} />
                      ) : null}
                    </Pop>
                    {tab.key === 'Jobs' && newCount > 0 ? (
                      <Pop active={newCount > 0} style={styles.tabBadge}>
                        <Text style={styles.tabBadgeText}>
                          {newCount > 9 ? '9+' : newCount}
                        </Text>
                      </Pop>
                    ) : null}
                    <Text
                      style={[
                        styles.tabLabel,
                        { color },
                        isActive && styles.tabLabelActive,
                      ]}
                    >
                      {tab.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ) : null}
      </Recede>

      <PageTransition
        visible={showNotifications}
        onBack={() => setShowNotifications(false)}
      >
        <NotificationsScreen
          visible={showNotifications}
          onBack={() => setShowNotifications(false)}
          onOpen={openNotification}
        />
      </PageTransition>

      <PageTransition
        visible={memberId !== null}
        onBack={() => setMemberId(null)}
      >
        {memberId ? (
          <TeamMemberScreen
            memberId={memberId}
            onBack={() => setMemberId(null)}
          />
        ) : null}
      </PageTransition>

      <PageTransition
        visible={teamJobId !== null}
        onBack={() => setTeamJobId(null)}
        covered={jobId !== null}
      >
        {teamJobId ? (
          <TeamJobScreen
            jobId={teamJobId}
            onBack={() => setTeamJobId(null)}
            onOpenJob={id => {
              // Taken back: it is the Lead's own job again.
              setTeamJobId(null);
              setJobId(id);
            }}
          />
        ) : null}
      </PageTransition>

      <PageTransition visible={page === 'agreement'} onBack={closePage}>
        {page === 'agreement' ? <AgreementPage onBack={closePage} /> : null}
      </PageTransition>

      <PageTransition
        visible={page === 'history'}
        onBack={closePage}
        covered={jobId !== null}
      >
        {page === 'history' ? (
          <HistoryScreen onBack={closePage} onOpenJob={setJobId} />
        ) : null}
      </PageTransition>

      <PageTransition
        visible={jobId !== null}
        onBack={() => setJobId(null)}
        covered={chatJobId !== null}
      >
        {jobId ? (
          <JobDetailScreen
            jobId={jobId}
            onBack={() => setJobId(null)}
            onOpenChat={() => setChatJobId(jobId)}
            onOpenJobs={() => {
              setJobId(null);
              handleTabPress('Jobs');
            }}
          />
        ) : null}
      </PageTransition>

      <PageTransition
        visible={chatJobId !== null}
        onBack={() => setChatJobId(null)}
      >
        {chatJobId ? (
          <ChatScreen jobId={chatJobId} onBack={() => setChatJobId(null)} />
        ) : null}
      </PageTransition>

      <PageTransition visible={page === 'photo'} onBack={closePage}>
        {page === 'photo' ? <ProfilePhotoScreen onBack={closePage} /> : null}
      </PageTransition>
      <PageTransition visible={page === 'documents'} onBack={closePage}>
        <DocumentsScreen onBack={closePage} />
      </PageTransition>
      <PageTransition visible={page === 'cars'} onBack={closePage}>
        <CarsScreen onBack={closePage} openCarId={carId} />
      </PageTransition>
      <PageTransition
        visible={page === 'profile' || page === 'phone'}
        onBack={() => setPage(null)}
      >
        {page === 'profile' || page === 'phone' ? (
          <EditProfileScreen
            key={page}
            mode={page}
            onClose={() => setPage(null)}
          />
        ) : null}
      </PageTransition>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ECE7DD' },
  base: { backgroundColor: '#FBFAF7', overflow: 'hidden' },
  screenContainer: { flex: 1 },
  tabIndicator: {
    position: 'absolute',
    left: 10,
    top: 6,
    bottom: 6,
    borderRadius: 25,
    backgroundColor: '#F3E9D3',
  },
  tabBarWrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBarPill: {
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(201, 164, 106, 0.14)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 10,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 10,
  },
  tabItem: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBox: {
    width: 24,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 3,
  },
  homeRoof: {
    width: 11,
    height: 11,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    transform: [{ rotate: '45deg' }],
    marginBottom: -5,
  },
  homeBase: {
    width: 14,
    height: 10,
    borderWidth: 1.8,
    borderTopWidth: 0,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  homeDoor: {
    width: 4,
    height: 5,
    borderTopLeftRadius: 1,
    borderTopRightRadius: 1,
  },
  journeyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: 18,
    marginVertical: 1.5,
  },
  journeyDot: { width: 3.5, height: 3.5, borderRadius: 2, marginRight: 4 },
  journeyLine: { flex: 1, height: 2, borderRadius: 1 },
  journeyLineShort: { width: 8, height: 2, borderRadius: 1 },
  personHead: {
    width: 9,
    height: 9,
    borderRadius: 5,
    borderWidth: 1.8,
    marginBottom: 1.5,
  },
  teamIcon: { flexDirection: 'row', gap: 1 },
  teamPerson: { alignItems: 'center' },
  teamHead: {
    width: 7,
    height: 7,
    borderRadius: 4,
    borderWidth: 1.6,
    marginBottom: 1,
  },
  teamBody: {
    width: 11,
    height: 7,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    borderWidth: 1.6,
    borderBottomWidth: 0,
  },
  personBody: {
    width: 16,
    height: 8,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    borderWidth: 1.8,
    borderBottomWidth: 0,
  },
  tabBadge: {
    position: 'absolute',
    top: 8,
    right: '26%',
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: '#B71C1C',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  tabBadgeText: { fontSize: 10, fontWeight: '800', color: '#FFFFFF' },
  tabLabel: { fontSize: 11, fontWeight: '500' },
  tabLabelActive: { fontWeight: '700' },
});

export default BottomTabScreen;
