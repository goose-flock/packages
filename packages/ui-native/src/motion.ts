// SPDX-License-Identifier: Apache-2.0

import { Easing, useReducedMotion, type WithTimingConfig } from 'react-native-reanimated';
import { curve, duration } from '@goose/tokens';

/** cubic-bezier(.2, 0, 0, 1) */
export const easing = Easing.bezier(curve[0], curve[1], curve[2], curve[3]);

/** withTiming config for a named duration; instant when reduced motion is on. */
export function timing(kind: keyof typeof duration, reduced = false): WithTimingConfig {
  return { duration: reduced ? 0 : duration[kind], easing };
}

export { useReducedMotion };
