/** The phone as a name sign: the name over the whole screen, sideways. */
import React from 'react';
import {
  Modal,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppConfigStore } from '../store';
import { COLORS } from './ui';

const LINE = 1.15;
/** A bold capital is about this wide, as a share of the font size. */
const LETTER = 0.72;

/** The biggest text that fits: words stay whole, over as many lines as fit. */
export const signFontSize = (name: string, width: number, height: number) => {
  const words = name.trim().split(/\s+/);
  for (let size = 200; size > 24; size -= 4) {
    const perLine = Math.floor(width / (size * LETTER));
    let lines = 1;
    let used = 0;
    let fits = true;
    for (const word of words) {
      if (word.length > perLine) {
        fits = false;
        break;
      }
      const next = used === 0 ? word.length : used + 1 + word.length;
      if (next > perLine) {
        lines += 1;
        used = word.length;
      } else {
        used = next;
      }
    }
    if (fits && lines * size * LINE <= height) {
      return size;
    }
  }
  return 24;
};

const NameSignScreen = ({
  name,
  visible,
  onClose,
}: {
  name: string;
  visible: boolean;
  onClose: () => void;
}) => {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const businessName = useAppConfigStore(state => state.config.businessName);
  // The long side of the phone is the width of the sign.
  const isTall = height > width;
  const long = (isTall ? height - insets.top - insets.bottom : width) - 48;
  const short = (isTall ? width : height) - 32;
  const size = signFontSize(name, long, short - 90);
  return (
    <Modal
      visible={visible}
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={['portrait', 'landscape']}
    >
      <StatusBar hidden={visible} />
      <Pressable
        style={styles.root}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={`Name sign: ${name}. Tap to close`}
      >
        <View
          style={[
            styles.sign,
            { width: long, height: short },
            isTall && styles.sideways,
          ]}
        >
          <Text style={styles.business} allowFontScaling={false}>
            {businessName}
          </Text>
          <Text
            style={[styles.name, { fontSize: size, lineHeight: size * LINE }]}
            allowFontScaling={false}
          >
            {name}
          </Text>
          <Text style={styles.hint} allowFontScaling={false}>
            Tap to close
          </Text>
        </View>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.brand,
  },
  sign: { alignItems: 'center', justifyContent: 'space-between' },
  sideways: { transform: [{ rotate: '90deg' }] },
  business: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 1,
    color: COLORS.goldLight,
  },
  name: { fontWeight: '800', textAlign: 'center', color: '#FFFFFF' },
  hint: { fontSize: 13, color: COLORS.gold },
});

export default NameSignScreen;
