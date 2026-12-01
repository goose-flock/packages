// SPDX-License-Identifier: Apache-2.0

import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/** What `send` reports. `delivered` = the receiver stored the event; it has not been read or trusted yet. */
export type SendResult = 'delivered' | 'not_installed' | 'rejected';

/** One stored event, as the receiving app's provider recorded it. `sender` and `cert` are the provider's own reading of the caller, never the sender's claim. */
export interface InboxEntry {
  /** The event JSON exactly as sent (at most 64 KB). */
  event: string;
  /** The calling package (one package for the calling uid, and one the receiver's `acceptFrom` lists), or null. */
  sender: string | null;
  /** SHA-256 of the sender's single signing certificate, lowercase hex; null when it has several signers or none can be read. */
  cert: string | null;
  /** When the provider stored it, epoch milliseconds. */
  at: number;
}

export interface FlockLinkNative {
  /** Calls the provider `content://<package>.flocklink` of the receiving app. Never throws. */
  send(packageName: string, eventJson: string): Promise<SendResult>;
  /** Everything stored since the last call, oldest first; removes it from the queue. Receiving apps only (`receive` in the plugin). */
  takeInbox(): InboxEntry[];
  /** Is this package on the phone and visible to this app (needs `queries` or `sendTo` in the plugin)? */
  isInstalled(packageName: string): boolean;
  /** `onFlockEvent` fires when a provider call stored something while JS runs; call `takeInbox` then. */
  addListener(event: 'onFlockEvent', listener: () => void): { remove(): void };
}

/** The native module on Android; null on web, in tests and in a build without it. Native module name: 'FlockLink'. */
export const flockLink: FlockLinkNative | null =
  Platform.OS === 'android' ? requireOptionalNativeModule<FlockLinkNative>('FlockLink') : null;
