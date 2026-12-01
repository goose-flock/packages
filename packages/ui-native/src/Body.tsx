// SPDX-License-Identifier: Apache-2.0

import { Text, type TextProps } from 'react-native';
import { useTone, type Tone } from './Label.js';
import { fontFamily, typeScale } from '@goose/tokens';

export type BodySize = 'display' | 'title' | 'body' | 'secondary';

const sizes = {
  display: { fontSize: 44, lineHeight: 48, letterSpacing: -0.66, family: fontFamily.wordSemiBold },
  title: { fontSize: 28, lineHeight: 32, letterSpacing: -0.62, family: fontFamily.wordSemiBold },
  body: { fontSize: typeScale.body, lineHeight: 24, letterSpacing: -0.14, family: fontFamily.wordRegular },
  secondary: { fontSize: typeScale.secondary, lineHeight: 20, letterSpacing: 0, family: fontFamily.wordRegular },
} as const;

export interface BodyProps extends TextProps {
  /** 'display' 44 (one big name: an aisle, a sheet title), 'title' 28 (block and exercise names), 'body' 17, 'secondary' 15. */
  size?: BodySize;
  tone?: Tone;
  color?: string;
  /** Medium weight instead of Regular (not for 'title', which is always SemiBold; ignored for 'display'). */
  strong?: boolean;
}

/** Words: Archivo Regular, Medium and SemiBold. Scales with the system font size. */
export function Body({ size = 'body', tone = 'ink', color, strong, style, children, ...rest }: BodyProps) {
  const toneColor = useTone();
  const s = sizes[size];
  return (
    <Text
      {...rest}
      style={[
        {
          fontFamily: strong && size !== 'display' ? fontFamily.wordMedium : s.family,
          fontSize: s.fontSize,
          lineHeight: s.lineHeight,
          letterSpacing: s.letterSpacing,
          color: color ?? toneColor(tone),
          includeFontPadding: false,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}
