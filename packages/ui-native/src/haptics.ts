// SPDX-License-Identifier: Apache-2.0

import * as Haptics from 'expo-haptics';
import { hapticFor } from '@goose/tokens';

let enabled = true;

/** Haptics are optional (accessibility): the settings screen flips this. */
export function setHapticsEnabled(on: boolean): void {
  enabled = on;
}

/** One tick per log. */
export function tick(): void {
  if (enabled) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

/** A heavy one at rest 0:00. */
export function heavy(): void {
  if (enabled) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
}

export function haptic(kind: (typeof hapticFor)[keyof typeof hapticFor]): void {
  if (kind === 'heavy') heavy();
  else tick();
}
