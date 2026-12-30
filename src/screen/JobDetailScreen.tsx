import React, {
  ComponentRef,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  AppState,
  Keyboard,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import KeepAwake from '@sayem314/react-native-keep-awake';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ApiError,
  dollarsToCents,
  formatClock,
  formatDateTime,
  formatDayLabel,
  formatFromNow,
  formatMoney,
} from '../api';
import {
  Charges,
  DriveStep,
  FinishPreview,
  InCarMethod,
  JobStatus,
  useAppConfigStore,
  useAuthStore,
  useDocumentsStore,
  useJobsStore,
} from '../store';
import MeetGreetCard, { meetGreetOf } from './MeetGreetCard';
import { InCarCard, MethodChoice, onlyMethod, PaidTripCard } from './collect';
import { CarPhotoStrip } from './DocumentParts';
import HandOffSheet from './HandOffSheet';
import { Pop, SOFT_LANDING } from './motion';
import LiveShareNotice from './LiveShareNotice';
import RouteMap from './RouteMap';
import {
  callNumber,
  Card,
  Field,
  initialsOf,
  JOB_STATUS_LABELS,
  JOB_TYPE_LABELS,
  jobTone,
  NavIcon,
  PAYMENT_METHOD_LABELS,
  openDirections,
  paidState,
  PhoneIcon,
  RatingStars,
  SectionTitle,
  StatusPill,
  textNumber,
} from './parts';
import {
  BottomSheet,
  Chip,
  COLORS,
  EnterView,
  ErrorCard,
  PageHeader,
  BUTTON_MAX_FONT_SCALE,
  Button,
  ButtonRow,
  PrimaryButton,
  Skeleton,
  wideColumn,
} from './ui';

const DRIVE_STEPS: { status: JobStatus; label: string }[] = [
  { status: 'accepted', label: 'Accepted' },
  { status: 'on_the_way', label: 'On the way' },
  { status: 'arrived', label: 'Arrived' },
  { status: 'on_board', label: 'On board' },
  { status: 'completed', label: 'Done' },
];

const STEP_LABELS: Partial<Record<DriveStep, string>> = {
  on_the_way: 'I am on the way',
  arrived: 'Arrived at pickup',
  on_board: 'Passenger on board',
};

const DECLINE_REASONS = [
  'I am not available at that time',
  'It is too far from me',
  'My car is not available',
];

const CHILD_SEAT_LABELS: Record<string, string> = {
  infant: 'Infant seat',
  toddler: 'Toddler seat',
  booster: 'Booster seat',
};

/** Accepted -> On the way -> Arrived -> On board -> Done, filling as it goes. */
const DriveProgress = ({ status }: { status: JobStatus }) => {
  const index = DRIVE_STEPS.findIndex(step => step.status === status);
  const fill = useRef(new Animated.Value(0)).current;
  const target = index <= 0 ? 0 : index / (DRIVE_STEPS.length - 1);
  useEffect(() => {
    Animated.timing(fill, {
      toValue: target,
      duration: 700,
      easing: SOFT_LANDING,
      useNativeDriver: true,
    }).start();
  }, [fill, target]);
  const [width, setWidth] = useState(0);

  if (index < 0) {
    return null;
  }
  return (
    <View style={styles.progress}>
      <View
        style={styles.progressTrack}
        onLayout={event => setWidth(event.nativeEvent.layout.width)}
      >
        <Animated.View
          style={[
            styles.progressFill,
            {
              width,
              transform: [
                {
                  translateX: fill.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-width, 0],
                  }),
                },
              ],
            },
          ]}
        />
      </View>
      <View style={styles.progressSteps}>
        {DRIVE_STEPS.map((step, i) => (
          <View key={step.status} style={styles.progressStep}>
            <Pop active={i === index}>
              <View
                style={[
                  styles.progressDot,
                  i <= index && styles.progressDotDone,
                  i === index && styles.progressDotNow,
                ]}
              />
            </Pop>
            <Text
              style={[
                styles.progressLabel,
                i === index && styles.progressLabelNow,
              ]}
              numberOfLines={1}
            >
              {step.label}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
};

/** Pickup dot, stop ring, drop-off square, joined by a line. */
type PlaceKind = 'pickup' | 'stop' | 'dropoff';

const PlaceRow = ({
  label,
  address,
  onNavigate,
  kind = 'pickup',
  joined = false,
}: {
  label: string;
  address: string;
  onNavigate: () => void;
  kind?: PlaceKind;
  /** Another place follows: draw the line down to it. */
  joined?: boolean;
}) => (
  <View style={styles.placeRow}>
    <View style={styles.placeRail}>
      <View
        style={[styles.placeLineTop, kind === 'pickup' && styles.placeLineOff]}
      />
      <View
        style={
          kind === 'pickup'
            ? styles.placeDot
            : kind === 'stop'
            ? styles.placeStop
            : styles.placeSquare
        }
      />
      {joined ? <View style={styles.placeLine} /> : null}
    </View>
    <View style={[styles.flex, styles.placeBody]}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{address}</Text>
    </View>
    <TouchableOpacity
      style={styles.roundButton}
      onPress={onNavigate}
      activeOpacity={0.8}
      accessibilityLabel={`Directions to ${label.toLowerCase()}`}
    >
      <NavIcon color={COLORS.brandDark} />
    </TouchableOpacity>
  </View>
);

const MoneyRow = ({
  label,
  amount,
  strong,
}: {
  label: string;
  amount: number;
  strong?: boolean;
}) => (
  <View style={styles.moneyRow}>
    <Text style={[styles.moneyText, strong && styles.moneyStrong]}>
      {label}
    </Text>
    <Text style={[styles.moneyText, strong && styles.moneyStrong]}>
      {formatMoney(amount)}
    </Text>
  </View>
);

/** A speech bubble (text the passenger). */
const MessageIcon = ({ color }: { color: string }) => (
  <View style={styles.msgIcon}>
    <View style={[styles.msgBubble, { borderColor: color }]} />
    <View style={[styles.msgTail, { borderTopColor: color }]} />
  </View>
);

/** Small grey fact under the passenger name: "2 passengers". */
const Fact = ({ text }: { text: string }) => (
  <Text style={styles.fact}>{text}</Text>
);

type Sheet =
  | 'decline'
  | 'finish'
  | 'no_show'
  | 'done'
  | 'pickup_code'
  | 'mark'
  | null;

/** The finish sheet: tolls and parking, then the money (guide 11g). */
type FinishStep = 'extras' | 'collect' | 'paid' | 'nothing';

/** error.details.remaining of amount_changed / payment_not_received. */
const detailsRemaining = (details: Record<string, unknown> | null) =>
  typeof details?.remaining === 'number' ? details.remaining : null;

/** The office's pickup code is 4 to 6 digits. */
const PICKUP_CODE = /^\d{4,6}$/;

const JobDetailScreen = ({
  jobId,
  onBack,
  onOpenJobs,
  onOpenChat,
}: {
  jobId: string;
  onBack: () => void;
  /** The job is no longer ours: go to the jobs list. */
  onOpenJobs?: () => void;
  /** Messages with the customer about this job. */
  onOpenChat?: () => void;
}) => {
  const insets = useSafeAreaInsets();
  const { timezone, currency, supportPhone, policy } = useAppConfigStore(
    state => state.config,
  );
  const job = useJobsStore(state => state.jobs[jobId] ?? null);
  const fetchJob = useJobsStore(state => state.fetchJob);
  const accept = useJobsStore(state => state.accept);
  const decline = useJobsStore(state => state.decline);
  const setStatus = useJobsStore(state => state.setStatus);
  const markPaymentReceived = useJobsStore(state => state.markPaymentReceived);
  const finishPreview = useJobsStore(state => state.finishPreview);

  const [loadError, setLoadError] = useState('');
  const [isGone, setIsGone] = useState(false);
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [reason, setReason] = useState(DECLINE_REASONS[0]);
  const [otherReason, setOtherReason] = useState('');
  const [tolls, setTolls] = useState('');
  const [parking, setParking] = useState('');
  const [note, setNote] = useState('');
  const [sheetError, setSheetError] = useState('');
  const [pickupCode, setPickupCode] = useState('');
  const [handOffOpen, setHandOffOpen] = useState(false);
  /** "Mark payment received": a new amount after amount_changed. */
  const [markAmount, setMarkAmount] = useState<number | null>(null);
  const [markMethod, setMarkMethod] = useState<InCarMethod | null>(null);
  /** Finishing: the preview, a new amount after amount_changed, the method. */
  const [finishStep, setFinishStep] = useState<FinishStep>('extras');
  const [preview, setPreview] = useState<FinishPreview | null>(null);
  const [payAmount, setPayAmount] = useState<number | null>(null);
  const [payMethod, setPayMethod] = useState<InCarMethod | null>(null);
  const myId = useAuthStore(state => state.account?.id ?? null);
  const myCars = useDocumentsStore(state => state.cars);
  const carsLoaded = useDocumentsStore(state => state.carsLoaded);
  const fetchCars = useDocumentsStore(state => state.fetchCars);
  const jobCarId = job?.car?.id ?? null;

  // The car's photos come with my cars (GET /me/cars): load them once.
  useEffect(() => {
    if (jobCarId && !carsLoaded) {
      fetchCars();
    }
  }, [jobCarId, carsLoaded, fetchCars]);

  const load = useCallback(async () => {
    try {
      await fetchJob(jobId);
      setLoadError('');
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 404) {
        setIsGone(true);
      } else {
        setLoadError(
          err instanceof Error ? err.message : 'Could not load the job.',
        );
      }
    }
  }, [fetchJob, jobId]);

  useEffect(() => {
    load();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        load();
      }
    });
    return () => sub.remove();
  }, [load]);

  // Position sharing runs by itself (src/location/liveTracking.ts): it follows
  // the job status in the store, so this screen has nothing to do for it.

  // The pickup-code box belongs to "arrived" only: close it if the office
  // moved the job on (or switched the code off) meanwhile.
  useEffect(() => {
    if (
      sheet === 'pickup_code' &&
      job &&
      (job.status !== 'arrived' || !job.needsPickupCode)
    ) {
      setSheet(null);
    }
  }, [sheet, job]);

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
        setIsGone(true);
      }
      setActionError(result.message);
    }
    return result.ok;
  };

  const handleDecline = async () => {
    const text = reason === 'other' ? otherReason.trim() : reason;
    if (text.length < 2) {
      setSheetError('Please tell the office why.');
      return;
    }
    setSheetError('');
    setBusy('decline');
    const result = await decline(jobId, text);
    setBusy(null);
    if (result.ok) {
      setSheet(null);
      onBack();
    } else {
      setSheetError(result.message);
    }
  };

  /** Tolls and parking in cents, or null when typed wrong. */
  const extrasCents = () => {
    const tollsCents = dollarsToCents(tolls);
    const parkingCents = dollarsToCents(parking);
    if (tollsCents === null || parkingCents === null) {
      setSheetError('Please enter amounts like 12.50');
      return null;
    }
    return { tolls: tollsCents, parking: parkingCents };
  };

  /** "completed", with the money received now when there is some. */
  const complete = async (payment?: {
    amount: number;
    method: InCarMethod;
  }) => {
    const extras = extrasCents();
    if (!extras) {
      return;
    }
    setSheetError('');
    Keyboard.dismiss();
    setBusy('completed');
    const result = await setStatus(jobId, 'completed', {
      ...extras,
      note: note.trim() || null,
      ...(payment ? { payment } : {}),
    });
    setBusy(null);
    if (result.ok) {
      setSheet('done');
      return;
    }
    const remaining = detailsRemaining(result.details);
    switch (result.code) {
      case 'payment_not_received':
      case 'amount_changed': {
        // Ask for the amount the API gives, never one worked out here.
        const inCar = job?.payment.inCar;
        const charges = result.details?.charges as Charges | undefined;
        setPreview(current =>
          current
            ? { ...current, charges: charges ?? current.charges }
            : inCar && charges
            ? {
                charges,
                amountsHidden: job?.payment.amountsHidden,
                toCollect: remaining ?? inCar.toCollect,
                received: inCar.received,
                remaining: remaining ?? inCar.remaining,
                methods: inCar.methods,
                required: inCar.required,
              }
            : current,
        );
        if (remaining !== null) {
          setPayAmount(remaining);
        }
        setPayMethod(
          current => current ?? (inCar ? onlyMethod(inCar.methods) : null),
        );
        setFinishStep('collect');
        if (result.code === 'amount_changed') {
          setSheetError(
            'The amount changed (extra time counts by the minute). Please check it again.',
          );
        }
        break;
      }
      case 'method_not_allowed':
        // The office changed the methods: reload and ask again.
        await load();
        await handleFinish();
        setSheetError(result.message);
        break;
      case 'not_found':
        setSheet(null);
        setIsGone(true);
        break;
      default:
        setSheetError(result.message);
    }
  };

  /**
   * "Complete job" after tolls and parking: money in the car is checked
   * first (finish-preview); card jobs with nothing to collect finish at once.
   */
  const handleFinish = async () => {
    const extras = extrasCents();
    if (!extras) {
      return;
    }
    if (!job?.payment.inCar) {
      await complete();
      return;
    }
    setSheetError('');
    Keyboard.dismiss();
    setBusy('completed');
    const result = await finishPreview(jobId, extras.tolls, extras.parking);
    setBusy(null);
    if (!result.ok) {
      if (result.code === 'not_found') {
        setSheet(null);
        setIsGone(true);
        return;
      }
      setSheetError(result.message);
      return;
    }
    const next = result.preview;
    setPreview(next);
    setPayAmount(null);
    setPayMethod(onlyMethod(next.methods));
    if (next.remaining > 0) {
      setFinishStep('collect');
    } else if (next.toCollect > 0) {
      setFinishStep('paid');
    } else if (next.amountsHidden) {
      setFinishStep('nothing');
    } else {
      await complete();
    }
  };

  /** "Received & finish trip": the amount shown and the method picked. */
  const handleReceivedAndFinish = () => {
    if (!preview) {
      return;
    }
    const method = payMethod ?? onlyMethod(preview.methods);
    if (!method) {
      setSheetError('Please choose cash or card machine.');
      return;
    }
    complete({ amount: payAmount ?? preview.remaining, method });
  };

  const openMark = () => {
    setMarkAmount(null);
    setMarkMethod(onlyMethod(job?.payment.inCar?.methods ?? []));
    openSheet('mark');
  };

  /** "Yes, received" (during the ride): amount = remaining shown. */
  const handleMark = async () => {
    const inCar = job?.payment.inCar;
    if (!inCar) {
      return;
    }
    const method = markMethod ?? onlyMethod(inCar.methods);
    if (!method) {
      setSheetError('Please choose cash or card machine.');
      return;
    }
    setSheetError('');
    setBusy('mark');
    const result = await markPaymentReceived(
      jobId,
      markAmount ?? inCar.remaining,
      method,
    );
    setBusy(null);
    if (result.ok) {
      setSheet(null);
      return;
    }
    switch (result.code) {
      case 'amount_changed': {
        const remaining = detailsRemaining(result.details);
        if (remaining !== null) {
          setMarkAmount(remaining);
        }
        setSheetError('The amount changed. Please check it again.');
        break;
      }
      case 'too_early_to_mark':
      case 'nothing_to_collect':
      case 'method_not_allowed':
      case 'trip_status_changed':
        // The reloaded job hides the button or shows the new amount.
        setSheet(null);
        setActionError(result.message);
        load();
        break;
      case 'not_found':
        setSheet(null);
        setIsGone(true);
        break;
      default:
        setSheetError(result.message);
    }
  };

  const handleNoShow = async () => {
    setSheetError('');
    Keyboard.dismiss();
    setBusy('no_show');
    const result = await setStatus(jobId, 'no_show', {
      note: note.trim() || null,
    });
    setBusy(null);
    if (result.ok) {
      setSheet(null);
    } else {
      setSheetError(result.message);
    }
  };

  /** "Passenger on board": with the office's pickup code when it asks for one. */
  const handleOnBoard = () => {
    if (job?.needsPickupCode) {
      setPickupCode('');
      openSheet('pickup_code');
      return;
    }
    run('on_board', async () => {
      const result = await setStatus(jobId, 'on_board');
      // The office switched the code on after the last reload.
      if (!result.ok && result.code === 'pickup_code_required') {
        setPickupCode('');
        openSheet('pickup_code');
        return { ok: true as const };
      }
      return result;
    });
  };

  const handlePickupCode = async () => {
    const code = pickupCode.trim();
    if (!PICKUP_CODE.test(code)) {
      setSheetError('Please enter the 4 to 6 digit code.');
      return;
    }
    setSheetError('');
    setBusy('on_board');
    const result = await setStatus(jobId, 'on_board', { code });
    setBusy(null);
    if (result.ok) {
      Keyboard.dismiss();
      setSheet(null);
      return;
    }
    switch (result.code) {
      case 'pickup_code_wrong':
        setPickupCode('');
        setSheetError(
          'This code is not right. Please check it with the passenger.',
        );
        break;
      case 'trip_status_changed':
        // The office may have moved it on: the store reloads the job.
        Keyboard.dismiss();
        setSheet(null);
        setActionError(result.message);
        break;
      case 'not_found':
        setSheet(null);
        setIsGone(true);
        break;
      default:
        setSheetError(result.message);
    }
  };

  // The drive starts: the map is at the top, so show the top.
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const isOnTheWay = job?.status === 'on_the_way';
  useEffect(() => {
    if (isOnTheWay) {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    }
  }, [isOnTheWay]);

  const openSheet = (next: Sheet) => {
    setSheetError('');
    setNote('');
    if (next === 'finish') {
      setFinishStep('extras');
      setPreview(null);
      setPayAmount(null);
    }
    setSheet(next);
  };

  if (isGone) {
    return (
      <View style={styles.root}>
        <PageHeader title="Job" onBack={onBack} />
        <EnterView fromY={16} style={[styles.gone, wideColumn(24)]}>
          <Text style={styles.goneTitle}>This job is no longer yours</Text>
          <Text style={styles.goneText}>
            The office cancelled it or gave it to another chauffeur.
          </Text>
          <PrimaryButton
            label="Back to my jobs"
            onPress={onOpenJobs ?? onBack}
          />
        </EnterView>
      </View>
    );
  }

  const actions = job?.actions ?? [];
  const slideStep = (['on_the_way', 'arrived', 'on_board'] as DriveStep[]).find(
    step => actions.includes(step),
  );
  const tooEarly =
    slideStep === 'on_the_way' &&
    job &&
    new Date(job.canStartFrom).getTime() > Date.now();
  const noShowFrom = job
    ? new Date(
        new Date(job.pickupAt).getTime() + policy.noShowAfterMinutes * 60000,
      )
    : null;
  const hasActionBar =
    actions.includes('accept') ||
    Boolean(slideStep) ||
    actions.includes('completed');

  const statusLabel = job
    ? job.bookingCancelled
      ? 'Cancelled by the customer or office'
      : JOB_STATUS_LABELS[job.status]
    : '';

  const inCar = job?.payment.inCar ?? null;
  /** Paid to the office: the green card, unless there is cash to collect. */
  const paid = job ? paidState(job.payment) : null;
  /** The office does not show the money: no amounts except inCar. */
  const amountsHidden = job?.payment.amountsHidden ?? false;
  const markShown = markAmount ?? inCar?.remaining ?? 0;
  const payShown = payAmount ?? preview?.remaining ?? 0;

  /** The drive is on and it is mine: map help, screen stays on. */
  const isDriving = Boolean(
    job &&
      ['on_the_way', 'arrived', 'on_board'].includes(job.status) &&
      !job.bookingCancelled &&
      job.team?.mine !== false,
  );
  /** Done, no-show or cancelled: no more calls or texts from here. */
  const isOver = job
    ? job.status === 'completed' ||
      job.status === 'no_show' ||
      job.status === 'cancelled' ||
      job.bookingCancelled
    : false;
  const carDocuments = myCars.find(car => car.id === jobCarId)?.documents ?? [];

  const chat =
    onOpenChat && job?.chat && (job.chat.open || job.chat.messages > 0)
      ? job.chat
      : null;
  // Calls and texts only while the job is still on.
  const canCall = Boolean(job?.passenger.phone) && !isOver;
  /** Message and call side by side: on the passenger card and the full map. */
  const renderContact = (before?: () => void) =>
    chat || canCall ? (
      <ButtonRow style={styles.contactRow}>
        {chat ? (
          <Button
            size="sm"
            variant="secondary"
            label={chat.open ? 'Message' : 'View messages'}
            accessibilityLabel={`${
              chat.open ? 'Message the passenger' : 'View messages'
            }${chat.unread > 0 ? `, ${chat.unread} unread` : ''}`}
            icon={
              chat.unread > 0 ? (
                <View style={styles.chatBadge}>
                  <Text
                    style={styles.chatBadgeText}
                    maxFontSizeMultiplier={BUTTON_MAX_FONT_SCALE}
                  >
                    {chat.unread > 99 ? '99+' : chat.unread}
                  </Text>
                </View>
              ) : (
                <MessageIcon color={COLORS.brandDark} />
              )
            }
            onPress={() => {
              before?.();
              onOpenChat?.();
            }}
          />
        ) : canCall ? (
          // No chat for this job: a text message instead.
          <Button
            size="sm"
            variant="secondary"
            label="Message"
            accessibilityLabel="Text the passenger"
            icon={<MessageIcon color={COLORS.brandDark} />}
            onPress={() => textNumber(job?.passenger.phone)}
          />
        ) : null}
        {canCall ? (
          <Button
            size="sm"
            variant="dark"
            label="Call"
            accessibilityLabel="Call the passenger"
            icon={<PhoneIcon color="#FFFFFF" />}
            onPress={() => callNumber(job?.passenger.phone)}
          />
        ) : null}
      </ButtonRow>
    ) : null;
  /** Map and places: at the top while driving, else below the passenger. */
  const renderRoute = (shown: NonNullable<typeof job>) => (
    <Card>
      <Text style={styles.label}>ROUTE</Text>
      {isDriving ? (
        <>
          {/* The phone must not lock while the map is needed. */}
          <KeepAwake />
          <LiveShareNotice jobId={shown.id} />
        </>
      ) : null}
      <RouteMap
        jobId={shown.id}
        pickup={shown.pickup}
        stops={shown.stops}
        stopsDone={shown.stopsDone ?? 0}
        canDrive={isDriving}
        dropoff={shown.dropoff}
        status={shown.status}
        pickupAt={shown.pickupAt}
        passenger={`${shown.passenger.name} · ${shown.passengers} passenger${
          shown.passengers === 1 ? '' : 's'
        }${meetGreetOf(shown) ? ' · Meet & Greet' : ''}`}
        contact={renderContact}
      />
      <PlaceRow
        label="PICKUP"
        address={shown.pickup.address}
        onNavigate={() => openDirections(shown.pickup)}
        kind="pickup"
        joined={shown.stops.length > 0 || Boolean(shown.dropoff)}
      />
      {shown.flight ? (
        <View style={styles.flight}>
          <Text style={styles.flightText}>
            Flight {shown.flight.airline ? `${shown.flight.airline} ` : ''}
            {shown.flight.number}
          </Text>
        </View>
      ) : null}
      {shown.stops.map((stop, index) => (
        <PlaceRow
          key={`${stop.address}-${index}`}
          label={`STOP ${index + 1}`}
          address={stop.address}
          onNavigate={() => openDirections(stop)}
          kind="stop"
          joined={index < shown.stops.length - 1 || Boolean(shown.dropoff)}
        />
      ))}
      {shown.dropoff ? (
        <PlaceRow
          label="DROP-OFF"
          address={shown.dropoff.address}
          onNavigate={() => openDirections(shown.dropoff!)}
          kind="dropoff"
        />
      ) : (
        <Text style={styles.meta}>
          Hourly hire{shown.hours ? ` · ${shown.hours} hours` : ''}: the
          passenger tells you where to go.
        </Text>
      )}
    </Card>
  );
  /** A team member's job: the Lead who gave it (never myself). */
  const lead =
    job?.team?.lead && job.team.lead.id !== myId ? job.team.lead : null;

  // Until the passenger is in the car; after that the tag is enough.
  const showMeetGreet =
    job !== null &&
    !isOver &&
    job.status !== 'on_board' &&
    meetGreetOf(job) !== null;

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <PageHeader
        title={job?.bookingNumber ?? 'Job'}
        eyebrow={job ? JOB_TYPE_LABELS[job.type] : undefined}
        onBack={onBack}
      />
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[
          styles.content,
          wideColumn(18),
          {
            paddingBottom:
              Math.max(insets.bottom, 20) +
              (hasActionBar ? (tooEarly ? 150 : 120) : 24),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {loadError && !job ? (
          <ErrorCard message={loadError} onAction={load} />
        ) : null}
        {!job && !loadError ? (
          <>
            <Skeleton style={styles.skeletonTall} />
            <Skeleton style={styles.skeletonShort} />
            <Skeleton style={styles.skeletonShort} />
          </>
        ) : null}

        {job ? (
          <EnterView fromY={18} style={styles.sections}>
            {isDriving ? renderRoute(job) : null}
            {showMeetGreet ? <MeetGreetCard job={job} /> : null}
            <View
              style={[
                styles.hero,
                job.bookingCancelled && styles.heroCancelled,
              ]}
            >
              <View style={styles.rowBetween}>
                <StatusPill
                  label={statusLabel}
                  tone={jobTone(job.status, job.bookingCancelled)}
                />
                {job.legs > 1 ? (
                  <Text style={styles.leg}>
                    Leg {job.leg} of {job.legs}
                  </Text>
                ) : null}
              </View>
              <Text style={styles.heroDay}>
                {formatDayLabel(job.pickupAt, timezone)}
              </Text>
              <Text style={styles.heroTime}>
                {formatClock(job.pickupAt, timezone)}
              </Text>
              <Text style={styles.heroMeta}>
                Pickup {formatFromNow(job.pickupAt)}
              </Text>
              {job.distanceKm || job.durationMinutes || job.hours ? (
                <View style={styles.heroChips}>
                  {job.distanceKm ? (
                    <Text style={styles.heroChip}>
                      {Math.round(job.distanceKm)} km
                    </Text>
                  ) : null}
                  {job.durationMinutes ? (
                    <Text style={styles.heroChip}>
                      ~{Math.round(job.durationMinutes)} min
                    </Text>
                  ) : null}
                  {job.hours ? (
                    <Text style={styles.heroChip}>{job.hours} h hire</Text>
                  ) : null}
                </View>
              ) : null}
              {paid ? (
                // The green card sits under this box.
                job.bookingCancelled ? (
                  <Text style={styles.nothingToCollect}>
                    {paid.tag} · Nothing to collect
                  </Text>
                ) : null
              ) : inCar ? (
                // Guide 11g: the "Collect" card sits under this box.
                inCar.status === 'nothing' ? (
                  <Text style={styles.nothingToCollect}>
                    {job.payment.method === 'invoice'
                      ? 'Company invoice · Nothing to collect'
                      : job.payment.method === 'card'
                      ? 'Paid by card · Nothing to collect'
                      : 'Nothing to collect'}
                  </Text>
                ) : null
              ) : job.payment.method === 'invoice' ? (
                <Text style={styles.paidByCard}>
                  Company invoice · Nothing to collect
                </Text>
              ) : job.payment.collectTotal > 0 ? (
                <View style={styles.collect}>
                  <Text style={styles.collectLabel}>
                    {job.payment.method === 'in_car'
                      ? 'COLLECT · PAY IN CAR (CARD OR CASH)'
                      : 'COLLECT IN CASH'}
                  </Text>
                  <Text style={styles.collectAmount}>
                    {formatMoney(job.payment.collectTotal)} {currency}
                  </Text>
                </View>
              ) : job.payment.method === 'card' ? (
                <Text style={styles.paidByCard}>Paid by card</Text>
              ) : null}
              {job.status === 'completed' && job.rating ? (
                <View style={styles.ratingRow}>
                  <Text style={styles.ratingLabel}>Customer rating</Text>
                  <RatingStars stars={job.rating.stars} size={17} />
                </View>
              ) : null}
              {!job.bookingCancelled ? (
                <DriveProgress status={job.status} />
              ) : null}
            </View>

            {inCar && !job.bookingCancelled ? (
              <InCarCard
                inCar={inCar}
                timezone={timezone}
                onMark={openMark}
                disabled={busy !== null}
              />
            ) : null}
            {paid && !job.bookingCancelled ? (
              <PaidTripCard title={paid.title} big={paid.big} />
            ) : null}

            {job.answerBy && actions.includes('accept') ? (
              <Text style={styles.answerBy}>
                Please answer by {formatDateTime(job.answerBy, timezone)}. The
                office is alerted if you do not.
              </Text>
            ) : null}

            {actionError ? (
              <ErrorCard
                message={actionError}
                onAction={load}
                actionLabel="Reload"
              />
            ) : null}

            {lead ? (
              <Card>
                <View style={styles.passengerRow}>
                  <View style={styles.flex}>
                    <Text style={styles.label}>TEAM JOB</Text>
                    <Text style={styles.value}>From your Lead {lead.name}</Text>
                  </View>
                  {lead.phone && !isOver ? (
                    <TouchableOpacity
                      style={[styles.roundButton, styles.roundButtonDark]}
                      onPress={() => callNumber(lead.phone)}
                      accessibilityRole="button"
                      accessibilityLabel="Call your Lead"
                    >
                      <PhoneIcon color="#FFFFFF" />
                    </TouchableOpacity>
                  ) : null}
                </View>
              </Card>
            ) : null}

            {actions.includes('hand_off') ? (
              <Button
                label="Give to team member"
                disabled={busy !== null}
                onPress={() => setHandOffOpen(true)}
              />
            ) : null}

            <Card>
              <Text style={styles.label}>PASSENGER</Text>
              <View style={styles.passengerRow}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {initialsOf(job.passenger.name)}
                  </Text>
                </View>
                <View style={styles.flex}>
                  <Text style={styles.passengerName} numberOfLines={2}>
                    {job.passenger.name}
                  </Text>
                </View>
              </View>
              <View style={styles.facts}>
                <Fact
                  text={`${job.passengers} passenger${
                    job.passengers === 1 ? '' : 's'
                  }`}
                />
                <Fact
                  text={`${job.suitcases} suitcase${
                    job.suitcases === 1 ? '' : 's'
                  }`}
                />
                <Fact
                  text={`${job.carryOns} carry-on${
                    job.carryOns === 1 ? '' : 's'
                  }`}
                />
              </View>
              {!job.passenger.phone && actions.includes('accept') ? (
                <Text style={styles.hint}>
                  The phone number shows after you accept.
                </Text>
              ) : null}
              {renderContact()}
              <View style={styles.tags}>
                {meetGreetOf(job) ? (
                  <StatusPill label="Meet & greet" tone="gold" />
                ) : null}
                {job.airportPickup ? (
                  <StatusPill label="Airport pickup" tone="dark" />
                ) : null}
                {job.childSeats.map(seat => (
                  <StatusPill
                    key={seat.type}
                    label={`${seat.count} × ${
                      CHILD_SEAT_LABELS[seat.type] ?? seat.type
                    }`}
                    tone="warning"
                  />
                ))}
              </View>
              {job.nameSign && !showMeetGreet ? (
                <View style={styles.sign}>
                  <Text style={styles.label}>NAME SIGN</Text>
                  <Text style={styles.signText}>{job.nameSign}</Text>
                </View>
              ) : null}
            </Card>

            {isDriving ? null : renderRoute(job)}

            {job.notes ? (
              <Card style={styles.noteCard}>
                <Text style={styles.label}>NOTES FROM THE BOOKING</Text>
                <Text style={styles.notes}>{job.notes}</Text>
              </Card>
            ) : null}

            {job.car ? (
              <Card style={styles.carCard}>
                <Text style={styles.label}>YOUR CAR FOR THIS JOB</Text>
                <CarPhotoStrip documents={carDocuments} />
                <View style={styles.carRow}>
                  <View style={styles.flex}>
                    <Text style={styles.carName} numberOfLines={2}>
                      {job.car.year} {job.car.make} {job.car.model}
                    </Text>
                    <Text style={styles.meta}>
                      {[job.car.colour, job.car.vehicleType?.name]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                  {job.car.plate ? (
                    <View style={styles.plate}>
                      <Text style={styles.plateText}>{job.car.plate}</Text>
                    </View>
                  ) : null}
                </View>
              </Card>
            ) : null}

            {amountsHidden ? null : (
              <View style={styles.section}>
                <SectionTitle>PAYMENT</SectionTitle>
                <Card>
                  <View style={styles.rowBetween}>
                    <Text style={styles.value}>
                      {PAYMENT_METHOD_LABELS[job.payment.method] ?? 'Card'}
                    </Text>
                    {job.payment.fare !== null ? (
                      <Text style={styles.meta}>
                        Booking {formatMoney(job.payment.fare)} {currency}
                      </Text>
                    ) : null}
                  </View>
                  {job.payment.lines.map((line, index) => (
                    <MoneyRow
                      key={`${line.code}-${index}`}
                      label={`${line.label}${
                        line.quantity > 1 ? ` × ${line.quantity}` : ''
                      }${line.code === 'tax_included' ? ' (included)' : ''}`}
                      amount={line.amount}
                    />
                  ))}
                  {job.charges ? (
                    <View style={styles.charges}>
                      <Text style={styles.label}>AFTER-TRIP CHARGES</Text>
                      {job.charges.waitingFee ? (
                        <MoneyRow
                          label={`Waiting (${job.charges.waitingMinutes} min)`}
                          amount={job.charges.waitingFee}
                        />
                      ) : null}
                      {job.charges.overtimeFee ? (
                        <MoneyRow
                          label={`Extra time (${job.charges.overtimeMinutes} min)`}
                          amount={job.charges.overtimeFee}
                        />
                      ) : null}
                      {job.charges.tolls ? (
                        <MoneyRow label="Tolls" amount={job.charges.tolls} />
                      ) : null}
                      {job.charges.parking ? (
                        <MoneyRow
                          label="Parking"
                          amount={job.charges.parking}
                        />
                      ) : null}
                      {job.charges.noShowFee ? (
                        <MoneyRow
                          label="No-show fee"
                          amount={job.charges.noShowFee}
                        />
                      ) : null}
                      <MoneyRow
                        label="Charges total"
                        amount={job.charges.total}
                      />
                    </View>
                  ) : null}
                  <View style={styles.totalBox}>
                    {job.payment.collectFare > 0 ? (
                      <MoneyRow
                        label="Fare to collect"
                        amount={job.payment.collectFare}
                      />
                    ) : null}
                    {job.payment.collectCharges > 0 ? (
                      <MoneyRow
                        label="Charges to collect"
                        amount={job.payment.collectCharges}
                      />
                    ) : null}
                    <MoneyRow
                      label={`Collect (${currency})`}
                      amount={job.payment.collectTotal}
                      strong
                    />
                  </View>
                </Card>
              </View>
            )}

            {job.note ? (
              <Card>
                <Text style={styles.label}>YOUR NOTE</Text>
                <Text style={styles.notes}>{job.note}</Text>
              </Card>
            ) : null}

            {actions.includes('no_show') ? (
              <Button
                variant="text"
                tone="danger"
                label="Passenger did not show up"
                onPress={() => openSheet('no_show')}
              />
            ) : null}
            {actions.includes('decline') && !actions.includes('accept') ? (
              <Button
                variant="text"
                tone="danger"
                label="I can’t do this job"
                onPress={() => openSheet('decline')}
              />
            ) : null}
            {supportPhone ? (
              <Button
                variant="text"
                label={`Call the office · ${supportPhone}`}
                onPress={() => callNumber(supportPhone)}
              />
            ) : null}
          </EnterView>
        ) : null}
      </ScrollView>

      {job && hasActionBar ? (
        <EnterView
          key={actions.join(',')}
          fromY={60}
          style={[
            styles.actionBar,
            { paddingBottom: Math.max(insets.bottom, 14) + 4 },
          ]}
        >
          <View style={[styles.actionColumn, wideColumn()]}>
            {actions.includes('accept') ? (
              <ButtonRow>
                <Button
                  variant="secondary"
                  tone="danger"
                  label="Decline"
                  disabled={busy !== null}
                  onPress={() => openSheet('decline')}
                />
                <Button
                  label="Accept job"
                  loading={busy === 'accept'}
                  disabled={busy !== null && busy !== 'accept'}
                  onPress={() => run('accept', () => accept(jobId))}
                />
              </ButtonRow>
            ) : slideStep ? (
              <>
                {tooEarly ? (
                  <Text style={styles.barHint}>
                    You can start from{' '}
                    {formatDateTime(job.canStartFrom, timezone)}
                  </Text>
                ) : null}
                <Button
                  fullWidth
                  label={STEP_LABELS[slideStep] ?? 'Continue'}
                  loading={busy === slideStep}
                  disabled={busy !== null || sheet === 'pickup_code'}
                  onPress={() =>
                    slideStep === 'on_board'
                      ? handleOnBoard()
                      : run(slideStep, () => setStatus(jobId, slideStep))
                  }
                />
              </>
            ) : actions.includes('completed') ? (
              <Button
                fullWidth
                label="Finish job"
                loading={busy === 'completed'}
                onPress={() => openSheet('finish')}
              />
            ) : null}
          </View>
        </EnterView>
      ) : null}

      <BottomSheet
        visible={sheet === 'decline'}
        onBack={() => setSheet(null)}
        scroll
      >
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Decline this job?</Text>
          <Text style={styles.sheetText}>
            The job goes back to the office. Please tell them why.
          </Text>
          <View style={styles.reasons}>
            {DECLINE_REASONS.map(item => (
              <Chip
                key={item}
                label={item}
                selected={reason === item}
                onPress={() => setReason(item)}
              />
            ))}
            <Chip
              label="Other reason"
              selected={reason === 'other'}
              onPress={() => setReason('other')}
            />
          </View>
          {reason === 'other' ? (
            <TextInput
              style={styles.sheetInput}
              value={otherReason}
              onChangeText={setOtherReason}
              placeholder="Your reason"
              placeholderTextColor={COLORS.placeholder}
              maxLength={255}
              autoFocus
            />
          ) : null}
          {sheetError ? <ErrorCard message={sheetError} /> : null}
          <PrimaryButton
            tone="danger"
            label="Decline job"
            loading={busy === 'decline'}
            onPress={handleDecline}
          />
          <Button
            variant="text"
            size="sm"
            label="Keep the job"
            onPress={() => setSheet(null)}
          />
        </View>
      </BottomSheet>

      <BottomSheet
        visible={sheet === 'pickup_code'}
        scroll
        onBack={() => {
          Keyboard.dismiss();
          setSheet(null);
        }}
      >
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Pickup code</Text>
          <Text style={styles.sheetText}>
            Ask the passenger for the code shown in their Valiant app.
          </Text>
          {sheet === 'pickup_code' ? (
            <TextInput
              style={styles.codeInput}
              value={pickupCode}
              onChangeText={text => {
                setPickupCode(text.replace(/[^0-9]/g, '').slice(0, 6));
                if (sheetError) {
                  setSheetError('');
                }
              }}
              placeholder="••••"
              placeholderTextColor={COLORS.placeholder}
              keyboardType="number-pad"
              inputMode="numeric"
              textContentType="oneTimeCode"
              autoComplete="off"
              maxLength={6}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={handlePickupCode}
              accessibilityLabel="Pickup code"
            />
          ) : null}
          {sheetError ? <ErrorCard message={sheetError} /> : null}
          <PrimaryButton
            tone="gold"
            label="Start ride"
            loading={busy === 'on_board'}
            disabled={pickupCode.length < 4}
            onPress={handlePickupCode}
          />
          {supportPhone ? (
            <Button
              variant="text"
              size="sm"
              label="Passenger can’t open the app? Call the office"
              onPress={() => callNumber(supportPhone)}
            />
          ) : null}
        </View>
      </BottomSheet>

      <BottomSheet
        visible={sheet === 'finish'}
        onBack={() => setSheet(null)}
        scroll
      >
        {finishStep === 'collect' && preview ? (
          <View style={styles.sheet}>
            <Text style={styles.sheetText}>Collect from the passenger</Text>
            <Text
              style={styles.collectBig}
              accessibilityLabel={`Collect ${formatMoney(payShown)}`}
            >
              Collect {formatMoney(payShown)}
            </Text>
            <View style={styles.totalBox}>
              {preview.amountsHidden ? null : (
                <>
                  {preview.charges.waitingFee > 0 ? (
                    <MoneyRow
                      label={`Waiting (${preview.charges.waitingMinutes} min)`}
                      amount={preview.charges.waitingFee}
                    />
                  ) : null}
                  {preview.charges.overtimeFee > 0 ? (
                    <MoneyRow
                      label={`Extra time (${preview.charges.overtimeMinutes} min)`}
                      amount={preview.charges.overtimeFee}
                    />
                  ) : null}
                  {preview.charges.tolls > 0 ? (
                    <MoneyRow label="Tolls" amount={preview.charges.tolls} />
                  ) : null}
                  {preview.charges.parking > 0 ? (
                    <MoneyRow
                      label="Parking"
                      amount={preview.charges.parking}
                    />
                  ) : null}
                </>
              )}
              {preview.toCollect > 0 ? (
                <MoneyRow
                  label={
                    preview.amountsHidden
                      ? 'Total to collect'
                      : 'Total for this trip'
                  }
                  amount={preview.toCollect}
                />
              ) : null}
              {preview.received > 0 ? (
                <MoneyRow label="Already received" amount={preview.received} />
              ) : null}
            </View>
            {preview.methods.length > 1 ? (
              <MethodChoice
                methods={preview.methods}
                value={payMethod}
                onChange={setPayMethod}
              />
            ) : null}
            {sheetError ? <ErrorCard message={sheetError} /> : null}
            <PrimaryButton
              tone="gold"
              label="Received & finish trip"
              loading={busy === 'completed'}
              disabled={
                preview.methods.length > 1 && !payMethod && busy === null
              }
              onPress={handleReceivedAndFinish}
            />
            {!preview.required ? (
              <Button
                variant="text"
                size="sm"
                label="Finish without payment"
                disabled={busy !== null}
                onPress={() => complete()}
              />
            ) : null}
            <Button
              variant="text"
              size="sm"
              label="Change tolls or parking"
              disabled={busy !== null}
              onPress={() => {
                setSheetError('');
                setFinishStep('extras');
              }}
            />
          </View>
        ) : finishStep === 'paid' && preview ? (
          <View style={styles.sheet}>
            <Text style={[styles.paidCheck, styles.center]}>
              Paid ✓ {formatMoney(preview.received)}
            </Text>
            <Text style={[styles.sheetText, styles.center]}>
              Nothing more to collect.
            </Text>
            {sheetError ? <ErrorCard message={sheetError} /> : null}
            <PrimaryButton
              tone="gold"
              label="Finish trip"
              loading={busy === 'completed'}
              onPress={() => complete()}
            />
          </View>
        ) : finishStep === 'nothing' ? (
          <View style={styles.sheet}>
            <Text style={[styles.sheetTitle, styles.center]}>
              Nothing to collect. Finish the trip.
            </Text>
            {sheetError ? <ErrorCard message={sheetError} /> : null}
            <PrimaryButton
              tone="gold"
              label="Finish trip"
              loading={busy === 'completed'}
              onPress={() => complete()}
            />
            <Button
              variant="text"
              size="sm"
              label="Change tolls or parking"
              disabled={busy !== null}
              onPress={() => {
                setSheetError('');
                setFinishStep('extras');
              }}
            />
          </View>
        ) : (
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>Finish the job</Text>
            <Text style={styles.sheetText}>
              Did you pay any tolls or parking? They are added to the bill.
            </Text>
            <View style={styles.pair}>
              <Field
                style={styles.flex}
                label="Tolls ($)"
                value={tolls}
                onChangeText={setTolls}
                keyboardType="decimal-pad"
                placeholder="0.00"
              />
              <Field
                style={styles.flex}
                label="Parking ($)"
                value={parking}
                onChangeText={setParking}
                keyboardType="decimal-pad"
                placeholder="0.00"
              />
            </View>
            <Field
              label="Note for the office (optional)"
              value={note}
              onChangeText={setNote}
              maxLength={500}
              placeholder="Anything they should know"
            />
            {sheetError ? <ErrorCard message={sheetError} /> : null}
            <PrimaryButton
              tone="gold"
              label="Complete job"
              loading={busy === 'completed'}
              onPress={handleFinish}
            />
          </View>
        )}
      </BottomSheet>

      <BottomSheet
        visible={sheet === 'mark' && Boolean(inCar)}
        onBack={() => setSheet(null)}
        scroll
      >
        {inCar ? (
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>
              Did you receive {formatMoney(markShown)}?
            </Text>
            <Text style={styles.sheetText}>
              {inCar.methods.length > 1
                ? 'How did the passenger pay?'
                : 'Mark it only once you have the money.'}
            </Text>
            {inCar.methods.length > 1 ? (
              <MethodChoice
                methods={inCar.methods}
                value={markMethod}
                onChange={setMarkMethod}
              />
            ) : null}
            {sheetError ? <ErrorCard message={sheetError} /> : null}
            <PrimaryButton
              tone="gold"
              label="Yes, received"
              loading={busy === 'mark'}
              disabled={
                inCar.methods.length > 1 && !markMethod && busy === null
              }
              onPress={handleMark}
            />
            <Button
              variant="text"
              size="sm"
              label="Not yet"
              onPress={() => setSheet(null)}
            />
          </View>
        ) : null}
      </BottomSheet>

      <BottomSheet
        visible={sheet === 'no_show'}
        onBack={() => setSheet(null)}
        scroll
      >
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Passenger did not show up?</Text>
          <Text style={styles.sheetText}>
            {noShowFrom && noShowFrom.getTime() > Date.now()
              ? `You can mark a no-show from ${formatDateTime(
                  noShowFrom.toISOString(),
                  timezone,
                )} (${policy.noShowAfterMinutes} min after pickup time).`
              : 'The office will be told. Please say what happened.'}
          </Text>
          <Field
            label="What happened"
            value={note}
            onChangeText={setNote}
            maxLength={500}
            placeholder="Waited at the door, called twice, no answer"
          />
          {sheetError ? <ErrorCard message={sheetError} /> : null}
          <PrimaryButton
            tone="danger"
            label="Mark as no-show"
            loading={busy === 'no_show'}
            onPress={handleNoShow}
          />
          <Button
            variant="text"
            size="sm"
            label="Keep waiting"
            onPress={() => setSheet(null)}
          />
        </View>
      </BottomSheet>

      <BottomSheet
        visible={sheet === 'done'}
        onBack={() => setSheet(null)}
        scroll
      >
        {job ? (
          <View style={styles.sheet}>
            <Pop active={sheet === 'done'} style={styles.doneBadge}>
              <View style={styles.doneCheck} />
            </Pop>
            <Text style={[styles.sheetTitle, styles.center]}>
              Job completed
            </Text>
            {inCar?.status === 'received' ? (
              <Text style={[styles.paidCheck, styles.center]}>
                Received ✓ {formatMoney(inCar.received)}
              </Text>
            ) : inCar?.status === 'to_collect' ? (
              <>
                <Text style={[styles.sheetText, styles.center]}>
                  Please collect from the passenger
                </Text>
                <Text style={styles.doneAmount}>
                  {formatMoney(inCar.remaining)} {currency}
                </Text>
              </>
            ) : !inCar &&
              job.payment.method !== 'invoice' &&
              job.payment.collectTotal > 0 ? (
              <>
                <Text style={[styles.sheetText, styles.center]}>
                  {job.payment.method === 'in_car'
                    ? 'Please collect from the passenger (card or cash)'
                    : 'Please collect from the passenger'}
                </Text>
                <Text style={styles.doneAmount}>
                  {formatMoney(job.payment.collectTotal)} {currency}
                </Text>
              </>
            ) : (
              <Text style={[styles.sheetText, styles.center]}>
                {paid
                  ? `${paid.title}${
                      paid.big ? '' : '.'
                    } Nothing to collect. Thank you for driving!`
                  : job.payment.method === 'invoice'
                  ? 'Company invoice. Nothing to collect. Thank you for driving!'
                  : job.payment.method === 'card'
                  ? 'Paid by card. Nothing to collect. Thank you for driving!'
                  : 'Nothing to collect. Thank you for driving!'}
              </Text>
            )}
            {!amountsHidden && job.charges && job.charges.total > 0 ? (
              <Text style={[styles.meta, styles.center]}>
                Includes {formatMoney(job.charges.total)} after-trip charges.
              </Text>
            ) : null}
            <PrimaryButton
              label="Done"
              onPress={() => {
                setSheet(null);
                onBack();
              }}
            />
          </View>
        ) : null}
      </BottomSheet>

      <HandOffSheet
        visible={handOffOpen}
        jobId={jobId}
        onClose={() => setHandOffOpen(false)}
        onDone={() => {
          setHandOffOpen(false);
          onBack();
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.page },
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  content: { padding: 18, gap: 14 },
  sections: { gap: 14 },
  section: { gap: 10 },
  skeletonTall: { height: 220, borderRadius: 22 },
  skeletonShort: { height: 120, borderRadius: 20 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  // The same dark card as "on duty" on the home screen.
  hero: {
    backgroundColor: COLORS.brand,
    backgroundImage:
      'linear-gradient(150deg, #2C2C32 0%, #1C1C21 60%, #141417 100%)',
    borderWidth: 1,
    borderColor: COLORS.brand,
    borderRadius: 24,
    padding: 20,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.14,
    shadowRadius: 18,
    elevation: 6,
  },
  heroCancelled: { borderWidth: 1.5, borderColor: '#F87171' },
  leg: { fontSize: 12.5, fontWeight: '700', color: COLORS.goldLight },
  heroDay: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.3,
    color: COLORS.goldLight,
    marginTop: 16,
  },
  heroTime: {
    fontSize: 38,
    fontWeight: '800',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  heroMeta: { fontSize: 13, color: '#D9D6CF', marginTop: 2 },
  heroChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  heroChip: {
    fontSize: 12,
    fontWeight: '700',
    color: '#F4EFE6',
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 10,
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  collect: {
    marginTop: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(237, 205, 130, 0.35)',
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  collectLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1.3,
    color: COLORS.goldLight,
  },
  nothingToCollect: {
    marginTop: 14,
    fontSize: 13,
    fontWeight: '600',
    color: '#D9D6CF',
  },
  collectBig: {
    fontSize: 34,
    fontWeight: '800',
    color: COLORS.ink,
    fontVariant: ['tabular-nums'],
  },
  paidCheck: { fontSize: 24, fontWeight: '800', color: COLORS.success },
  paidByCard: {
    marginTop: 14,
    alignSelf: 'flex-start',
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.goldLight,
  },
  ratingRow: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  ratingLabel: { fontSize: 12.5, fontWeight: '600', color: '#D9D6CF' },
  collectAmount: {
    fontSize: 22,
    fontWeight: '800',
    color: '#FFFFFF',
    marginTop: 2,
  },
  progress: { marginTop: 20 },
  progressTrack: {
    position: 'absolute',
    left: 30,
    right: 30,
    top: 6,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    overflow: 'hidden',
  },
  progressFill: { height: 3, backgroundColor: COLORS.goldLight },
  progressSteps: { flexDirection: 'row', justifyContent: 'space-between' },
  progressStep: { alignItems: 'center', width: 60 },
  progressDot: {
    width: 15,
    height: 15,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    backgroundColor: COLORS.brand,
  },
  progressDotDone: {
    borderColor: COLORS.goldLight,
    backgroundColor: COLORS.goldLight,
  },
  progressDotNow: {
    backgroundColor: COLORS.gold,
    borderColor: '#FFFFFF',
  },
  progressLabel: { fontSize: 10.5, color: '#A8A39A', marginTop: 6 },
  progressLabelNow: { fontWeight: '700', color: '#FFFFFF' },
  answerBy: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.brandDark,
    paddingHorizontal: 4,
  },
  label: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1,
    color: COLORS.muted,
    marginBottom: 3,
  },
  value: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '600',
    color: COLORS.ink,
  },
  meta: { fontSize: 13, color: COLORS.muted, marginTop: 3 },
  hint: { fontSize: 12.5, color: COLORS.muted, marginTop: 10 },
  chatBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    backgroundColor: COLORS.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatBadgeText: { fontSize: 12, fontWeight: '800', color: COLORS.brand },
  passengerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
  },
  passengerName: { fontSize: 19, fontWeight: '700', color: COLORS.ink },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: COLORS.brandTint,
    borderWidth: 1,
    borderColor: COLORS.brandBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: { fontSize: 16, fontWeight: '800', color: COLORS.brandDark },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  fact: {
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.text,
    backgroundColor: COLORS.fill,
    borderRadius: 10,
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  msgIcon: { width: 20, height: 20, alignItems: 'center', paddingTop: 2 },
  msgBubble: { width: 18, height: 13, borderRadius: 5, borderWidth: 2 },
  msgTail: {
    width: 0,
    height: 0,
    marginTop: -1,
    marginLeft: -6,
    borderLeftWidth: 3,
    borderRightWidth: 3,
    borderTopWidth: 4,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  contactRow: { marginTop: 14 },
  roundButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: COLORS.brandTint,
    justifyContent: 'center',
    alignItems: 'center',
  },
  roundButtonDark: { backgroundColor: COLORS.brand },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  sign: {
    marginTop: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.brandBorder,
    padding: 12,
    alignItems: 'center',
  },
  signText: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.ink,
    letterSpacing: 0.5,
  },
  placeRow: { flexDirection: 'row', alignItems: 'stretch', gap: 12 },
  placeRail: { width: 14, alignItems: 'center' },
  placeLineTop: { width: 2, height: 11, backgroundColor: COLORS.line },
  placeLineOff: { backgroundColor: 'transparent' },
  placeBody: { paddingVertical: 8, justifyContent: 'center' },
  placeDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: COLORS.brand,
    borderWidth: 3,
    borderColor: COLORS.goldLight,
  },
  placeStop: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: COLORS.muted,
    backgroundColor: COLORS.card,
  },
  placeSquare: {
    width: 11,
    height: 11,
    borderRadius: 3,
    backgroundColor: COLORS.gold,
  },
  placeLine: {
    flex: 1,
    width: 2,
    borderRadius: 1,
    backgroundColor: COLORS.line,
    marginTop: 3,
  },
  flight: {
    alignSelf: 'flex-start',
    backgroundColor: COLORS.fill,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginBottom: 6,
  },
  flightText: { fontSize: 12.5, fontWeight: '700', color: COLORS.ink },
  notes: { fontSize: 14.5, lineHeight: 21, color: COLORS.text },
  noteCard: { borderLeftWidth: 4, borderLeftColor: COLORS.gold },
  carCard: { gap: 10 },
  carRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  carName: { fontSize: 16, fontWeight: '700', color: COLORS.ink },
  plate: {
    borderWidth: 1.5,
    borderColor: COLORS.ink,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: '#FFFFFF',
  },
  plateText: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 1.5,
    color: COLORS.ink,
  },
  moneyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 4,
  },
  moneyText: { flexShrink: 1, fontSize: 14, color: COLORS.text },
  moneyStrong: { fontSize: 17, fontWeight: '800', color: COLORS.ink },
  charges: {
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
    marginTop: 10,
    paddingTop: 10,
  },
  totalBox: {
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
    marginTop: 10,
    paddingTop: 10,
  },
  actionBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: COLORS.card,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 16,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.1,
    shadowRadius: 16,
    elevation: 16,
  },
  actionColumn: { gap: 10 },
  barHint: {
    fontSize: 12.5,
    textAlign: 'center',
    color: COLORS.brandDark,
    fontWeight: '600',
  },
  gone: { padding: 24, gap: 12, alignItems: 'stretch' },
  goneTitle: {
    fontSize: 21,
    fontWeight: '700',
    color: COLORS.ink,
    textAlign: 'center',
  },
  goneText: {
    fontSize: 14.5,
    lineHeight: 21,
    color: COLORS.muted,
    textAlign: 'center',
    marginBottom: 8,
  },
  sheet: { gap: 14 },
  codeInput: {
    height: 64,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: COLORS.brandBorder,
    backgroundColor: COLORS.card,
    textAlign: 'center',
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: 12,
    color: COLORS.ink,
  },
  sheetTitle: { fontSize: 21, fontWeight: '700', color: COLORS.ink },
  sheetText: { fontSize: 14.5, lineHeight: 21, color: COLORS.muted },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sheetInput: {
    height: 54,
    borderRadius: 16,
    backgroundColor: COLORS.fill,
    paddingHorizontal: 16,
    fontSize: 16,
    color: COLORS.ink,
  },
  pair: { flexDirection: 'row', gap: 12 },
  doneBadge: {
    alignSelf: 'center',
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#E7F6EC',
    justifyContent: 'center',
    alignItems: 'center',
  },
  doneCheck: {
    width: 16,
    height: 28,
    borderRightWidth: 4,
    borderBottomWidth: 4,
    borderColor: COLORS.success,
    transform: [{ rotate: '45deg' }],
    marginTop: -6,
  },
  doneAmount: {
    fontSize: 34,
    fontWeight: '800',
    color: COLORS.ink,
    textAlign: 'center',
  },
});

export default JobDetailScreen;
