// The web top bar shared by the shop (app-tabs.web.tsx) and the admin
// (admin-tabs.web.tsx): the Sokoni logo, an optional label such as "Admin",
// and the tab buttons. On phone-width browsers the logo drops its name and the
// tabs tighten up, so the bar never runs wider than the screen.

import type { TabListProps, TabTriggerSlotProps } from 'expo-router/ui';
import { Pressable, StyleSheet, Text, View, useWindowDimensions, type PressableProps } from 'react-native';

import { SokoniLogo } from '@/components/brand';
import type { Palette } from '@/constants/colors';
import { WideContentWidth } from '@/constants/theme';
import { useThemedStyles } from '@/context/appearance';

const COMPACT_WIDTH = 480;

export function WebTopBar({ children, style, label, ...props }: TabListProps & { label?: string }) {
  const styles = useThemedStyles(createStyles);
  const compact = useWindowDimensions().width < COMPACT_WIDTH;

  return (
    <View {...props} style={[style, styles.bar, compact && styles.barCompact]}>
      <View style={[styles.inner, compact && styles.innerCompact]}>
        <View style={[styles.brand, compact && styles.brandCompact]}>
          <SokoniLogo size={compact ? 28 : 30} withName={!compact} />
          {!!label && <Text style={styles.label}>{label}</Text>}
        </View>
        {children}
      </View>
    </View>
  );
}

export function WebTabButton({ children, isFocused, ...props }: TabTriggerSlotProps) {
  const styles = useThemedStyles(createStyles);
  const compact = useWindowDimensions().width < COMPACT_WIDTH;

  return (
    <Pressable
      // The slot props include a ref typed for a View; Pressable accepts the rest as-is
      {...(props as PressableProps)}
      style={({ pressed }) => [
        styles.tab,
        compact && styles.tabCompact,
        isFocused && styles.tabFocused,
        pressed && styles.pressed,
      ]}>
      <Text
        numberOfLines={1}
        style={[styles.tabText, compact && styles.tabTextCompact, isFocused && styles.tabTextFocused]}>
        {children}
      </Text>
    </Pressable>
  );
}

const createStyles = (AppColors: Palette) => StyleSheet.create({
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: AppColors.surface,
    borderBottomWidth: 1,
    borderBottomColor: AppColors.border,
  },
  barCompact: {
    paddingHorizontal: 10,
  },
  inner: {
    width: '100%',
    maxWidth: WideContentWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  innerCompact: {
    gap: 2,
  },
  brand: {
    marginRight: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandCompact: {
    gap: 6,
    marginRight: 'auto',
    flexShrink: 0,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: AppColors.link,
    backgroundColor: AppColors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
  },
  tabCompact: {
    paddingHorizontal: 9,
    flexShrink: 1,
  },
  tabFocused: {
    backgroundColor: AppColors.primarySoft,
  },
  pressed: {
    opacity: 0.7,
  },
  tabText: {
    fontSize: 14,
    fontWeight: '500',
    color: AppColors.label,
  },
  tabTextCompact: {
    fontSize: 13.5,
  },
  tabTextFocused: {
    fontWeight: '700',
    color: AppColors.link,
  },
});
