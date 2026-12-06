import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { AppScreen, goToShopHome } from '@/components/app-screen';
import { Price } from '@/components/shop/price';
import { ProductImage } from '@/components/shop/product-image';
import { QuantityStepper } from '@/components/shop/quantity-stepper';
import { EmptyState, ErrorState, LoadingState } from '@/components/shop/states';
import type { Palette } from '@/constants/colors';
import { useThemedStyles } from '@/context/appearance';
import { useCart } from '@/context/cart';
import { backorderNote, maxOrderQuantity } from '@/constants/orders';
import { FREE_DELIVERY_FROM } from '@/data/checkout';
import { getProduct, type Product } from '@/data/shop-api';
import { useFocusedQuery } from '@/hooks/use-focused-query';
import { CustomerReviews } from '@/components/shop/customer-reviews';
import { WishlistButton } from '@/components/shop/wishlist-button';
import { formatPrice, formatSold } from '@/utils/format';

// One product, e.g. /product/e1
export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: product, isLoading, error, retry } = useFocusedQuery(useCallback(() => getProduct(id), [id]));

  if (isLoading) {
    return (
      <AppScreen title="">
        <LoadingState label="Loading product" />
      </AppScreen>
    );
  }
  if (error) {
    return (
      <AppScreen title="">
        <ErrorState message={error} onRetry={retry} />
      </AppScreen>
    );
  }
  if (!product) {
    return (
      <AppScreen title="">
        <EmptyState
          icon="help"
          title="Product not found"
          body="It may have sold out or been removed."
          actionLabel="Keep shopping"
          onAction={goToShopHome}
        />
      </AppScreen>
    );
  }
  // `key` gives each product its own fresh choices when you move between products
  return <ProductDetails key={product.id} product={product} />;
}

function ProductDetails({ product }: { product: Product }) {
  const styles = useThemedStyles(createStyles);
  // Photo beside the details in a computer's browser; the app keeps one column
  const twoColumns = useWindowDimensions().width >= 900 && Platform.OS === 'web';

  const { addItem } = useCart();

  const [choices, setChoices] = useState<Record<string, string>>({});
  const [quantity, setQuantity] = useState(1);
  const [showMissing, setShowMissing] = useState(false); // highlight options not chosen yet
  const [justAdded, setJustAdded] = useState(false);

  const options = product.options ?? [];
  const missing = options.filter((option) => !choices[option.name]);
  const maxQuantity = maxOrderQuantity(product);
  const soldOut = maxQuantity === 0;

  // Hide the "Added to cart" note after a few seconds
  useEffect(() => {
    if (!justAdded) return;
    const timer = setTimeout(() => setJustAdded(false), 8000);
    return () => clearTimeout(timer);
  }, [justAdded]);

  function choose(optionName: string, value: string) {
    setChoices((current) => ({ ...current, [optionName]: value }));
    setJustAdded(false);
  }

  // Returns true when it was added, false when an option still needs choosing
  function add() {
    if (missing.length > 0) {
      setShowMissing(true);
      return false;
    }
    addItem(product, choices, quantity);
    return true;
  }

  function handleAddToCart() {
    if (add()) {
      setJustAdded(true);
    }
  }

  function handleBuyNow() {
    if (add()) {
      router.navigate('/cart');
    }
  }

  const footer = (
    <View style={styles.footer}>
      {justAdded && (
        <View style={styles.added} accessibilityLiveRegion="polite">
          <Text style={styles.addedText}>✓ Added to cart</Text>
          <Pressable onPress={() => router.navigate('/cart')} hitSlop={8} accessibilityRole="link">
            <Text style={styles.addedLink}>View cart</Text>
          </Pressable>
        </View>
      )}
      {showMissing && missing.length > 0 && (
        <Text style={styles.missingText} accessibilityLiveRegion="polite">
          Choose {missing.map((o) => o.name.toLowerCase()).join(' and ')} first
        </Text>
      )}
      <View style={styles.buttons}>
        <Pressable
          onPress={handleAddToCart}
          disabled={soldOut}
          accessibilityRole="button"
          accessibilityState={{ disabled: soldOut }}
          style={({ pressed }) => [
            styles.button,
            styles.buttonSecondary,
            pressed && styles.buttonSecondaryPressed,
            soldOut && styles.buttonDisabled,
          ]}>
          <Text style={styles.buttonSecondaryText}>Add to cart</Text>
        </Pressable>
        <Pressable
          onPress={handleBuyNow}
          disabled={soldOut}
          accessibilityRole="button"
          accessibilityState={{ disabled: soldOut }}
          style={({ pressed }) => [
            styles.button,
            styles.buttonPrimary,
            pressed && styles.buttonPrimaryPressed,
            soldOut && styles.buttonDisabled,
          ]}>
          <Text style={styles.buttonPrimaryText}>{soldOut ? 'Sold out' : 'Buy now'}</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <AppScreen title="" footer={footer} wide={twoColumns}>
      {/* On computers: the photo on the left, price and choices on the right */}
      <View style={twoColumns ? styles.columns : styles.stack}>
      <ProductImage source={product.image} style={twoColumns ? styles.imageWide : styles.image} />

      <View style={twoColumns ? styles.details : styles.stack}>
      <View style={styles.card}>
        <Price price={product.price} originalPrice={product.originalPrice} size="large" />
        <Text style={styles.title} accessibilityRole="header">
          {product.title}
        </Text>
        <Text style={styles.meta}>
          {product.reviewCount > 0 ? (
            <>
              <Text style={styles.star}>★ {product.rating.toFixed(1)}</Text>
              {`  ·  ${product.reviewCount.toLocaleString()} ${product.reviewCount === 1 ? 'review' : 'reviews'}  ·  ${formatSold(product.sold)}`}
            </>
          ) : `New  ·  No reviews yet  ·  ${formatSold(product.sold)}`}
        </Text>
      </View>

      {/* Colour, size and so on */}
      <WishlistButton productId={product.id} />
        <View style={styles.card}>
          {options.map((option) => {
            const isMissing = showMissing && !choices[option.name];
            return (
              <View key={option.name} style={styles.optionGroup}>
                <Text style={[styles.optionLabel, isMissing && styles.optionLabelMissing]}>
                  {option.name}
                  {choices[option.name] ? (
                    <Text style={styles.optionChosen}>: {choices[option.name]}</Text>
                  ) : isMissing ? (
                    ' (choose one)'
                  ) : null}
                </Text>
                <View style={styles.chips} accessibilityRole="radiogroup">
                  {option.values.map((value) => {
                    const selected = choices[option.name] === value;
                    return (
                      <Pressable
                        key={value}
                        onPress={() => choose(option.name, value)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        accessibilityLabel={`${option.name} ${value}`}
                        style={[
                          styles.chip,
                          selected && styles.chipSelected,
                          isMissing && styles.chipMissing,
                        ]}>
                        <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                          {value}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          })}

            <View style={styles.optionGroup}>
              <Text style={styles.optionLabel}>Quantity</Text>
              <View style={styles.quantityRow}>
                {!soldOut && <QuantityStepper value={quantity} onChange={setQuantity} max={maxQuantity} />}
                <Text style={styles.stock}>{stockLabel(product, maxQuantity, quantity)}</Text>
              </View>
            </View>
        </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Delivery</Text>
        <Text style={styles.body}>
          {product.freeShipping
            ? 'Free standard delivery (3–7 days) anywhere in Kenya.'
            : `Standard delivery (3–7 days) from KSh 250, free on orders over ${formatPrice(FREE_DELIVERY_FROM)}.`}
        </Text>
        <Text style={styles.body}>Express delivery (1–2 days) available at checkout.</Text>
      </View>
      </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>About this item</Text>
        <Text style={styles.body}>{product.description}</Text>
      </View>
      <CustomerReviews productId={product.id} />
    </AppScreen>
  );
}

// Tells shoppers before they buy when part of what they picked must wait for stock
function stockLabel(product: Product, maxQuantity: number, quantity: number) {
  if (maxQuantity === 0) return 'Sold out';
  if (product.allowBackorder) return backorderNote(product.stock, true, quantity) ?? 'In stock';
  return product.stock <= 10 ? `Only ${product.stock} left` : `${product.stock} available`;
}

const createStyles = (AppColors: Palette) => StyleSheet.create({
  stack: {
    gap: 20,
  },
  columns: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 28,
  },
  details: {
    flex: 1,
    gap: 20,
  },
  imageWide: {
    flex: 1.15,
    aspectRatio: 1,
    borderRadius: 16,
  },
  image: {
    width: '100%',
    aspectRatio: 1.3,
    maxHeight: 360, // don't let the picture fill a whole computer screen
    borderRadius: 16,
  },
  card: {
    backgroundColor: AppColors.surface,
    borderRadius: 16,
    padding: 16,
    gap: 8,
  },
  title: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '600',
    color: AppColors.text,
  },
  meta: {
    fontSize: 14,
    color: AppColors.textMuted,
  },
  star: {
    color: AppColors.star,
    fontWeight: '600',
  },

  optionGroup: {
    gap: 10,
    paddingVertical: 4,
  },
  optionLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: AppColors.text,
  },
  optionLabelMissing: {
    color: AppColors.error,
  },
  optionChosen: {
    fontWeight: '400',
    color: AppColors.textMuted,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minWidth: 48,
    minHeight: 40, // grows with large phone text
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: AppColors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AppColors.surface,
  },
  chipSelected: {
    borderColor: AppColors.primary,
    borderWidth: 2,
    backgroundColor: AppColors.primarySoft,
  },
  chipMissing: {
    borderColor: AppColors.error,
  },
  chipText: {
    fontSize: 14,
    color: AppColors.text,
  },
  chipTextSelected: {
    fontWeight: '600',
    color: AppColors.link,
  },
  quantityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stock: {
    fontSize: 13,
    color: AppColors.textMuted,
  },

  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: AppColors.text,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    color: AppColors.label,
  },

  footer: {
    gap: 8,
  },
  added: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: AppColors.successBg,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  addedText: {
    fontSize: 14,
    fontWeight: '600',
    color: AppColors.success,
  },
  addedLink: {
    fontSize: 14,
    fontWeight: '700',
    color: AppColors.link,
  },
  missingText: {
    fontSize: 14,
    color: AppColors.error,
    textAlign: 'center',
  },
  buttons: {
    flexDirection: 'row',
    gap: 10,
  },
  button: {
    flex: 1,
    minHeight: 50, // grows with large phone text
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonSecondary: {
    borderWidth: 2,
    borderColor: AppColors.primary,
    backgroundColor: AppColors.surface,
  },
  buttonSecondaryPressed: {
    backgroundColor: AppColors.primarySoft,
  },
  buttonSecondaryText: {
    textAlign: 'center', // stays centred if it wraps onto two lines
    fontSize: 16,
    fontWeight: '700',
    color: AppColors.link,
  },
  buttonPrimary: {
    backgroundColor: AppColors.primary,
  },
  buttonPrimaryPressed: {
    backgroundColor: AppColors.primaryPressed,
  },
  buttonPrimaryText: {
    textAlign: 'center', // stays centred if it wraps onto two lines
    fontSize: 16,
    fontWeight: '700',
    color: AppColors.white,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
});
