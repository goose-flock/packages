// SPDX-License-Identifier: Apache-2.0

import { Children, Fragment, type ReactNode } from 'react';
import { Text, type TextProps } from 'react-native';
import { useTheme } from './theme.js';
import { flockOrange, flockOrangeOnPaper, fontFamily, labelStyle } from '@goose/tokens';

/** 'flock' is the flock speaking (the coach's sentence): flock orange, darkened on paper so it reads at AA. */
export type Tone = 'ink' | 'ink2' | 'ink3' | 'accent' | 'warn' | 'flock';

export function useTone(): (t: Tone) => string {
  const { palette, accentText } = useTheme();
  return (t) => (t === 'accent' ? accentText : t === 'warn' ? palette.warn : t === 'flock' ? (palette.name === 'light' ? flockOrangeOnPaper : flockOrange) : palette[t]);
}

export interface LabelProps extends TextProps {
  tone?: Tone;
  /** Exact colour, e.g. the foreground of a slab. Wins over `tone`. */
  color?: string;
}

/**
 * The × of "3 × 8" is too small and too wide in the expanded cut to read as a cross, so each × in a
 * string child is drawn in Archivo Regular at normal width, with a little air around it.
 */
function withCrosses(children: ReactNode): ReactNode {
  return Children.map(children, (child, i) => {
    if (typeof child !== 'string' || !child.includes('×')) return child;
    const parts = child.split('×');
    return (
      <Fragment key={i}>
        {parts.map((part, j) => (
          <Fragment key={j}>
            {j > 0 ? (
              <Text style={{ fontFamily: fontFamily.wordRegular, letterSpacing: 0, marginHorizontal: 2 }}>×</Text>
            ) : null}
            {part}
          </Fragment>
        ))}
      </Fragment>
    );
  });
}

/** Expanded caps, 12, tracking +0.08em. Uppercases its text. */
export function Label({ tone = 'ink3', color, style, children, ...rest }: LabelProps) {
  const toneColor = useTone();
  return (
    <Text
      {...rest}
      style={[
        {
          fontFamily: labelStyle.family,
          fontSize: labelStyle.fontSize,
          lineHeight: 16,
          letterSpacing: labelStyle.trackingEm * labelStyle.fontSize,
          textTransform: 'uppercase',
          color: color ?? toneColor(tone),
          includeFontPadding: false,
        },
        style,
      ]}
    >
      {withCrosses(children)}
    </Text>
  );
}
