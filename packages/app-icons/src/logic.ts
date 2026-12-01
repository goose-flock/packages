// SPDX-License-Identifier: Apache-2.0

/** The pure part of the icon switcher: no React, no native module. Safe for Node and vitest. */

export interface IconSetInfo {
  id: string;
  label: string;
}

/** What the native side offers. `getIcon` is the id of the enabled alias ('' when the build has none). */
export interface NativeIcons {
  getIcon(): string;
  setIcon(id: string): Promise<void>;
}

export interface IconApi {
  /** False where nothing can be switched (web, a build without the aliases). */
  readonly supported: boolean;
  getIcon(): string;
  setIcon(id: string): Promise<void>;
}

/** The id the stub reports, and the fallback when the native side reports no alias. */
export const DEFAULT_ICON = 'cutout';

/** The api over a native module, or the web stub (`'cutout'`, no-ops) when there is none. */
export function createIconApi(native: NativeIcons | null | undefined): IconApi {
  if (!native) {
    return { supported: false, getIcon: () => DEFAULT_ICON, setIcon: async () => undefined };
  }
  return {
    supported: true,
    getIcon: () => native.getIcon() || DEFAULT_ICON,
    setIcon: (id) => native.setIcon(id),
  };
}

export interface PickerTile<T extends IconSetInfo> {
  set: T;
  selected: boolean;
}

/** One tile per set, in the order given; the current one is marked. An unknown `current` marks the first set. */
export function pickerTiles<T extends IconSetInfo>(sets: readonly T[], current: string): PickerTile<T>[] {
  const known = sets.some((s) => s.id === current);
  return sets.map((set, i) => ({ set, selected: known ? set.id === current : i === 0 }));
}

/** The id to switch to when `tapped` is pressed, or null when it is the current one (nothing to do). */
export function selectionFor(sets: readonly IconSetInfo[], current: string, tapped: string): string | null {
  if (!sets.some((s) => s.id === tapped)) return null;
  const effective = sets.some((s) => s.id === current) ? current : sets[0]?.id;
  return tapped === effective ? null : tapped;
}

export const PICKER_NOTE = 'The home-screen icon can take a moment to update, and some launchers move the shortcut.';

export function tileAccessibilityLabel(label: string, selected: boolean): string {
  return selected ? `${label}, current icon` : `${label} icon`;
}
