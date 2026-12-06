import { useState, type ReactNode, type Ref } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
  type TextInputProps,
} from 'react-native';

import type { Palette } from '@/constants/colors';
import { useAppearance, useThemedStyles } from '@/context/appearance';

// Everything a normal TextInput accepts, plus a few extras of our own
type TextFieldProps = Omit<TextInputProps, 'style' | 'secureTextEntry'> & {
  label: string;
  error?: string; // red message under the box
  hint?: string; // grey helper text under the box (hidden while there's an error)
  labelAccessory?: ReactNode; // something on the right of the label, e.g. "Forgot password?"
  isPassword?: boolean; // hides the text and adds a Show/Hide toggle
  ref?: Ref<TextInputInstance>;
};

// A labelled text box with focus, error and password handling built in.
// Used by Login, Sign up and Forgot password.
export function TextField({
  label,
  error,
  hint,
  labelAccessory,
  isPassword = false,
  ref,
  onFocus,
  onBlur,
  ...inputProps
}: TextFieldProps) {
  const styles = useThemedStyles(createStyles);
  const { colors: AppColors } = useAppearance();

  const [isFocused, setIsFocused] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const hasError = !!error;

  return (
    <View>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{label}</Text>
        {labelAccessory}
      </View>

      <View style={[styles.box, isFocused && styles.boxFocused, hasError && styles.boxError]}>
        <TextInput
          ref={ref}
          style={styles.input}
          placeholderTextColor={AppColors.placeholder}
          accessibilityLabel={label}
          secureTextEntry={isPassword && !showPassword}
          onFocus={(event) => {
            setIsFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setIsFocused(false);
            onBlur?.(event);
          }}
          {...inputProps}
        />
        {isPassword && (
          <Pressable
            onPress={() => setShowPassword(!showPassword)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}>
            <Text style={styles.toggle}>{showPassword ? 'Hide' : 'Show'}</Text>
          </Pressable>
        )}
      </View>

      {hasError ? (
        <Text style={styles.error}>{error}</Text>
      ) : hint ? (
        <Text style={styles.hint}>{hint}</Text>
      ) : null}
    </View>
  );
}

const createStyles = (AppColors: Palette) => StyleSheet.create({
  labelRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: AppColors.label,
  },
  // minHeight, not height: with large phone text the box grows instead of cutting the text off
  box: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: AppColors.border,
    borderRadius: 12,
    paddingHorizontal: 16,
    backgroundColor: AppColors.inputBg,
  },
  // A thicker border shows which box you're typing in. The padding shrinks by
  // the same 1px so the text doesn't jump.
  boxFocused: {
    borderColor: AppColors.primary,
    borderWidth: 2,
    paddingHorizontal: 15,
    backgroundColor: AppColors.surface,
  },
  boxError: {
    borderColor: AppColors.error,
  },
  input: {
    flex: 1,
    minWidth: 0, // with large text, shrink so "Show" stays inside the box
    alignSelf: 'stretch', // the whole box height is tappable
    paddingVertical: 12,
    fontSize: 16,
    color: AppColors.text,
    // On the web the browser draws its own focus ring inside our box: the
    // box's border above already shows focus, so that ring is switched off.
    ...Platform.select({ web: { outlineWidth: 0 }, default: {} }),
  },
  toggle: {
    fontSize: 14,
    fontWeight: '600',
    color: AppColors.link,
  },
  error: {
    fontSize: 13,
    color: AppColors.error,
    marginTop: 6,
  },
  hint: {
    fontSize: 13,
    color: AppColors.textMuted,
    marginTop: 6,
  },
});
