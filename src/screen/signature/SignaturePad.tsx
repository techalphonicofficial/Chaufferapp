import React, {
  memo,
  Ref,
  useCallback,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  GestureResponderEvent,
  LayoutChangeEvent,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Button, COLORS } from '../ui';
import { encodeSignaturePng, SignaturePoint } from './png';

export type SignaturePadHandle = {
  clear: () => void;
  /** The signature as a PNG, base64 (no `data:` prefix); null when empty. */
  toBase64: () => string | null;
};

type Stroke = SignaturePoint[];

const THICKNESS = 3;
/** Points closer than this to the last one are skipped. */
const MIN_STEP = 2;
const PAD_HEIGHT = 180;

/** One stroke: a rounded bar per segment (a dot for a single point). */
const StrokeView = memo(({ stroke }: { stroke: Stroke }) => {
  if (!stroke.length) {
    return null;
  }
  const pairs: [SignaturePoint, SignaturePoint][] =
    stroke.length === 1
      ? [[stroke[0], stroke[0]]]
      : stroke.slice(1).map((point, i) => [stroke[i], point]);
  return (
    <>
      {pairs.map(([a, b], i) => {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const length = Math.sqrt(dx * dx + dy * dy);
        const width = length + THICKNESS;
        return (
          <View
            key={i}
            style={[
              styles.segment,
              {
                width,
                left: (a.x + b.x) / 2 - width / 2,
                top: (a.y + b.y) / 2 - THICKNESS / 2,
                transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }],
              },
            ]}
          />
        );
      })}
    </>
  );
});

/** A white box to sign in with a finger, with a "Clear" button. */
const SignaturePad = ({
  onChange,
  onDrawingChange,
  ref,
}: {
  onChange: (hasInk: boolean) => void;
  /** true while the finger is down: the page can stop scrolling. */
  onDrawingChange?: (drawing: boolean) => void;
  ref?: Ref<SignaturePadHandle>;
}) => {
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [current, setCurrent] = useState<Stroke | null>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const currentRef = useRef<Stroke | null>(null);
  const size = useRef({ width: 0, height: PAD_HEIGHT });

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    size.current = { width, height };
  };

  const pointOf = (event: GestureResponderEvent): SignaturePoint => {
    const { width, height } = size.current;
    const { locationX, locationY } = event.nativeEvent;
    return {
      x: Math.max(0, Math.min(width, locationX)),
      y: Math.max(0, Math.min(height, locationY)),
    };
  };

  const clear = useCallback(() => {
    strokesRef.current = [];
    currentRef.current = null;
    setStrokes([]);
    setCurrent(null);
    onChange(false);
  }, [onChange]);

  useImperativeHandle(
    ref,
    () => ({
      clear,
      toBase64: () => {
        const all = strokesRef.current.filter(stroke => stroke.length);
        const { width, height } = size.current;
        if (!all.length || width <= 0 || height <= 0) {
          return null;
        }
        return encodeSignaturePng(all, width, height);
      },
    }),
    [clear],
  );

  const start = (event: GestureResponderEvent) => {
    const stroke = [pointOf(event)];
    currentRef.current = stroke;
    setCurrent(stroke);
    onDrawingChange?.(true);
  };

  const move = (event: GestureResponderEvent) => {
    const stroke = currentRef.current;
    if (!stroke) {
      return;
    }
    const point = pointOf(event);
    const last = stroke[stroke.length - 1];
    const dx = point.x - last.x;
    const dy = point.y - last.y;
    if (dx * dx + dy * dy < MIN_STEP * MIN_STEP) {
      return;
    }
    const next = [...stroke, point];
    currentRef.current = next;
    setCurrent(next);
  };

  const end = () => {
    const stroke = currentRef.current;
    currentRef.current = null;
    setCurrent(null);
    onDrawingChange?.(false);
    if (stroke?.length) {
      const next = [...strokesRef.current, stroke];
      strokesRef.current = next;
      setStrokes(next);
      onChange(true);
    }
  };

  const empty = !strokes.length && !current;

  return (
    <View style={styles.root}>
      <View
        style={styles.pad}
        onLayout={onLayout}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onStartShouldSetResponderCapture={() => true}
        onMoveShouldSetResponderCapture={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={start}
        onResponderMove={move}
        onResponderRelease={end}
        onResponderTerminate={end}
        accessibilityLabel="Signature box. Sign here with your finger."
      >
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <View style={styles.baseline} />
          <Text style={styles.cross}>✕</Text>
          {empty ? <Text style={styles.hint}>Sign here</Text> : null}
          {strokes.map((stroke, i) => (
            <StrokeView key={i} stroke={stroke} />
          ))}
          {current ? <StrokeView stroke={current} /> : null}
        </View>
      </View>
      <Button
        variant="text"
        size="sm"
        // Grey when there is nothing to clear, as before.
        labelColor={empty ? COLORS.placeholder : undefined}
        style={[styles.clear, empty && styles.clearOff]}
        label="Clear"
        accessibilityLabel="Clear the signature"
        disabled={empty}
        onPress={clear}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { gap: 8 },
  pad: {
    height: PAD_HEIGHT,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: COLORS.brandBorder,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  baseline: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: 44,
    height: 1,
    backgroundColor: COLORS.line,
  },
  cross: {
    position: 'absolute',
    left: 24,
    bottom: 50,
    fontSize: 14,
    color: COLORS.placeholder,
  },
  hint: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: PAD_HEIGHT / 2 - 34,
    textAlign: 'center',
    fontSize: 15,
    color: COLORS.placeholder,
  },
  segment: {
    position: 'absolute',
    height: THICKNESS,
    borderRadius: THICKNESS / 2,
    backgroundColor: COLORS.ink,
  },
  clear: { alignSelf: 'flex-end', marginRight: -12 },
  clearOff: { opacity: 1 },
});

export default SignaturePad;
