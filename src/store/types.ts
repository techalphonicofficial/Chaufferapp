// Shapes of the chauffeur API (see /docs/driver). Money is always in cents.

export type NextStep =
  | 'verify_phone'
  | 'complete_profile'
  /** Lead switched this team member off: talk to the Lead. */
  | 'team_paused'
  /** The office's agreement must be signed (also later, for a new version). */
  | 'sign_agreement'
  | 'awaiting_approval'
  | 'rejected'
  | 'deactivated'
  | 'ready';

export type ApprovalStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'deactivated';

export type DutyStatus = 'on' | 'off';

/** "lead" = a Lead Chauffeur with their own team (only the office decides). */
export type ChauffeurRole = 'chauffeur' | 'lead';

/** A Lead or team member as the API shows them on an account or a job. */
export type TeamPerson = { id: string; name: string; phone: string | null };

export type AccountInfo = {
  id: string;
  type: 'customer' | 'chauffeur';
  name: string | null;
  email: string | null;
  emailVerified: boolean;
  phone: string | null;
  phoneVerified: boolean;
  avatarUrl: string | null;
  signInMethods: string[];
  chauffeur: {
    approvalStatus: ApprovalStatus;
    rejectionReason: string | null;
    dutyStatus: DutyStatus;
    role?: ChauffeurRole;
    /** Set for a team member: their Lead. null = on their own or a Lead. */
    lead?: TeamPerson | null;
    teamStatus?: 'active' | 'paused';
  } | null;
  createdAt: string;
};

export type AccountView = { account: AccountInfo; nextStep: NextStep };

export type Place = {
  address: string;
  lat: number;
  lng: number;
  country?: 'CA' | 'US';
};

export type JobStatus =
  | 'scheduled'
  | 'assigned'
  | 'accepted'
  | 'on_the_way'
  | 'arrived'
  | 'on_board'
  | 'completed'
  | 'cancelled'
  | 'no_show';

export type JobAction =
  | 'accept'
  | 'decline'
  | 'on_the_way'
  | 'arrived'
  | 'on_board'
  | 'no_show'
  | 'completed'
  /** Lead: give this accepted job to a team member. */
  | 'hand_off';

/** Buttons on a job the Lead gave to a team member. */
export type TeamAction = 'take_back' | 'hand_off';

/** Who a team job belongs to. mine = I drive it. */
export type JobTeam = {
  lead: TeamPerson | null;
  driver: TeamPerson | null;
  mine: boolean;
};

export type DriveStep =
  | 'on_the_way'
  | 'arrived'
  | 'on_board'
  | 'completed'
  | 'no_show';

export type JobTab = 'new' | 'today' | 'upcoming' | 'past';

export type CarStatus = 'pending' | 'approved' | 'rejected' | 'inactive';

export type Car = {
  id: string;
  vehicleType: { id: string; name: string; category: string } | null;
  /** null = a company car */
  owner: { id: string; name: string } | null;
  /** Lead's car: the team member who drives it now. */
  driver?: { id: string; name: string } | null;
  make: string;
  model: string;
  year: number;
  colour: string;
  plate: string;
  passengers: number;
  suitcases: number;
  /** What the car has inside, as the customer sees it. */
  facilities?: string[];
  /** false = the list of its vehicle type. */
  ownFacilities?: boolean;
  label: string;
  status: CarStatus;
  rejectionReason: string | null;
  createdAt: string;
};

export type PaymentLine = {
  code: string;
  label: string;
  quantity: number;
  amount: number;
};

export type Charges = {
  waitingMinutes: number;
  waitingFee: number;
  overtimeMinutes: number;
  overtimeFee: number;
  tolls: number;
  parking: number;
  noShowFee: number;
  total: number;
};

/** How the passenger paid in the car (driver guide 11g). */
export type InCarMethod = 'cash' | 'card_machine' | 'in_car';

/** One payment marked received on a leg (by me or by the office). */
export type InCarMark = {
  amount: number;
  method: InCarMethod;
  at: string;
  by: 'chauffeur' | 'office';
};

/**
 * Money taken in the car on this leg (guide 11g). Never add or split it:
 * show `remaining` and send that same number back as `amount`.
 */
export type MoneyInCar = {
  status: 'to_collect' | 'received' | 'nothing';
  /** What this leg collects so far (before the end: the fare part). */
  toCollect: number;
  /** Marked received so far. */
  received: number;
  /** Still to collect now: show it and send it back. */
  remaining: number;
  /** true: "Waiting, tolls and parking are added when you finish". */
  extrasAtEnd: boolean;
  /** true: show "Mark payment received". */
  canMark: boolean;
  markFrom: 'arrived' | 'on_board' | 'completed';
  /** One → no question; two (cash, card_machine) → ask. */
  methods: InCarMethod[];
  /** true: "Finish" needs the money received. */
  required: boolean;
  marks: InCarMark[];
};

/** POST …/jobs/{id}/finish-preview: what to collect when finishing. */
export type FinishPreview = {
  /** true: never show `charges` (the office does not show the money). */
  amountsHidden?: boolean;
  charges: Charges;
  /** Everything this leg collects, with the extras. */
  toCollect: number;
  received: number;
  /** Collect this now; send it back as payment.amount. */
  remaining: number;
  methods: InCarMethod[];
  /** true: finishing needs `payment` when remaining > 0. */
  required: boolean;
};

/** Who pays the trip. pay_in_car: use `inCar`. */
export type PaymentState =
  | 'paid_online'
  | 'card_pending'
  | 'company_account'
  | 'pay_in_car';

export type Job = {
  id: string;
  bookingNumber: string;
  type: 'one_way' | 'round_trip' | 'hourly';
  leg: number;
  legs: number;
  status: JobStatus;
  actions: JobAction[];
  /** Team jobs: the Lead and the member who drives (null = not a team job). */
  team?: JobTeam | null;
  /** Lead, on a job given to a member: take_back, hand_off. */
  teamActions?: TeamAction[];
  pickupAt: string;
  canStartFrom: string;
  answerBy: string | null;
  pickup: Place;
  stops: Place[];
  /** How many of the stops are finished. */
  stopsDone?: number;
  dropoff: Place | null;
  airportPickup: boolean;
  flight: { airline: string | null; number: string } | null;
  distanceKm: number | null;
  durationMinutes: number | null;
  hours: number | null;
  passengers: number;
  suitcases: number;
  carryOns: number;
  childSeats: { type: string; count: number }[];
  meetGreet: boolean;
  nameSign: string | null;
  notes: string | null;
  passenger: { name: string; phone: string | null };
  car: Car | null;
  payment: {
    /** in_car = card or cash in the car; invoice = the company pays later. */
    method: PaymentMethod;
    /** Show inCar first (to_collect, received), then this. */
    state?: PaymentState;
    /**
     * true: the office does not show the price. Show no amounts except
     * inCar: fare is null, lines is empty, charges is null.
     */
    amountsHidden?: boolean;
    fare: number | null;
    lines: PaymentLine[];
    collectFare: number;
    collectCharges: number;
    collectTotal: number;
    /** What to collect in the car and what was marked received (11g). */
    inCar?: MoneyInCar | null;
  };
  charges: Charges | null;
  note: string | null;
  bookingCancelled: boolean;
  /**
   * true: "Passenger on board" first asks for the code the passenger sees in
   * their app, sent as `code`. Set by the office; never decide it in the app.
   */
  needsPickupCode?: boolean;
  /** Chat with the customer: open = messages can be sent now. */
  chat?: JobChat | null;
  /** The customer's stars for this job (past jobs); never the comment. */
  rating?: { stars: number } | null;
  times: {
    assignedAt: string | null;
    acceptedAt: string | null;
    onTheWayAt: string | null;
    arrivedAt: string | null;
    onBoardAt: string | null;
    finishedAt: string | null;
  };
};

export type JobCounts = { new: number; today: number; upcoming: number };

export type DocumentStatus = 'pending' | 'approved' | 'rejected';

export type DriverDocument = {
  id: string;
  type: string;
  label: string;
  number: string | null;
  expiresOn: string | null;
  status: DocumentStatus;
  rejectionReason: string | null;
  expired: boolean;
  mime: string;
  sizeBytes: number;
  uploadedAt: string;
  reviewedAt: string | null;
};

export type ComplianceState =
  | 'missing'
  | 'pending'
  | 'rejected'
  | 'expired'
  | 'expiring'
  | 'ok';

export type Compliance = {
  ok: boolean;
  items: {
    type: string;
    label: string;
    state: ComplianceState;
    expiresOn: string | null;
    waitingForReview: boolean;
  }[];
};

export type DocumentType = {
  code: string;
  label: string;
  expires: boolean;
  number: boolean;
  multiple: boolean;
  /** true = only a photo (camera or gallery), not a PDF. */
  photoOnly?: boolean;
};

export type CarWithDocuments = Car & {
  documents: DriverDocument[];
  compliance: Compliance;
};

export type CarInput = {
  vehicleTypeId: string;
  make: string;
  model: string;
  year: number;
  colour: string;
  plate: string;
  passengers?: number;
  suitcases?: number;
  /** Names from facilityOptions; null = the same as its vehicle type. */
  facilities?: string[] | null;
};

/** A file chosen on the phone, ready to upload. */
export type PickedFile = {
  uri: string;
  name: string;
  mime: string;
  size: number | null;
};

export type UploadInput = {
  type: string;
  number?: string;
  expiresOn?: string;
  file: PickedFile;
  /** From types[].photoOnly: only used for the error texts. */
  photoOnly?: boolean;
};

/** Ok, or the API error code + message to show. */
export type ActionResult =
  | { ok: true }
  | {
      ok: false;
      code: string | null;
      message: string;
      details: Record<string, unknown> | null;
    };

/** Where a tapped notification (or push) leads: `data.screen`. */
export type NotificationScreen =
  | 'job'
  | 'jobs'
  | 'documents'
  | 'cars'
  | 'chat'
  | 'agreement'
  | 'team'
  | 'team_job'
  | 'wallet'
  | 'home';

export type JobChat = { open: boolean; unread: number; messages: number };

export type ChatMessage = {
  id: string;
  /** Order of the messages; the last one is sent as `after` and as read `seq`. */
  seq: number;
  sender: 'customer' | 'chauffeur';
  /** true = sent by this chauffeur (shown on the right). */
  mine: boolean;
  body: string;
  at: string;
};

export type ChatThread = {
  /** false = read only: show the messages, hide the input. */
  open: boolean;
  closesAt: string | null;
  maxLength: number;
  unread: number;
  /** The customer has read up to this seq: "Seen" under our messages. */
  otherSeenSeq: number | null;
  messages: ChatMessage[];
};

/** One row of GET /v1/driver/notifications. Every push is kept here too. */
export type AppNotification = {
  id: string;
  /** e.g. chauffeur.job_new: use this, never parse title / body. */
  event: string;
  title: string;
  body: string;
  /** screen, jobId, documentId, carId… (all strings). */
  data: Record<string, string>;
  read: boolean;
  createdAt: string;
};

// ---- Agreement (driver guide 14) ----

export type Agreement = {
  id: string;
  audience: 'chauffeur' | 'lead';
  version: number;
  title: string;
  /** Plain text; a line starting with "#" is a heading. */
  body: string;
  status?: 'draft' | 'published';
  requiresResign?: boolean;
  publishedAt?: string | null;
  updatedAt?: string;
};

/** One signed copy (the server keeps the PDF). */
export type SignedAgreement = {
  id: string;
  agreement: {
    id: string;
    title: string;
    version: number;
    audience: 'chauffeur' | 'lead';
  };
  signedName: string;
  signedAt: string;
  device: string | null;
};

export type AgreementState = {
  required: boolean;
  /** true = trips wait until it is signed. */
  mustSign: boolean;
  /** A newer version than the one signed. */
  newVersion: boolean;
  /** null = nothing to sign. */
  agreement: Agreement | null;
  lastSigned: SignedAgreement | null;
};

// ---- Team (driver guide 15) ----

export type TeamMemberState =
  | 'needs_documents'
  | 'needs_agreement'
  | 'needs_car'
  | 'waiting_for_office'
  | 'approved'
  | 'rejected'
  | 'deactivated'
  | 'paused';

export type TeamMember = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  state: TeamMemberState;
  approvalStatus: ApprovalStatus;
  rejectionReason: string | null;
  teamStatus: 'active' | 'paused';
  dutyStatus: DutyStatus;
  /** false = has not opened the app yet. */
  signedIn: boolean;
  car: { id: string; label: string; status: string } | null;
  /** Sentences to show: what is still needed. */
  missing: string[];
  deleteRequest: { at: string; reason: string | null } | null;
  addedAt: string;
};

export type TeamMemberDetail = TeamMember & {
  documents: DriverDocument[];
  compliance: Compliance;
  types: DocumentType[];
  agreements: SignedAgreement[];
  agreementSigned: boolean;
};

export type TeamMemberInput = {
  name: string;
  phone: string;
  email?: string | null;
};

// ---- Trip history (driver guide 16) ----

export type HistoryStatus = 'completed' | 'no_show' | 'cancelled';
export type PaymentMethod = 'cash' | 'card' | 'in_car' | 'invoice';
export type HistoryPaid = PaymentMethod;
export type HistoryScope = 'mine' | 'team' | 'all';

export type HistoryFilters = {
  /** YYYY-MM-DD, both included. */
  from?: string;
  to?: string;
  status?: HistoryStatus;
  paid?: HistoryPaid;
  /** Lead only. */
  scope?: HistoryScope;
  /** Lead only: one team member. */
  memberId?: string;
};

export type HistoryRow = {
  id: string;
  bookingNumber: string;
  type: 'one_way' | 'round_trip' | 'hourly';
  leg: number;
  pickupAt: string;
  finishedAt: string | null;
  from: string;
  to: string | null;
  status: HistoryStatus;
  passengerName: string;
  driver: { id: string; name: string; isMe: boolean } | null;
  payment: {
    method: HistoryPaid;
    state?: PaymentState;
    /** true: the amounts are 0 because the office does not show them. */
    amountsHidden?: boolean;
    fare: number;
    tip: number;
    discount: number;
    refund: number;
    cancellationFee: number;
    /** null when the trip has no after-trip extras. */
    extras: {
      waitingFee: number;
      overtimeFee: number;
      tolls: number;
      parking: number;
      noShowFee: number;
      total: number;
    } | null;
    collected: number;
    paymentStatus: string;
  };
  /** Wallet owners only; null for a team member or a trip not in a wallet. */
  share?: HistoryShare | null;
};

/** posted = in the wallet · on_hold = waits for the money · none = not counted. */
export type HistoryShareStatus = 'posted' | 'on_hold' | 'none';

export type HistoryShare = {
  /** true: show only yourShare (officeShare is not shown by the office). */
  amountsHidden?: boolean;
  status: HistoryShareStatus | (string & {});
  yourShare: number;
  officeShare: number;
  collected: number;
  /** + added to the wallet, − owed to the office. */
  net: number;
};

export type HistoryTotals = {
  trips: number;
  completed: number;
  fare: number;
  tips: number;
  extras: number;
  discounts: number;
  refunds: number;
  collected: number;
  /** Trips whose money is not shown: not in the sums above. */
  hiddenTrips?: number;
};

// ---- Wallet (driver guide 17) ----

/** What the office keeps of a trip: a percentage, or cents for each trip. */
export type CommissionRule = {
  type: 'percent' | 'fixed';
  /** percent: 2000 = 20%. */
  bps: number;
  /** fixed: cents for each trip. */
  amount: number;
};

/** GET /v1/driver/wallet. All money in cents. */
export type Wallet = {
  enabled: boolean;
  /** The office holds this for you; paid out on nextPayoutOn. */
  balance: number;
  /** You owe the office this. */
  owed: number;
  onHold: { trips: number; amount: number };
  /** online null = the office does not show it: show nothing. */
  commission?: { inCar: CommissionRule; online: CommissionRule | null } | null;
  /** 0 = no limit. */
  owedLimit: number;
  blocked: boolean;
  payBy: string | null;
  minPayout: number;
  dueForPayout: boolean;
  /** YYYY-MM-DD (or an ISO time). */
  nextPayoutOn: string;
  lastPayoutAt: string | null;
  pay: { canPay: boolean; minAmount: number; cardFeeBps: number };
  thisMonth: {
    trips: number;
    earned: number;
    commission: number;
    tips: number;
    collected: number;
    payments: number;
    payouts: number;
    /** Trips that show only your share: not in commission and tips. */
    shareOnlyTrips?: number;
  };
};

export type WalletEntryType =
  | 'trip'
  | 'trip_change'
  | 'payment'
  | 'payout'
  | 'adjustment';

/** `to`: commission = shared like the fare · chauffeur = all yours · office. */
export type WalletFigureLine = {
  code: string;
  label: string;
  amount: number;
  to: 'commission' | 'chauffeur' | 'office' | (string & {});
};

/** How a trip was shared (trip entries, GET entries/{id}). */
export type WalletFigures = {
  legBps?: number;
  lines: WalletFigureLine[];
  commissionable: number;
  commission: number;
  toChauffeur: number;
  toOffice?: number;
  chauffeurShare: number;
  collected: number;
  net: number;
};

export type WalletEntry = {
  id: string;
  /** Unknown types (newer API) are shown as a plain row. */
  type: WalletEntryType | (string & {});
  label: string;
  /** + the office owes you more · − you owe more / money left the wallet. */
  amount: number;
  balanceAfter: number;
  owedAfter: number;
  trip: {
    id: string;
    leg: number;
    pickupAt: string;
    status: string;
    bookingId: string | null;
    bookingNumber: string | null;
    paymentMethod: string | null;
  } | null;
  driver: { id: string; name: string; isMe?: boolean } | null;
  details: {
    figures?: WalletFigures | null;
    /** true: the office shows only yourShare (there are no figures). */
    amountsHidden?: boolean;
    yourShare?: number;
    method?: string;
    /** trip_change: your share before and now. */
    before?: number;
    after?: number;
    cardFee?: number;
    charged?: number;
    reference?: string | null;
    paidOn?: string;
  } | null;
  note: string | null;
  createdAt: string;
};

export type WalletEntryFilters = {
  type?: WalletEntryType;
  /** YYYY-MM-DD, both included. */
  from?: string;
  to?: string;
  /** Lead only: one team member. */
  memberId?: string;
};

export type WalletPayout = {
  id: string;
  amount: number;
  paidOn: string;
  /** bank_transfer · interac · cheque · cash · (others shown raw). */
  method: string;
  reference: string | null;
  note: string | null;
  createdAt: string;
};

/** POST /v1/driver/wallet/pay: what the card sheet needs. */
export type WalletPayStart = {
  paymentId: string;
  clientSecret: string;
  publishableKey: string;
  testMode: boolean;
  /** Comes off what you owe. */
  amount: number;
  cardFee: number;
  /** Charged to the card. */
  total: number;
  currency: string;
  merchantName: string;
};

export type WalletPayStatus = 'pending' | 'succeeded' | 'failed' | 'cancelled';

/** POST /v1/driver/wallet/pay/{id}/check. */
export type WalletPayCheck = {
  id: string;
  status: WalletPayStatus | (string & {});
  amount: number;
  cardFee: number;
  error: string | null;
};
