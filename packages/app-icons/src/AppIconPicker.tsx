// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
import { Body, Label, useTheme } from '@goose/ui-native';
import { getIcon, setIcon } from './native.js';
import { PICKER_NOTE, pickerTiles, selectionFor, tileAccessibilityLabel, type IconSetInfo } from './logic.js';

export interface AppIconSet extends IconSetInfo {
  /** The set's full-bleed square image (`<app>-full.png`), shown on the tile. */
  preview: ImageSourcePropType;
}

export interface AppIconPickerProps {
  sets: readonly AppIconSet[];
  /** Called after the launcher alias changed. */
  onChange?: (id: string) => void;
  /** Called when switching failed. The tile stays on the previous set. */
  onError?: (error: unknown) => void;
  /** Line shown above the tiles, e.g. "Runr closes once while the icon switches." Default: the generic launcher note. */
  note?: string;
  style?: StyleProp<ViewStyle>;
}

/** Three tiles, one per set; the current one has the inverted ring. One tap switches. */
export function AppIconPicker({ sets, onChange, onError, note, style }: AppIconPickerProps) {
  const { palette } = useTheme();
  const [current, setCurrent] = useState<string>(() => getIcon());
  useEffect(() => setCurrent(getIcon()), []);

  const choose = useCallback(
    async (id: string) => {
      const next = selectionFor(sets, current, id);
      if (next === null) return;
      try {
        await setIcon(next);
        setCurrent(next);
        onChange?.(next);
      } catch (e) {
        onError?.(e);
      }
    },
    [sets, current, onChange, onError],
  );

  return (
    <View style={style}>
      <Body size="secondary" tone="ink3" style={{ marginBottom: 16 }}>
        {note ?? PICKER_NOTE}
      </Body>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {pickerTiles(sets, current).map(({ set, selected }) => (
          <Pressable
            key={set.id}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={tileAccessibilityLabel(set.label, selected)}
            onPress={() => void choose(set.id)}
            style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: 10, opacity: pressed ? 0.7 : 1 })}
          >
            <View
              style={{
                width: '100%',
                aspectRatio: 1,
                borderRadius: 22,
                padding: 4,
                overflow: 'hidden',
                borderWidth: selected ? 2 : 1,
                borderColor: selected ? palette.invBg : palette.hair,
              }}
            >
              <Image source={set.preview} resizeMode="cover" style={{ width: '100%', height: '100%', borderRadius: 18 }} />
            </View>
            <Label tone={selected ? 'ink' : 'ink3'}>{set.label}</Label>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
