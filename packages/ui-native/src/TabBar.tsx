// SPDX-License-Identifier: Apache-2.0

import { Pressable, View } from 'react-native';
import { target } from '@goose/tokens';
import { Label } from './Label.js';
import { ThemeProvider, useTheme } from './theme.js';

/**
 * The part of a custom tab bar's props the kit uses. It matches what expo-router / React Navigation pass to
 * `tabBar` structurally, so the kit imports neither: `<Tabs tabBar={(p) => <TabBar titles={TITLES} {...p} />}>`.
 */
export interface TabBarProps {
  state: { index: number; routes: readonly { key: string; name: string }[] };
  emitter: {
    emit(event: { type: 'tabPress' | 'tabLongPress'; target: string; canPreventDefault?: true }): unknown;
  };
  navigateToTab: (key: string) => void;
  insets: { bottom: number };
  /** Route name to label. A route without a title shows its name. */
  titles?: Record<string, string>;
}

function Bar({ state, emitter, navigateToTab, insets, titles }: TabBarProps) {
  const { palette } = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row',
        backgroundColor: palette.ground,
        borderTopWidth: 1,
        borderTopColor: palette.hair2,
        paddingBottom: insets.bottom,
      }}
    >
      {state.routes.map((route, i) => {
        const focused = state.index === i;
        const title = titles?.[route.name] ?? route.name;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={title}
            onPress={() => {
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true }) as { defaultPrevented?: boolean } | undefined;
              if (!focused && !event?.defaultPrevented) navigateToTab(route.key);
            }}
            onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
            style={{ flex: 1, minHeight: target.session, alignItems: 'center', justifyContent: 'center' }}
          >
            <Label tone={focused ? 'ink' : 'ink3'}>{title}</Label>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Label-only tab bar: labels in expanded caps, no icons, ink when current, faint otherwise, a hairline above.
 * The label carries focus; there is no indicator. Follows the phone theme; the app comes from `AppProvider`.
 */
export function TabBar(props: TabBarProps) {
  return (
    <ThemeProvider mode="theme">
      <Bar {...props} />
    </ThemeProvider>
  );
}
