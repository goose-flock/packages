// SPDX-License-Identifier: Apache-2.0

import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from './theme.js';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
  /** Wrap the content in a ScrollView and cap the sheet at 82% of the screen. Default true; pass false for a short fixed sheet. */
  scroll?: boolean;
}

/** A bottom sheet in the kit's style: sheet surface, hairline on top, no radius. Tapping the dim area closes it. */
export function Sheet({ visible, onClose, children, scroll = true }: SheetProps) {
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.72)' }} />
        <View
          style={{
            backgroundColor: palette.sheet,
            borderTopWidth: 1,
            borderTopColor: palette.hair,
            paddingHorizontal: 20,
            paddingTop: 16,
            paddingBottom: Math.max(insets.bottom, 16) + 8,
            ...(scroll ? { maxHeight: '82%' } : null),
          }}
        >
          {scroll ? <ScrollView bounces={false}>{children}</ScrollView> : children}
        </View>
      </View>
    </Modal>
  );
}
