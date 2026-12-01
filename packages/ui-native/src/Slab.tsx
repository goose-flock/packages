// SPDX-License-Identifier: Apache-2.0

import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Figure } from './Figure.js';
import { Label } from './Label.js';
import { haptic } from './haptics.js';
import { slabAccessibilityLabel, figureText, createHoldGuard, slabFigure } from './logic/index.js';
import { useReducedMotion } from './motion.js';
import type { FigureParts } from './logic/fit.js';
import { useTheme } from './theme.js';
import { FooterFoldContext } from './footerFold.js';
import { SLAB_FOLDED_ROW } from './logic/fold.js';
import { fontFamily, gutter, slabColors, slabMetrics, target, undoMs } from '@goose/tokens';

export interface UndoProps {
  /** "Set 2 logged". */
  label: string;
  onUndo: () => void;
  /** Called when the 5 s run out (or whatever `ms` says). */
  onExpire?: () => void;
  /** Changes with every new log so the 5 s start over. */
  token?: string | number;
  ms?: number;
}

/** The 5 s Undo bar. Drains left to right; does nothing business-wise, it only calls back. */
export function UndoBar({ label, onUndo, onExpire, token, ms = undoMs }: UndoProps) {
  const { palette } = useTheme();
  const reduced = useReducedMotion();
  const w = useSharedValue(1);
  useEffect(() => {
    w.value = 1;
    if (!reduced) w.value = withTiming(0, { duration: ms, easing: Easing.linear });
    const t = setTimeout(() => onExpire?.(), ms);
    return () => {
      clearTimeout(t);
      cancelAnimation(w);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, ms, reduced]);
  const line = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  return (
    <View
      style={{
        height: target.min + 4,
        backgroundColor: palette.raise,
        borderTopWidth: 1,
        borderTopColor: palette.hair,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingLeft: gutter,
      }}
    >
      <Text style={{ fontFamily: fontFamily.wordRegular, fontSize: 15, color: palette.ink2, includeFontPadding: false }}>
        {label}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Undo, ${label}`}
        onPress={onUndo}
        hitSlop={4}
        style={{ height: '100%', paddingHorizontal: gutter, justifyContent: 'center' }}
      >
        <Label tone="ink">Undo</Label>
      </Pressable>
      <Animated.View
        style={[{ position: 'absolute', left: 0, top: 0, height: 2, backgroundColor: palette.ink3 }, line]}
      />
    </View>
  );
}

// a slab names its result in full: 44 first, then smaller, then two lines (the kit's fit rule, scaled to the slab)
const slabRowSteps = [44, 36, 30] as const;
const slabListSteps = [28, 24, 20] as const;

export interface SlabProps {
  /** What one tap does, in small caps: "Log set 3". */
  label: string;
  /** The result it names, as a figure: 100 KG x 5, or just { value: 'Done' }. */
  figure: FigureParts;
  onPress?: () => void;
  /** 'primary': the one action, filled. 'ghost': nothing is asked of you, no fill ("Keep going"). */
  variant?: 'primary' | 'ghost';
  /** A quiet line above the slab: "Same as last time? One tap." */
  hint?: string;
  /** Show the 5 s Undo bar above the slab (replaces the hint). */
  undo?: UndoProps;
  /** Ghost only: a secondary control on the right ("Stopped early"). */
  trailing?: ReactNode;
  /** Keep the gesture-area padding under the slab. False when a tab bar sits right below it. Default true. */
  inset?: boolean;
  /** 'tick' on tap (one per log), 'heavy', or false. Default 'tick'. */
  haptic?: 'tick' | 'heavy' | false;
  accessibilityLabel?: string;
  /**
   * Hold-to-confirm: the slab fires `onPress` only after a press held this long (ms), with a left-to-right fill
   * while held and a heavy haptic when it fires. A release before that fires nothing. Screen readers fire at once
   * through the `activate` action. Without it nothing changes.
   */
  holdMs?: number;
  /**
   * Font sizes the figure steps through, largest first (default 44, 36, 30; list slab 28, 24, 20). At the last
   * step a long figure wraps to two lines instead of shrinking further.
   */
  steps?: readonly number[];
  /** Figure colour (a palette colour from `useTheme()`); the label keeps the slab's own. Default: the slab's foreground. */
  figureColor?: string;
  /** Quiet figure: ink 3 on a ghost slab, 45% opacity on a filled one (a "nothing is asked of you" figure, like Pantri's walk mode). */
  dim?: boolean;
}

/**
 * The primary action: edge to edge at thumb height, names its result, one tap. Place it in
 * Screen's `footer`. The Undo bar and hint float above it so the slab itself never moves.
 */
export function Slab({
  label,
  figure,
  onPress,
  variant = 'primary',
  hint,
  undo,
  trailing,
  inset = true,
  haptic: h = 'tick',
  accessibilityLabel,
  holdMs,
  steps,
  figureColor,
  dim,
}: SlabProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const ghost = variant === 'ghost';
  const c = slabColors(theme.slab, theme.palette, theme.app);
  const bg = ghost ? theme.palette.ground : c.bg;
  const fg = ghost ? theme.palette.ink : c.fg;
  const figureLook = slabFigure({ ghost, fg, ink3: theme.palette.ink3, figureColor, dim });
  const bottom = inset ? Math.max(insets.bottom, slabMetrics.minBottom) : slabMetrics.top;

  // hold-to-confirm
  const reduced = useReducedMotion();
  const held = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // one touch: after a hold fires its release must not press the next action, even if the props changed meanwhile
  const [guard] = useState(createHoldGuard);
  const firedAt = useRef(0);
  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => () => clearTimer(), []);
  const fire = () => {
    // a screen reader can deliver the same activation twice (action and click): one fire per 400 ms
    const now = Date.now();
    if (now - firedAt.current < 400) return;
    firedAt.current = now;
    if (h) haptic('heavy');
    onPress?.();
  };
  const holdFill = useAnimatedStyle(() => ({ width: `${held.value * 100}%` }));

  // Under a scrolling Screen the slab folds to one line ("START  Guided workout · 51 min") once the content moves.
  // Not a hold-to-confirm slab or one with a trailing control: their fill and control would sit under the folded face.
  const foldCtx = useContext(FooterFoldContext);
  const fold = holdMs || (ghost && trailing) ? null : foldCtx;
  const noFold = useSharedValue(0);
  const p = fold?.progress ?? noFold;
  const foldedBottom = inset ? bottom : 12;
  const foldedH = 12 + SLAB_FOLDED_ROW + foldedBottom;
  const fullH = useSharedValue(0);
  const box = useAnimatedStyle(() => (fullH.value > 0 ? { height: fullH.value + (foldedH - fullH.value) * p.value } : {}));
  const fullFace = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, p.value * 2) }));
  const foldedFace = useAnimatedStyle(() => ({ opacity: Math.max(0, p.value * 2 - 1) }));

  const slab = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? slabAccessibilityLabel(label, figureText(figure))}
      {...(holdMs ? { accessibilityActions: [{ name: 'activate' as const }], onAccessibilityAction: () => fire() } : null)}
      // The touch handlers are always attached (not only while `holdMs` is set): a hold that fires can change the
      // props (Pause -> Resume, no holdMs), and the release of that touch must still be recognised and swallowed.
      onPressIn={() => {
        guard.pressIn();
        if (!holdMs) return;
        clearTimer();
        cancelAnimation(held);
        held.value = reduced ? 1 : 0;
        if (!reduced) held.value = withTiming(1, { duration: holdMs, easing: Easing.linear });
        timer.current = setTimeout(() => {
          timer.current = null;
          guard.fired();
          fire();
        }, holdMs);
      }}
      onPressOut={() => {
        clearTimer();
        cancelAnimation(held);
        held.value = reduced ? 0 : withTiming(0, { duration: 120 });
        // onPress follows onPressOut in the same release; a cancelled touch has no onPress, so forget it after
        setTimeout(() => guard.settle(), 0);
      }}
      onPress={() => {
        if (guard.swallowsPress()) return; // the release of a touch whose hold already fired
        if (holdMs) {
          // a touch fires from the timer; a click without a touch (keyboard, a screen reader that skips the action) fires here
          if (!guard.isTouch()) fire();
        } else {
          if (h) haptic(h === 'heavy' ? 'heavy' : 'tick');
          onPress?.();
        }
      }}
      onLayout={fold ? (e) => {
        const h = e.nativeEvent.layout.height;
        fullH.value = h;
        fold.saves.value = Math.max(0, h - foldedH);
      } : undefined}
      style={({ pressed }) => ({
        backgroundColor: bg,
        borderTopWidth: ghost ? 1 : 0,
        borderTopColor: c.hair,
        paddingTop: slabMetrics.top,
        paddingBottom: bottom,
        paddingHorizontal: gutter,
        minHeight: slabMetrics.top + slabMetrics.content + bottom,
        flexDirection: 'row',
        alignItems: 'flex-end',
        justifyContent: 'space-between',
        opacity: pressed && !ghost && !holdMs ? 0.88 : 1,
        ...(holdMs ? { overflow: 'hidden' as const } : null),
      })}
    >
      {holdMs ? (
        <Animated.View
          pointerEvents="none"
          style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: fg, opacity: ghost ? 0.12 : 0.22 }, holdFill]}
        />
      ) : null}
      <Animated.View style={[{ flexShrink: 1, flexGrow: 1 }, fold ? fullFace : null]}>
        <Label color={fg} style={{ opacity: ghost ? 0.5 : 0.72 }}>
          {label}
        </Label>
        <Figure
          {...figure}
          size={ghost ? 'list' : 'row'}
          color={figureLook.color}
          weight={ghost ? 'medium' : 'semibold'}
          fit
          steps={steps ?? (ghost ? slabListSteps : slabRowSteps)}
          style={{ marginTop: 6, alignSelf: 'stretch', opacity: figureLook.opacity }}
        />
      </Animated.View>
      {ghost ? trailing : null}
    </Pressable>
  );

  return (
    <View style={{ position: 'relative' }}>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: '100%' }}>
        {undo ? (
          <UndoBar {...undo} />
        ) : hint ? (
          <Text
            style={{
              fontFamily: fontFamily.wordRegular,
              fontSize: 15,
              lineHeight: 20,
              color: theme.palette.ink3,
              paddingHorizontal: gutter,
              paddingBottom: 10,
            }}
          >
            {hint}
          </Text>
        ) : null}
      </View>
      {fold ? (
        // the full slab keeps its own height and is clipped from the top; the one-line face fades in over its foot
        <Animated.View style={[{ overflow: 'hidden', justifyContent: 'flex-end' }, box]}>
          {slab}
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: 0,
                height: foldedH,
                paddingTop: 12,
                paddingBottom: foldedBottom,
                paddingHorizontal: gutter,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                backgroundColor: bg,
                borderTopWidth: ghost ? 1 : 0,
                borderTopColor: c.hair,
              },
              foldedFace,
            ]}
          >
            <Label color={fg} style={{ opacity: ghost ? 0.5 : 0.72 }}>
              {label}
            </Label>
            <Text
              numberOfLines={1}
              style={{
                flexShrink: 1,
                fontFamily: fontFamily.numSemiBold,
                fontSize: 26,
                color: figureLook.color,
                opacity: figureLook.opacity,
                includeFontPadding: false,
              }}
            >
              {figureText(figure)}
            </Text>
          </Animated.View>
        </Animated.View>
      ) : (
        slab
      )}
    </View>
  );
}
