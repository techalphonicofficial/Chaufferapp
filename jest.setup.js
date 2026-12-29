/* eslint-env jest */
/* Native pickers are not available in Jest. */
jest.mock('react-native-image-picker', () => ({
  launchCamera: jest.fn(async () => ({ didCancel: true })),
  launchImageLibrary: jest.fn(async () => ({ didCancel: true })),
}));

jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(async () => []),
  types: { pdf: 'application/pdf' },
  errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
  isErrorWithCode: () => false,
}));

jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    configure: jest.fn(),
    hasPlayServices: jest.fn(async () => true),
    signIn: jest.fn(async () => ({ type: 'cancelled', data: null })),
    signOut: jest.fn(async () => null),
  },
  isErrorWithCode: () => false,
  statusCodes: {},
}));

/* Google Maps is a native view. */
jest.mock('react-native-maps', () => ({
  __esModule: true,
  default: 'MapView',
  Marker: 'Marker',
  Polyline: 'Polyline',
  PROVIDER_GOOGLE: 'google',
}));

/* No real network in tests. */
global.fetch = jest.fn(() => new Promise(() => {}));

/* Firebase native modules are not available in Jest. */
jest.mock('@react-native-firebase/app', () => ({
  getApp: jest.fn(() => ({})),
}));
jest.mock('@react-native-firebase/messaging', () => ({
  AuthorizationStatus: { AUTHORIZED: 1, PROVISIONAL: 2 },
  getMessaging: jest.fn(() => ({})),
  getToken: jest.fn(async () => 'test-token'),
  onMessage: jest.fn(() => () => {}),
  onNotificationOpenedApp: jest.fn(() => () => {}),
  getInitialNotification: jest.fn(async () => null),
  onTokenRefresh: jest.fn(() => () => {}),
  requestPermission: jest.fn(async () => 1),
  setBackgroundMessageHandler: jest.fn(),
}));

/* Live tracking: Firebase Auth / Realtime Database, GPS and the foreground service. */
jest.mock('@react-native-firebase/auth', () => ({
  getAuth: jest.fn(() => ({ currentUser: null })),
  signInWithCustomToken: jest.fn(async () => ({})),
  signOut: jest.fn(async () => {}),
}));
jest.mock('@react-native-firebase/database', () => ({
  getDatabase: jest.fn(() => ({})),
  ref: jest.fn(() => ({})),
  set: jest.fn(async () => {}),
  serverTimestamp: jest.fn(() => ({ '.sv': 'timestamp' })),
}));
jest.mock('@react-native-community/geolocation', () => ({
  setRNConfiguration: jest.fn(),
  requestAuthorization: jest.fn(),
  watchPosition: jest.fn(() => 1),
  getCurrentPosition: jest.fn(),
  clearWatch: jest.fn(),
}));
jest.mock('@notifee/react-native', () => ({
  __esModule: true,
  default: {
    registerForegroundService: jest.fn(),
    createChannel: jest.fn(async () => 'live_location'),
    displayNotification: jest.fn(async () => 'live_location'),
    stopForegroundService: jest.fn(async () => {}),
    cancelNotification: jest.fn(async () => {}),
    onBackgroundEvent: jest.fn(),
    onForegroundEvent: jest.fn(() => () => {}),
    getInitialNotification: jest.fn(async () => null),
  },
  AndroidImportance: { LOW: 2, DEFAULT: 3, HIGH: 4 },
  AndroidVisibility: { PUBLIC: 1 },
  EventType: { PRESS: 1 },
  AndroidForegroundServiceType: { FOREGROUND_SERVICE_TYPE_LOCATION: 8 },
}));

/* Keeping the screen on is native. */
jest.mock('@sayem314/react-native-keep-awake', () => ({
  __esModule: true,
  default: () => null,
}));
