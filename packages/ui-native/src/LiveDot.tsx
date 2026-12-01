// SPDX-License-Identifier: Apache-2.0

import { View } from 'react-native';
import { useTheme } from './theme.js';
import { radius } from '@goose/tokens';

export interface LiveDotProps {
  size?: number;
  /** Screen reader label; `null` hides it from them. Default "live". */
  label?: string | null;
}

/** The app's own accent as an 8 px dot: something is happening now (a run, a session, a shop). Not the flock's orange: that is `HonkDot`. */
export function LiveDot({ size = 8, label = 'live' }: LiveDotProps) {
  const { accent } = useTheme();
  return (
    <View
      accessible={label !== null}
      accessibilityLabel={label ?? undefined}
      importantForAccessibility={label === null ? 'no' : 'auto'}
      style={{ width: size, height: size, borderRadius: radius.full, backgroundColor: accent }}
    />
  );
}
