import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Palette } from '@/constants/colors';
import { useAppearance, useThemedStyles } from '@/context/appearance';

// The main action on a screen: "Sign in", "Create account", ...
// While `loading` is true it shows a spinner and can't be pressed again
// (stops double sign-ups or double orders from a second tap).
export function PrimaryButton({
  title,
  onPress,
  disabled = false,
  loading = false,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
}) {
  const styles = useThemedStyles(createStyles);
  const { colors: AppColors } = useAppearance();

  const inactive = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={({ pressed }) => [
        styles.primary,
        pressed && styles.primaryPressed,
        disabled && !loading && styles.primaryDisabled,
      ]}>
      {loading ? (
        <ActivityIndicator color={AppColors.white} />
      ) : (
        <Text style={styles.primaryText}>{title}</Text>
      )}
    </Pressable>
  );
}

// Follows Google's official light-theme button style (not our app colours),
// so users recognise it instantly. Allowed labels include
// "Continue with Google", "Sign in with Google" and "Sign up with Google".
export function GoogleButton({ label, onPress, loading = false, disabled = false }: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
}) {
  const styles = useThemedStyles(createStyles);
  const { colors: AppColors } = useAppearance();

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      style={({ pressed }) => [styles.google, pressed && styles.googlePressed]}>
      {loading ? <ActivityIndicator color={AppColors.link} /> : <Image
        source={require('@/assets/images/google-logo.png')}
        style={styles.googleIcon}
        resizeMode="contain"
      />}
      <Text style={styles.googleText}>{label}</Text>
    </Pressable>
  );
}

// A small blue text button, e.g. "Forgot password?" or "Sign up"
export function TextLink({ title, onPress }: { title: string; onPress: () => void }) {
  const styles = useThemedStyles(createStyles);

  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="link">
      <Text style={styles.link}>{title}</Text>
    </Pressable>
  );
}

// The "──── or ────" line between the Google button and the form
export function OrDivider() {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.divider}>
      <View style={styles.dividerLine} />
      <Text style={styles.dividerText}>or</Text>
      <View style={styles.dividerLine} />
    </View>
  );
}

const createStyles = (AppColors: Palette) => StyleSheet.create({
  // minHeight, not height: with large phone text the buttons grow instead of cutting the text off
  primary: {
    minHeight: 52,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: AppColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryPressed: {
    backgroundColor: AppColors.primaryPressed,
  },
  primaryDisabled: {
    opacity: 0.5,
  },
  primaryText: {
    textAlign: 'center', // stays centred if it wraps onto two lines
    color: AppColors.white,
    fontSize: 16,
    fontWeight: '600',
  },

  google: {
    minHeight: 52,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: '#747775',
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
  },
  googlePressed: {
    backgroundColor: '#F2F2F2',
  },
  googleIcon: {
    width: 20,
    height: 20,
  },
  googleText: {
    fontSize: 16,
    fontWeight: '500',
    color: '#1F1F1F',
  },

  link: {
    fontSize: 14,
    fontWeight: '600',
    color: AppColors.link,
  },

  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginVertical: 24,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: AppColors.border,
  },
  dividerText: {
    fontSize: 14,
    color: AppColors.textMuted,
  },
});
