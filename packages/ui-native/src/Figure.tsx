// SPDX-License-Identifier: Apache-2.0

import { useState } from 'react';
import { Text, View, useWindowDimensions, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { fitFigureSize, UNIT_GAP_EM, type FigureParts } from './logic/fit.js';
import { figureText } from './logic/index.js';
import { useTheme } from './theme.js';
import {
  fontFamily,
  figureStyles,
  gutter,
  tabularNums,
  timesSize,
  unitSize,
  labelStyle,
  type FigureSize,
} from '@goose/tokens';
import type { CondensedWeight } from './logic/metrics.js';

const weightFamily: Record<CondensedWeight, string> = {
  regular: fontFamily.numRegular,
  light: fontFamily.numLight,
  medium: fontFamily.numMedium,
  semibold: fontFamily.numSemiBold,
  bold: fontFamily.numBold,
};

export interface FigureProps extends FigureParts {
  /** 'clock' 168, 'current' 104, 'row' 44, 'list' 28. */
  size?: FigureSize;
  /** Apply the 104 -> 88 -> 72 fit rule. Defaults to on for 'current'. */
  fit?: boolean;
  /** Font sizes the fit rule steps through, largest first (default 104/88/72). At the smallest step a long value wraps to two lines. */
  steps?: readonly number[];
  /** Override the cut: regular, light, medium, semibold or bold. Defaults per size (clock light, current/row semibold, list medium). */
  weight?: CondensedWeight;
  /** Figure colour; unit and × are the same colour, quieter. Defaults to ink. */
  color?: string;
  /** Underline the numbers to say "tap to edit" (the mockup's .ed). */
  editable?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * A number with its unit and an optional second figure: `100 KG × 5`. Condensed tabular numerals,
 * the unit in expanded caps small on the baseline, the × light at half size.
 */
export function Figure({
  value,
  unit,
  times,
  timesUnit,
  size = 'row',
  fit,
  steps,
  weight,
  color,
  editable,
  empty,
  timesEmpty,
  style,
}: FigureProps) {
  const { palette } = useTheme();
  const { width: screenWidth, fontScale } = useWindowDimensions();
  const [avail, setAvail] = useState<number | null>(null);
  const base = figureStyles[size];
  const fg = color ?? palette.ink;
  const cut: CondensedWeight =
    weight ?? (size === 'clock' ? 'light' : size === 'list' ? 'medium' : 'semibold');
  const family = weight ? weightFamily[weight] : base.family;

  const parts: FigureParts = { value, unit, times, timesUnit };
  const doFit = fit ?? size === 'current';
  const px = doFit ? fitFigureSize(parts, avail ?? screenWidth - 2 * gutter, fontScale, cut, steps) : base.fontSize;

  const wrapLast = !!steps && doFit && px === steps[steps.length - 1];
  const num = {
    fontFamily: family,
    fontSize: px,
    lineHeight: Math.round(px * base.lineHeightEm),
    letterSpacing: base.trackingEm * px,
    fontVariant: [...tabularNums],
    color: fg,
    includeFontPadding: false,
  } as const;
  // An empty field reads as one: faint 0, underline in full ink instead of the hairline.
  const underlineFor = (isEmpty?: boolean) =>
    editable
      ? ({ borderBottomWidth: 2, borderBottomColor: isEmpty ? palette.ink : palette.hair, paddingBottom: 4 } as const)
      : null;
  const numFor = (isEmpty?: boolean) => (isEmpty ? { ...num, color: palette.ink3 } : num);
  const unitPx = unitSize(px);
  const unitEl = (u: string) => (
    <Text
      style={{
        fontFamily: labelStyle.family,
        fontSize: unitPx,
        letterSpacing: 0.06 * unitPx,
        textTransform: 'uppercase',
        color: fg,
        opacity: 0.65,
        marginLeft: UNIT_GAP_EM * unitPx,
        includeFontPadding: false,
      }}
    >
      {u}
    </Text>
  );
  const tPx = timesSize(px);

  return (
    <View
      style={style}
      onLayout={doFit ? (e: LayoutChangeEvent) => setAvail(e.nativeEvent.layout.width) : undefined}
      accessible
      accessibilityLabel={figureText({ value, unit, times, timesUnit }).toLowerCase()}
    >
      <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'nowrap' }}>
        <View style={[underlineFor(empty), { flexShrink: 1 }]}>
          <Text style={numFor(empty)} numberOfLines={wrapLast ? 2 : 1}>
            {value}
          </Text>
        </View>
        {unit ? unitEl(unit) : null}
        {times !== undefined ? (
          <>
            <Text
              style={{
                fontFamily: fontFamily.numLight,
                fontSize: tPx,
                color: fg,
                opacity: 0.5,
                marginHorizontal: 0.14 * tPx,
                transform: [{ translateY: -0.17 * px }],
                includeFontPadding: false,
              }}
            >
              {'×'}
            </Text>
            <View style={underlineFor(timesEmpty)}>
              <Text style={numFor(timesEmpty)} numberOfLines={1}>
                {times}
              </Text>
            </View>
            {timesUnit ? unitEl(timesUnit) : null}
          </>
        ) : null}
      </View>
    </View>
  );
}
