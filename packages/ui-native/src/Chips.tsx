// SPDX-License-Identifier: Apache-2.0

import { Pressable, Text, View } from 'react-native';
import { useTheme } from './theme.js';
import { fontFamily } from '@goose/tokens';

export interface ChipOption<T extends string> {
  value: T;
  label: string;
}

export interface ChipsProps<T extends string> {
  options: readonly ChipOption<T>[];
  value?: T | null;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
}

/** Square 48 px cells at their content width that wrap onto more rows (presets, counts). Selected = inverted ink. */
export function Chips<T extends string>({ options, value, onChange, accessibilityLabel }: ChipsProps<T>) {
  const { palette } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={{
              height: 48,
              minWidth: 48,
              paddingHorizontal: 16,
              justifyContent: 'center',
              alignItems: 'center',
              borderWidth: 1,
              borderColor: on ? palette.invBg : palette.hair,
              backgroundColor: on ? palette.invBg : 'transparent',
            }}
          >
            <Text style={{ fontFamily: fontFamily.wordMedium, fontSize: 17, color: on ? palette.invFg : palette.ink, includeFontPadding: false }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
