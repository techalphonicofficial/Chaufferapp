import React, { useEffect, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CarStatus,
  CarWithDocuments,
  DriverDocument,
  useDocumentsStore,
} from '../store';
import CarFormScreen from './CarFormScreen';
import {
  CAR_PHOTO_TYPES,
  CarPhotoGroups,
  carPhotos,
  ComplianceList,
  ComplianceSummary,
  DocumentList,
  DocumentPhoto,
  DocumentSheet,
} from './DocumentParts';
import { FacilityChips } from './facilities';
import {
  Card,
  ChevronRight,
  COMPLIANCE_TEXT,
  PlusIcon,
  SectionTitle,
  StatusPill,
  Tone,
} from './parts';
import {
  BottomSheet,
  Button,
  ButtonRow,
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

const carTitle = (car: CarWithDocuments) =>
  `${car.year} ${car.make} ${car.model}`;

/** The car's first photo in the list; nothing when there is none. */
const CarThumb = ({ car }: { car: CarWithDocuments }) => {
  const [failed, setFailed] = useState(false);
  const photo = carPhotos(car.documents)[0];
  if (!photo || failed) {
    return null;
  }
  return (
    <DocumentPhoto
      id={photo.id}
      style={styles.thumb}
      onError={() => setFailed(true)}
    />
  );
};

/** One car: its papers, photos and settings. */
const CarDetail = ({
  car,
  isDefault,
  readOnly,
  onBack,
  onEdit,
}: {
  car: CarWithDocuments;
  isDefault: boolean;
  /** A team member's car from their Lead: nothing can be changed. */
  readOnly: boolean;
  onBack: () => void;
  onEdit: () => void;
}) => {
  const insets = useSafeAreaInsets();
  const types = useDocumentsStore(state => state.carDocumentTypes);
  const isLoading = useDocumentsStore(state => state.isLoadingCars);
  const fetchCars = useDocumentsStore(state => state.fetchCars);
  const uploadCarDocument = useDocumentsStore(state => state.uploadCarDocument);
  const removeDocument = useDocumentsStore(state => state.removeDocument);
  const removeCar = useDocumentsStore(state => state.removeCar);
  const setDefaultCar = useDocumentsStore(state => state.setDefaultCar);

  const [openPhoto, setOpenPhoto] = useState<DriverDocument | null>(null);
  const [uploadType, setUploadType] = useState<string | null>(null);
  const [isAskingRemove, setIsAskingRemove] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState('');

  const status = CAR_STATUS[car.status];
  const papers = car.documents.filter(
    doc => !CAR_PHOTO_TYPES.includes(doc.type),
  );
  const addPhotoTypes = readOnly
    ? []
    : CAR_PHOTO_TYPES.filter(code => types.some(type => type.code === code));
  const removeUpload = async (doc: DriverDocument) => {
    const result = await removeDocument(doc.id);
    return result.ok ? null : result.message;
  };

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <PageHeader title={carTitle(car)} eyebrow={car.plate} onBack={onBack} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 20) + 24 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isLoading}
            onRefresh={fetchCars}
            tintColor={COLORS.brandDark}
            colors={[COLORS.brandDark]}
          />
        }
      >
        <EnterView fromY={18} style={styles.sections}>
          <Card style={styles.carCard}>
            <View style={styles.rowBetween}>
              <StatusPill label={status.label} tone={status.tone} />
              {isDefault && !readOnly ? (
                <StatusPill label="Default car" tone="gold" />
              ) : null}
            </View>
            <Text style={styles.carName}>{carTitle(car)}</Text>
            <Text style={styles.carMeta}>
              {car.colour} · {car.plate}
              {car.vehicleType ? ` · ${car.vehicleType.name}` : ''}
            </Text>
            <Text style={styles.carMeta}>
              {car.passengers} seats · {car.suitcases} suitcases
              {car.owner ? '' : ' · Company car'}
            </Text>
            {!readOnly && car.driver ? (
              <Text style={styles.driver}>Driven by {car.driver.name}</Text>
            ) : null}
            {car.status === 'rejected' && car.rejectionReason ? (
              <Text style={styles.reason}>Office: “{car.rejectionReason}”</Text>
            ) : null}
          </Card>

          {readOnly ? (
            <Text style={styles.note}>
              Your Lead gave you this car. Ask your Lead to change it or its
              papers.
            </Text>
          ) : null}

          {error ? <ErrorCard message={error} /> : null}

          {readOnly ? null : (
            <ButtonRow>
              {car.owner ? (
                <Button
                  variant="secondary"
                  tone="ink"
                  style={styles.plainButton}
                  label="Edit details"
                  onPress={onEdit}
                />
              ) : null}
              {!isDefault ? (
                <Button
                  variant="secondary"
                  tone="ink"
                  style={styles.plainButton}
                  label="Make default"
                  disabled={isWorking}
                  onPress={async () => {
                    setError('');
                    const result = await setDefaultCar(car.id);
                    if (!result.ok) {
                      setError(result.message);
                    }
                  }}
                />
              ) : null}
            </ButtonRow>
          )}

          <View style={styles.section}>
            <SectionTitle>PHOTOS CUSTOMERS SEE</SectionTitle>
            <CarPhotoGroups
              documents={car.documents}
              canAdd={addPhotoTypes}
              onAdd={setUploadType}
              onOpen={setOpenPhoto}
            />
          </View>

          {car.facilities?.length ? (
            <View style={styles.section}>
              <SectionTitle>IN THE CAR</SectionTitle>
              <Card>
                <FacilityChips items={car.facilities} />
              </Card>
            </View>
          ) : null}

          <ComplianceSummary compliance={car.compliance} />

          {readOnly && car.compliance.items.length ? (
            <View style={styles.section}>
              <SectionTitle>REQUIRED FOR THIS CAR</SectionTitle>
              <Card style={styles.papers}>
                {car.compliance.items.map(item => (
                  <View key={item.type} style={styles.rowBetween}>
                    <Text style={styles.paperName}>{item.label}</Text>
                    <StatusPill
                      label={COMPLIANCE_TEXT[item.state].label}
                      tone={COMPLIANCE_TEXT[item.state].tone}
                    />
                  </View>
                ))}
              </Card>
            </View>
          ) : null}

          {!readOnly && car.compliance.items.length ? (
            <View style={styles.section}>
              <SectionTitle>REQUIRED FOR THIS CAR</SectionTitle>
              <ComplianceList
                compliance={car.compliance}
                documents={car.documents}
                onUpload={setUploadType}
              />
            </View>
          ) : null}

          {!readOnly && papers.length ? (
            <View style={styles.section}>
              <SectionTitle>UPLOADS</SectionTitle>
              <DocumentList documents={papers} onRemove={removeUpload} />
            </View>
          ) : null}

          {!readOnly && types.length ? (
            <Button
              variant="secondary"
              fullWidth
              style={styles.add}
              icon={<PlusIcon color={COLORS.brandDark} />}
              label="Upload a paper or photo"
              onPress={() => setUploadType('')}
            />
          ) : null}

          {!readOnly && car.owner && car.status !== 'approved' ? (
            <Button
              variant="secondary"
              tone="danger"
              fullWidth
              style={styles.remove}
              label="Remove this car"
              onPress={() => setIsAskingRemove(true)}
            />
          ) : null}
        </EnterView>
      </ScrollView>

      <PageTransition
        visible={uploadType !== null}
        from="bottom"
        onBack={() => setUploadType(null)}
      >
        <UploadDocumentScreen
          key={uploadType ?? 'closed'}
          title={
            types.find(type => type.code === uploadType)?.label ??
            'Car paper or photo'
          }
          eyebrow={carTitle(car)}
          types={types}
          initialType={uploadType || undefined}
          onUpload={input => uploadCarDocument(car.id, input)}
          onClose={() => setUploadType(null)}
        />
      </PageTransition>

      <DocumentSheet
        doc={openPhoto}
        onRemove={readOnly ? undefined : removeUpload}
        onClose={() => setOpenPhoto(null)}
      />

      <BottomSheet
        visible={isAskingRemove}
        onBack={() => setIsAskingRemove(false)}
      >
        <Text style={styles.sheetTitle}>Remove {carTitle(car)}?</Text>
        <Text style={styles.sheetText}>
          The car and its uploads will be removed. This cannot be undone.
        </Text>
        <PrimaryButton
          tone="danger"
          label="Remove car"
          loading={isWorking}
          onPress={async () => {
            setIsWorking(true);
            const result = await removeCar(car.id);
            setIsWorking(false);
            setIsAskingRemove(false);
            if (result.ok) {
              onBack();
            } else {
              setError(result.message);
            }
          }}
        />
        <Button
          variant="text"
          size="sm"
          style={styles.sheetLink}
          label="Keep it"
          onPress={() => setIsAskingRemove(false)}
        />
      </BottomSheet>
    </View>
  );
};

/** The chauffeur's own cars, and the default one used for jobs. */
const CarsScreen = ({
  onBack,
  openCarId,
}: {
  onBack: () => void;
  /** Opens this car straight away (a tapped notification). */
  openCarId?: string | null;
}) => {
  const insets = useSafeAreaInsets();
  const cars = useDocumentsStore(state => state.cars);
  const defaultCarId = useDocumentsStore(state => state.defaultCarId);
  const canAddCars = useDocumentsStore(state => state.canAddCars);
  const isLoading = useDocumentsStore(state => state.isLoadingCars);
  const carsLoaded = useDocumentsStore(state => state.carsLoaded);
  const error = useDocumentsStore(state => state.carsError);
  const fetchCars = useDocumentsStore(state => state.fetchCars);

  const [openId, setOpenId] = useState<string | null>(null);
  const [formFor, setFormFor] = useState<'new' | string | null>(null);

  useEffect(() => {
    fetchCars();
  }, [fetchCars]);

  useEffect(() => {
    if (openCarId) {
      setOpenId(openCarId);
    }
  }, [openCarId]);

  const openCar = cars.find(car => car.id === openId) ?? null;
  const editCar =
    formFor && formFor !== 'new' ? cars.find(car => car.id === formFor) : null;

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <PageHeader title="My cars" eyebrow="Vehicles" onBack={onBack} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 20) + 24 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isLoading && carsLoaded}
            onRefresh={fetchCars}
            tintColor={COLORS.brandDark}
            colors={[COLORS.brandDark]}
          />
        }
      >
        {error ? <ErrorCard message={error} onAction={fetchCars} /> : null}
        {!carsLoaded ? (
          <>
            <Skeleton style={styles.skeleton} />
            <Skeleton style={styles.skeleton} />
          </>
        ) : null}

        {carsLoaded && !canAddCars && cars.length ? (
          <Text style={styles.note}>
            Your Lead gave you this car. Only your Lead can change it.
          </Text>
        ) : null}

        {carsLoaded && !cars.length && !error ? (
          <EnterView fromY={16} style={styles.empty}>
            <Text style={styles.emptyTitle}>No car yet</Text>
            <Text style={styles.emptyText}>
              {canAddCars
                ? 'Add the car you drive. Your first car becomes your default car for jobs.'
                : 'Your Lead gives you the car you drive. Please ask your Lead.'}
            </Text>
          </EnterView>
        ) : null}

        {cars.map((car, index) => {
          const status = CAR_STATUS[car.status];
          const isDefault = car.id === defaultCarId;
          const missing = car.compliance.items.filter(
            item => item.state !== 'ok' && item.state !== 'pending',
          ).length;
          return (
            <EnterView key={car.id} fromY={22} delay={Math.min(index, 5) * 60}>
              <PressScale
                style={[styles.car, isDefault && styles.carDefault]}
                onPress={() => setOpenId(car.id)}
              >
                <View style={styles.rowBetween}>
                  <StatusPill label={status.label} tone={status.tone} />
                  {isDefault && canAddCars ? (
                    <StatusPill label="Default" tone="gold" />
                  ) : null}
                </View>
                <View style={styles.carRow}>
                  <CarThumb car={car} />
                  <View style={styles.flex}>
                    <Text style={styles.carName}>{carTitle(car)}</Text>
                    <Text style={styles.carMeta}>
                      {car.colour} · {car.plate}
                      {car.vehicleType ? ` · ${car.vehicleType.name}` : ''}
                    </Text>
                    {canAddCars && car.driver ? (
                      <Text style={styles.driver}>
                        Driven by {car.driver.name}
                      </Text>
                    ) : null}
                  </View>
                  <ChevronRight />
                </View>
                <Text
                  style={[
                    styles.carDocs,
                    car.compliance.ok ? styles.carDocsOk : null,
                  ]}
                >
                  {car.compliance.ok
                    ? 'All papers approved'
                    : missing
                    ? `${missing} paper${missing === 1 ? '' : 's'} to upload`
                    : 'Papers being checked'}
                </Text>
              </PressScale>
            </EnterView>
          );
        })}

        {carsLoaded && canAddCars ? (
          <Button
            variant="secondary"
            fullWidth
            style={styles.add}
            icon={<PlusIcon color={COLORS.brandDark} />}
            label="Add my car"
            onPress={() => setFormFor('new')}
          />
        ) : null}
      </ScrollView>

      <PageTransition
        visible={openCar !== null}
        onBack={() => setOpenId(null)}
        covered={formFor !== null}
      >
        {openCar ? (
          <CarDetail
            car={openCar}
            isDefault={openCar.id === defaultCarId}
            readOnly={!canAddCars}
            onBack={() => setOpenId(null)}
            onEdit={() => setFormFor(openCar.id)}
          />
        ) : null}
      </PageTransition>

      <PageTransition
        visible={formFor !== null}
        from="bottom"
        onBack={() => setFormFor(null)}
      >
        <CarFormScreen
          key={formFor ?? 'closed'}
          car={editCar}
          onClose={() => setFormFor(null)}
        />
      </PageTransition>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.page },
  flex: { flex: 1 },
  content: { padding: 18, gap: 14, ...wideColumn(18) },
  sections: { gap: 18 },
  section: { gap: 10 },
  skeleton: { height: 130, borderRadius: 20 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  car: {
    backgroundColor: COLORS.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 16,
    gap: 10,
  },
  carDefault: { borderColor: COLORS.brandBorder },
  carRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: {
    width: 76,
    height: 56,
    borderRadius: 12,
    backgroundColor: COLORS.fill,
  },
  carCard: { gap: 6 },
  carName: { fontSize: 18, fontWeight: '700', color: COLORS.ink, marginTop: 4 },
  carMeta: { fontSize: 13, color: COLORS.muted },
  driver: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.brandDark,
    marginTop: 2,
  },
  note: {
    fontSize: 13.5,
    lineHeight: 19,
    color: COLORS.brandDark,
    backgroundColor: COLORS.brandTint,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  papers: { gap: 12 },
  paperName: { flex: 1, fontSize: 14.5, fontWeight: '600', color: COLORS.ink },
  carDocs: { fontSize: 12.5, fontWeight: '600', color: COLORS.brandDark },
  carDocsOk: { color: COLORS.success },
  reason: {
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.error,
    marginTop: 6,
    fontStyle: 'italic',
  },
  // The colours these buttons had before the shared Button.
  plainButton: { backgroundColor: COLORS.card, borderColor: COLORS.line },
  add: { backgroundColor: COLORS.card, borderStyle: 'dashed' },
  remove: { backgroundColor: COLORS.card },
  empty: { alignItems: 'center', paddingVertical: 36, gap: 8 },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: COLORS.ink },
  emptyText: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    color: COLORS.muted,
    paddingHorizontal: 20,
  },
  sheetTitle: { fontSize: 21, fontWeight: '700', color: COLORS.ink },
  sheetText: {
    fontSize: 14.5,
    lineHeight: 21,
    color: COLORS.muted,
    marginTop: 6,
    marginBottom: 20,
  },
  sheetLink: { marginTop: 12 },
});

export default CarsScreen;
