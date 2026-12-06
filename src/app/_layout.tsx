import { AppearanceProvider, useAppearance } from '@/context/appearance';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { AuthProvider, useAuth } from '@/context/auth';
import { CartProvider } from '@/context/cart';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <AppearanceProvider>
      <AuthProvider>
        <CartProvider>
          <NavigationAppearance>
            <AnimatedSplashOverlay />
            <RootNavigator />
          </NavigationAppearance>
        </CartProvider>
      </AuthProvider>
    </AppearanceProvider>
  );
}

function NavigationAppearance({ children }: { children: React.ReactNode }) {
  const { isDark, colors } = useAppearance();
  const base = isDark ? DarkTheme : DefaultTheme;
  return <ThemeProvider value={{ ...base, colors: { ...base.colors, background: colors.pageBg, card: colors.surface, text: colors.text, border: colors.border, primary: colors.link } }}>{children}</ThemeProvider>;
}

// Decides which screens the user is allowed to see
function RootNavigator() {
  const { isSignedIn, isLoading, isAdmin, isCheckingAdmin } = useAuth();

  return (
    <Stack screenOptions={{ headerShown: false }}>
      {/* Anyone can browse the shop: tabs, products, categories, search */}
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="product/[id]" />
      <Stack.Screen name="category/[id]" />
      <Stack.Screen name="settings" />
      <Stack.Screen name="search" options={{ animation: 'fade' }} />

      {/* Login / sign up only while signed out. Signing in closes them and
          returns you to where you were (e.g. the cart). */}
      {/* While we're still checking for a saved sign-in (isLoading), nobody is
          redirected yet, so reopening the app on My orders doesn't bounce to Login. */}
      <Stack.Protected guard={!isSignedIn || isLoading}>
        <Stack.Screen name="(auth)" options={{ presentation: 'modal' }} />
      </Stack.Protected>

      {/* Your account's screens need you signed in; otherwise you're sent to Login */}
      <Stack.Protected guard={isSignedIn || isLoading} redirectTo="/login">
        <Stack.Screen name="checkout" />
        <Stack.Screen name="orders" />
        <Stack.Screen name="updates" />
        <Stack.Screen name="returns" />
        <Stack.Screen name="reviews" />
        <Stack.Screen name="wishlist" />
        <Stack.Screen name="addresses" />
        <Stack.Screen name="order/[id]" />
        <Stack.Screen name="edit-profile" options={{ presentation: 'modal' }} />
      </Stack.Protected>

      {/* Admin screens: only for accounts in the database's admins table.
          Everyone else is sent to the shop. The database also refuses admin
          reads and changes from anyone else, so this is not the only lock. */}
      <Stack.Protected guard={isAdmin || isLoading || isCheckingAdmin} redirectTo="/">
        <Stack.Screen name="admin" />
      </Stack.Protected>
    </Stack>
  );
}
