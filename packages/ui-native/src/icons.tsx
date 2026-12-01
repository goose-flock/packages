// SPDX-License-Identifier: Apache-2.0

import Svg, { Path } from 'react-native-svg';

interface IconProps {
  size?: number;
  color: string;
}

/** Done check, square caps (mockup #ck). */
export function CheckIcon({ size = 16, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16">
      <Path d="M3 8.6l3.1 3L13 4.6" fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="square" />
    </Svg>
  );
}

export function BackIcon({ size = 16, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16">
      <Path d="M10 3L5 8l5 5" fill="none" stroke={color} strokeWidth={1.6} />
    </Svg>
  );
}

/** Points right: a row that opens something. */
export function ChevronRight({ size = 16, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16">
      <Path d="M6 3l5 5-5 5" fill="none" stroke={color} strokeWidth={1.6} />
    </Svg>
  );
}

/** Points down: a chip or row that opens a list. */
export function ChevronDown({ size = 16, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16">
      <Path d="M3 6l5 5 5-5" fill="none" stroke={color} strokeWidth={1.6} />
    </Svg>
  );
}
