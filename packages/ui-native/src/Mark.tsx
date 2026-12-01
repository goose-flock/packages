// SPDX-License-Identifier: LicenseRef-Goose-Brand
// The Goose Flock logo: brand art of Goose Data SRL, not covered by the Apache License. See https://github.com/goose-flock/.github/blob/main/TRADEMARKS.md

import Svg, { Path } from 'react-native-svg';
import { useTheme } from './theme.js';

// The Goose Flock logo ("Hallmark"): a goose head and neck carved from a coin.
const D =
  'M3.363 14.519 L5.7 7 C6.45 4.6 7.2 3 9.1 3 C9.9 3 10.3 3.45 11.1 4.1 L14 6.3 L10.5 6.7 L8 5.5 L9.7 8.3 L8.100 15.999 A8 8 0 1 0 3.363 14.519 Z';

export interface MarkProps {
  /** 16 to 24 in the apps. */
  size?: number;
  color?: string;
}

/** The Goose Flock logo. Sits next to the app name in expanded caps. */
export function Mark({ size = 20, color }: MarkProps) {
  const { palette } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" accessibilityLabel="The Goose Flock">
      <Path d={D} fill={color ?? palette.ink} />
    </Svg>
  );
}
