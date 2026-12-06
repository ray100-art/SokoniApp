import { router } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppScreen, goToShopHome } from '@/components/app-screen';
import { Icon, type IconName } from '@/components/icon';
import { EmptyState, ErrorState, LoadingState } from '@/components/shop/states';
import type { Palette } from '@/constants/colors';
import { useAppearance, useThemedStyles } from '@/context/appearance';
import { useAuth } from '@/context/auth';
import { getOrderUpdates, getSeenAt, markUpdatesSeen, type OrderUpdate } from '@/data/updates-api';
import { useFocusedQuery } from '@/hooks/use-focused-query';
import { formatDateTime } from '@/utils/format';

// Order updates: every change to the shopper's orders and returns, newest
// first. The ones they haven't seen yet are marked "New". Opening this screen
// counts them as seen, which clears the number on the Account tab.
export default function UpdatesScreen() {
  const styles = useThemedStyles(createStyles);
  const { user } = useAuth();
  const userId = user?.id;

  // Load the updates, and note which were new before this visit
  const { data, isLoading, error, retry } = useFocusedQuery(useCallback(async () => {
    if (!userId) return { updates: [] as OrderUpdate[], seenBefore: null as Date | null };
    const updates = await getOrderUpdates();
    return { updates, seenBefore: getSeenAt(userId) ?? new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) };
  }, [userId]));

  useEffect(() => {
    if (userId && data) markUpdatesSeen(userId, data.updates);
  }, [userId, data]);

  if (isLoading) {
    return <AppScreen title="Order updates"><LoadingState label="Loading your updates" /></AppScreen>;
  }
  if (error) {
    return <AppScreen title="Order updates"><ErrorState message={error} onRetry={retry} /></AppScreen>;
  }
  if (!data || data.updates.length === 0) {
    return (
      <AppScreen title="Order updates">
        <EmptyState
          icon="bell"
          title="No updates yet"
          body="When an order is paid, shipped or delivered, or a return changes, you'll see it here."
          actionLabel="Start shopping"
          onAction={goToShopHome}
        />
      </AppScreen>
    );
  }

  const { updates, seenBefore } = data;
  return (
    <AppScreen title="Order updates">
      <View style={styles.list}>
        {updates.map((update, index) => (
          <UpdateRow key={update.key} update={update} isNew={!seenBefore || update.at > seenBefore} first={index === 0} />
        ))}
      </View>
      <Text style={styles.footnote}>Updates from the last 90 days.</Text>
    </AppScreen>
  );
}

const ICONS: Record<string, IconName> = {
  'Payment received': 'wallet',
  'On its way': 'truck',
  Delivered: 'check',
  'Refund sent': 'returns',
};

function UpdateRow({ update, isNew, first }: { update: OrderUpdate; isNew: boolean; first: boolean }) {
  const styles = useThemedStyles(createStyles);
  const { colors } = useAppearance();
  // An order update opens the order; a return update opens Returns
  const open = () => update.kind === 'return'
    ? router.push('/returns')
    : router.push({ pathname: '/order/[id]', params: { id: update.orderNumber } });

  return (
    <Pressable
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={`${isNew ? 'New: ' : ''}${update.title}. ${update.body} ${formatDateTime(update.at)}`}
      style={({ pressed }) => [styles.row, !first && styles.rowBorder, pressed && styles.rowPressed]}>
      <View style={styles.icon}>
        <Icon name={ICONS[update.title] ?? (update.kind === 'return' ? 'returns' : 'package')} size={22} color={colors.link} />
      </View>
      <View style={styles.copy}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>{update.title}</Text>
          {isNew && <Text style={styles.newBadge}>New</Text>}
        </View>
        <Text style={styles.body}>{update.body}</Text>
        <Text style={styles.time}>{formatDateTime(update.at)}</Text>
      </View>
      <Icon name="chevron" size={20} color={colors.textMuted} />
    </Pressable>
  );
}

const createStyles = (colors: Palette) => StyleSheet.create({
  list: { backgroundColor: colors.surface, borderRadius: 12, overflow: 'hidden' },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14 },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  rowPressed: { backgroundColor: colors.inputBg },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  title: { color: colors.text, fontSize: 16, lineHeight: 22, fontWeight: '600' },
  newBadge: {
    color: colors.link, fontSize: 12, lineHeight: 16, fontWeight: '700',
    paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: colors.primarySoft, overflow: 'hidden',
  },
  body: { color: colors.text, fontSize: 14, lineHeight: 20 },
  time: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  footnote: { color: colors.textMuted, fontSize: 13, lineHeight: 18, textAlign: 'center' },
});
