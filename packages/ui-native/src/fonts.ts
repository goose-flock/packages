// SPDX-License-Identifier: Apache-2.0

import { useFonts } from 'expo-font';
import { fontFamily } from '@goose/tokens';

/** The Archivo cuts, keyed by the family names in tokens.ts. OFL licence: assets/fonts/OFL.txt in this package. */
export const fontSources = {
  [fontFamily.numLight]: require('../assets/fonts/Archivo_ExtraCondensed-Light.ttf'),
  [fontFamily.numRegular]: require('../assets/fonts/Archivo_ExtraCondensed-Regular.ttf'),
  [fontFamily.numMedium]: require('../assets/fonts/Archivo_ExtraCondensed-Medium.ttf'),
  [fontFamily.numSemiBold]: require('../assets/fonts/Archivo_ExtraCondensed-SemiBold.ttf'),
  [fontFamily.numBold]: require('../assets/fonts/Archivo_ExtraCondensed-Bold.ttf'),
  [fontFamily.wordRegular]: require('../assets/fonts/Archivo-Regular.ttf'),
  [fontFamily.wordMedium]: require('../assets/fonts/Archivo-Medium.ttf'),
  [fontFamily.wordSemiBold]: require('../assets/fonts/Archivo-SemiBold.ttf'),
  [fontFamily.labelSemiBold]: require('../assets/fonts/Archivo_ExtraExpanded-SemiBold.ttf'),
};

/** Load the cuts once at the root. Returns [loaded, error]; render nothing (splash stays up) until loaded. */
export function useAppFonts(): [boolean, Error | null] {
  return useFonts(fontSources);
}
