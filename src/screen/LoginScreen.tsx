import React, { ComponentRef, useEffect, useRef, useState } from 'react';
import {
  Image,
  Keyboard,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OtpChannel, useAppConfigStore, useAuthStore } from '../store';
import { KenBurns, Pop, Shake } from './motion';
import { callNumber } from './parts';
import {
  Button,
  BUTTON_MAX_FONT_SCALE,
  COLORS,
  EnterView,
  PressScale,
  PrimaryButton,
  useKeyboardSpace,
  wideColumn,
} from './ui';

const FALLBACK_LOGO = require('../assest/images/carlogo.webp');

const COUNTRY_CODES = [
  { code: '+1', label: 'CA / US' },
  { code: '+91', label: 'IN' },
  { code: '+44', label: 'UK' },
];

/** Phone sign-in for chauffeurs: number -> code -> signed in. */
const LoginScreen = () => {
  const insets = useSafeAreaInsets();
  const config = useAppConfigStore(state => state.config);
  const otpSession = useAuthStore(state => state.otpSession);
  const isSendingOtp = useAuthStore(state => state.isSendingOtp);
  const isVerifyingOtp = useAuthStore(state => state.isVerifyingOtp);
  const apiError = useAuthStore(state => state.error);
  const errorCode = useAuthStore(state => state.errorCode);
  const blockedMessage = useAuthStore(state => state.blockedMessage);
  const sendOtp = useAuthStore(state => state.sendOtp);
  const verifyOtp = useAuthStore(state => state.verifyOtp);
  const signInWithGoogle = useAuthStore(state => state.signInWithGoogle);
  const isGoogleSigningIn = useAuthStore(state => state.isGoogleSigningIn);
  const clearOtpSession = useAuthStore(state => state.clearOtpSession);
  const clearError = useAuthStore(state => state.clearError);
  const otpCooldown = useAuthStore(state => state.otpCooldown);

  const [countryCode, setCountryCode] = useState(
    config.defaultCountry === 'IN' ? '+91' : '+1',
  );
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [localError, setLocalError] = useState('');
  const [socialNotice, setSocialNotice] = useState('');
  const [resendTimer, setResendTimer] = useState(0);
  const [useFallbackLogo, setUseFallbackLogo] = useState(false);
  const [isInputFocused, setIsInputFocused] = useState(false);

  const otpInputRef = useRef<ComponentRef<typeof TextInput> | null>(null);

  // The keyboard never covers the main button: the page gets shorter and
  // scrolls just enough to show "Send code" / "Verify" above the keyboard.
  const keyboardSpace = useKeyboardSpace();
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const contentRef = useRef<ComponentRef<typeof View> | null>(null);
  const mainButtonRef = useRef<ComponentRef<typeof View> | null>(null);
  const scrollY = useRef(0);
  const revealMainButton = (visibleHeight: number) => {
    const content = contentRef.current;
    const button = mainButtonRef.current;
    if (!content || !button) {
      return;
    }
    button.measureLayout(content, (_x, y, _width, height) => {
      const needed = y + height + 16 - visibleHeight;
      if (needed > scrollY.current) {
        scrollRef.current?.scrollTo({ y: needed, animated: true });
      }
    });
  };

  useEffect(() => {
    setUseFallbackLogo(false);
  }, [config.logo]);

  const otpId = otpSession?.otpId;
  const resendIn = otpSession?.resendInSeconds;
  useEffect(() => {
    if (otpId) {
      setResendTimer(resendIn ?? config.otp.resendCooldownSeconds ?? 60);
      setOtpCode('');
      setLocalError('');
      setSocialNotice('');
      setTimeout(() => otpInputRef.current?.focus(), 450);
    }
  }, [config.otp.resendCooldownSeconds, otpId, resendIn]);

  useEffect(() => {
    if (resendTimer <= 0) {
      return;
    }
    const interval = setInterval(() => {
      setResendTimer(prev => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [resendTimer]);

  // otp_cooldown: wait as long as the API says before the next resend.
  useEffect(() => {
    if (otpCooldown) {
      setResendTimer(otpCooldown.seconds);
    }
  }, [otpCooldown]);

  // A finished code request (expired, used, too many tries): start again.
  useEffect(() => {
    if (
      errorCode === 'otp_expired' ||
      errorCode === 'otp_used' ||
      errorCode === 'otp_too_many_attempts' ||
      errorCode === 'otp_not_found'
    ) {
      setOtpCode('');
      setResendTimer(0);
    }
  }, [errorCode]);

  const methods = config.auth.chauffeurMethods;
  const showPhoneAuth = methods.includes('phone') || methods.length === 0;
  const showGoogleAuth = methods.includes('google');
  const showFacebookAuth = methods.includes('facebook');
  const showSocialSection = showGoogleAuth || showFacebookAuth;

  const buildFullPhone = () => {
    const trimmed = phoneNumber.trim();
    if (trimmed.startsWith('+')) {
      return trimmed;
    }
    const cleanCode = countryCode.trim().startsWith('+')
      ? countryCode.trim()
      : `+${countryCode.trim()}`;
    return `${cleanCode} ${trimmed}`.trim();
  };

  const handleSendOtp = async (channel: OtpChannel = 'sms') => {
    const digitsOnly = phoneNumber.replace(/\D/g, '');
    if (digitsOnly.length < 7) {
      setLocalError('Please enter a valid mobile number.');
      return;
    }
    setLocalError('');
    setSocialNotice('');
    clearError();
    Keyboard.dismiss();
    await sendOtp(buildFullPhone(), 'sign_in', channel);
  };

  const handleResendOtp = async (channel: OtpChannel = 'sms') => {
    if ((channel === 'sms' && resendTimer > 0) || isSendingOtp) {
      return;
    }
    setLocalError('');
    setOtpCode('');
    await sendOtp(otpSession?.phone ?? buildFullPhone(), 'sign_in', channel);
  };

  const handleVerifyOtp = async (code = otpCode) => {
    if (isVerifyingOtp) {
      return;
    }
    const requiredLength = otpSession?.codeLength || config.otp.length || 6;
    if (code.length < requiredLength) {
      setLocalError(`Please enter the ${requiredLength}-digit code.`);
      return;
    }
    setLocalError('');
    clearError();
    Keyboard.dismiss();
    const ok = await verifyOtp(code);
    if (!ok) {
      setOtpCode('');
    }
  };

  const handleChangeNumber = () => {
    clearOtpSession();
    setOtpCode('');
    setLocalError('');
  };

  const handleGooglePress = async () => {
    setLocalError('');
    setSocialNotice('');
    Keyboard.dismiss();
    await signInWithGoogle();
  };

  const handleSocialPress = (provider: 'Facebook') => {
    setLocalError('');
    clearError();
    setSocialNotice(
      `${provider} sign-in is not available yet. Please use your phone number.`,
    );
  };

  const activeError = localError || apiError;
  const codeLength = otpSession?.codeLength || config.otp.length || 6;
  const logoSource =
    config.logo && !useFallbackLogo ? { uri: config.logo } : FALLBACK_LOGO;

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <View style={styles.photo}>
        <KenBurns source={require('../assest/images/logincar.jpg')} />
        <View style={styles.shade} />
      </View>

      <ScrollView
        ref={scrollRef}
        style={[
          styles.flex,
          // Up to the top of the keyboard (the sheet keeps its own padding).
          keyboardSpace > 0 && { marginBottom: keyboardSpace + insets.bottom },
        ]}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        bounces={false}
        scrollEventThrottle={32}
        onScroll={event => {
          scrollY.current = event.nativeEvent.contentOffset.y;
        }}
        onLayout={event => {
          if (keyboardSpace > 0) {
            revealMainButton(event.nativeEvent.layout.height);
          }
        }}
      >
        <View ref={contentRef} style={styles.scrollContent} collapsable={false}>
          <View
            style={[
              styles.hero,
              wideColumn(24),
              { paddingTop: Math.max(insets.top, 16) + 26 },
            ]}
          >
            <EnterView fromY={-24} delay={80} style={styles.brandRow}>
              <View style={styles.logoBadge}>
                <Image
                  source={logoSource}
                  style={styles.logo}
                  resizeMode="contain"
                  onError={() => setUseFallbackLogo(true)}
                />
              </View>
              <View style={styles.flexShrink}>
                <Text style={styles.brand}>
                  {config.businessName.toUpperCase()}
                </Text>
                <Text style={styles.brandSub}>CHAUFFEUR APP</Text>
              </View>
            </EnterView>

            <EnterView
              key={otpSession ? 'code' : 'welcome'}
              fromX={-32}
              delay={180}
            >
              <Text style={styles.heroTitle}>
                {otpSession ? 'Enter your code' : 'Ready to drive?'}
              </Text>
              <View style={styles.goldLine} />
              <Text style={styles.heroSubtitle}>
                {otpSession
                  ? `Code ${
                      otpSession.channel === 'voice'
                        ? 'read out on a call to'
                        : 'sent to'
                    } ${otpSession.phone}`
                  : 'Sign in with your mobile number to see your jobs and go on duty.'}
              </Text>
            </EnterView>
          </View>

          <EnterView
            fromY={180}
            delay={120}
            style={[
              styles.sheet,
              { paddingBottom: Math.max(insets.bottom, 18) + 14 },
            ]}
          >
            <View style={wideColumn()}>
              {blockedMessage && !otpSession ? (
                <EnterView fromY={-8}>
                  <View style={styles.blocked}>
                    <Text style={styles.blockedTitle}>Account blocked</Text>
                    <Text style={styles.blockedText}>{blockedMessage}</Text>
                    {config.supportPhone ? (
                      <Button
                        variant="text"
                        size="sm"
                        tone="ink"
                        style={styles.blockedCall}
                        label={`Call the office · ${config.supportPhone}`}
                        onPress={() => callNumber(config.supportPhone)}
                      />
                    ) : null}
                  </View>
                </EnterView>
              ) : null}

              {!otpSession ? (
                <EnterView key="start" fromX={-28}>
                  {showPhoneAuth ? (
                    <>
                      <Text style={styles.label}>Mobile number</Text>
                      <View
                        style={[
                          styles.inputRow,
                          isInputFocused && styles.inputRowFocused,
                        ]}
                      >
                        <TextInput
                          style={styles.codeInput}
                          value={countryCode}
                          onChangeText={setCountryCode}
                          keyboardType="phone-pad"
                          maxLength={5}
                          placeholder="+1"
                          placeholderTextColor={COLORS.placeholder}
                          accessibilityLabel="Country code"
                        />
                        <View style={styles.inputDivider} />
                        <TextInput
                          style={styles.input}
                          placeholder="416 555 1234"
                          placeholderTextColor={COLORS.placeholder}
                          value={phoneNumber}
                          onChangeText={text => {
                            setPhoneNumber(text);
                            if (localError) {
                              setLocalError('');
                            }
                            if (apiError) {
                              clearError();
                            }
                            if (socialNotice) {
                              setSocialNotice('');
                            }
                          }}
                          onFocus={() => setIsInputFocused(true)}
                          onBlur={() => setIsInputFocused(false)}
                          keyboardType="phone-pad"
                          autoComplete="tel"
                          textContentType="telephoneNumber"
                          returnKeyType="done"
                          onSubmitEditing={() => handleSendOtp()}
                          accessibilityLabel="Mobile number"
                        />
                      </View>

                      <View style={styles.countries}>
                        {COUNTRY_CODES.map(item => {
                          const selected = countryCode === item.code;
                          return (
                            <PressScale
                              key={item.code}
                              style={[
                                styles.country,
                                selected && styles.countryActive,
                              ]}
                              onPress={() => setCountryCode(item.code)}
                              hitSlop={4}
                              accessibilityState={{ selected }}
                            >
                              <Text
                                style={[
                                  styles.countryText,
                                  selected && styles.countryTextActive,
                                ]}
                                maxFontSizeMultiplier={BUTTON_MAX_FONT_SCALE}
                              >
                                {item.code} {item.label}
                              </Text>
                            </PressScale>
                          );
                        })}
                      </View>
                    </>
                  ) : null}

                  {activeError ? (
                    <Shake message={activeError}>
                      <View
                        style={styles.error}
                        accessibilityLiveRegion="polite"
                      >
                        <Text style={styles.errorText}>{activeError}</Text>
                      </View>
                    </Shake>
                  ) : null}

                  {showPhoneAuth ? (
                    <View ref={mainButtonRef} collapsable={false}>
                      <PrimaryButton
                        tone="gold"
                        label="Send code"
                        loading={isSendingOtp}
                        onPress={() => handleSendOtp()}
                      />
                    </View>
                  ) : null}

                  {showSocialSection ? (
                    <>
                      <View style={styles.dividerRow}>
                        <View style={styles.dividerLine} />
                        <Text style={styles.dividerText}>or</Text>
                        <View style={styles.dividerLine} />
                      </View>
                      <View style={styles.socials}>
                        {showGoogleAuth ? (
                          <Button
                            variant="secondary"
                            tone="ink"
                            fullWidth
                            style={styles.social}
                            label="Continue with Google"
                            icon={
                              <Text
                                style={[styles.socialMark, styles.google]}
                                maxFontSizeMultiplier={BUTTON_MAX_FONT_SCALE}
                              >
                                G
                              </Text>
                            }
                            loading={isGoogleSigningIn}
                            onPress={handleGooglePress}
                          />
                        ) : null}
                        {showFacebookAuth ? (
                          <Button
                            variant="secondary"
                            tone="ink"
                            fullWidth
                            style={styles.social}
                            label="Continue with Facebook"
                            icon={
                              <Text
                                style={[styles.socialMark, styles.facebook]}
                                maxFontSizeMultiplier={BUTTON_MAX_FONT_SCALE}
                              >
                                f
                              </Text>
                            }
                            onPress={() => handleSocialPress('Facebook')}
                          />
                        ) : null}
                      </View>
                      {socialNotice ? (
                        <EnterView fromY={-8}>
                          <Text style={styles.notice}>{socialNotice}</Text>
                        </EnterView>
                      ) : null}
                    </>
                  ) : null}

                  {!config.auth.chauffeurSelfSignup ? (
                    <Text style={styles.notice}>
                      Only chauffeurs registered by the office can sign in.
                    </Text>
                  ) : null}
                </EnterView>
              ) : (
                <EnterView key="code" fromX={28}>
                  {otpSession.devCode ? (
                    <PressScale
                      style={styles.devCode}
                      onPress={() => {
                        const code = otpSession.devCode || '';
                        setOtpCode(code);
                        setLocalError('');
                        handleVerifyOtp(code);
                      }}
                    >
                      <Text style={styles.devCodeLabel}>TEST CODE</Text>
                      <Text style={styles.devCodeValue}>
                        {otpSession.devCode} (tap to use)
                      </Text>
                    </PressScale>
                  ) : null}

                  <Text style={styles.label}>{codeLength}-digit code</Text>
                  <Shake message={activeError}>
                    <Pressable
                      style={styles.otpRow}
                      onPress={() => otpInputRef.current?.focus()}
                    >
                      {Array.from({ length: codeLength }).map((_, index) => {
                        const digit = otpCode[index] || '';
                        const isCurrent =
                          index === Math.min(otpCode.length, codeLength - 1);
                        return (
                          <Pop
                            key={index}
                            active={digit !== ''}
                            style={[
                              styles.otpBox,
                              digit ? styles.otpBoxFilled : null,
                              isCurrent && styles.otpBoxCurrent,
                            ]}
                          >
                            <Text style={styles.otpDigit}>{digit}</Text>
                          </Pop>
                        );
                      })}
                      <TextInput
                        ref={otpInputRef}
                        style={styles.hiddenInput}
                        value={otpCode}
                        onChangeText={text => {
                          const digits = text
                            .replace(/\D/g, '')
                            .slice(0, codeLength);
                          setOtpCode(digits);
                          if (localError) {
                            setLocalError('');
                          }
                          if (apiError) {
                            clearError();
                          }
                          if (digits.length === codeLength) {
                            handleVerifyOtp(digits);
                          }
                        }}
                        keyboardType="number-pad"
                        maxLength={codeLength}
                        textContentType="oneTimeCode"
                        autoComplete="sms-otp"
                        caretHidden
                        accessibilityLabel="Code"
                      />
                    </Pressable>
                  </Shake>

                  <View style={styles.otpMeta}>
                    <Text style={styles.otpMetaText}>
                      Expires in{' '}
                      {Math.max(
                        1,
                        Math.floor(otpSession.expiresInSeconds / 60),
                      )}{' '}
                      min
                    </Text>
                    <Button
                      variant="text"
                      size="sm"
                      // Grey while it counts down, as before.
                      labelColor={
                        resendTimer > 0 ? COLORS.placeholder : undefined
                      }
                      style={[styles.resend, resendTimer > 0 && styles.waiting]}
                      label={
                        resendTimer > 0
                          ? `Resend in ${resendTimer}s`
                          : 'Resend code'
                      }
                      disabled={resendTimer > 0 || isSendingOtp}
                      onPress={() => handleResendOtp('sms')}
                    />
                  </View>

                  {activeError ? (
                    <View style={styles.error} accessibilityLiveRegion="polite">
                      <Text style={styles.errorText}>{activeError}</Text>
                    </View>
                  ) : null}

                  <View ref={mainButtonRef} collapsable={false}>
                    <PrimaryButton
                      tone="gold"
                      label="Verify and continue"
                      loading={isVerifyingOtp}
                      disabled={otpCode.length < codeLength}
                      onPress={() => handleVerifyOtp()}
                    />
                  </View>
                  <View style={styles.textButtons}>
                    {config.otp.voiceFallbackEnabled ? (
                      <Button
                        variant="text"
                        size="sm"
                        labelColor={COLORS.text}
                        label="No text? Call me with the code"
                        disabled={isSendingOtp}
                        onPress={() => handleResendOtp('voice')}
                      />
                    ) : null}
                    <Button
                      variant="text"
                      size="sm"
                      labelColor={COLORS.text}
                      label="Change mobile number"
                      onPress={handleChangeNumber}
                    />
                  </View>
                </EnterView>
              )}

              <View style={styles.footer}>
                {config.supportPhone ? (
                  <Button
                    variant="text"
                    size="sm"
                    label={`Need help? Call the office ${config.supportPhone}`}
                    onPress={() => callNumber(config.supportPhone)}
                  />
                ) : null}
                <Text style={styles.terms}>
                  By continuing, you agree to {config.businessName}&apos;s
                  chauffeur terms &amp; privacy policy.
                </Text>
              </View>
            </View>
          </EnterView>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#151518', overflow: 'hidden' },
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  photo: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '58%',
    overflow: 'hidden',
  },
  shade: {
    ...StyleSheet.absoluteFill,
    backgroundImage:
      'linear-gradient(180deg, rgba(10, 10, 11, 0.62) 0%, rgba(10, 10, 11, 0.16) 38%, rgba(10, 10, 11, 0.82) 100%)',
  },
  scrollContent: { flexGrow: 1 },
  hero: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingBottom: 30,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 40,
  },
  // About 88 high whatever the phone: never a share of the screen height.
  logoBadge: {
    width: 88,
    height: 88,
    borderRadius: 22,
    padding: 9,
    backgroundColor: '#FFFFFF',
  },
  logo: { width: '100%', height: '100%' },
  brand: {
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 2,
    color: COLORS.goldLight,
  },
  brandSub: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 2.4,
    color: 'rgba(255, 255, 255, 0.7)',
    marginTop: 3,
  },
  heroTitle: {
    fontSize: 38,
    lineHeight: 44,
    fontWeight: '800',
    letterSpacing: -0.5,
    color: '#FFFFFF',
  },
  goldLine: {
    width: 48,
    height: 3,
    borderRadius: 2,
    backgroundColor: COLORS.gold,
    marginTop: 10,
    marginBottom: 10,
  },
  heroSubtitle: {
    fontSize: 15,
    lineHeight: 21,
    color: 'rgba(255, 255, 255, 0.86)',
  },
  sheet: {
    backgroundColor: COLORS.card,
    borderTopLeftRadius: 34,
    borderTopRightRadius: 34,
    paddingHorizontal: 22,
    paddingTop: 24,
  },
  blocked: {
    backgroundColor: COLORS.errorTint,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#F5C2C2',
    padding: 14,
    marginBottom: 18,
    gap: 4,
  },
  blockedTitle: { fontSize: 15, fontWeight: '700', color: COLORS.error },
  blockedText: { fontSize: 13.5, lineHeight: 19, color: COLORS.error },
  blockedCall: { alignSelf: 'flex-start', marginLeft: -12, marginTop: 2 },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.muted,
    marginBottom: 8,
    marginLeft: 2,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 60,
    paddingHorizontal: 16,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: 'transparent',
    backgroundColor: COLORS.fill,
    marginBottom: 14,
  },
  inputRowFocused: { borderColor: COLORS.brand, backgroundColor: COLORS.card },
  codeInput: {
    width: 48,
    height: '100%',
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
    color: COLORS.ink,
  },
  inputDivider: {
    width: 1,
    height: 26,
    backgroundColor: '#D9DDE6',
    marginHorizontal: 12,
  },
  input: {
    flex: 1,
    height: '100%',
    fontSize: 17,
    fontWeight: '500',
    color: COLORS.ink,
  },
  countries: { flexDirection: 'row', gap: 8, marginBottom: 24 },
  country: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.line,
    justifyContent: 'center',
  },
  countryActive: {
    backgroundColor: COLORS.brandTint,
    borderColor: COLORS.brand,
  },
  countryText: { fontSize: 13, fontWeight: '600', color: COLORS.muted },
  countryTextActive: { color: COLORS.brandDark },
  error: {
    backgroundColor: COLORS.errorTint,
    borderRadius: 14,
    padding: 13,
    marginBottom: 14,
  },
  errorText: { fontSize: 13.5, lineHeight: 19, color: COLORS.error },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 16,
  },
  dividerLine: { flex: 1, height: 1, backgroundColor: COLORS.line },
  dividerText: { marginHorizontal: 14, fontSize: 13, color: COLORS.muted },
  socials: { gap: 10 },
  social: { borderColor: '#DDE1EA' },
  socialMark: { fontSize: 18, lineHeight: 20, fontWeight: '800' },
  google: { color: '#DB4437' },
  facebook: { color: '#1877F2' },
  notice: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    color: COLORS.muted,
    marginTop: 12,
  },
  devCode: {
    alignItems: 'center',
    padding: 12,
    borderRadius: 16,
    backgroundColor: COLORS.brandTint,
    marginBottom: 16,
  },
  devCodeLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: COLORS.brandDark,
    marginBottom: 2,
  },
  devCodeValue: { fontSize: 17, fontWeight: '700', color: COLORS.ink },
  otpRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 14,
  },
  otpBox: {
    flex: 1,
    maxWidth: 52,
    height: 56,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'transparent',
    backgroundColor: COLORS.fill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  otpBoxFilled: { backgroundColor: COLORS.card, borderColor: COLORS.brandDark },
  otpBoxCurrent: { borderColor: COLORS.brand },
  otpDigit: { fontSize: 24, fontWeight: '700', color: COLORS.ink },
  hiddenInput: { ...StyleSheet.absoluteFill, opacity: 0.01 },
  otpMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  otpMetaText: { fontSize: 13.5, color: COLORS.muted },
  resend: { marginRight: -12 },
  // Counting down: grey label, not a faded one.
  waiting: { opacity: 1 },
  textButtons: { marginTop: 12, gap: 4 },
  footer: { alignItems: 'center', gap: 4, marginTop: 18 },
  terms: {
    fontSize: 11.5,
    lineHeight: 17,
    textAlign: 'center',
    color: COLORS.muted,
  },
});

export default LoginScreen;
