// SPDX-License-Identifier: Apache-2.0

import { Pressable, Text, View } from 'react-native';
import { useTheme } from './theme.js';
import { fontFamily, target } from '@goose/tokens';

export interface CellOption<T extends string> {
  value: T;
  label: string;
  /** Pain is the only coloured cell: red text, red fill when chosen. */
  pain?: boolean;
}

export type FeelValue = 'too_easy' | 'right' | 'too_hard' | 'pain';

/** The check-in: too easy, right, too hard, pain. */
export const checkInOptions: readonly CellOption<FeelValue>[] = [
  { value: 'too_easy', label: 'Too easy' },
  { value: 'right', label: 'Right' },
  { value: 'too_hard', label: 'Too hard' },
  { value: 'pain', label: 'Pain', pain: true },
];

export interface CellsProps<T extends string> {
  options: readonly CellOption<T>[];
  value?: T | null;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
  /** Cells per row. Default 2. */
  columns?: 1 | 2 | 3 | 4;
  /** Cell height. Default 64 (48 for a dense choice). */
  height?: 48 | 64;
}

/** Check-in cells (64 px by default) in a hairline grid, two columns by default. Selected = inverted ink. */
export function Cells<T extends string>({ options, value, onChange, accessibilityLabel, columns = 2, height = target.cell }: CellsProps<T>) {
  const { palette } = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={{ flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: 1, borderLeftWidth: 1, borderColor: palette.hair }}
    >
      {options.map((o) => {
        const on = o.value === value;
        const bg = on ? (o.pain ? palette.warn : palette.invBg) : 'transparent';
        const fg = on ? (o.pain ? '#ffffff' : palette.invFg) : o.pain ? palette.warn : palette.ink;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={{
              width: `${100 / columns}%`,
              height,
              justifyContent: 'center',
              paddingHorizontal: 14,
              borderRightWidth: 1,
              borderBottomWidth: 1,
              borderColor: palette.hair,
              backgroundColor: bg,
            }}
          >
            <Text style={{ fontFamily: fontFamily.wordMedium, fontSize: 17, color: fg, includeFontPadding: false }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
