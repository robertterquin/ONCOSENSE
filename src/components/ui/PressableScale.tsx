import { useState } from 'react';
import { Pressable, StyleSheet, type PressableProps, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { useTransition } from '@/theme/motion';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type PressableScaleProps = PressableProps & {
  /** `scale`: buttons and cards settle to 97%. `fade`: list rows dim, as iOS lists do. */
  feedback?: 'scale' | 'fade';
};

/** A Pressable whose pressed state eases in and out (150 ms) instead of blinking. */
export function PressableScale({
  feedback = 'scale',
  style,
  onPressIn,
  onPressOut,
  ...rest
}: PressableScaleProps) {
  const [pressed, setPressed] = useState(false);
  // A variable, not a literal: Expo's generated types (local only, gitignored) require
  // `hovered`, while CI's plain React Native types reject it as an unknown property.
  const state = { pressed, hovered: false };
  const resolved = typeof style === 'function' ? style(state) : style;
  const callerProperty = (
    StyleSheet.flatten(resolved) as
      | { transitionProperty?: keyof ViewStyle | (keyof ViewStyle)[] }
      | undefined
  )?.transitionProperty;
  const ownProperty: keyof ViewStyle = feedback === 'scale' ? 'transform' : 'opacity';
  const mergedProperties = callerProperty
    ? Array.from(
        new Set<keyof ViewStyle>([
          ownProperty,
          ...(Array.isArray(callerProperty) ? callerProperty : [callerProperty]),
        ]),
      )
    : ownProperty;
  const transition = useTransition('fast', mergedProperties);
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(event) => {
        setPressed(true);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setPressed(false);
        onPressOut?.(event);
      }}
      style={[
        resolved,
        transition,
        // A disabled control keeps its own dimmed opacity.
        rest.disabled
          ? null
          : feedback === 'scale'
            ? { transform: [{ scale: pressed ? 0.97 : 1 }] }
            : { opacity: pressed ? 0.6 : 1 },
      ]}
    />
  );
}
