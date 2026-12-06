import { router } from 'expo-router';
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import type { Palette } from '@/constants/colors';
import { useThemedStyles } from '@/context/appearance';
import type { Product } from '@/data/shop-api';
import { formatPrice, formatSold } from '@/utils/format';

import { Price } from './price';
import { ProductImage } from './product-image';

// One product tile in a grid: picture, title, price, rating and sales.
// Tapping it opens the product page.
export function ProductCard({ product }: { product: Product }) {
  const styles = useThemedStyles(createStyles);

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/product/[id]', params: { id: product.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${product.title}, ${formatPrice(product.price)}`}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}>
      <ProductImage source={product.image}
        style={styles.image}
      />
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={2}>
          {product.title}
        </Text>
        <Price price={product.price} originalPrice={product.originalPrice} />
        <Text style={styles.meta} numberOfLines={1}>
          {/* No reviews yet: "New", not a 0.0 rating that looks like a bad one */}
          {product.reviewCount > 0 ? <><Text style={styles.star}>★</Text> {product.rating.toFixed(1)} · </> : 'New · '}
          {formatSold(product.sold)}
        </Text>
        {product.freeShipping && <Text style={styles.freeShipping}>Free delivery</Text>}
      </View>
    </Pressable>
  );
}

// A grid of product cards: 2 columns on phones, up to 5 in a computer's browser.
// Used by Home, Category and Search.
export function ProductGrid({ products }: { products: Product[] }) {
  const styles = useThemedStyles(createStyles);

  const { width } = useWindowDimensions();
  // Five columns only in a wide browser window; the app keeps at most four
  const columns = Platform.OS === 'web' && width >= 1150 ? 5 : width >= 900 ? 4 : width >= 600 ? 3 : 2;
  const cellWidth = `${100 / columns}%` as const;

  return (
    <View style={styles.grid}>
      {products.map((product) => (
        <View key={product.id} style={[styles.cell, { width: cellWidth }]}>
          <ProductCard product={product} />
        </View>
      ))}
    </View>
  );
}

const createStyles = (AppColors: Palette) => StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -5,
  },
  cell: {
    padding: 5,
  },
  card: {
    flex: 1,
    backgroundColor: AppColors.surface,
    borderRadius: 12,
    overflow: 'hidden',
  },
  cardPressed: {
    opacity: 0.85,
  },
  image: {
    aspectRatio: 1,
    width: '100%',
  },
  body: {
    padding: 10,
    gap: 4,
  },
  title: {
    fontSize: 13,
    lineHeight: 18,
    color: AppColors.text,
    minHeight: 36, // keeps cards the same height when a title fits on one line
  },
  meta: {
    fontSize: 12,
    color: AppColors.textMuted,
  },
  star: {
    color: AppColors.star,
  },
  freeShipping: {
    fontSize: 12,
    fontWeight: '600',
    color: AppColors.link,
  },
});
