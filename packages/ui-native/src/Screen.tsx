// SPDX-License-Identifier: Apache-2.0

import { useMemo, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedScrollHandler, useSharedValue, withTiming } from 'react-native-reanimated';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemeProvider, useTheme } from './theme.js';
import { FooterFoldContext, type FooterFold } from './footerFold.js';
import { slabFoldNext } from './logic/fold.js';
import { timing, useReducedMotion } from './motion.js';
import { gutter as gutterPx, type AppId, type ScreenMode, type SlabStyle } from '@goose/tokens';

export interface ScreenProps {
  /** 'black': always true black (session, rest). 'theme': follows the phone (Today, Finish, History, detail). */
  mode?: ScreenMode;
  /** Picks the app accent for everything inside. Defaults to the app of the nearest AppProvider. */
  app?: AppId;
  /** Override the slab style for this screen (the default lives in tokens.ts). */
  slabStyle?: SlabStyle;
  /** Scroll the content. Off for session screens: they hold still. */
  scroll?: boolean;
  /** Full-bleed bottom area, normally a Slab. Sits outside the gutter. */
  footer?: ReactNode;
  /**
   * Scrolling screens only: the footer's Slab folds to one line once the content moves and opens again back at the
   * top, so a long screen gets its room back. Default true; false keeps the slab full height.
   */
  foldFooter?: boolean;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

function Frame({ scroll, footer, foldFooter = true, children, style }: Omit<ScreenProps, 'mode' | 'app' | 'slabStyle'>) {
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const body = { paddingHorizontal: gutterPx } as const;

  const progress = useSharedValue(0);
  const state = useSharedValue<0 | 1>(0);
  const saves = useSharedValue(0);
  const fold = useMemo<FooterFold>(() => ({ progress, saves }), [progress, saves]);
  const folds = !!scroll && foldFooter && footer != null;
  // built here on the JS thread: the handler below runs on the UI thread and may only call worklets
  const foldTiming = useMemo(() => timing('enter', reduced), [reduced]);
  const onScroll = useAnimatedScrollHandler(
    {
      onScroll: (e) => {
        const room = e.contentSize.height - e.layoutMeasurement.height;
        const next = slabFoldNext(state.value, e.contentOffset.y, room, saves.value);
        if (next === state.value) return;
        state.value = next;
        progress.value = withTiming(next, foldTiming);
      },
    },
    [foldTiming],
  );

  return (
    <View style={{ flex: 1, backgroundColor: palette.ground, paddingTop: insets.top }}>
      <StatusBar style={palette.name === 'dark' ? 'light' : 'dark'} />
      {scroll ? (
        <Animated.ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={[body, { paddingBottom: 32 }, style]}
          onScroll={folds ? onScroll : undefined}
          scrollEventThrottle={16}
        >
          {children}
        </Animated.ScrollView>
      ) : (
        <View style={[{ flex: 1 }, body, style]}>{children}</View>
      )}
      {folds ? <FooterFoldContext.Provider value={fold}>{footer}</FooterFoldContext.Provider> : footer}
    </View>
  );
}

export function Screen({ mode = 'theme', app, slabStyle, ...rest }: ScreenProps) {
  return (
    <ThemeProvider mode={mode} app={app} slabStyle={slabStyle}>
      <Frame {...rest} />
    </ThemeProvider>
  );
}
