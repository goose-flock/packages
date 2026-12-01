// SPDX-License-Identifier: Apache-2.0

import { Pressable, Text, View } from 'react-native';
import { useTheme } from './theme.js';
import { fontFamily, radius, target } from '@goose/tokens';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

export interface SegmentedProps<T extends string> {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
  /** Segment height: 44 (default) or 56 where the toggle is used mid-task. */
  height?: 44 | 56;
}

/** `Bodyweight | +10 kg belt`. The selected segment is inverted ink so it reads at a glance. */
export function Segmented<T extends string>({ options, value, onChange, accessibilityLabel, height = target.min }: SegmentedProps<T>) {
  const { palette } = useTheme();
  const pad = 4;
  const h = height + 2 * pad;
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={{
        alignSelf: 'flex-start',
        flexDirection: 'row',
        height: h,
        padding: pad,
        gap: 2,
        borderWidth: 1,
        borderColor: palette.hair,
        borderRadius: radius.half(h),
      }}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={{
              height,
              paddingHorizontal: 18,
              justifyContent: 'center',
              borderRadius: radius.half(height),
              backgroundColor: on ? palette.invBg : 'transparent',
            }}
          >
            <Text
              style={{
                fontFamily: fontFamily.wordMedium,
                fontSize: 15,
                color: on ? palette.invFg : palette.ink2,
                includeFontPadding: false,
              }}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
