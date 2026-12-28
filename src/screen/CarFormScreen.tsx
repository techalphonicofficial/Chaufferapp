import React, { useEffect, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CarInput, CarWithDocuments, useDocumentsStore } from '../store';
import { FacilityPicker } from './facilities';
import { Card, Field, SectionTitle } from './parts';
import {
  Button,
  COLORS,
  EnterView,
  ErrorCard,
  PageHeader,
  PressScale,
  PrimaryButton,
  Skeleton,
  Stepper,
  wideColumn,
} from './ui';

const MAX_YEAR = 2027;
const MIN_YEAR = 1990;

const sameNames = (a: string[], b: string[]) =>
  a.length === b.length && a.every(name => b.includes(name));

/** Add a car, or edit one (only the changed fields are sent). */
const CarFormScreen = ({
  car,
  onClose,
}: {
  car?: CarWithDocuments | null;
  onClose: () => void;
}) => {
  const insets = useSafeAreaInsets();
  const vehicleTypes = useDocumentsStore(state => state.vehicleTypes);
  const fetchVehicleTypes = useDocumentsStore(state => state.fetchVehicleTypes);
  const facilityOptions = useDocumentsStore(state => state.facilityOptions);
  const addCar = useDocumentsStore(state => state.addCar);
  const editCar = useDocumentsStore(state => state.editCar);

  const [typeId, setTypeId] = useState(car?.vehicleType?.id ?? '');
  const [make, setMake] = useState(car?.make ?? '');
  const [model, setModel] = useState(car?.model ?? '');
  const [year, setYear] = useState(car ? String(car.year) : '');
  const [colour, setColour] = useState(car?.colour ?? '');
  const [plate, setPlate] = useState(car?.plate ?? '');
  const [passengers, setPassengers] = useState(car?.passengers ?? 0);
  const [suitcases, setSuitcases] = useState(car?.suitcases ?? 0);
  /** null = the same as the vehicle type. */
  const [facilities, setFacilities] = useState<string[] | null>(
    car?.ownFacilities ? car.facilities ?? [] : null,
  );
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    fetchVehicleTypes().then(() =>
      setLoadFailed(useDocumentsStore.getState().vehicleTypes.length === 0),
    );
  }, [fetchVehicleTypes]);

  const typeFacilities =
    vehicleTypes.find(item => item.id === typeId)?.facilities ??
    (car && !car.ownFacilities && typeId === car.vehicleType?.id
      ? car.facilities
      : undefined) ??
    [];
  const ticked = facilities ?? typeFacilities;
  // Also what the car has now, when the office took it off the list.
  const facilityList = [
    ...facilityOptions,
    ...ticked.filter(name => !facilityOptions.includes(name)),
  ];

  const chooseType = (id: string) => {
    setTypeId(id);
    setError('');
    const type = vehicleTypes.find(item => item.id === id);
    // New cars start with the seats and bags of their type.
    if (type && !car) {
      setPassengers(type.passengers);
      setSuitcases(type.suitcases);
    }
  };

  const handleSave = async () => {
    const yearNumber = Number(year);
    if (!typeId) {
      setError('Please choose the vehicle type.');
      return;
    }
    if (!make.trim() || !model.trim()) {
      setError('Please enter the make and model.');
      return;
    }
    if (
      !Number.isInteger(yearNumber) ||
      yearNumber < MIN_YEAR ||
      yearNumber > MAX_YEAR
    ) {
      setError(`Please enter a year between ${MIN_YEAR} and ${MAX_YEAR}.`);
      return;
    }
    if (!colour.trim()) {
      setError('Please enter the colour.');
      return;
    }
    if (plate.trim().length < 2) {
      setError('Please enter the licence plate.');
      return;
    }
    setError('');
    const input: CarInput = {
      vehicleTypeId: typeId,
      make: make.trim(),
      model: model.trim(),
      year: yearNumber,
      colour: colour.trim(),
      plate: plate.trim().toUpperCase(),
      ...(passengers > 0 ? { passengers } : {}),
      suitcases,
      ...(facilities ? { facilities } : {}),
    };
    let changes: Partial<CarInput> = input;
    if (car) {
      changes = {};
      const before: Record<string, unknown> = {
        vehicleTypeId: car.vehicleType?.id,
        make: car.make,
        model: car.model,
        year: car.year,
        colour: car.colour,
        plate: car.plate,
        passengers: car.passengers,
        suitcases: car.suitcases,
      };
      (Object.keys(input) as (keyof CarInput)[]).forEach(key => {
        if (key !== 'facilities' && input[key] !== before[key]) {
          (changes as Record<string, unknown>)[key] = input[key];
        }
      });
      // Only when changed; null = the same as the vehicle type again.
      const facilitiesChanged = facilities
        ? !car.ownFacilities || !sameNames(facilities, car.facilities ?? [])
        : car.ownFacilities;
      if (facilitiesChanged) {
        changes.facilities = facilities;
      }
      if (!Object.keys(changes).length) {
        onClose();
        return;
      }
    }
    setIsSaving(true);
    const result = car ? await editCar(car.id, changes) : await addCar(input);
    setIsSaving(false);
    if (result.ok) {
      onClose();
    } else {
      if (result.code === 'facility_unknown') {
        // The new list is loaded: untick what is not on it any more.
        const allowed = useDocumentsStore.getState().facilityOptions;
        setFacilities(
          now => now?.filter(name => allowed.includes(name)) ?? null,
        );
      }
      setError(result.message);
    }
  };

  const sendsBack =
    car?.status === 'approved' &&
    (typeId !== car.vehicleType?.id ||
      make.trim() !== car.make ||
      model.trim() !== car.model ||
      Number(year) !== car.year ||
      plate.trim().toUpperCase() !== car.plate);

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <PageHeader
        title={car ? 'Edit car' : 'Add my car'}
        eyebrow="My cars"
        onBack={onClose}
      />
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Math.max(insets.bottom, 20) + 24 },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <EnterView fromY={18} style={styles.section}>
            <SectionTitle>VEHICLE TYPE</SectionTitle>
            {vehicleTypes.length ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.types}
              >
                {vehicleTypes.map(type => {
                  const selected = type.id === typeId;
                  return (
                    <PressScale
                      key={type.id}
                      style={[styles.type, selected && styles.typeSelected]}
                      onPress={() => chooseType(type.id)}
                      accessibilityState={{ selected }}
                    >
                      {type.photoUrl ? (
                        <Image
                          source={{ uri: type.photoUrl }}
                          style={styles.typePhoto}
                          resizeMode="cover"
                        />
                      ) : (
                        <View style={styles.typePhoto} />
                      )}
                      <Text
                        style={[
                          styles.typeName,
                          selected && styles.typeNameSelected,
                        ]}
                        numberOfLines={2}
                      >
                        {type.name}
                      </Text>
                      <Text style={styles.typeMeta}>
                        {type.passengers} seats · {type.suitcases} bags
                      </Text>
                    </PressScale>
                  );
                })}
              </ScrollView>
            ) : loadFailed ? (
              <ErrorCard
                message="Could not load the vehicle types."
                onAction={() => {
                  setLoadFailed(false);
                  fetchVehicleTypes().then(() =>
                    setLoadFailed(
                      useDocumentsStore.getState().vehicleTypes.length === 0,
                    ),
                  );
                }}
              />
            ) : (
              <View style={styles.types}>
                <Skeleton style={styles.typeSkeleton} />
                <Skeleton style={styles.typeSkeleton} />
              </View>
            )}
          </EnterView>

          <EnterView fromY={18} delay={80} style={styles.form}>
            <View style={styles.pair}>
              <Field
                style={styles.flex}
                label="Make"
                value={make}
                onChangeText={setMake}
                placeholder="Cadillac"
                maxLength={60}
                autoCapitalize="words"
              />
              <Field
                style={styles.flex}
                label="Model"
                value={model}
                onChangeText={setModel}
                placeholder="Escalade"
                maxLength={60}
                autoCapitalize="words"
              />
            </View>
            <View style={styles.pair}>
              <Field
                style={styles.flex}
                label="Year"
                value={year}
                onChangeText={text =>
                  setYear(text.replace(/\D/g, '').slice(0, 4))
                }
                placeholder="2024"
                keyboardType="number-pad"
                maxLength={4}
              />
              <Field
                style={styles.flex}
                label="Colour"
                value={colour}
                onChangeText={setColour}
                placeholder="Black"
                maxLength={40}
                autoCapitalize="words"
              />
            </View>
            <Field
              label="Licence plate"
              value={plate}
              onChangeText={setPlate}
              placeholder="ABC 123"
              maxLength={20}
              autoCapitalize="characters"
            />
            <Card style={styles.steppers}>
              <Stepper
                label="Passenger seats"
                value={passengers}
                min={1}
                max={60}
                onChange={setPassengers}
              />
              <Stepper
                label="Suitcases"
                value={suitcases}
                min={0}
                max={60}
                onChange={setSuitcases}
              />
            </Card>
          </EnterView>

          {facilityOptions.length ? (
            <EnterView fromY={18} delay={120} style={styles.section}>
              <SectionTitle>WHAT IS IN THE CAR</SectionTitle>
              <Text style={styles.facilityHint}>
                {facilities
                  ? 'Customers see this list on their trip.'
                  : 'Now the same as the vehicle type. Tap to change it for this car.'}
              </Text>
              <FacilityPicker
                options={facilityList}
                selected={ticked}
                onChange={setFacilities}
              />
              {facilities ? (
                <Button
                  variant="text"
                  size="sm"
                  label="Same as the vehicle type"
                  onPress={() => setFacilities(null)}
                />
              ) : null}
            </EnterView>
          ) : null}

          {sendsBack ? (
            <Text style={styles.warning}>
              Changing the type, make, model, year or plate sends this car back
              to the office for a new check.
            </Text>
          ) : null}
          {error ? <ErrorCard message={error} /> : null}
          <PrimaryButton
            tone="gold"
            label={car ? 'Save changes' : 'Add car'}
            loading={isSaving}
            onPress={handleSave}
          />
          {!car ? (
            <Text style={styles.note}>
              The office checks your car. Then add its registration, insurance
              and photos.
            </Text>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.page },
  flex: { flex: 1 },
  content: { padding: 18, gap: 18, ...wideColumn(18) },
  section: { gap: 10 },
  form: { gap: 14 },
  pair: { flexDirection: 'row', gap: 12 },
  types: { gap: 10, paddingVertical: 2, flexDirection: 'row' },
  type: {
    width: 150,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: COLORS.line,
    backgroundColor: COLORS.card,
    padding: 8,
  },
  typeSelected: {
    borderColor: COLORS.brand,
    backgroundColor: COLORS.brandTint,
  },
  typePhoto: {
    width: '100%',
    height: 78,
    borderRadius: 12,
    backgroundColor: COLORS.fill,
    marginBottom: 8,
  },
  typeName: { fontSize: 13.5, fontWeight: '700', color: COLORS.text },
  typeNameSelected: { color: COLORS.ink },
  typeMeta: { fontSize: 11.5, color: COLORS.muted, marginTop: 3 },
  typeSkeleton: { width: 150, height: 140, borderRadius: 18 },
  steppers: { paddingVertical: 4 },
  facilityHint: { fontSize: 13, lineHeight: 18, color: COLORS.muted },
  warning: {
    fontSize: 13,
    lineHeight: 19,
    color: '#B45309',
    backgroundColor: '#FFF4E0',
    borderRadius: 14,
    padding: 12,
  },
  note: {
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
    color: COLORS.muted,
  },
});

export default CarFormScreen;
