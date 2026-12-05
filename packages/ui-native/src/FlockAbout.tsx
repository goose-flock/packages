// SPDX-License-Identifier: Apache-2.0

import type { ReactNode } from 'react';
import { Linking, Pressable, View } from 'react-native';
import type { AppId } from '@goose/tokens';
import { Body } from './Body.js';
import { Label } from './Label.js';
import { Egg } from './Egg.js';
import { ChevronRight } from './icons.js';
import { useTheme } from './theme.js';
import { ABOUT_FLOCK_TITLE, aboutLinks, ABOUT_MADE_BY, aboutHeading, otherApps } from './logic/about.js';

export interface FlockAboutProps {
  /** The app this is shown in. */
  app: AppId;
  /** Shown after the name, e.g. "2.0.0". */
  version: string;
  /** False for an app with no account: the delete row then reads "Delete your data". Default true. */
  hasAccount?: boolean;
}

function open(url: string) {
  void Linking.openURL(url).catch(() => {});
}

/**
 * The About block, the same in every app: name and version, the other
 * five apps (name, accent egg, job) each opening its site, the legal links, "Made by Goose Data".
 * Put it last in You. Theme-aware; mount inside the kit's providers.
 */
export function FlockAbout({ app, version, hasAccount = true }: FlockAboutProps) {
  const { palette } = useTheme();
  const row = (key: string, onPress: () => void, children: ReactNode, label: string) => (
    <Pressable
      key={key}
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 56,
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderColor: palette.hair2,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {children}
    </Pressable>
  );
  return (
    <View>
      <Body size="title">{aboutHeading(app, version)}</Body>
      <Label style={{ marginTop: 28, marginBottom: 4 }}>{ABOUT_FLOCK_TITLE}</Label>
      <View style={{ borderTopWidth: 1, borderColor: palette.hair2 }}>
        {otherApps(app).map((a) =>
          row(
            a.id,
            () => open(a.url),
            <>
              <Egg state="done" app={a.id} size={20} label={null} />
              <View style={{ flex: 1 }}>
                <Body strong>{a.name}</Body>
                <Body size="secondary" tone="ink2">{a.job}</Body>
              </View>
            </>,
            `${a.name}. ${a.job}`,
          ),
        )}
      </View>
      <View style={{ marginTop: 20, borderTopWidth: 1, borderColor: palette.hair2 }}>
        {aboutLinks(hasAccount).map((l) =>
          row(
            l.key,
            () => open(l.url),
            <>
              <Body style={{ flex: 1 }}>{l.label}</Body>
              <ChevronRight color={palette.ink3} />
            </>,
            l.label,
          ),
        )}
      </View>
      <Label style={{ marginTop: 24 }}>{ABOUT_MADE_BY}</Label>
    </View>
  );
}
