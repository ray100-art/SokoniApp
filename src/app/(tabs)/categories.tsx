import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { AppScreen } from '@/components/app-screen';
import { ProductImage } from '@/components/shop/product-image';
import { EmptyState, ErrorState, LoadingState } from '@/components/shop/states';
import type { Palette } from '@/constants/colors';
import { useThemedStyles } from '@/context/appearance';
import { getCategories } from '@/data/shop-api';
import { useQuery } from '@/hooks/use-query';

// Up to six columns in a computer's browser, three in the app
const MAX_COLUMNS = Platform.OS === 'web' ? 6 : 3;

// Keep category names readable as the available width and text size change.
export default function CategoriesScreen() {
  const styles = useThemedStyles(createStyles);
  const { fontScale } = useWindowDimensions();
  const [gridWidth, setGridWidth] = useState(0);
  const columns = Math.max(1, Math.min(MAX_COLUMNS, Math.floor((gridWidth + 16) / (150 * Math.max(1, fontScale) + 16))));
  const cellWidth = `${100 / columns}%` as const;

  const { data, isLoading, error, retry } = useQuery(() => getCategories(), []);

  return (
    <AppScreen inTabs wide>
      <View style={styles.heading}>
        <Text style={styles.title} accessibilityRole="header">Categories</Text>
        <Text style={styles.subtitle}>Browse by category</Text>
      </View>

      {isLoading ? (
        <LoadingState label="Loading categories" />
      ) : error ? (
        <ErrorState message={error} onRetry={retry} />
      ) : !data?.length ? (
        <EmptyState icon="package" title="No categories available" body="Please check again shortly." actionLabel="Refresh" onAction={retry} />
      ) : (
        <View onLayout={({ nativeEvent }) => setGridWidth(nativeEvent.layout.width)}>
        <View style={styles.grid}>
          {data?.map((category) => (
            <View key={category.id} style={[styles.cell, { width: cellWidth }]}>
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/category/[id]', params: { id: category.id } })
                }
                accessibilityRole="button"
                accessibilityLabel={category.name}
                accessibilityHint="Browse products in this category"
                style={({ pressed }) => [styles.tile, pressed && styles.tilePressed]}>
                <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <ProductImage source={category.image} style={styles.image} />
                </View>
                <Text style={styles.name}>
                  {category.name}
                </Text>
              </Pressable>
            </View>
          ))}
        </View>
        </View>
      )}
    </AppScreen>
  );
}

const createStyles = (AppColors: Palette) => StyleSheet.create({
  heading: { gap: 6, paddingTop: 8 },
  subtitle: { fontSize: 16, lineHeight: 24, color: AppColors.textMuted },
  title: {
    fontSize: 30,
    lineHeight: 38,
    fontWeight: '700',
    color: AppColors.text,
    letterSpacing: -0.5,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -8,
    rowGap: 20,
  },
  cell: {
    paddingHorizontal: 8,
  },
  tile: {
    backgroundColor: AppColors.surface,
    flex: 1,
    minHeight: 48,
    borderRadius: 10,
    overflow: 'hidden',
  },
  tilePressed: {
    opacity: 0.85,
  },
  image: {
    width: '100%',
    aspectRatio: 4 / 3,
  },
  name: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '600',
    color: AppColors.text,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
});
