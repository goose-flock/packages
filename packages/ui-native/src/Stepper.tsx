// SPDX-License-Identifier: Apache-2.0

import { Pressable, Text, View } from 'react-native';
import { haptic } from './haptics.js';
import { stepDisabled, stepValue } from './logic/index.js';
import { useTheme } from './theme.js';
import { fontFamily } from '@goose/tokens';

export interface StepperProps {
  value: number;
  onChange: (value: number) => void;
  /** Default 1. */
  step?: number;
  min?: number;
  max?: number;
  /** Cell size: 44, or 56 where it is used mid-task. Default 44. */
  size?: 44 | 56;
  /** What a screen reader hears on each cell, e.g. "Fewer servings" and "More servings". */
  decrementLabel: string;
  incrementLabel: string;
}

/** Two square cells, `−` and `+`, with a hairline between. The value itself is drawn by the screen, next to it. */
export function Stepper({ value, onChange, step = 1, min, max, size = 44, decrementLabel, incrementLabel }: StepperProps) {
  const { palette } = useTheme();
  const cell = (dir: 1 | -1, label: string, glyph: string) => {
    const off = stepDisabled(value, dir, step, min, max);
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: off }}
        disabled={off}
        onPress={() => {
          haptic('tick');
          onChange(stepValue(value, dir, step, min, max));
        }}
        style={({ pressed }) => ({
          width: size,
          height: size,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed ? palette.hair2 : 'transparent',
          opacity: off ? 0.3 : 1,
        })}
      >
        <Text style={{ fontFamily: fontFamily.wordMedium, fontSize: 24, lineHeight: 28, color: palette.ink, includeFontPadding: false }}>{glyph}</Text>
      </Pressable>
    );
  };
  return (
    <View style={{ flexDirection: 'row', borderWidth: 1, borderColor: palette.hair, alignSelf: 'flex-start' }}>
      {cell(-1, decrementLabel, '−')}
      <View style={{ width: 1, backgroundColor: palette.hair }} />
      {cell(1, incrementLabel, '+')}
    </View>
  );
}
