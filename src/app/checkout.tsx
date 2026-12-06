import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type TextInputInstance,
} from 'react-native';

import { AppScreen, goToShopHome } from '@/components/app-screen';
import { TextField } from '@/components/auth/text-field';
import { EmptyState } from '@/components/shop/states';
import type { Palette } from '@/constants/colors';
import { BACKORDER_DELIVERY_NOTE, backorderNote } from '@/constants/orders';
import { useAppearance, useThemedStyles } from '@/context/appearance';
import { useAuth } from '@/context/auth';
import { useCart } from '@/context/cart';
import {
  deliveryOptions,
  getDeliveryFee,
  paymentMethods,
  type DeliveryOptionId,
  type PaymentMethodId,
} from '@/data/checkout';
import { placeOrder, type DeliveryAddress } from '@/data/orders-api';
import { getAddresses, type SavedAddress } from '@/data/addresses-api';
import { getPaymentSettings } from '@/data/payments-api';
import { formatPrice } from '@/utils/format';
import { isValidKenyanPhone } from '@/utils/validation';

type AddressErrors = Partial<Record<keyof DeliveryAddress, string>>;

export default function CheckoutScreen() {
  const styles = useThemedStyles(createStyles);
  const { colors: AppColors } = useAppearance();

  const { user } = useAuth();
  const { items, itemCount, subtotal, allItemsShipFree, hasBackorder, notice, refresh, clear } = useCart();

  const [address, setAddress] = useState<DeliveryAddress>({
    fullName: user?.name ?? '',
    phone: user?.phone ?? '',
    town: '',
    details: '',
  });
  const [errors, setErrors] = useState<AddressErrors>({});
  const [delivery, setDelivery] = useState<DeliveryOptionId>('standard');
  const [chosenPayment, setPayment] = useState<PaymentMethodId>('mpesa');
  const [isPlacing, setIsPlacing] = useState(false);
  const [orderError, setOrderError] = useState(''); // e.g. 'Only 3 left of "Kettle"'
  // Is M-Pesa switched on? (undefined while checking)
  const [mpesaLive, setMpesaLive] = useState<boolean>();
  // Card payments aren't connected to a card provider. While M-Pesa is live the
  // shop takes real money, so cards aren't offered (they'd go unpaid); while
  // everything is in test mode, they are.
  const offeredPayments = paymentMethods.filter((method) => method.id !== 'card' || mpesaLive !== true);
  const payment: PaymentMethodId = offeredPayments.some((method) => method.id === chosenPayment) ? chosenPayment : 'mpesa';

  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [addressLoadError, setAddressLoadError] = useState('');
  const [addressesLoading, setAddressesLoading] = useState(false);
  const [addressAttempt, setAddressAttempt] = useState(0);
  const [selectedAddressId, setSelectedAddressId] = useState<string>();
  const addressTouched = useRef(false);
  const userId = user?.id;

  // Prices or stock may have changed since the item went in the cart
  useFocusEffect(useCallback(() => {
    refresh();
  }, [refresh]));

  useFocusEffect(useCallback(() => {
    let active = true;
    getPaymentSettings().then((settings) => { if (active) setMpesaLive(settings.mpesa); });
    return () => { active = false; };
  }, []));

  useFocusEffect(useCallback(() => {
    let active = true;
    setSavedAddresses([]);
    setAddressLoadError('');
    if (!userId) return;
    setAddressesLoading(true);
    getAddresses(userId).then(rows => {
      if (!active) return;
      setSavedAddresses(rows);
      const preferred = rows.find(row => row.isDefault);
      if (!addressTouched.current && preferred) {
        setAddress({ fullName: preferred.fullName, phone: preferred.phone, town: preferred.town, details: preferred.details });
        setSelectedAddressId(preferred.id);
      }
    }).catch(() => {
      if (active) setAddressLoadError('Saved addresses could not be loaded. Try again or enter your delivery details below.');
    }).finally(() => { if (active) setAddressesLoading(false); });
    return () => { active = false; };
    // The retry counter intentionally reruns the focused request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, addressAttempt]));

  function chooseAddress(saved: SavedAddress) {
    addressTouched.current = true;
    setSelectedAddressId(saved.id);
    setAddress({ fullName: saved.fullName, phone: saved.phone, town: saved.town, details: saved.details });
    setErrors({});
  }

  const phoneRef = useRef<TextInputInstance>(null);
  const townRef = useRef<TextInputInstance>(null);
  const detailsRef = useRef<TextInputInstance>(null);

  const deliveryFee = getDeliveryFee(delivery, subtotal, allItemsShipFree);
  const total = subtotal + deliveryFee;

  function update(field: keyof DeliveryAddress, value: string) {
    addressTouched.current = true;
    setSelectedAddressId(undefined);
    setAddress((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: '' }));
  }

  async function handlePlaceOrder() {
    if (isPlacing) return; // a second tap mustn't place a second order
    setOrderError('');
    // Check every field at once so the shopper sees everything to fix
    const newErrors: AddressErrors = {};
    if (address.fullName.trim().length < 2) newErrors.fullName = 'Enter the name of the person receiving it';
    if (!isValidKenyanPhone(address.phone)) newErrors.phone = 'Enter a Kenyan mobile number, like 0712 345 678';
    if (address.town.trim().length < 2) newErrors.town = 'Enter your town or city';
    if (address.details.trim().length < 5) newErrors.details = 'Add the street, building or a landmark so the rider can find you';
    setErrors(newErrors);
    if (Object.values(newErrors).some(Boolean)) {
      return;
    }

    // The database checks prices and availability and saves the order. With
    // M-Pesa switched on, an M-Pesa order then waits for payment: the order
    // page sends the payment request to the phone straight away (pay=1).
    setIsPlacing(true);
    const result = await placeOrder({
      items,
      address: {
        fullName: address.fullName.trim(),
        phone: address.phone.trim(),
        town: address.town.trim(),
        details: address.details.trim(),
      },
      delivery,
      payment,
    });
    setIsPlacing(false);
    if (result.error || !result.orderId) {
      setOrderError(result.error ?? 'Something went wrong. Please try again.');
      refresh(); // e.g. an item sold out meanwhile: the cart then shows what changed
      return;
    }
    clear();
    // replace, not push: "back" from the confirmation shouldn't return to a finished checkout
    router.replace({
      pathname: '/order/[id]',
      params: result.awaitingPayment ? { id: result.orderId, placed: '1', pay: '1' } : { id: result.orderId, placed: '1' },
    });
  }

  if (items.length === 0) {
    return (
      <AppScreen title="Checkout">
        <EmptyState
          icon="cart"
          title="Your cart is empty"
          body="Add something to your cart before checking out."
          actionLabel="Start shopping"
          onAction={goToShopHome}
        />
      </AppScreen>
    );
  }

  const footer = (
    <View style={styles.footerWrap}>
      {!!orderError && (
        <Text style={styles.orderError} accessibilityRole="alert" accessibilityLiveRegion="polite">
          {orderError}
        </Text>
      )}
      <View style={styles.footer}>
        <View>
          <Text style={styles.footerLabel}>Total</Text>
          <Text style={styles.footerTotal}>{formatPrice(total)}</Text>
        </View>
        <Pressable
          onPress={handlePlaceOrder}
          disabled={isPlacing}
          accessibilityRole="button"
          accessibilityLabel="Place order"
          accessibilityState={{ busy: isPlacing, disabled: isPlacing }}
          style={({ pressed }) => [styles.placeOrder, pressed && styles.placeOrderPressed]}>
          {isPlacing ? (
            <ActivityIndicator color={AppColors.white} />
          ) : (
            <Text style={styles.placeOrderText}>Place order</Text>
          )}
        </Pressable>
      </View>
    </View>
  );

  return (
    <AppScreen title="Checkout" footer={footer}>
      <Section title="Delivery address">
        {addressesLoading && <ActivityIndicator color={AppColors.link} accessibilityLabel="Loading saved addresses" />}
        {!!addressLoadError && <>
          <Text style={styles.orderError} accessibilityRole="alert">{addressLoadError}</Text>
          <Pressable onPress={() => setAddressAttempt(value => value + 1)} accessibilityRole="button" style={styles.addressAction}><Text style={styles.addressLink}>Try again</Text></Pressable>
        </>}
        {savedAddresses.map(saved => <RadioCard key={saved.id}
          selected={selectedAddressId === saved.id} onPress={() => { if (!isPlacing) chooseAddress(saved); }}
          title={saved.label + (saved.isDefault ? ' · Default' : '')}
          detail={[saved.fullName, saved.phone, saved.details, saved.town].join(' · ')} />)}
        <Pressable disabled={isPlacing} accessibilityRole="button" style={styles.addressAction} onPress={() => router.push('/addresses')}>
          <Text style={styles.addressLink}>Manage saved addresses</Text>
        </Pressable>
        <Text style={styles.radioDetail}>You can edit the details below for this order. Your saved address will stay unchanged.</Text>
        <TextField
          label="Full name"
          placeholder="Who will receive it"
          value={address.fullName}
          onChangeText={(text) => update('fullName', text)}
          error={errors.fullName}
          autoCapitalize="words"
          autoComplete="name"
          returnKeyType="next"
          onSubmitEditing={() => phoneRef.current?.focus()}
          submitBehavior="submit"
        />
        <TextField
          ref={phoneRef}
          label="Phone number"
          placeholder="0712 345 678"
          hint="The rider will call this number"
          value={address.phone}
          onChangeText={(text) => update('phone', text)}
          error={errors.phone}
          keyboardType="phone-pad"
          autoComplete="tel"
          returnKeyType="next"
          onSubmitEditing={() => townRef.current?.focus()}
          submitBehavior="submit"
        />
        <TextField
          ref={townRef}
          label="Town or city"
          placeholder="e.g. Nairobi"
          value={address.town}
          onChangeText={(text) => update('town', text)}
          error={errors.town}
          autoCapitalize="words"
          returnKeyType="next"
          onSubmitEditing={() => detailsRef.current?.focus()}
          submitBehavior="submit"
        />
        <TextField
          ref={detailsRef}
          label="Street, building and landmark"
          placeholder="e.g. Moi Avenue, Hazina Towers, 3rd floor"
          value={address.details}
          onChangeText={(text) => update('details', text)}
          error={errors.details}
          autoComplete="street-address"
          returnKeyType="done"
        />
      </Section>

      <Section title="Delivery">
        {deliveryOptions.map((option) => {
          const fee = getDeliveryFee(option.id, subtotal, allItemsShipFree);
          return (
            <RadioCard
              key={option.id}
              selected={delivery === option.id}
              onPress={() => setDelivery(option.id)}
              title={option.name}
              detail={option.days}
              trailing={fee === 0 ? 'Free' : formatPrice(fee)}
            />
          );
        })}
      </Section>

      <Section title="Payment">
        {offeredPayments.map((method) => (
          <RadioCard
            key={method.id}
            selected={payment === method.id}
            onPress={() => setPayment(method.id)}
            title={method.name}
            detail={method.detail}
          />
        ))}
        {payment === 'mpesa' && mpesaLive === true && (
          <View style={styles.info}>
            <Text style={styles.infoText}>
              After you place the order, a payment request for {formatPrice(total)} will appear on{' '}
              {isValidKenyanPhone(address.phone) ? address.phone.trim() : 'your phone'}. Enter your M-Pesa PIN there to pay.
            </Text>
          </View>
        )}
        {((payment === 'mpesa' && mpesaLive === false) || payment === 'card') && (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>
              Test mode: {payment === 'card' ? 'card' : 'M-Pesa'} payments aren&apos;t connected yet, so placing an order won&apos;t charge you.
            </Text>
          </View>
        )}
      </Section>

      <Section title="Order summary">
        {!!notice && (
          <Text style={styles.backorderNote} accessibilityRole="alert">{notice}</Text>
        )}
        {items.map((item) => {
          const note = backorderNote(item.stock, item.allowBackorder, item.quantity);
          return note ? (
            <Text key={item.key} style={styles.backorderNote}>
              {item.title}: {note.charAt(0).toLowerCase() + note.slice(1)}
            </Text>
          ) : null;
        })}
        <SummaryRow label={`Items (${itemCount})`} value={formatPrice(subtotal)} />
        <SummaryRow label="Delivery" value={deliveryFee === 0 ? 'Free' : formatPrice(deliveryFee)} />
        <View style={styles.divider} />
        <SummaryRow label="Total" value={formatPrice(total)} bold />
        {hasBackorder && <Text style={styles.radioDetail}>{BACKORDER_DELIVERY_NOTE}</Text>}
      </Section>
    </AppScreen>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

// A tappable card with a round radio dot; one per choice
function RadioCard({
  selected,
  onPress,
  title,
  detail,
  trailing,
}: {
  selected: boolean;
  onPress: () => void;
  title: string;
  detail: string;
  trailing?: string;
}) {
  const styles = useThemedStyles(createStyles);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      style={[styles.radioCard, selected && styles.radioCardSelected]}>
      <View style={[styles.radio, selected && styles.radioSelected]}>
        {selected && <View style={styles.radioDot} />}
      </View>
      <View style={styles.radioBody}>
        <Text style={styles.radioTitle}>{title}</Text>
        <Text style={styles.radioDetail}>{detail}</Text>
      </View>
      {trailing && <Text style={styles.radioTrailing}>{trailing}</Text>}
    </Pressable>
  );
}

function SummaryRow({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.summaryRow}>
      <Text style={[styles.summaryLabel, bold && styles.summaryBold]}>{label}</Text>
      <Text style={[styles.summaryValue, bold && styles.summaryBold]}>{value}</Text>
    </View>
  );
}

const createStyles = (AppColors: Palette) => StyleSheet.create({
  addressAction: { minHeight: 44, justifyContent: 'center' },
  addressLink: { fontSize: 14, fontWeight: '600', color: AppColors.link },
  section: {
    backgroundColor: AppColors.surface,
    borderRadius: 16,
    padding: 16,
    gap: 14,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: AppColors.text,
  },

  radioCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: AppColors.border,
    borderRadius: 12,
    padding: 14,
  },
  radioCardSelected: {
    borderColor: AppColors.primary,
    borderWidth: 2,
    backgroundColor: AppColors.primarySoft,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: AppColors.placeholder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: {
    borderColor: AppColors.primary,
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: AppColors.primary,
  },
  radioBody: {
    flex: 1,
    gap: 2,
  },
  radioTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: AppColors.text,
  },
  radioDetail: {
    fontSize: 13,
    color: AppColors.textMuted,
  },
  radioTrailing: {
    fontSize: 15,
    fontWeight: '600',
    color: AppColors.text,
  },

  info: {
    backgroundColor: AppColors.primarySoft,
    borderRadius: 10,
    padding: 12,
  },
  infoText: {
    fontSize: 13,
    lineHeight: 19,
    color: AppColors.text,
  },
  notice: {
    backgroundColor: AppColors.warningBg,
    borderRadius: 10,
    padding: 12,
  },
  noticeText: {
    fontSize: 13,
    lineHeight: 19,
    color: AppColors.warningText,
  },

  backorderNote: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
    color: AppColors.warningText,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  summaryLabel: {
    fontSize: 15,
    color: AppColors.label,
  },
  summaryValue: {
    fontSize: 15,
    color: AppColors.text,
  },
  summaryBold: {
    fontSize: 17,
    fontWeight: '700',
    color: AppColors.text,
  },
  divider: {
    height: 1,
    backgroundColor: AppColors.border,
  },

  footerWrap: {
    gap: 8,
  },
  orderError: {
    fontSize: 14,
    lineHeight: 20,
    color: AppColors.error,
    textAlign: 'center',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  footerLabel: {
    fontSize: 13,
    color: AppColors.textMuted,
  },
  footerTotal: {
    fontSize: 20,
    fontWeight: '800',
    color: AppColors.text,
  },
  placeOrder: {
    minHeight: 50, // grows with large phone text
    paddingVertical: 10,
    minWidth: 150,
    paddingHorizontal: 28,
    borderRadius: 25,
    backgroundColor: AppColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeOrderPressed: {
    backgroundColor: AppColors.primaryPressed,
  },
  placeOrderText: {
    textAlign: 'center', // stays centred if it wraps onto two lines
    fontSize: 16,
    fontWeight: '700',
    color: AppColors.white,
  },
});
