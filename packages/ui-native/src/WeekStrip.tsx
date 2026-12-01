// SPDX-License-Identifier: Apache-2.0

import { Text, View } from 'react-native';
import { Egg } from './Egg.js';
import type { EggState } from './logic/index.js';
import { useTheme } from './theme.js';
import { fontFamily, labelStyle, type AppId } from '@goose/tokens';

export interface WeekDay {
  /** "M", "T", ... */
  label: string;
  /** 'none' = nothing planned that day: a dash instead of an egg. */
  state: EggState | 'none';
  /** A second small line under the egg, such as the date number. */
  sub?: string;
  /** Today's letter in full ink, whatever its state. */
  strong?: boolean;
  /** Another app's work shows in that app's accent (a run in runr's colour). */
  app?: AppId;
}

export interface WeekStripProps {
  /** Seven days. */
  days: readonly WeekDay[];
}

/** Seven days as eggs. Done is filled, today (not yet done) is ringed, the rest hollow. */
export function WeekStrip({ days }: WeekStripProps) {
  const { palette } = useTheme();
  return (
    <View style={{ flexDirection: 'row' }}>
      {days.map((d, i) => (
        <View key={`${d.label}${i}`} style={{ flex: 1, alignItems: 'center', gap: 8, minHeight: 44 }}>
          {d.state === 'none' ? (
            <View style={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }}>
              <View accessibilityLabel="nothing planned" style={{ width: 12, height: 2, backgroundColor: palette.ink3 }} />
            </View>
          ) : (
            <Egg state={d.state} size={24} app={d.app} />
          )}
          <Text
            style={{
              fontFamily: labelStyle.family,
              fontSize: 11,
              letterSpacing: 0.08 * 11,
              color: d.strong || d.state === 'now' ? palette.ink : palette.ink3,
              includeFontPadding: false,
            }}
          >
            {d.label}
          </Text>
          {d.sub ? (
            <Text style={{ fontFamily: fontFamily.wordRegular, fontSize: 12, color: d.strong ? palette.ink : palette.ink3, marginTop: -4, includeFontPadding: false }}>
              {d.sub}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}
