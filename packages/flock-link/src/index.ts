// SPDX-License-Identifier: Apache-2.0

import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/** What `send` reports. `delivered` = the receiver stored the event; it has not been read or trusted yet. */
export type SendResult = 'delivered' | 'not_installed' | 'rejected';

/** One stored event, as the receiving app's provider recorded it. `sender` and `cert` are the provider's own reading of the caller, never the sender's claim. */
export interface InboxEntry {
  /** Stable id the provider gave the entry when it stored it (a UUID; `legacy-<hex>` for an entry written by 0.1.x). Acking uses it. */
  id: string;
  /** The event JSON exactly as sent (at most 64 KB). */
  event: string;
  /** The calling package (one package for the calling uid, and one the receiver's `acceptFrom` lists), or null. */
  sender: string | null;
  /** SHA-256 of the sender's single signing certificate, lowercase hex; null when it has several signers or none can be read. */
  cert: string | null;
  /** When the provider stored it, epoch milliseconds. */
  at: number;
  /** How many times `peekInbox` has returned this entry, this call included (1 on the first peek). Counted in Kotlin before JS sees the entry. */
  peeks: number;
}

export interface FlockLinkNative {
  /** Calls the provider `content://<package>.flocklink` of the receiving app. Never throws. */
  send(packageName: string, eventJson: string): Promise<SendResult>;
  /** Everything stored, oldest first. Removes nothing; adds 1 to each entry's `peeks`. Receiving apps only (`receive` in the plugin). */
  peekInbox(): InboxEntry[];
  /** Removes the entries with these ids; unknown ids are ignored. Returns how many were removed. Ack an entry only after its effect is committed (see `drainInbox` in `@goose/flock-link/inbox`). */
  ack(ids: string[]): number;
  /** Is this package on the phone and visible to this app (needs `queries` or `sendTo` in the plugin)? */
  isInstalled(packageName: string): boolean;
  /** `onFlockEvent` fires when a provider call stored something while JS runs; drain the inbox then. */
  addListener(event: 'onFlockEvent', listener: () => void): { remove(): void };
}

/** The native module on Android; null on web, in tests and in a build without it. Native module name: 'FlockLink'. */
export const flockLink: FlockLinkNative | null =
  Platform.OS === 'android' ? requireOptionalNativeModule<FlockLinkNative>('FlockLink') : null;
