/**
 * Valiant Limo — Chauffeur app.
 * @format
 */

import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AccountSetupScreen from './src/screen/AccountSetupScreen';
import AgreementScreen from './src/screen/AgreementScreen';
import ApprovalScreen from './src/screen/ApprovalScreen';
import BottomTabScreen from './src/screen/BottomTabScreen';
import LoginScreen from './src/screen/LoginScreen';
import SplashScreen from './src/screen/SplashScreen';
import TeamPausedScreen from './src/screen/TeamPausedScreen';
import { startPush } from './src/notifications/push';
import {
  resumeLiveTracking,
  startLiveTracking,
  stopSharing,
} from './src/location/liveTracking';
import PushBanner from './src/screen/PushBanner';
import { EnterView, NavigationBarCover } from './src/screen/ui';
import {
  NextStep,
  useAppConfigStore,
  useAuthStore,
  useChatStore,
  useDocumentsStore,
  useHistoryStore,
  useJobsStore,
  useNotificationsStore,
  usePushBannerStore,
  useTeamStore,
} from './src/store';

type Screen =
  | 'splash'
  | 'login'
  | 'setup'
  | 'paused'
  | 'agreement'
  | 'approval'
  | 'home';

/** The API decides which screen comes next; the app only follows. */
const screenFor = (
  isAuthenticated: boolean,
  nextStep: NextStep | null,
): Screen => {
  if (!isAuthenticated) {
    return 'login';
  }
  switch (nextStep) {
    case 'verify_phone':
    case 'complete_profile':
      return 'setup';
    case 'team_paused':
      return 'paused';
    // Also later, for an approved chauffeur, when a new version must be signed.
    case 'sign_agreement':
      return 'agreement';
    case 'awaiting_approval':
    case 'rejected':
    case 'deactivated':
      return 'approval';
    default:
      return 'home';
  }
};

function App() {
  const [splashDone, setSplashDone] = useState(false);
  const [sessionChecked, setSessionChecked] = useState(false);
  const fetchAppConfig = useAppConfigStore(state => state.fetchAppConfig);
  const isAuthenticated = useAuthStore(state => state.isAuthenticated);
  const nextStep = useAuthStore(state => state.nextStep);

  useEffect(() => {
    fetchAppConfig();
    // A saved session is renewed while the splash is showing.
    const auth = useAuthStore.getState();
    if (auth.refreshToken) {
      auth
        .refreshSession()
        .then(() => useAuthStore.getState().loadAccount())
        .finally(() => setSessionChecked(true));
    } else {
      setSessionChecked(true);
    }
  }, [fetchAppConfig]);

  // Position sharing follows the jobs store from now on.
  useEffect(() => {
    startLiveTracking();
  }, []);

  // Signed in: a job that is still live after a restart shares again.
  // Signed out: never share.
  useEffect(() => {
    if (isAuthenticated) {
      resumeLiveTracking();
    } else {
      stopSharing();
    }
  }, [isAuthenticated]);

  // Signing out forgets the jobs and papers of the last chauffeur.
  useEffect(() => {
    if (!isAuthenticated) {
      useJobsStore.getState().reset();
      useDocumentsStore.getState().reset();
      useNotificationsStore.getState().reset();
      useChatStore.getState().reset();
      useHistoryStore.getState().reset();
      useTeamStore.getState().reset();
    }
  }, [isAuthenticated]);

  // Push token is saved on the API, so only while signed in.
  useEffect(() => {
    if (isAuthenticated) {
      return startPush();
    }
  }, [isAuthenticated]);

  const handleSplashFinish = useCallback(() => setSplashDone(true), []);

  const screen: Screen =
    splashDone && sessionChecked
      ? screenFor(isAuthenticated, nextStep)
      : 'splash';

  // A tapped popup outside the home screens (setup, approval): the account
  // may have changed, so reload it. On home, BottomTabScreen opens it.
  const pushToOpen = usePushBannerStore(state => state.toOpen);
  useEffect(() => {
    // Not while the splash shows: home opens it once it is there.
    if (pushToOpen && screen !== 'home' && screen !== 'splash') {
      usePushBannerStore.getState().clearOpen();
      if (isAuthenticated) {
        useAuthStore.getState().loadAccount();
      }
    }
  }, [pushToOpen, screen, isAuthenticated]);

  return (
    <SafeAreaProvider>
      <View style={styles.root}>
        <EnterView key={screen} style={styles.root}>
          {screen === 'splash' ? (
            <SplashScreen onFinish={handleSplashFinish} />
          ) : screen === 'login' ? (
            <LoginScreen />
          ) : screen === 'setup' ? (
            <AccountSetupScreen />
          ) : screen === 'paused' ? (
            <TeamPausedScreen />
          ) : screen === 'agreement' ? (
            <AgreementScreen />
          ) : screen === 'approval' ? (
            <ApprovalScreen />
          ) : (
            <BottomTabScreen />
          )}
        </EnterView>
        {screen !== 'splash' ? <PushBanner /> : null}
        <NavigationBarCover />
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
});

export default App;
