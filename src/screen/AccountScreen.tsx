import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { toLocalTime } from '../api';
import {
  Faq,
  isDeleteBlocked,
  useAgreementStore,
  useAppConfigStore,
  useAuthStore,
  useDocumentsStore,
} from '../store';
import { SoftHeader } from './motion';
import { callNumber, ChevronRight, SectionTitle } from './parts';
import {
  CameraIcon,
  ProfileAvatar,
  profilePhotoState,
} from './ProfilePhotoScreen';
import {
  BottomSheet,
  Button,
  COLORS,
  EnterView,
  ErrorCard,
  PrimaryButton,
  wideColumn,
} from './ui';

export type AccountPage =
  | 'photo'
  | 'profile'
  | 'phone'
  | 'documents'
  | 'cars'
  | 'agreement'
  | 'history';

/** "Dec 16, 2026" in the business timezone. */
const shortDate = (iso: string, timeZone: string) => {
  const t = toLocalTime(new Date(iso), timeZone);
  return `${MONTH_NAMES[t.month - 1]} ${t.day}, ${t.year}`;
};
const MONTH_NAMES = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(
  ' ',
);

const Row = ({
  title,
  subtitle,
  onPress,
  badge,
}: {
  title: string;
  subtitle?: string;
  onPress?: () => void;
  badge?: string;
}) => (
  <TouchableOpacity
    style={styles.row}
    onPress={onPress}
    disabled={!onPress}
    activeOpacity={0.75}
  >
    <View style={styles.flex}>
      <Text style={styles.rowTitle}>{title}</Text>
      {subtitle ? <Text style={styles.rowSubtitle}>{subtitle}</Text> : null}
    </View>
    {badge ? (
      <View style={styles.badge}>
        <Text style={styles.badgeText}>{badge}</Text>
      </View>
    ) : null}
    {onPress ? <ChevronRight /> : null}
  </TouchableOpacity>
);

/** One question of Help & support: tap to show the answer. */
const FaqRow = ({ faq }: { faq: Faq }) => {
  const [open, setOpen] = useState(false);
  return (
    <TouchableOpacity
      style={styles.faq}
      onPress={() => setOpen(value => !value)}
      activeOpacity={0.75}
      accessibilityState={{ expanded: open }}
    >
      <View style={styles.faqTop}>
        <Text style={[styles.rowTitle, styles.flex]}>{faq.question}</Text>
        <Text style={styles.faqSign}>{open ? '−' : '+'}</Text>
      </View>
      {open ? <Text style={styles.faqAnswer}>{faq.answer}</Text> : null}
    </TouchableOpacity>
  );
};

const AccountScreen = ({
  onOpenPage,
}: {
  onOpenPage: (page: AccountPage) => void;
}) => {
  const insets = useSafeAreaInsets();
  const config = useAppConfigStore(state => state.config);
  const faqs = useAppConfigStore(state => state.faqs);
  const faqsLoaded = useAppConfigStore(state => state.faqsLoaded);
  const faqsError = useAppConfigStore(state => state.faqsError);
  const fetchFaqs = useAppConfigStore(state => state.fetchFaqs);
  const account = useAuthStore(state => state.account);
  const logout = useAuthStore(state => state.logout);
  const isLoggingOut = useAuthStore(state => state.isLoggingOut);
  const deleteAccount = useAuthStore(state => state.deleteAccount);
  const compliance = useDocumentsStore(state => state.compliance);
  const documents = useDocumentsStore(state => state.documents);
  const cars = useDocumentsStore(state => state.cars);
  const agreement = useAgreementStore(state => state.state);
  const fetchAgreement = useAgreementStore(state => state.fetchAgreement);

  const [isAskingDelete, setIsAskingDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  /** Upcoming jobs or team members: only the office can fix that. */
  const [needsOffice, setNeedsOffice] = useState(false);

  const name = account?.name?.trim() || 'Chauffeur';
  const photo = profilePhotoState(documents, account?.avatarUrl);
  const onDuty = account?.chauffeur?.dutyStatus === 'on';
  const isLead = account?.chauffeur?.role === 'lead';
  const lead = account?.chauffeur?.lead ?? null;
  const optionalNewVersion = !!agreement?.newVersion && !agreement.mustSign;

  useEffect(() => {
    fetchAgreement();
  }, [fetchAgreement]);
  // The office edits the questions: load them each time.
  useEffect(() => {
    fetchFaqs();
  }, [fetchFaqs]);
  const docIssues =
    compliance?.items.filter(
      item => item.state !== 'ok' && item.state !== 'pending',
    ).length ?? 0;

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 20) + 112 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <SoftHeader style={styles.hero}>
          <Text style={styles.eyebrow}>
            {config.businessName.toUpperCase()}
          </Text>
          <Text style={styles.pageTitle}>My account</Text>
          <EnterView fromX={40} delay={140} style={styles.profileRow}>
            <TouchableOpacity
              onPress={() => onOpenPage('photo')}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="My photo"
            >
              <ProfileAvatar
                name={name}
                avatarUrl={account?.avatarUrl}
                size={60}
              />
              <View style={styles.avatarCamera}>
                <CameraIcon />
              </View>
            </TouchableOpacity>
            <View style={styles.flex}>
              <Text style={styles.name}>{name}</Text>
              <Text style={styles.contact}>
                {account?.phone || account?.email || 'No contact details yet'}
              </Text>
              <View style={styles.badges}>
                {account?.chauffeur?.approvalStatus === 'approved' ? (
                  <View style={styles.heroBadge}>
                    <View style={styles.heroDot} />
                    <Text style={styles.heroBadgeText}>Approved chauffeur</Text>
                  </View>
                ) : null}
                {isLead ? (
                  <View style={styles.heroBadge}>
                    <View style={styles.heroDot} />
                    <Text style={styles.heroBadgeText}>Lead Chauffeur</Text>
                  </View>
                ) : null}
                <View style={styles.heroBadge}>
                  <View style={[styles.heroDot, onDuty && styles.heroDotOn]} />
                  <Text style={styles.heroBadgeText}>
                    {onDuty ? 'On duty' : 'Off duty'}
                  </Text>
                </View>
              </View>
            </View>
          </EnterView>
        </SoftHeader>

        <EnterView
          fromY={40}
          delay={200}
          style={[styles.section, wideColumn()]}
        >
          <SectionTitle>PROFILE</SectionTitle>
          <View style={styles.group}>
            <Row
              title="My photo"
              subtitle={photo.text}
              badge={
                photo.state === 'none' || photo.state === 'rejected'
                  ? '1'
                  : undefined
              }
              onPress={() => onOpenPage('photo')}
            />
            <View style={styles.divider} />
            <Row
              title="Name & email"
              subtitle={account?.email || 'Add your email'}
              onPress={() => onOpenPage('profile')}
            />
            <View style={styles.divider} />
            <Row
              title="Mobile number"
              subtitle={account?.phone ?? 'Not added'}
              onPress={() => onOpenPage('phone')}
            />
            <View style={styles.divider} />
            <Row
              title="Agreement"
              subtitle={
                optionalNewVersion
                  ? 'New version — read and sign'
                  : agreement?.lastSigned
                  ? `Signed ${shortDate(
                      agreement.lastSigned.signedAt,
                      config.timezone,
                    )}, version ${agreement.lastSigned.agreement.version}`
                  : agreement
                  ? 'Not signed'
                  : 'Your signed agreement'
              }
              badge={optionalNewVersion ? 'New' : undefined}
              onPress={() => onOpenPage('agreement')}
            />
            {lead ? (
              <>
                <View style={styles.divider} />
                <Row
                  title={`Your Lead: ${lead.name}`}
                  subtitle={lead.phone ? `Call ${lead.phone}` : undefined}
                  onPress={
                    lead.phone ? () => callNumber(lead.phone ?? '') : undefined
                  }
                />
              </>
            ) : null}
          </View>
        </EnterView>

        <EnterView
          fromY={40}
          delay={260}
          style={[styles.section, wideColumn()]}
        >
          <SectionTitle>DOCUMENTS & CARS</SectionTitle>
          <View style={styles.group}>
            <Row
              title="My documents"
              subtitle={
                !compliance
                  ? 'Licence, permits and more'
                  : compliance.ok
                  ? 'All required documents approved'
                  : docIssues
                  ? `${docIssues} need your attention`
                  : 'Being checked by the office'
              }
              badge={docIssues ? String(docIssues) : undefined}
              onPress={() => onOpenPage('documents')}
            />
            <View style={styles.divider} />
            <Row
              title="My cars"
              subtitle={
                cars.length
                  ? `${cars.length} car${cars.length === 1 ? '' : 's'}`
                  : lead
                  ? 'The car your Lead gives you'
                  : 'Add the car you drive'
              }
              onPress={() => onOpenPage('cars')}
            />
            <View style={styles.divider} />
            <Row
              title="Trip history"
              subtitle={
                isLead
                  ? 'Your trips and your team’s, with payments'
                  : 'Finished trips and payments'
              }
              onPress={() => onOpenPage('history')}
            />
          </View>
        </EnterView>

        <EnterView
          fromY={40}
          delay={320}
          style={[styles.section, wideColumn()]}
        >
          <SectionTitle>OFFICE</SectionTitle>
          <View style={styles.group}>
            {config.supportPhone ? (
              <Row
                title="Call dispatch"
                subtitle={config.supportPhone}
                onPress={() => callNumber(config.supportPhone)}
              />
            ) : null}
            {config.supportEmail ? (
              <>
                <View style={styles.divider} />
                <Row
                  title="Email the office"
                  subtitle={config.supportEmail}
                  onPress={() =>
                    Linking.openURL(`mailto:${config.supportEmail}`).catch(
                      () => {},
                    )
                  }
                />
              </>
            ) : null}
            <View style={styles.divider} />
            <Row
              title="Region & time"
              subtitle={`${config.defaultCountry} · ${config.currency} · ${config.timezone}`}
            />
          </View>
        </EnterView>

        <EnterView
          fromY={40}
          delay={380}
          style={[styles.section, wideColumn()]}
        >
          <SectionTitle>HELP & SUPPORT</SectionTitle>
          {faqsError ? (
            <ErrorCard message={faqsError} onAction={fetchFaqs} />
          ) : null}
          {!faqsLoaded ? (
            <ActivityIndicator color={COLORS.brandDark} />
          ) : faqs.length ? (
            <View style={styles.group}>
              {faqs.map((faq, index) => (
                <React.Fragment key={faq.id}>
                  {index > 0 ? <View style={styles.divider} /> : null}
                  <FaqRow faq={faq} />
                </React.Fragment>
              ))}
            </View>
          ) : faqsError ? null : (
            <Text style={styles.faqEmpty}>
              No questions yet. Call or email the office for help.
            </Text>
          )}
        </EnterView>

        <View style={[styles.signOut, wideColumn()]}>
          <Button
            variant="secondary"
            tone="danger"
            labelColor={SIGN_OUT_RED}
            style={styles.signOutTint}
            fullWidth
            label="Sign out"
            loading={isLoggingOut}
            onPress={logout}
          />
          <Button
            variant="text"
            size="sm"
            tone="muted"
            label="Delete my account"
            onPress={() => {
              setDeleteError('');
              setNeedsOffice(false);
              setIsAskingDelete(true);
            }}
          />
        </View>
      </ScrollView>

      <BottomSheet
        visible={isAskingDelete}
        onBack={() => setIsAskingDelete(false)}
        scroll
      >
        <Text style={styles.sheetTitle}>Delete your account?</Text>
        <Text style={styles.sheetText}>
          Your name, email, phone and sign-in are removed and every phone is
          signed out. Past trips stay with the office without your details. This
          cannot be undone.
        </Text>
        {deleteError ? (
          <View style={styles.sheetError}>
            <ErrorCard message={deleteError} />
          </View>
        ) : null}
        {needsOffice && config.supportPhone ? (
          <View style={styles.sheetError}>
            <Button
              fullWidth
              label="Call the office"
              onPress={() => callNumber(config.supportPhone)}
            />
          </View>
        ) : null}
        <PrimaryButton
          tone="danger"
          label="Delete my account"
          loading={isDeleting}
          onPress={async () => {
            setIsDeleting(true);
            const result = await deleteAccount();
            setIsDeleting(false);
            if (!result.ok) {
              setDeleteError(result.message);
              setNeedsOffice(isDeleteBlocked(result.code));
            }
          }}
        />
        <Button
          variant="text"
          size="sm"
          style={styles.sheetLink}
          label="Keep my account"
          onPress={() => setIsAskingDelete(false)}
        />
      </BottomSheet>
    </View>
  );
};

const SIGN_OUT_RED = '#B91C1C';

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.page },
  flex: { flex: 1 },
  content: { paddingHorizontal: 18 },
  hero: { marginHorizontal: -18, marginBottom: 24, paddingBottom: 28 },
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
    marginBottom: 20,
  },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatarCamera: {
    position: 'absolute',
    right: -6,
    bottom: -4,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.goldLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  name: { fontSize: 19, fontWeight: '700', color: '#FFFFFF' },
  contact: { fontSize: 13.5, color: '#D9D6CF', marginTop: 2 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 3,
    gap: 5,
  },
  heroDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.goldLight,
  },
  heroDotOn: { backgroundColor: '#4ADE80' },
  heroBadgeText: { fontSize: 11, fontWeight: '600', color: '#FFFFFF' },
  section: { gap: 10, marginBottom: 22 },
  group: {
    backgroundColor: COLORS.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.line,
    overflow: 'hidden',
  },
  divider: { height: 1, backgroundColor: '#EFEAE0', marginHorizontal: 18 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  rowTitle: { fontSize: 15.5, fontWeight: '600', color: COLORS.ink },
  rowSubtitle: { fontSize: 12.5, color: '#636977', marginTop: 2 },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    backgroundColor: COLORS.error,
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgeText: { fontSize: 12, fontWeight: '800', color: '#FFFFFF' },
  faq: { paddingHorizontal: 18, paddingVertical: 16, gap: 8 },
  faqTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  faqSign: { fontSize: 20, fontWeight: '500', color: COLORS.brandDark },
  faqAnswer: { fontSize: 14, lineHeight: 21, color: COLORS.text },
  faqEmpty: { fontSize: 13.5, color: COLORS.muted, paddingHorizontal: 4 },
  signOut: { gap: 12 },
  // The light red sign-out button it always was.
  signOutTint: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  sheetTitle: { fontSize: 21, fontWeight: '700', color: COLORS.ink },
  sheetText: {
    fontSize: 14.5,
    lineHeight: 21,
    color: COLORS.muted,
    marginTop: 6,
    marginBottom: 20,
  },
  sheetError: { marginBottom: 14 },
  sheetLink: { marginTop: 12 },
});

export default AccountScreen;
