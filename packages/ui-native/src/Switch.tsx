// SPDX-License-Identifier: Apache-2.0

import { useEffect } from 'react';
import { Pressable } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { haptic } from './haptics.js';
import { timing, useReducedMotion } from './motion.js';
import { useTheme } from './theme.js';
import { radius, target } from '@goose/tokens';

export interface SwitchProps {
  value: boolean;
  onChange: (value: boolean) => void;
  /** Required: a switch is only a shape, so it has to say what it switches. */
  accessibilityLabel: string;
  disabled?: boolean;
  /** 'accent' (default): the app accent when on. 'ink': inverted ink when on (a quiet setting). */
  tone?: 'accent' | 'ink';
}

const TRACK_W = 52;
const TRACK_H = 32;
const KNOB = 24;
const PAD = 4;

/** A 52 x 32 track inside a 44 px touch target. On = accent (or inverted ink), off = hairline. Follows the theme. */
export function Switch({ value, onChange, accessibilityLabel, disabled, tone = 'accent' }: SwitchProps) {
  const { palette, accent, onAccent } = useTheme();
  const reduced = useReducedMotion();
  const x = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    x.value = withTiming(value ? 1 : 0, timing('state', reduced));
    return () => cancelAnimation(x);
  }, [value, reduced, x]);
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * (TRACK_W - KNOB - 2 * PAD) }] }));
  const onBg = tone === 'ink' ? palette.invBg : accent;
  const onKnob = tone === 'ink' ? palette.invFg : onAccent;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => {
        haptic('tick');
        onChange(!value);
      }}
      style={{ minHeight: target.min, minWidth: TRACK_W, justifyContent: 'center', opacity: disabled ? 0.4 : 1 }}
    >
      <Animated.View
        style={{
          width: TRACK_W,
          height: TRACK_H,
          borderRadius: radius.half(TRACK_H),
          padding: PAD,
          justifyContent: 'center',
          backgroundColor: value ? onBg : palette.hair,
        }}
      >
        <Animated.View
          style={[{ width: KNOB, height: KNOB, borderRadius: radius.half(KNOB), backgroundColor: value ? onKnob : palette.ink }, knob]}
        />
      </Animated.View>
    </Pressable>
  );
}
