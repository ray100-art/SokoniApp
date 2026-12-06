import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text } from 'react-native';

import { AppScreen } from '@/components/app-screen';
import { ProductGrid } from '@/components/shop/product-card';
import { EmptyState, ErrorState, LoadingState } from '@/components/shop/states';
import type { Palette } from '@/constants/colors';
import { useThemedStyles } from '@/context/appearance';
import { getCategory, getProducts } from '@/data/shop-api';
import { useQuery } from '@/hooks/use-query';

// All products in one category, e.g. /category/shoes
export default function CategoryScreen() {
  const styles = useThemedStyles(createStyles);

  const { id } = useLocalSearchParams<{ id: string }>();

  const category = useQuery(() => getCategory(id), [id]);
  const products = useQuery(() => getProducts({ categoryId: id }), [id]);

  const title = category.data?.name ?? '';

  return (
    <AppScreen title={title} wide>
      {products.isLoading || category.isLoading ? (
        <LoadingState label="Loading products" />
      ) : products.error ? (
        <ErrorState message={products.error} onRetry={products.retry} />
      ) : !category.data ? (
        <EmptyState
          icon="help"
          title="Category not found"
          body="It may have been renamed or removed."
          actionLabel="See all categories"
          onAction={() => router.replace('/categories')}
        />
      ) : products.data?.length === 0 ? (
        <EmptyState
          icon="package"
          title="Nothing here yet"
          body="New products are added often. Check back soon."
        />
      ) : (
        <>
          <Text style={styles.count}>
            {products.data?.length} {products.data?.length === 1 ? 'product' : 'products'}
          </Text>
          <ProductGrid products={products.data ?? []} />
        </>
      )}
    </AppScreen>
  );
}

const createStyles = (AppColors: Palette) => StyleSheet.create({
  count: {
    fontSize: 14,
    color: AppColors.textMuted,
    marginBottom: -8,
  },
});
