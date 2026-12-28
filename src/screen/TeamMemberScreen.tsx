import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDateTime } from '../api';
import {
  CarStatus,
  useAppConfigStore,
  useDocumentsStore,
  useTeamStore,
} from '../store';
import { ComplianceList, ComplianceSummary } from './DocumentParts';
import {
  callNumber,
  Card,
  CheckIcon,
  initialsOf,
  PhoneIcon,
  PlusIcon,
  SectionTitle,
  StatusPill,
  Tone,
} from './parts';
import MemberDocumentList from './team/MemberDocumentList';
import MemberForm from './team/MemberForm';
import {
  DeleteRequestedBadge,
  MemberStateDetails,
  MemberStatePill,
} from './team/teamParts';
import {
  BottomSheet,
  Button,
  COLORS,
  EnterView,
  ErrorCard,
  PageHeader,
  PageTransition,
  PressScale,
  PrimaryButton,
  Skeleton,
  wideColumn,
} from './ui';
import UploadDocumentScreen from './UploadDocumentScreen';

const CAR_STATUS: Record<CarStatus, { label: string; tone: Tone }> = {
  pending: { label: 'Being checked', tone: 'dark' },
  approved: { label: 'Approved', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'error' },
  inactive: { label: 'Not in use (office)', tone: 'muted' },
};

type Sheet = 'edit' | 'car' | 'remove' | null;

/** Lead: one team member — details, car, documents, switch off, remove. */
const TeamMemberScreen = ({
  memberId,
  onBack,
}: {
  memberId: string;
  onBack: () => void;
}) => {
  const insets = useSafeAreaInsets();
  const timezone = useAppConfigStore(state => state.config.timezone);
  const member = useTeamStore(state => state.details[memberId] ?? null);
  const fetchMember = useTeamStore(state => state.fetchMember);
  const editMember = useTeamStore(state => state.editMember);
  const uploadMemberDocument = useTeamStore(
    state => state.uploadMemberDocument,
  );
  const removeMemberDocument = useTeamStore(
    state => state.removeMemberDocument,
  );
  const giveCar = useTeamStore(state => state.giveCar);
  const setPaused = useTeamStore(state => state.setPaused);
  const requestDelete = useTeamStore(state => state.requestDelete);
  const cancelDelete = useTeamStore(state => state.cancelDelete);
  const cars = useDocumentsStore(state => state.cars);
  const carsLoaded = useDocumentsStore(state => state.carsLoaded);
  const carsError = useDocumentsStore(state => state.carsError);
  const fetchCars = useDocumentsStore(state => state.fetchCars);

  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [sheetError, setSheetError] = useState('');
  const [reason, setReason] = useState('');
  /** null = closed, '' = any type, else that type. */
  const [uploadType, setUploadType] = useState<string | null>(null);
  const onBackRef = useRef(onBack);
  useEffect(() => {
    onBackRef.current = onBack;
  });

  const load = useCallback(async () => {
    setIsLoading(true);
    const result = await fetchMember(memberId);
    setIsLoading(false);
    if (result.ok) {
      setLoadError('');
    } else if (result.code === 'not_found') {
      onBackRef.current();
    } else {
      setLoadError(result.message);
    }
  }, [fetchMember, memberId]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (
    key: string,
    action: () => Promise<
      { ok: true } | { ok: false; message: string; code: string | null }
    >,
  ) => {
    setBusy(key);
    setActionError('');
    const result = await action();
    setBusy(null);
    if (!result.ok) {
      if (result.code === 'not_found') {
        onBack();
        return false;
      }
      setActionError(result.message);
    }
    return result.ok;
  };

  const openSheet = (next: Sheet) => {
    setSheetError('');
    setReason('');
    if (next === 'car') {
      fetchCars();
    }
    setSheet(next);
  };

  const chooseCar = async (carId: string | null) => {
    setSheetError('');
    setBusy(carId ?? 'take_back');
    const result = await giveCar(memberId, carId);
    setBusy(null);
    if (result.ok) {
      setSheet(null);
    } else {
      setSheetError(result.message);
    }
  };

  const handleRemove = async () => {
    if (reason.trim().length < 2) {
      setSheetError('Please tell the office why.');
      return;
    }
    setSheetError('');
    setBusy('remove');
    const result = await requestDelete(memberId, reason);
    setBusy(null);
    if (result.ok) {
      setSheet(null);
    } else {
      setSheetError(result.message);
    }
  };

  const types = member?.types ?? [];
  const uploadTitle =
    types.find(type => type.code === uploadType)?.label ?? 'Upload a document';
  const isOn = member?.teamStatus === 'active';

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <PageHeader
        title={member?.name ?? 'Team member'}
        eyebrow="My team"
        onBack={onBack}
      />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 20) + 24 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isLoading && member !== null}
            onRefresh={load}
            tintColor={COLORS.brandDark}
            colors={[COLORS.brandDark]}
          />
        }
      >
        {loadError ? <ErrorCard message={loadError} onAction={load} /> : null}

        {!member && !loadError ? (
          <>
            <Skeleton style={styles.skeletonShort} />
            <Skeleton style={styles.skeletonTall} />
          </>
        ) : null}

        {member ? (
          <EnterView fromY={18} style={styles.sections}>
            <Card style={styles.profile}>
              <View style={styles.profileTop}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {initialsOf(member.name)}
                  </Text>
                </View>
                <View style={styles.flex}>
                  <Text style={styles.name}>{member.name}</Text>
                  <Text style={styles.meta}>{member.phone ?? 'No phone'}</Text>
                  {member.email ? (
                    <Text style={styles.meta}>{member.email}</Text>
                  ) : null}
                </View>
                {member.phone ? (
                  <TouchableOpacity
                    style={styles.roundButton}
                    onPress={() => callNumber(member.phone)}
                    accessibilityRole="button"
                    accessibilityLabel={`Call ${member.name}`}
                  >
                    <PhoneIcon color="#FFFFFF" />
                  </TouchableOpacity>
                ) : null}
              </View>
              <View style={styles.pills}>
                <MemberStatePill member={member} />
                {member.deleteRequest ? <DeleteRequestedBadge /> : null}
              </View>
              <MemberStateDetails member={member} />
              <Button
                variant="text"
                size="sm"
                style={styles.inlineLink}
                label="Edit details"
                onPress={() => openSheet('edit')}
              />
            </Card>

            {actionError ? (
              <ErrorCard
                message={actionError}
                onAction={load}
                actionLabel="Reload"
              />
            ) : null}

            {member.deleteRequest ? (
              <View style={styles.deleteBox}>
                <Text style={styles.deleteTitle}>Delete requested</Text>
                <Text style={styles.deleteText}>
                  Asked on {formatDateTime(member.deleteRequest.at, timezone)}
                  {member.deleteRequest.reason
                    ? ` · “${member.deleteRequest.reason}”`
                    : ''}
                  . The office will decide. They stay switched off.
                </Text>
                <Button
                  size="sm"
                  label="Cancel request"
                  loading={busy === 'cancel_delete'}
                  disabled={busy !== null && busy !== 'cancel_delete'}
                  onPress={() =>
                    run('cancel_delete', () => cancelDelete(memberId))
                  }
                />
              </View>
            ) : null}

            <Card style={styles.switchRow}>
              <View style={styles.flex}>
                <Text style={styles.value}>
                  {isOn ? 'Switched on' : 'Switched off'}
                </Text>
                <Text style={[styles.meta, styles.switchMeta]}>
                  {isOn
                    ? 'They can get jobs from you.'
                    : 'No jobs. Their jobs not started came back to you.'}
                </Text>
              </View>
              {/* Same width while saving: the row does not jump. */}
              <View style={styles.switchBox}>
                {busy === 'paused' ? (
                  <ActivityIndicator color={COLORS.brandDark} />
                ) : (
                  <Switch
                    value={isOn}
                    disabled={busy !== null}
                    onValueChange={on => {
                      run('paused', () => setPaused(memberId, !on));
                    }}
                    trackColor={{ false: COLORS.line, true: COLORS.gold }}
                    thumbColor="#FFFFFF"
                    accessibilityLabel="Switch this member on or off"
                  />
                )}
              </View>
            </Card>

            <View style={styles.section}>
              <SectionTitle>CAR</SectionTitle>
              <Card style={styles.carCard}>
                <Text style={styles.value}>
                  {member.car ? member.car.label : 'No car given yet'}
                </Text>
                <Text style={styles.meta}>
                  {member.car
                    ? 'They drive this car for the jobs you give them.'
                    : 'Give them one of your cars before they can get jobs.'}
                </Text>
                <View style={styles.carButtons}>
                  <Button
                    size="sm"
                    label={member.car ? 'Change car' : 'Give a car'}
                    disabled={busy !== null}
                    onPress={() => openSheet('car')}
                  />
                  {member.car ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      style={styles.onCard}
                      label="Take car back"
                      loading={busy === 'take_back'}
                      disabled={busy !== null && busy !== 'take_back'}
                      onPress={() =>
                        run('take_back', () => giveCar(memberId, null))
                      }
                    />
                  ) : null}
                </View>
              </Card>
            </View>

            <ComplianceSummary compliance={member.compliance} />

            {member.compliance.items.length ? (
              <View style={styles.section}>
                <SectionTitle>REQUIRED BY THE OFFICE</SectionTitle>
                <ComplianceList
                  compliance={member.compliance}
                  documents={member.documents}
                  onUpload={setUploadType}
                />
              </View>
            ) : null}

            {member.documents.length ? (
              <View style={styles.section}>
                <SectionTitle>THEIR UPLOADS</SectionTitle>
                <MemberDocumentList
                  memberId={memberId}
                  documents={member.documents}
                  onRemove={async doc => {
                    const result = await removeMemberDocument(memberId, doc.id);
                    return result.ok ? null : result.message;
                  }}
                />
              </View>
            ) : null}

            {types.length ? (
              <Button
                variant="secondary"
                fullWidth
                style={styles.add}
                icon={<PlusIcon color={COLORS.brandDark} />}
                label="Upload a document"
                onPress={() => setUploadType('')}
              />
            ) : null}

            <View style={styles.section}>
              <SectionTitle>SIGNED AGREEMENTS</SectionTitle>
              <Card style={styles.agreements}>
                {member.agreements.length ? (
                  member.agreements.map((signed, index) => (
                    <View key={signed.id}>
                      {index > 0 ? <View style={styles.divider} /> : null}
                      <View style={styles.agreementRow}>
                        <CheckIcon />
                        <View style={styles.flex}>
                          <Text style={styles.value}>
                            {signed.agreement.title} · v
                            {signed.agreement.version}
                          </Text>
                          <Text style={styles.meta}>
                            Signed by {signed.signedName} on{' '}
                            {formatDateTime(signed.signedAt, timezone)}
                          </Text>
                        </View>
                      </View>
                    </View>
                  ))
                ) : (
                  <Text style={styles.meta}>
                    Not signed yet. They sign the agreement on their own phone.
                  </Text>
                )}
              </Card>
            </View>

            {!member.deleteRequest ? (
              <Button
                variant="text"
                tone="danger"
                label="Remove from team"
                onPress={() => openSheet('remove')}
              />
            ) : null}
          </EnterView>
        ) : null}
      </ScrollView>

      <BottomSheet
        visible={sheet === 'edit'}
        onBack={() => setSheet(null)}
        scroll
      >
        {sheet === 'edit' && member ? (
          <MemberForm
            title="Edit details"
            initial={member}
            phoneLocked={member.signedIn}
            submitLabel="Save"
            onCancel={() => setSheet(null)}
            onSubmit={async input => {
              const result = await editMember(memberId, {
                name: input.name,
                email: input.email ?? null,
                ...(member.signedIn || input.phone === member.phone
                  ? {}
                  : { phone: input.phone }),
              });
              if (result.ok) {
                setSheet(null);
                return null;
              }
              return result.message;
            }}
          />
        ) : null}
      </BottomSheet>

      <BottomSheet visible={sheet === 'car'} onBack={() => setSheet(null)}>
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Give a car</Text>
          <Text style={styles.sheetText}>
            One of your own cars. A car is driven by one member at a time:
            giving it here takes it from the other member.
          </Text>
          {carsError ? (
            <ErrorCard message={carsError} onAction={fetchCars} />
          ) : null}
          {!carsLoaded ? (
            <ActivityIndicator color={COLORS.brandDark} style={styles.loader} />
          ) : !cars.length && !carsError ? (
            <Text style={styles.sheetText}>
              You have no cars yet. Add one in Account → My cars.
            </Text>
          ) : (
            <ScrollView style={styles.carList}>
              <View style={styles.carListInner}>
                {cars.map(car => {
                  const usable =
                    car.status !== 'rejected' && car.status !== 'inactive';
                  const current = member?.car?.id === car.id;
                  const status = CAR_STATUS[car.status];
                  return (
                    <PressScale
                      key={car.id}
                      style={[
                        styles.carChoice,
                        current && styles.carChoiceCurrent,
                        !usable && styles.carChoiceOff,
                      ]}
                      disabled={!usable || current || busy !== null}
                      onPress={() => chooseCar(car.id)}
                    >
                      <View style={styles.flex}>
                        <Text style={styles.value} numberOfLines={1}>
                          {car.label}
                        </Text>
                        <Text style={styles.meta} numberOfLines={1}>
                          {car.driver
                            ? car.driver.id === memberId
                              ? 'Driven by them now'
                              : `Driven by ${car.driver.name}`
                            : 'Not given to anyone'}
                        </Text>
                        {car.status !== 'approved' ? (
                          <StatusPill
                            label={status.label}
                            tone={status.tone}
                            style={styles.carPill}
                          />
                        ) : null}
                      </View>
                      {busy === car.id ? (
                        <ActivityIndicator color={COLORS.brandDark} />
                      ) : current ? (
                        <CheckIcon />
                      ) : null}
                    </PressScale>
                  );
                })}
              </View>
            </ScrollView>
          )}
          {sheetError ? <ErrorCard message={sheetError} /> : null}
          <Button
            variant="text"
            size="sm"
            label="Close"
            onPress={() => setSheet(null)}
          />
        </View>
      </BottomSheet>

      <BottomSheet
        visible={sheet === 'remove'}
        onBack={() => setSheet(null)}
        scroll
      >
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Remove from team?</Text>
          <Text style={styles.sheetText}>
            Only the office can delete an account. The member is switched off
            now and the office will decide.
          </Text>
          {sheet === 'remove' ? (
            <TextInput
              style={styles.sheetInput}
              value={reason}
              onChangeText={text => {
                setReason(text);
                setSheetError('');
              }}
              placeholder="Reason (required)"
              placeholderTextColor={COLORS.placeholder}
              maxLength={500}
              autoFocus
            />
          ) : null}
          {sheetError ? <ErrorCard message={sheetError} /> : null}
          <PrimaryButton
            tone="danger"
            label="Ask the office to remove"
            loading={busy === 'remove'}
            onPress={handleRemove}
          />
          <Button
            variant="text"
            size="sm"
            label="Keep them"
            onPress={() => setSheet(null)}
          />
        </View>
      </BottomSheet>

      <PageTransition
        visible={uploadType !== null}
        from="bottom"
        onBack={() => setUploadType(null)}
      >
        <UploadDocumentScreen
          key={uploadType ?? 'closed'}
          title={uploadTitle}
          eyebrow={member ? `${member.name} · documents` : 'Documents'}
          types={types}
          initialType={uploadType || undefined}
          onUpload={input => uploadMemberDocument(memberId, input)}
          onClose={() => setUploadType(null)}
        />
      </PageTransition>
    </View>
  );
};

const styles = StyleSheet.create({
  // The white, dashed "add" button it always was.
  add: { backgroundColor: COLORS.card, borderStyle: 'dashed' },
  root: { flex: 1, backgroundColor: COLORS.page },
  flex: { flex: 1 },
  content: { padding: 18, gap: 18, ...wideColumn(18) },
  sections: { gap: 20 },
  section: { gap: 10 },
  skeletonShort: { height: 160, borderRadius: 20 },
  skeletonTall: { height: 280, borderRadius: 20 },
  profile: { gap: 12 },
  profileTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: COLORS.brand,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: { fontSize: 18, fontWeight: '800', color: COLORS.goldLight },
  name: { fontSize: 19, fontWeight: '700', color: COLORS.ink },
  value: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: COLORS.ink },
  meta: { fontSize: 13, lineHeight: 18, color: COLORS.muted, marginTop: 2 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  roundButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.brand,
    justifyContent: 'center',
    alignItems: 'center',
  },
  deleteBox: {
    backgroundColor: COLORS.errorTint,
    borderRadius: 20,
    padding: 16,
    gap: 10,
  },
  deleteTitle: { fontSize: 16, fontWeight: '700', color: COLORS.error },
  deleteText: { fontSize: 13.5, lineHeight: 19, color: COLORS.text },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  switchMeta: { minHeight: 36 },
  switchBox: {
    width: 56,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  carCard: { gap: 4 },
  carButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 12,
  },
  onCard: { backgroundColor: COLORS.card },
  // A gold link at the start of the card, as before.
  inlineLink: { alignSelf: 'flex-start', marginLeft: -12 },
  agreements: { gap: 0 },
  agreementRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  divider: { height: 1, backgroundColor: '#EFEAE0' },
  // The car sheet: shrinks with its list on a short screen.
  sheet: { gap: 14, flexShrink: 1 },
  sheetTitle: { fontSize: 21, fontWeight: '700', color: COLORS.ink },
  sheetText: { fontSize: 14.5, lineHeight: 21, color: COLORS.muted },
  sheetInput: {
    height: 54,
    borderRadius: 16,
    backgroundColor: COLORS.fill,
    paddingHorizontal: 16,
    fontSize: 16,
    color: COLORS.ink,
  },
  loader: { paddingVertical: 24 },
  carList: { maxHeight: 340 },
  carListInner: { gap: 10 },
  carChoice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.card,
  },
  carChoiceCurrent: { borderColor: COLORS.brandBorder, borderWidth: 1.5 },
  carChoiceOff: { opacity: 0.5, backgroundColor: COLORS.fill },
  carPill: { marginTop: 6, alignSelf: 'flex-start' },
});

export default TeamMemberScreen;
