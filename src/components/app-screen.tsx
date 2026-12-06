import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Palette } from '@/constants/colors';
import { useAppearance, useThemedStyles } from '@/context/appearance';
import { BottomTabInset, MaxContentWidth, WideContentWidth } from '@/constants/theme';

type AppScreenProps = {
  children: ReactNode;
  // Tab screens (Home, Categories, Cart, Account) leave room for the tab bar.
  // Screens opened on top of the tabs (a product, checkout...) don't need to.
  inTabs?: boolean;
  title?: string; // shows a top bar with a back arrow and this title
  footer?: ReactNode; // pinned to the bottom, e.g. "Add to cart"
  wide?: boolean; // web only: use the full desktop width (home, categories, search, a product)
};

// The frame every shop screen sits in: safe areas, scrolling, keyboard
// handling, an optional back-arrow header and an optional pinned footer.
export function AppScreen({ children, inTabs = false, title, footer, wide = false }: AppScreenProps) {
  const styles = useThemedStyles(createStyles);
  const { isDark } = useAppearance();

  // The wide layout is for browsers on computers; the phone app keeps its own sizes
  const wideWeb = wide && Platform.OS === 'web';

  // On the web the tab bar floats across the top of the page
  const webTopSpace = Platform.OS === 'web' && inTabs ? 80 : 0;

  return (
    <SafeAreaView style={styles.safe} edges={footer || !inTabs ? undefined : ['top', 'left', 'right']}>
      <StatusBar style={isDark ? "light" : "dark"} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {title !== undefined && <BackHeader title={title} />}

        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.content,
            { paddingTop: 16 + webTopSpace },
            { paddingBottom: inTabs && !footer ? BottomTabInset + 32 : 32 },
          ]}>
          <View style={[styles.inner, wideWeb && styles.innerWide]}>{children}</View>
        </ScrollView>

        {footer && (
          <View style={styles.footer}>
            <View style={[styles.inner, wideWeb && styles.innerWide]}>{footer}</View>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// Go back; if there's nowhere to go back to (e.g. opened from a link), go Home.
export function goBackOrHome() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/');
  }
}

// Close every screen opened on top of the shop and show the Home tab.
// (Plain navigate('/') from e.g. an order page would open a second copy of the shop.)
export function goToShopHome() {
  if (router.canDismiss()) {
    router.dismissAll();
  }
  router.navigate('/');
}

function BackHeader({ title }: { title: string }) {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.header}>
      <Pressable
        onPress={goBackOrHome}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Go back"
        style={({ pressed }) => [styles.backButton, pressed && styles.backButtonPressed]}>
        <Text style={styles.backIcon}>←</Text>
      </Pressable>
      <Text style={styles.headerTitle} numberOfLines={1} accessibilityRole="header">
        {title}
      </Text>
      {/* Same width as the back button, so the title stays centred */}
      <View style={styles.backButton} />
    </View>
  );
}

const createStyles = (AppColors: Palette) => StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: AppColors.pageBg,
  },
  flex: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  inner: {
    width: '100%',
    maxWidth: MaxContentWidth,
    gap: 20,
  },
  innerWide: {
    maxWidth: WideContentWidth,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: AppColors.surface,
    borderBottomWidth: 1,
    borderBottomColor: AppColors.border,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backButtonPressed: {
    backgroundColor: AppColors.inputBg,
  },
  backIcon: {
    fontSize: 24,
    color: AppColors.text,
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 17,
    fontWeight: '600',
    color: AppColors.text,
  },
  footer: {
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: AppColors.surface,
    borderTopWidth: 1,
    borderTopColor: AppColors.border,
  },
});
