// SPDX-License-Identifier: Apache-2.0

import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { drainFraction } from './logic/index.js';
import { useReducedMotion } from './motion.js';
import { useTheme } from './theme.js';

export interface DrainLineProps {
  /** Seconds left. Update it once a second: the line glides between updates. */
  seconds: number;
  /** Seconds the countdown started at (or was last changed to). */
  total: number;
  /** Line thickness, default 2. */
  height?: number;
  /** Default: the app accent. */
  color?: string;
}

/** A thin line that drains from full to empty with a countdown, on a hairline track. Under reduced motion it jumps. */
export function DrainLine({ seconds, total, height = 2, color }: DrainLineProps) {
  const { palette, accent } = useTheme();
  const reduced = useReducedMotion();
  const f = useSharedValue(drainFraction(seconds, total));
  useEffect(() => {
    f.value = withTiming(drainFraction(seconds, total), { duration: reduced ? 0 : 1000, easing: Easing.linear });
  }, [seconds, total, reduced, f]);
  const fill = useAnimatedStyle(() => ({ width: `${f.value * 100}%` }));
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ height, backgroundColor: palette.hair }}>
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: color ?? accent }, fill]} />
    </View>
  );
}
