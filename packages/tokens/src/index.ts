// SPDX-License-Identifier: Apache-2.0

/**
 * @goose/tokens: design tokens of the Goose Flock apps. This file is the source of truth for the values.
 *
 * Pure data and pure functions only: no react-native imports, no dependencies, so Node, vitest,
 * React Native and a web build can all load it. Native-only helpers live in @goose/ui-native:
 * haptics (expo-haptics), motion (Reanimated), fonts (expo-font).
 */

// ---------------------------------------------------------------- colour

/** Primary action style. 'ink' = inverted ink (proposed), 'accent' = the app accent as the original mockup drew it. */
export type SlabStyle = 'ink' | 'accent';

/**
 * The one switch for the primary action style. Change it here and every Slab follows.
 * Default is inverted ink: white on black, black on paper.
 */
export const slab: SlabStyle = 'ink';

export type AppId = 'repr' | 'pantri' | 'nibbl' | 'recpy' | 'runr' | 'goosie';

/**
 * One accent per app. Live state and "yours" only, never a button fill (unless `slab` is 'accent').
 * Hex values are the design's oklch values converted to sRGB (React Native's colour parsing is not
 * guaranteed to take oklch on every SDK).
 *   repr    oklch(0.84 0.16 94)
 *   pantri  oklch(0.60 0.10 41.8)
 *   nibbl   oklch(0.6 0.15 155)
 *   recpy   #8900ff
 *   runr    "Air" #65cdf3 on black, #006e8e on paper (see accentOnPaper)
 *   goosie  flock orange
 */
export const accents: Record<AppId, string> = {
  repr: '#edc831',
  pantri: '#b26b4f',
  nibbl: '#009956',
  recpy: '#8900ff',
  runr: '#65cdf3',
  goosie: '#ff5900',
};

export type AppName = 'Repr' | 'Runr' | 'Nibbl' | 'Recpy' | 'Pantri' | 'Goosie';

export interface FlockApp {
  id: AppId;
  /** Capitalised display name: what a person reads. Ids stay lowercase. */
  name: AppName;
  /** One line, used in About, the website and the store. */
  job: string;
  url: `https://${AppId}.gooseapps.eu`;
}

/** The Goose Flock, in display order. The one list: no app writes its own copy. */
export const flockApps: readonly FlockApp[] = [
  { id: 'repr', name: 'Repr', job: 'Strength training with a coach.', url: 'https://repr.gooseapps.eu' },
  { id: 'runr', name: 'Runr', job: 'Running, kept simple.', url: 'https://runr.gooseapps.eu' },
  { id: 'nibbl', name: 'Nibbl', job: 'Food logging that stays on your phone.', url: 'https://nibbl.gooseapps.eu' },
  { id: 'recpy', name: 'Recpy', job: 'Recipes and cooking, step by step.', url: 'https://recpy.gooseapps.eu' },
  { id: 'pantri', name: 'Pantri', job: 'The shopping list.', url: 'https://pantri.gooseapps.eu' },
  { id: 'goosie', name: 'Goosie', job: 'The assistant for the flock.', url: 'https://goosie.gooseapps.eu' },
];

/** The display name of an app ('runr' -> 'Runr'). */
export function appName(id: AppId): AppName {
  return flockApps.find((a) => a.id === id)!.name;
}

/**
 * Accents that need their own value as text on paper, because the 58% darkening of `accentText` is
 * not the colour chosen for it. An app listed here uses it; the others use the formula.
 */
export const accentOnPaper: Partial<Record<AppId, string>> = {
  runr: '#006e8e',
};

/** Text on top of an accent fill. Recpy violet is the only accent dark enough for white. */
export const onAccent: Record<AppId, string> = {
  repr: '#000000',
  pantri: '#000000',
  nibbl: '#000000',
  recpy: '#ffffff',
  runr: '#000000',
  goosie: '#000000',
};

/** The flock speaking: the Honk dot, the coach's sentence, a handoff, Goosie. Rare by rule. */
export const flockOrange = '#ff5900';
/** The flock's orange as text on paper: #ff5900 is 2.9:1 there, this is 5.2:1 (AA for body text). */
export const flockOrangeOnPaper = '#b83c00';
/** Wrong, and "pain" in the check-in. Only. the alert red. */
export const red = '#e5352b';
/** Same red on paper, darkened for AA contrast (the mockup's light --warn). */
export const redOnPaper = '#c42419';

export type ThemeName = 'dark' | 'light';

export interface Palette {
  name: ThemeName;
  /** Screen background. */
  ground: string;
  /** Raised surface (cards, shade). */
  raise: string;
  /** Bottom-sheet surface (a step above `raise`, so a sheet reads over a raised card). */
  sheet: string;
  /** Primary text, 96%. */
  ink: string;
  /** Secondary text and done sets, 62%. */
  ink2: string;
  /** Labels and pending sets: 48% on black, 58% on paper, at least 4.5:1 on every ground. */
  ink3: string;
  /** The only lines: 16% and 8%. */
  hair: string;
  hair2: string;
  /** Inverted ink: background and foreground. "Yours" (a PR, a selection) and the default slab. */
  invBg: string;
  invFg: string;
  /** Wrong / pain. */
  warn: string;
}

export const paper = '#f6f5f2';

export const darkPalette: Palette = {
  name: 'dark',
  ground: '#000000',
  raise: '#0c0c0c',
  sheet: '#151515',
  ink: 'rgba(255,255,255,0.96)',
  ink2: 'rgba(255,255,255,0.62)',
  ink3: 'rgba(255,255,255,0.48)',
  hair: 'rgba(255,255,255,0.16)',
  hair2: 'rgba(255,255,255,0.08)',
  invBg: '#ffffff',
  invFg: '#000000',
  warn: red,
};

export const lightPalette: Palette = {
  name: 'light',
  ground: paper,
  raise: '#e7e7e3',
  sheet: '#e1e1dd',
  ink: 'rgba(8,8,8,0.94)',
  ink2: 'rgba(8,8,8,0.72)',
  ink3: 'rgba(8,8,8,0.58)',
  hair: 'rgba(8,8,8,0.18)',
  hair2: 'rgba(8,8,8,0.09)',
  invBg: '#0a0a0a',
  invFg: paper,
  warn: redOnPaper,
};

export const palettes: Record<ThemeName, Palette> = { dark: darkPalette, light: lightPalette };

/** The Look setting: Black (default), Paper, or Like phone. Apps keep it under `LOOK_KEY`. */
export type Look = 'black' | 'paper' | 'phone';
export const LOOK_KEY = 'flock.look';
export const DEFAULT_LOOK: Look = 'black';
export const looks: readonly Look[] = ['black', 'paper', 'phone'];

/** A stored value to a Look; anything unknown or missing is the default (black). */
export function parseLook(raw: unknown): Look {
  return raw === 'paper' || raw === 'phone' || raw === 'black' ? raw : DEFAULT_LOOK;
}

/** The palette a Look shows for a phone colour scheme. */
export function resolveLook(look: Look, scheme: 'light' | 'dark' | null | undefined): ThemeName {
  if (look === 'paper') return 'light';
  if (look === 'phone') return scheme === 'light' ? 'light' : 'dark';
  return 'dark';
}

/** Session and rest screens are always black, whatever the phone theme. */
export type ScreenMode = 'black' | 'theme';

export function resolveTheme(mode: ScreenMode, scheme: 'light' | 'dark' | null | undefined): ThemeName {
  if (mode === 'black') return 'dark';
  return scheme === 'light' ? 'light' : 'dark';
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/**
 * Accent as text. On black the accent itself; on paper it is darkened (58% accent over black,
 * the mockup's color-mix) so it keeps AA contrast.
 */
export function accentText(accent: string, theme: ThemeName): string {
  if (theme === 'dark') return accent;
  const [r, g, b] = hexToRgb(accent).map((v) => Math.round(v * 0.58));
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * The accent of an app as text: the accent itself on black; on paper the app's own `accentOnPaper`
 * value when it has one, otherwise the 58% formula of `accentText` (Repr's value, unchanged).
 */
export function accentTextFor(app: AppId, theme: ThemeName): string {
  if (theme === 'light') {
    const own = accentOnPaper[app];
    if (own) return own;
  }
  return accentText(accents[app], theme);
}

export interface SlabColors {
  bg: string;
  fg: string;
  /** Border above the slab, only when it is a ghost (nothing asked of you). */
  hair: string;
}

/** Slab fill and foreground for a style. The one place `slab: 'ink' | 'accent'` is resolved. */
export function slabColors(style: SlabStyle, palette: Palette, app: AppId): SlabColors {
  if (style === 'accent') return { bg: accents[app], fg: onAccent[app], hair: palette.hair };
  return { bg: palette.invBg, fg: palette.invFg, hair: palette.hair };
}

// ------------------------------------------------------------------ type

/** Static Archivo cuts, generated from the OFL variable font (the files ship in @goose/ui-native/assets/fonts). Keys are the expo-font family names. */
export const fontFamily = {
  numLight: 'Archivo_ExtraCondensed-Light',
  numRegular: 'Archivo_ExtraCondensed-Regular',
  numMedium: 'Archivo_ExtraCondensed-Medium',
  numSemiBold: 'Archivo_ExtraCondensed-SemiBold',
  numBold: 'Archivo_ExtraCondensed-Bold',
  wordRegular: 'Archivo-Regular',
  wordMedium: 'Archivo-Medium',
  wordSemiBold: 'Archivo-SemiBold',
  labelSemiBold: 'Archivo_ExtraExpanded-SemiBold',
} as const;

export type FontKey = keyof typeof fontFamily;

/** 168 rest clock, 104 current set, 44 row figures, 28 list figures, 17 body, 15 secondary, 12 labels. */
export const typeScale = {
  clock: 168,
  current: 104,
  row: 44,
  list: 28,
  body: 17,
  secondary: 15,
  label: 12,
} as const;

export type FigureSize = 'clock' | 'current' | 'row' | 'list';

/** Fit rule for long values on the current-set figure: 104 then 88 then 72. */
export const fitSteps = [104, 88, 72] as const;

/** Numerals: tabular and lining. Pass as `fontVariant`. */
export const tabularNums = ['tabular-nums', 'lining-nums'] as const;

export interface FigureStyle {
  fontSize: number;
  family: string;
  /** Tracking in em, converted to px by the renderer. */
  trackingEm: number;
  /** Line height as a fraction of fontSize. */
  lineHeightEm: number;
}

/** Figure type per scale step (mockup: n1 300, n2 600, n3 600, n4 500, all wdth 62). */
export const figureStyles: Record<FigureSize, FigureStyle> = {
  clock: { fontSize: typeScale.clock, family: fontFamily.numLight, trackingEm: -0.03, lineHeightEm: 0.95 },
  current: { fontSize: typeScale.current, family: fontFamily.numSemiBold, trackingEm: -0.02, lineHeightEm: 0.95 },
  row: { fontSize: typeScale.row, family: fontFamily.numSemiBold, trackingEm: -0.01, lineHeightEm: 1 },
  list: { fontSize: typeScale.list, family: fontFamily.numMedium, trackingEm: -0.01, lineHeightEm: 1.1 },
};

/** Unit size next to a figure: expanded caps, small, on the baseline. 12 up to 44, 15 at 88+ (mockup .n2 .u). */
export function unitSize(figureSize: number): number {
  if (figureSize >= 120) return 18;
  if (figureSize >= 72) return 15;
  return 12;
}

/** The × between figures: light, half size. */
export function timesSize(figureSize: number): number {
  return Math.round(figureSize / 2);
}

/** Label: expanded caps, 12, tracking +0.08em. */
export const labelStyle = { fontSize: typeScale.label, family: fontFamily.labelSemiBold, trackingEm: 0.08 } as const;

// --------------------------------------------------------- space, shape

export const space = { 4: 4, 8: 8, 12: 12, 16: 16, 20: 20, 24: 24, 32: 32, 48: 48, 64: 64 } as const;
export const gutter = 20;

export const radius = {
  /** Bleeds, rows, cells. */
  none: 0,
  /** Floating pills: half the height. */
  half: (height: number) => height / 2,
  /** Dots. */
  full: 9999,
} as const;

/** Targets: 44 minimum, 56 to 64 in a session. */
export const target = { min: 44, session: 56, cell: 64 } as const;
/** Slab: edge to edge, thumb height. Content area; the bottom safe inset is added by the component. */
export const slabMetrics = { top: 18, content: 72, minBottom: 24 } as const;

// ---------------------------------------------------------------- motion

/** ms. 120 state, 180 enter, 220 move; 280 for the slab growing into the rest clock. */
export const duration = { state: 120, enter: 180, move: 220, takeover: 280 } as const;
/** cubic-bezier(.2, 0, 0, 1) as [x1, y1, x2, y2]; @goose/ui-native/motion turns it into a Reanimated easing. */
export const curve = [0.2, 0, 0, 1] as const;
/** The Undo bar stays this long on the row just logged. */
export const undoMs = 5000;

// ---------------------------------------------------------------- haptics

/** What each moment should feel like. @goose/ui-native/haptics maps these to expo-haptics. */
export const hapticFor = {
  /** One tick per log. */
  log: 'tick',
  /** A heavy one at rest 0:00. */
  restEnd: 'heavy',
} as const;
