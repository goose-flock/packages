// SPDX-License-Identifier: Apache-2.0

import type { ReactNode } from 'react';
import { Pressable, Text, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from './theme.js';
import { fontFamily, radius, target } from '@goose/tokens';

export interface PillProps {
  label: string;
  onPress?: () => void;
  /** Inverted ink fill (e.g. the one pill that matters). */
  inverted?: boolean;
  /** 56 in a session (rest actions), 44 elsewhere. */
  height?: 44 | 56;
  /** Something after the label, such as a `ChevronDown` for a chip that opens a list. */
  trailing?: ReactNode;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

/** Floating pill, radius = half the height. */
export function Pill({ label, onPress, inverted, height = target.session, trailing, accessibilityLabel, style }: PillProps) {
  const { palette } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={({ pressed }) => [
        {
          height,
          paddingHorizontal: 20,
          borderRadius: radius.half(height),
          alignItems: 'center',
          justifyContent: 'center',
          ...(trailing ? { flexDirection: 'row' as const, gap: 8 } : null),
          borderWidth: 1,
          borderColor: inverted ? 'transparent' : palette.hair,
          backgroundColor: inverted ? palette.invBg : pressed ? palette.hair2 : 'transparent',
          opacity: inverted && pressed ? 0.88 : 1,
        },
        style,
      ]}
    >
      <Text
        style={{
          fontFamily: fontFamily.wordMedium,
          fontSize: 15,
          color: inverted ? palette.invFg : palette.ink,
          includeFontPadding: false,
        }}
      >
        {label}
      </Text>
      {trailing}
    </Pressable>
  );
}
