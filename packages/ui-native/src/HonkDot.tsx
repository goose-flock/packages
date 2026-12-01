// SPDX-License-Identifier: Apache-2.0

import { useEffect } from 'react';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { flockOrange, radius } from '@goose/tokens';

export interface HonkDotProps {
  size?: number;
  /** Breathe (1.6 s) while Honk is working. Off under reduced motion. */
  pulse?: boolean;
}

/** The orange dot. In the apps it means one thing only: the flock (Honk) is speaking. */
export function HonkDot({ size = 8, pulse = false }: HonkDotProps) {
  const reduced = useReducedMotion();
  const o = useSharedValue(1);
  useEffect(() => {
    if (pulse && !reduced) {
      o.value = withRepeat(
        withSequence(
          withTiming(0.3, { duration: 800, easing: Easing.inOut(Easing.ease) }),
          withTiming(1, { duration: 800, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
      );
    } else {
      cancelAnimation(o);
      o.value = 1;
    }
    return () => cancelAnimation(o);
  }, [pulse, reduced, o]);
  const a = useAnimatedStyle(() => ({ opacity: o.value }));
  return (
    <Animated.View
      accessibilityLabel="Honk"
      style={[{ width: size, height: size, borderRadius: radius.full, backgroundColor: flockOrange }, a]}
    />
  );
}
