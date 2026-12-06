// "Cancel order" under the payment card of an order that's awaiting payment.
// Tapping it asks first, right here on the page ("Keep order" / "Yes, cancel
// order"), because a cancelled order can't be paid any more.
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Palette } from '@/constants/colors';
import { useAppearance, useThemedStyles } from '@/context/appearance';
import { cancelUnpaidOrder } from '@/data/orders-api';

export function CancelUnpaidOrder({ orderNumber, onCancelled }: { orderNumber: string; onCancelled: () => void }) {
  const styles = useThemedStyles(createStyles);
  const { colors } = useAppearance();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function cancel() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await cancelUnpaidOrder(orderNumber);
      onCancelled();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
      setBusy(false);
    }
  }

  if (!asking) {
    return (
      <Pressable onPress={() => setAsking(true)} accessibilityRole="button"
        style={({ pressed }) => [styles.textButton, pressed && styles.pressed]}>
        <Text style={styles.danger}>Cancel order</Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title} accessibilityRole="header">Cancel this order?</Text>
      <Text style={styles.body}>
        You won&apos;t be asked to pay, and the items go back on sale. To buy them later, order them again.
      </Text>
      {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      <View style={styles.buttons}>
        <Pressable onPress={() => { setAsking(false); setError(''); }} disabled={busy} accessibilityRole="button"
          style={({ pressed }) => [styles.button, styles.secondary, pressed && styles.pressed]}>
          <Text style={styles.secondaryText}>Keep order</Text>
        </Pressable>
        <Pressable onPress={cancel} disabled={busy} accessibilityRole="button"
          accessibilityState={{ busy, disabled: busy }}
          style={({ pressed }) => [styles.button, styles.dangerButton, pressed && styles.pressed]}>
          {busy ? <ActivityIndicator color={colors.error} accessibilityLabel="Cancelling order" />
            : <Text style={styles.dangerText}>Yes, cancel order</Text>}
        </Pressable>
      </View>
    </View>
  );
}

const createStyles = (AppColors: Palette) => StyleSheet.create({
  textButton: { minHeight: 44, justifyContent: 'center', alignSelf: 'center', paddingHorizontal: 12 },
  pressed: { opacity: 0.7 },
  danger: { fontSize: 15, fontWeight: '600', color: AppColors.error },
  card: { backgroundColor: AppColors.surface, borderRadius: 16, padding: 16, gap: 12 },
  title: { fontSize: 17, fontWeight: '700', color: AppColors.text },
  body: { fontSize: 15, lineHeight: 22, color: AppColors.label },
  error: { fontSize: 14, lineHeight: 20, color: AppColors.error },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  button: {
    flexGrow: 1, minHeight: 48, borderRadius: 24, paddingHorizontal: 20,
    alignItems: 'center', justifyContent: 'center',
  },
  secondary: { borderWidth: 1, borderColor: AppColors.border },
  secondaryText: { fontSize: 15, fontWeight: '600', color: AppColors.text },
  // Red text in a red outline: readable in light and dark mode
  dangerButton: { borderWidth: 1.5, borderColor: AppColors.error },
  dangerText: { fontSize: 15, fontWeight: '700', color: AppColors.error },
});
