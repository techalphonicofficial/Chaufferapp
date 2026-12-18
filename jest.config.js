module.exports = {
  preset: '@react-native/jest-preset',
  setupFiles: ['<rootDir>/jest.setup.js'],
  // Stripe's native module is not in Jest: use the mock it ships.
  moduleNameMapper: {
    '^@stripe/stripe-react-native$':
      '<rootDir>/node_modules/@stripe/stripe-react-native/jest/mock.js',
  },
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-native-documents|react-native-mmkv|react-native-nitro-modules|nitro-core)/)',
  ],
};
