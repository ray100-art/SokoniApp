import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import type { Palette } from '@/constants/colors';
import { useAppearance, useThemedStyles } from '@/context/appearance';

// What a screen shows while data loads, when loading fails, or when there's
// nothing to show. Every list in the shop uses these, so they behave the same.

export function LoadingState({ label = 'Loading' }: { label?: string }) {
  const styles = useThemedStyles(createStyles);
  const { colors: AppColors } = useAppearance();

  return (
    <View style={styles.box} accessibilityLabel={label} accessibilityRole="progressbar">
      <ActivityIndicator color={AppColors.link} size="large" />
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.box}>
      <Text style={styles.title}>Something went wrong</Text>
      <Text style={styles.body}>{message}</Text>
      <Pressable onPress={onRetry} hitSlop={8} accessibilityRole="button" style={styles.action}>
        <Text style={styles.actionText}>Try again</Text>
      </Pressable>
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  actionLabel,
  onAction,
}: {
  icon: IconName;
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const { colors: AppColors } = useAppearance();

  return (
    <View style={styles.box}>
      <View style={styles.iconCircle}>
        <Icon name={icon} size={36} color={AppColors.textMuted} />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
      {actionLabel && onAction && (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}>
          <Text style={styles.buttonText}>{actionLabel}</Text>
        </Pressable>
      )}
    </View>
  );
}

const createStyles = (AppColors: Palette) => StyleSheet.create({
  box: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 24,
    gap: 8,
  },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: AppColors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: AppColors.text,
    textAlign: 'center',
  },
  body: {
    fontSize: 15,
    lineHeight: 21,
    color: AppColors.textMuted,
    textAlign: 'center',
  },
  action: {
    marginTop: 8,
  },
  actionText: {
    fontSize: 15,
    fontWeight: '600',
    color: AppColors.link,
  },
  button: {
    marginTop: 16,
    minHeight: 48, // grows with large phone text
    paddingVertical: 10,
    paddingHorizontal: 24,
    borderRadius: 24,
    backgroundColor: AppColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPressed: {
    backgroundColor: AppColors.primaryPressed,
  },
  buttonText: {
    textAlign: 'center', // stays centred if it wraps onto two lines
    fontSize: 16,
    fontWeight: '600',
    color: AppColors.white,
  },
});
