import { Stack } from 'expo-router';

// The admin area. Only admins get here (see the guard in src/app/_layout.tsx),
// and the database checks again on every read and every change.
export default function AdminLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="order/[id]" />
      <Stack.Screen name="product/[id]" />
      <Stack.Screen name="product/new" />
      <Stack.Screen name="product/edit/[id]" />
      <Stack.Screen name="returns" />
      <Stack.Screen name="return/[id]" />
      <Stack.Screen name="sales" />
      <Stack.Screen name="payments" />
    </Stack>
  );
}
