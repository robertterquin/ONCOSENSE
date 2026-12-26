import { useId, useState } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import Animated from 'react-native-reanimated';

import { useTransition } from '@/theme/motion';
import { radii, sizes, space } from '@/theme/tokens';
import { useDesign } from '@/theme/useTheme';

import { Icon } from './Icon';
import { MAX_FONT_SCALE, Text } from './Text';

type TextFieldProps = Omit<TextInputProps, 'style' | 'secureTextEntry'> & {
  /** Always visible above the field (placeholders vanish while typing). */
  label: string;
  /** Shown under the field in the danger colour, and announced. */
  error?: string | null;
  /** Password field with a Show / Hide button. */
  secure?: boolean;
  /**
   * A row inside a `Section` card (iOS grouped form): the label stays above in small
   * type, the input has no box of its own, and the label turns violet while typing.
   */
  grouped?: boolean;
};

/** Labelled text input, 56 pt tall (multi-line grows from three lines). */
const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);

export function TextField({
  label,
  error,
  secure = false,
  grouped = false,
  multiline,
  ...input
}: TextFieldProps) {
  const { palette, type } = useDesign();
  const [hidden, setHidden] = useState(true);
  const [focused, setFocused] = useState(false);
  const id = useId();
  const border = useTransition('base', ['borderColor', 'borderWidth']);

  const boxColors = {
    backgroundColor: palette.surface,
    borderColor: error ? palette.danger : focused ? palette.action : palette.border,
    borderWidth: error || focused ? 2 : 1.5,
  };

  const showButton = secure ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hidden ? `Show ${label.toLowerCase()}` : `Hide ${label.toLowerCase()}`}
      onPress={() => setHidden((value) => !value)}
      style={styles.showButton}>
      <Text variant="strong" tone="action">
        {hidden ? 'Show' : 'Hide'}
      </Text>
    </Pressable>
  ) : null;

  const sharedInputProps: TextInputProps = {
    maxFontSizeMultiplier: MAX_FONT_SCALE,
    accessibilityLabel: label,
    accessibilityLabelledBy: `${id}-label`,
    accessibilityHint: error ?? undefined,
    placeholderTextColor: palette.muted,
    secureTextEntry: secure && hidden,
    multiline,
    textAlignVertical: multiline ? 'top' : 'center',
    ...input,
    onFocus: (event) => {
      setFocused(true);
      input.onFocus?.(event);
    },
    onBlur: (event) => {
      setFocused(false);
      input.onBlur?.(event);
    },
  };

  return (
    <View style={grouped ? styles.groupedField : styles.field}>
      <Text
        variant={grouped ? 'caption' : 'row'}
        tone={grouped ? (error ? 'danger' : focused ? 'action' : 'muted') : 'ink'}
        nativeID={`${id}-label`}>
        {label}
      </Text>
      {secure ? (
        <Animated.View
          style={[
            styles.secureRow,
            !grouped && [styles.inputBox, border, boxColors],
          ]}>
          <TextInput
            {...sharedInputProps}
            style={[
              type('body'),
              styles.flexInput,
              grouped ? styles.groupedInput : styles.secureInput,
              { color: palette.ink },
            ]}
          />
          {showButton}
        </Animated.View>
      ) : (
        <AnimatedTextInput
          {...sharedInputProps}
          style={[
            type('body'),
            grouped ? styles.groupedInput : styles.input,
            !grouped && border,
            multiline && (grouped ? styles.groupedMultiline : styles.multiline),
            { color: palette.ink },
            !grouped && boxColors,
          ]}
        />
      )}
      {error ? (
        <View style={styles.error} accessibilityLiveRegion="polite">
          <Icon name="circle-alert" size={18} tone="danger" />
          <Text variant="supporting" tone="danger" style={styles.errorText}>
            {error}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

type SearchFieldProps = Omit<TextInputProps, 'style'> & {
  /** Read by screen readers (the field has no visible label). */
  accessibilityLabel: string;
};

/** Search input with a magnifier, for lists: slim and filled, like an iOS search bar. */
export function SearchField({ accessibilityLabel, ...input }: SearchFieldProps) {
  const { palette, type, highReadability } = useDesign();
  const canClear =
    Platform.OS !== 'ios' &&
    typeof input.value === 'string' &&
    input.value.length > 0 &&
    Boolean(input.onChangeText);

  return (
    <View
      style={[
        styles.searchBox,
        {
          backgroundColor: palette.surface,
          borderColor: highReadability ? palette.border : palette.line,
          borderWidth: highReadability ? 1.5 : 1,
        },
      ]}>
      <View style={styles.searchIcon} pointerEvents="none">
        <Icon name="search" size={18} tone="muted" />
      </View>
      <TextInput
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        accessibilityLabel={accessibilityLabel}
        placeholderTextColor={palette.muted}
        returnKeyType="search"
        clearButtonMode="while-editing"
        {...input}
        style={[type('body'), styles.searchInput, { color: palette.ink }]}
      />
      {canClear ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          hitSlop={6}
          onPress={() => input.onChangeText?.('')}
          style={styles.clearButton}>
          <Icon name="close" size={18} tone="muted" />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.sm },
  input: {
    minHeight: sizes.button + 2,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radii.control - 2,
    borderWidth: 1.5,
  },
  inputBox: {
    minHeight: sizes.button + 2,
    paddingLeft: space.lg,
    paddingRight: space.xs,
    borderRadius: radii.control - 2,
    borderWidth: 1.5,
  },
  secureRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  flexInput: { flex: 1, minWidth: 0 },
  secureInput: {
    paddingVertical: space.md,
  },
  multiline: { minHeight: 112 },
  groupedField: { gap: 2, paddingVertical: space.md },
  groupedInput: { minHeight: sizes.touch, paddingVertical: space.xs },
  groupedMultiline: { minHeight: 72 },
  showButton: {
    minHeight: sizes.touch,
    minWidth: sizes.touch,
    paddingHorizontal: space.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  error: { flexDirection: 'row', alignItems: 'flex-start', gap: space.xs + 2 },
  errorText: { flex: 1 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: sizes.touch,
    borderRadius: 12,
    paddingLeft: space.md,
    paddingRight: space.xs,
  },
  searchIcon: {
    marginRight: space.sm,
    justifyContent: 'center',
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    minHeight: sizes.touch,
    paddingVertical: space.sm,
    paddingRight: space.sm,
  },
  clearButton: {
    minWidth: sizes.touch,
    minHeight: sizes.touch,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
