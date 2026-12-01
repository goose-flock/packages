// SPDX-License-Identifier: Apache-2.0

import { createContext } from 'react';
import type { SharedValue } from 'react-native-reanimated';

/**
 * What a scrolling Screen hands its footer: how far the slab is folded (0 open, 1 one line) and a place for the slab
 * to say how much height folding gives back. Absent outside a scrolling Screen: the slab stays as it is.
 */
export interface FooterFold {
  progress: SharedValue<number>;
  saves: SharedValue<number>;
}

export const FooterFoldContext = createContext<FooterFold | null>(null);
