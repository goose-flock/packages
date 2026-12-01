// SPDX-License-Identifier: Apache-2.0

import Svg, { Path } from 'react-native-svg';
import { useTheme } from './theme.js';
import { accents, type AppId } from '@goose/tokens';
import type { EggState } from './logic/index.js';

// An egg: narrower at the top. 16 x 16 box.
const EGG = 'M8 1.6C10.9 1.6 13.4 6 13.4 9.3C13.4 12.3 11 14.4 8 14.4C5 14.4 2.6 12.3 2.6 9.3C2.6 6 5.1 1.6 8 1.6Z';
const RING = 'M8 0.5C11.6 0.5 14.6 5.6 14.6 9.3C14.6 13 11.6 15.5 8 15.5C4.4 15.5 1.4 13 1.4 9.3C1.4 5.6 4.4 0.5 8 0.5Z';

export interface EggProps {
  /** hollow = planned, ringed = now, filled in the app accent = done, dashed = missing. */
  state: EggState;
  size?: number;
  /** Another app's work in that app's accent (a run from runr inside Repr). Default: this app's. */
  app?: AppId;
  /** Exact colour for the egg (an orange egg for the flock). Wins over `app` and the theme accent. */
  color?: string;
  /** Screen reader label; `null` hides the egg from them (a parent says it, like "Step 1 of 5"). Default: "egg, <state>". */
  label?: string | null;
}

/** The only drawn object. Carries state. */
export function Egg({ state, size = 16, app, color: colorProp, label }: EggProps) {
  const { palette, accent, accentText } = useTheme();
  const color = colorProp ?? (app ? accents[app] : accent);
  const live = colorProp ?? (app ? color : accentText);
  const tinted = !!(colorProp ?? app);
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" accessibilityLabel={label === null ? undefined : (label ?? `egg, ${state}`)}
      accessible={label !== null}
      importantForAccessibility={label === null ? 'no' : 'auto'}
    >
      {state === 'done' && <Path d={EGG} fill={color} />}
      {state === 'planned' && <Path d={EGG} fill="none" stroke={tinted ? color : palette.ink3} strokeWidth={1.4} />}
      {state === 'missing' && <Path d={EGG} fill="none" stroke={tinted ? color : palette.ink3} strokeWidth={1.4} strokeDasharray="2.2 2.2" />}
      {state === 'now' && (
        <>
          <Path d={RING} fill="none" stroke={live} strokeWidth={0.9} opacity={0.55} />
          <Path d={EGG} fill="none" stroke={live} strokeWidth={1.8} />
        </>
      )}
    </Svg>
  );
}
