// SPDX-License-Identifier: Apache-2.0

import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { createIconApi, type IconApi, type NativeIcons } from './logic.js';

/** The native module on Android; null on web, in tests and in a build without it. */
const native: NativeIcons | null = Platform.OS === 'android' ? requireOptionalNativeModule<NativeIcons>('GooseAppIcons') : null;

const api: IconApi = createIconApi(native);

/** True when the icon can be switched in this build. */
export const isIconSwitchingSupported: boolean = api.supported;

/** The id of the icon set the launcher shows now. Web stub: 'cutout'. */
export function getIcon(): string {
  return api.getIcon();
}

/** Enables the launcher alias of `id` and disables the others (the app is not restarted). Web stub: does nothing. */
export function setIcon(id: string): Promise<void> {
  return api.setIcon(id);
}
