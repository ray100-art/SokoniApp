import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppScreen } from '@/components/app-screen';
import { SokoniLogo } from '@/components/brand';
import { Icon } from '@/components/icon';
import { Price } from '@/components/shop/price';
import { ProductGrid } from '@/components/shop/product-card';
import { ProductImage } from '@/components/shop/product-image';
import { ErrorState, LoadingState } from '@/components/shop/states';
import type { Palette } from '@/constants/colors';
import { useAppearance, useThemedStyles } from '@/context/appearance';
import { useAuth } from '@/context/auth';
import { getCategories, getProducts } from '@/data/shop-api';
import { useQuery } from '@/hooks/use-query';
import { getFirstName } from '@/utils/user';

export default function HomeScreen() {
  const styles = useThemedStyles(createStyles);
  const { colors: AppColors } = useAppearance();

  const { user } = useAuth();
  const firstName = getFirstName(user?.name ?? '');

  const categories = useQuery(() => getCategories(), []);
  const deals = useQuery(() => getProducts({ flashDealsOnly: true }), []);
  const allProducts = useQuery(() => getProducts({ limit: 20 }), []);

  return (
    <AppScreen inTabs wide>
      {/* Brand + search. The search bar is a button that opens the Search screen. */}
      <View style={styles.top}>
        {/* On the web the top bar already shows the Sokoni name */}
        {Platform.OS !== 'web' && (
          <View style={styles.brandRow}>
            <SokoniLogo size={34} />
            {!!firstName && <Text style={styles.hello}>Hi, {firstName}</Text>}
          </View>
        )}
        <Pressable
          onPress={() => router.push('/search')}
          accessibilityRole="search"
          accessibilityLabel="Search products"
          style={styles.searchBar}>
          <Icon name="search" size={18} color={AppColors.textMuted} />
          <Text style={styles.searchPlaceholder}>Search phones, shoes, kettles…</Text>
        </Pressable>
      </View>

      {/* Category shortcuts, scroll sideways */}
      {categories.data && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryRow}>
          {categories.data.map((category) => (
            <Pressable
              key={category.id}
              onPress={() =>
                router.push({ pathname: '/category/[id]', params: { id: category.id } })
              }
              accessibilityRole="button"
              style={styles.categoryItem}>
              <ProductImage source={category.image} style={styles.categoryIcon} />
              <Text style={styles.categoryName} numberOfLines={2}>
                {category.name}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      {/* Flash deals: today's biggest discounts, with a countdown to midnight */}
      <View style={styles.dealsCard}>
        <View style={styles.sectionHeader}>
          <View style={styles.dealsTitleRow}>
            <Icon name="bolt" size={20} color={AppColors.deal} />
            <Text style={styles.dealsTitle}>Flash Deals</Text>
          </View>
          <Countdown />
        </View>
        {deals.isLoading ? (
          <LoadingState label="Loading deals" />
        ) : deals.error ? (
          <ErrorState message={deals.error} onRetry={deals.retry} />
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.dealsRow}>
            {deals.data?.map((product) => (
              <Pressable
                key={product.id}
                onPress={() =>
                  router.push({ pathname: '/product/[id]', params: { id: product.id } })
                }
                accessibilityRole="button"
                accessibilityLabel={product.title}
                style={styles.dealItem}>
                <ProductImage source={product.image}
                  style={styles.dealImage}
                />
                <Price price={product.price} originalPrice={product.originalPrice} />
              </Pressable>
            ))}
          </ScrollView>
        )}
      </View>

      {/* Everything else: top 20 best sellers. Full catalogue is in the Categories tab. */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>More to love</Text>
          <Pressable
            onPress={() => router.push('/(tabs)/categories')}
            accessibilityRole="link"
            accessibilityLabel="Browse all products by category">
            <Text style={styles.seeAll}>Browse all →</Text>
          </Pressable>
        </View>
        {allProducts.isLoading ? (
          <LoadingState label="Loading products" />
        ) : allProducts.error ? (
          <ErrorState message={allProducts.error} onRetry={allProducts.retry} />
        ) : (
          <ProductGrid products={allProducts.data ?? []} />
        )}
      </View>
    </AppScreen>
  );
}

// "Ends in 05:12:48", ticking every second until midnight
function Countdown() {
  const styles = useThemedStyles(createStyles);

  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const secondsLeft = Math.max(0, Math.floor((midnight.getTime() - now.getTime()) / 1000));
  const pad = (n: number) => String(n).padStart(2, '0');
  const hours = pad(Math.floor(secondsLeft / 3600));
  const minutes = pad(Math.floor((secondsLeft % 3600) / 60));
  const seconds = pad(secondsLeft % 60);

  return (
    <View style={styles.countdown}>
      <Text style={styles.countdownLabel}>Ends in</Text>
      <Text
        style={styles.countdownTime}
        accessibilityLabel={`${hours} hours ${minutes} minutes left`}>
        {hours}:{minutes}:{seconds}
      </Text>
    </View>
  );
}

const createStyles = (AppColors: Palette) => StyleSheet.create({
  top: {
    gap: 12,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  hello: {
    fontSize: 15,
    color: AppColors.textMuted,
  },
  searchBar: {
    minHeight: 48, // grows with large phone text
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: AppColors.primary,
    backgroundColor: AppColors.surface,
  },
  searchPlaceholder: {
    flex: 1,
    fontSize: 15,
    color: AppColors.placeholder,
  },

  categoryRow: {
    // In a wide browser window the shortcuts spread across the row; on phones it scrolls
    ...(Platform.OS === 'web' && { flexGrow: 1, justifyContent: 'space-between' as const }),
    gap: 12,
    paddingRight: 8,
  },
  categoryItem: {
    width: 68,
    alignItems: 'center',
    gap: 6,
  },
  categoryIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryName: {
    fontSize: 12,
    lineHeight: 15,
    textAlign: 'center',
    color: AppColors.label,
  },

  dealsCard: {
    backgroundColor: AppColors.surface,
    borderRadius: 16,
    padding: 14,
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dealsTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dealsTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: AppColors.deal,
  },
  countdown: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  countdownLabel: {
    fontSize: 13,
    color: AppColors.textMuted,
  },
  countdownTime: {
    fontSize: 13,
    fontWeight: '700',
    color: AppColors.onDeal,
    backgroundColor: AppColors.deal,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    fontVariant: ['tabular-nums'],
  },
  dealsRow: {
    gap: 10,
  },
  dealItem: {
    width: 110,
    gap: 6,
  },
  dealImage: {
    width: 110,
    height: 110,
    borderRadius: 10,
  },

  section: {
    gap: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: AppColors.text,
  },
  seeAll: {
    fontSize: 14,
    fontWeight: '600',
    color: AppColors.link,
  },
});
