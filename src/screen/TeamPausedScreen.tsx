import React, { useEffect } from 'react';
import {
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthStore } from '../store';
import { SoftHeader } from './motion';
import { callNumber, Card, initialsOf, SectionTitle } from './parts';
import {
  Button,
  COLORS,
  EnterView,
  PrimaryButton,
  StatusBarCover,
  wideColumn,
} from './ui';

/** Two bars in a round badge: "switched off". */
const PauseBadge = () => (
  <View style={styles.badge}>
    <View style={styles.bar} />
    <View style={styles.bar} />
  </View>
);

/** Shown when the Lead switched this team member off (nextStep team_paused). */
const TeamPausedScreen = () => {
  const insets = useSafeAreaInsets();
  const account = useAuthStore(state => state.account);
  const isLoadingAccount = useAuthStore(state => state.isLoadingAccount);
  const logout = useAuthStore(state => state.logout);
  const isLoggingOut = useAuthStore(state => state.isLoggingOut);

  const refresh = () => {
    useAuthStore.getState().loadAccount();
  };

  useEffect(() => {
    // The Lead may switch the account on at any moment: look again now and then.
    const timer = setInterval(() => {
      useAuthStore.getState().loadAccount();
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  const lead = account?.chauffeur?.lead ?? null;
  const firstName = account?.name?.trim().split(/\s+/)[0];

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 24) + 24 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isLoadingAccount}
            onRefresh={refresh}
            tintColor={COLORS.goldLight}
            colors={[COLORS.brandDark]}
          />
        }
      >
        <SoftHeader style={styles.hero}>
          <EnterView fromY={-16} style={styles.heroInner}>
            <PauseBadge />
            <Text style={styles.eyebrow}>
              {firstName ? `HI ${firstName.toUpperCase()}` : 'WELCOME'}
            </Text>
            <Text style={styles.title}>Your account is switched off</Text>
            <Text style={styles.text}>
              Your Lead switched your account off. Please talk to them.
            </Text>
            <Text style={styles.hint}>Pull down to check again</Text>
          </EnterView>
        </SoftHeader>

        {lead ? (
          <EnterView
            fromY={30}
            delay={140}
            style={[styles.section, wideColumn()]}
          >
            <SectionTitle>YOUR LEAD</SectionTitle>
            <Card style={styles.leadCard}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{initialsOf(lead.name)}</Text>
              </View>
              <View style={styles.flex}>
                <Text style={styles.leadName}>{lead.name}</Text>
                {lead.phone ? (
                  <Text style={styles.leadPhone}>{lead.phone}</Text>
                ) : null}
              </View>
            </Card>
          </EnterView>
        ) : null}

        <EnterView
          fromY={30}
          delay={220}
          style={[styles.section, wideColumn()]}
        >
          {lead?.phone ? (
            <PrimaryButton
              tone="gold"
              label={`Call ${lead.name.trim().split(/\s+/)[0] || 'your Lead'}`}
              onPress={() => callNumber(lead.phone)}
            />
          ) : null}
          <Button
            variant="secondary"
            tone="danger"
            labelColor="#B91C1C"
            style={styles.signOut}
            fullWidth
            label="Sign out"
            loading={isLoggingOut}
            onPress={logout}
          />
        </EnterView>
      </ScrollView>
      <StatusBarCover />
    </View>
  );
};

const styles = StyleSheet.create({
  // The light red sign-out button it always was.
  signOut: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  root: { flex: 1, backgroundColor: COLORS.page },
  flex: { flex: 1 },
  content: { paddingHorizontal: 18, gap: 22 },
  hero: { marginHorizontal: -18, paddingBottom: 30 },
  heroInner: { alignItems: 'center', paddingTop: 30 },
  badge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: COLORS.gold,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginBottom: 20,
  },
  bar: { width: 8, height: 26, borderRadius: 3, backgroundColor: '#1B1309' },
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: COLORS.goldLight,
    marginBottom: 6,
  },
  title: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '800',
    color: '#FFFFFF',
    textAlign: 'center',
  },
  text: {
    fontSize: 14.5,
    lineHeight: 21,
    color: '#D9D6CF',
    textAlign: 'center',
    marginTop: 10,
    paddingHorizontal: 8,
  },
  hint: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.55)',
    marginTop: 14,
  },
  section: { gap: 12 },
  leadCard: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: COLORS.brandTint,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: { fontSize: 16, fontWeight: '800', color: COLORS.brandDark },
  leadName: { fontSize: 16, fontWeight: '700', color: COLORS.ink },
  leadPhone: { fontSize: 13, color: COLORS.muted, marginTop: 2 },
});

export default TeamPausedScreen;
