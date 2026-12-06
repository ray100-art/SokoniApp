import { useCallback } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppScreen, goToShopHome } from '@/components/app-screen';
import { Icon } from '@/components/icon';
import { OrderStatusBadge } from '@/components/shop/order-status';
import { ProductImage } from '@/components/shop/product-image';
import { EmptyState, ErrorState, LoadingState } from '@/components/shop/states';
import type { Palette } from '@/constants/colors';
import { useAppearance, useThemedStyles } from '@/context/appearance';
import { deliveryOptions, paymentMethods } from '@/data/checkout';
import { BACKORDER_NOTE, backorderedUnits, getOrder, getOrderTimeline } from '@/data/orders-api';
import { getOrderPayment } from '@/data/payments-api';
import { getMyReviews, type MyReview } from '@/data/reviews-api';
import { useFocusedQuery } from '@/hooks/use-focused-query';
import { useAuth } from '@/context/auth';
import { CancelUnpaidOrder } from '@/components/shop/cancel-unpaid-order';
import { MpesaPayment } from '@/components/shop/mpesa-payment';
import { OrderProgress } from '@/components/shop/order-progress';
import { Stars } from '@/components/shop/stars';
import { formatDate, formatPrice } from '@/utils/format';

// One order, e.g. /order/SK-10001. Straight after checkout it's opened
// with ?placed=1, which adds the "Thank you" banner at the top.
// An M-Pesa order that's awaiting payment shows "Pay with M-Pesa" first;
// with ?pay=1 (straight after checkout) the payment request goes out at once.
// An unpaid order can be cancelled here too.
// Order progress shows when each step happened. Once delivered, each item
// has "Write a review" (or your review of it, to edit).
export default function OrderScreen() {
  const styles = useThemedStyles(createStyles);
  const { colors: AppColors } = useAppearance();

  const { id, placed, pay } = useLocalSearchParams<{ id: string; placed?: string; pay?: string }>();
  const { user } = useAuth();
  const userId = user?.id;
  const { data, isLoading, error, retry } = useFocusedQuery(useCallback(async () => {
    if (!userId) return null;
    const [found, events] = await Promise.all([getOrder(id), getOrderTimeline(id)]);
    if (!found) return null;
    // Your reviews, to show next to delivered items (left out if they can't load)
    const reviews = found.status === 'Delivered'
      ? await getMyReviews(userId).catch(() => null)
      : null;
    // The M-Pesa receipt, once paid (left out if it can't load)
    const mpesa = found.payment === 'mpesa' && found.status !== 'Awaiting payment'
      ? await getOrderPayment(found.id).catch(() => null)
      : null;
    return { order: found, events, reviews, receipt: mpesa?.status === 'paid' ? mpesa.receipt : null };
  }, [id, userId]));
  const order = data?.order;

  if (isLoading) {
    return (
      <AppScreen title="Order">
        <LoadingState label="Loading order" />
      </AppScreen>
    );
  }
  if (error) {
    return (
      <AppScreen title="Order">
        <ErrorState message={error} onRetry={retry} />
      </AppScreen>
    );
  }
  if (!order) {
    return (
      <AppScreen title="Order">
        <EmptyState
          icon="help"
          title="Order not found"
          body="We couldn't find this order. It may belong to a different account."
          actionLabel="See my orders"
          onAction={() => router.replace('/orders')}
        />
      </AppScreen>
    );
  }

  const delivery = deliveryOptions.find((d) => d.id === order.delivery);
  const payment = paymentMethods.find((p) => p.id === order.payment);
  const waitingUnits = backorderedUnits(order);
  const toPay = order.status === 'Awaiting payment' && order.payment === 'mpesa';

  return (
    <AppScreen title={`Order ${order.id}`}>
      {toPay && (
        <MpesaPayment key={order.id} orderNumber={order.id} total={order.total} defaultPhone={order.address.phone}
          autoSend={pay === '1'} onAutoSendUsed={() => router.setParams({ pay: undefined })} onPaid={retry} />
      )}
      {order.status === 'Awaiting payment' && (
        <CancelUnpaidOrder key={`cancel-${order.id}`} orderNumber={order.id} onCancelled={retry} />
      )}
      {placed === '1' && !toPay && (
        <View style={styles.thanks} accessibilityLiveRegion="polite">
          <Icon name="check" size={48} color={AppColors.success} />
          <Text style={styles.thanksTitle}>Thank you, your order is in!</Text>
          <Text style={styles.thanksBody}>
            We&apos;ll call {order.address.phone} when it&apos;s on the way.{' '}
            {waitingUnits > 0
              ? 'Some items are on backorder, so delivery takes longer than usual.'
              : `Expected delivery: ${delivery?.days}.`}
          </Text>
          <Pressable
            onPress={goToShopHome}
            accessibilityRole="button"
            style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}>
            <Text style={styles.buttonText}>Continue shopping</Text>
          </Pressable>
        </View>
      )}

      <View style={styles.card}>
        <View style={styles.row}>
          <Text style={styles.label}>Placed on {formatDate(order.createdAt)}</Text>
          <OrderStatusBadge status={order.status} />
        </View>
      </View>

      {waitingUnits > 0 && (
        <View style={styles.backorder} accessibilityRole="summary">
          <Icon name="package" size={22} color={AppColors.warningText} />
          <View style={styles.itemBody}>
            <Text style={styles.backorderTitle}>
              {waitingUnits} {waitingUnits === 1 ? 'item' : 'items'} on backorder
            </Text>
            <Text style={styles.backorderBody}>{BACKORDER_NOTE}</Text>
          </View>
        </View>
      )}

      <OrderProgress status={order.status} createdAt={order.createdAt} events={data?.events} />
      {order.status === 'Delivered' && <Pressable accessibilityRole="button" style={styles.card}
        onPress={() => router.push({ pathname: '/returns', params: { order: order.id } })}>
        <Text style={styles.sectionTitle}>Request a return</Text>
        <Text style={styles.muted}>Tell us about an issue with this delivery.</Text>
      </Pressable>}
      <Pressable accessibilityRole="button" onPress={retry} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-end' }}>
        <Text style={{ color: AppColors.link, fontWeight: '600' }}>Refresh status</Text>
      </Pressable>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Items</Text>
        {order.items.map((item) => (
          <View key={item.key} style={styles.item}>
            <ProductImage source={item.image} style={styles.thumb} />
            <View style={styles.itemBody}>
              <Text style={styles.itemTitle} numberOfLines={2}>
                {item.title}
              </Text>
              {Object.keys(item.options).length > 0 && (
                <Text style={styles.muted}>
                  {Object.entries(item.options)
                    .map(([name, value]) => `${name}: ${value}`)
                    .join(' · ')}
                </Text>
              )}
              <Text style={styles.muted}>
                {item.quantity} × {formatPrice(item.price)}
              </Text>
              {waitingUnits > 0 && item.backordered > 0 && (
                <Text style={styles.itemBackorder}>
                  {item.backordered === item.quantity ? 'On backorder' : `${item.backordered} of ${item.quantity} on backorder`}
                </Text>
              )}
              {order.status === 'Delivered' && data?.reviews && (
                <ReviewLink itemKey={item.key} title={item.title}
                  review={data.reviews.find((review) => String(review.order_item_id) === item.key)} />
              )}
            </View>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Delivery to</Text>
        <Text style={styles.body}>{order.address.fullName}</Text>
        <Text style={styles.body}>{order.address.phone}</Text>
        <Text style={styles.body}>
          {order.address.details}, {order.address.town}
        </Text>
        <Text style={styles.muted}>
          {delivery?.name} ({delivery?.days})
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Payment</Text>
        <Text style={styles.body}>{payment?.name}</Text>
        {!!data?.receipt && <Text style={styles.muted}>Paid · M-Pesa receipt {data.receipt}</Text>}
        <View style={styles.row}>
          <Text style={styles.label}>Items</Text>
          <Text style={styles.body}>{formatPrice(order.subtotal)}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>Delivery</Text>
          <Text style={styles.body}>
            {order.deliveryFee === 0 ? 'Free' : formatPrice(order.deliveryFee)}
          </Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.totalLabel}>Total</Text>
          <Text style={styles.totalLabel}>{formatPrice(order.total)}</Text>
        </View>
      </View>
    </AppScreen>
  );
}

// Under a delivered item: "Write a review", or your stars with "Edit review"
function ReviewLink({ itemKey, title, review }: { itemKey: string; title: string; review?: MyReview }) {
  const styles = useThemedStyles(createStyles);
  const openReview = () => router.push({ pathname: '/reviews', params: { item: itemKey } });
  return (
    <Pressable onPress={openReview} accessibilityRole="button"
      accessibilityLabel={review ? `Your review of ${title}: ${review.rating} out of 5 stars. Edit review` : `Write a review of ${title}`}
      style={({ pressed }) => [styles.reviewLink, pressed && styles.buttonPressedLight]}>
      {review && <Stars rating={review.rating} size={14} />}
      <Text style={styles.reviewLinkText}>{review ? 'Edit review' : 'Write a review'}</Text>
    </Pressable>
  );
}

const createStyles = (AppColors: Palette) => StyleSheet.create({
  reviewLink: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, alignSelf: 'flex-start' },
  reviewLinkText: { fontSize: 14, fontWeight: '600', color: AppColors.link },
  buttonPressedLight: { opacity: 0.7 },
  thanks: {
    backgroundColor: AppColors.primarySoft,
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    gap: 6,
  },
  thanksTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: AppColors.text,
    textAlign: 'center',
  },
  thanksBody: {
    fontSize: 15,
    lineHeight: 21,
    color: AppColors.label,
    textAlign: 'center',
  },
  button: {
    marginTop: 10,
    minHeight: 46, // grows with large phone text
    paddingVertical: 10,
    paddingHorizontal: 24,
    borderRadius: 23,
    backgroundColor: AppColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPressed: {
    backgroundColor: AppColors.primaryPressed,
  },
  buttonText: {
    textAlign: 'center', // stays centred if it wraps onto two lines
    fontSize: 16,
    fontWeight: '600',
    color: AppColors.white,
  },
  card: {
    backgroundColor: AppColors.surface,
    borderRadius: 16,
    padding: 16,
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: AppColors.text,
    marginBottom: 2,
  },
  label: {
    fontSize: 15,
    color: AppColors.label,
  },
  body: {
    fontSize: 15,
    color: AppColors.text,
  },
  muted: {
    fontSize: 13,
    color: AppColors.textMuted,
  },
  totalLabel: {
    fontSize: 17,
    fontWeight: '700',
    color: AppColors.text,
  },
  item: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 4,
  },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: 8,
  },
  itemBody: {
    flex: 1,
    gap: 2,
  },
  itemTitle: {
    fontSize: 14,
    color: AppColors.text,
  },
  itemBackorder: {
    fontSize: 13,
    fontWeight: '600',
    color: AppColors.warningText,
  },
  backorder: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: AppColors.warningBg,
    borderRadius: 16,
    padding: 16,
  },
  backorderTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: AppColors.warningText,
  },
  backorderBody: {
    fontSize: 14,
    lineHeight: 20,
    color: AppColors.warningText,
  },
});
