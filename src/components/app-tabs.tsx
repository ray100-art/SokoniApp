import { NativeTabs } from 'expo-router/native-tabs';

import { useAppearance } from '@/context/appearance';
import { useAuth } from '@/context/auth';
import { useCart } from '@/context/cart';
import { useNewUpdateCount } from '@/data/updates-api';

// The phone tab bar: Home, Categories, Cart (with item count) and Account
// (with how many order updates are new).
// The web version is in app-tabs.web.tsx.
export default function AppTabs() {
  const { colors: AppColors } = useAppearance();

  const { itemCount } = useCart();
  const { user } = useAuth();
  const newUpdates = useNewUpdateCount(user?.id);

  return (
    <NativeTabs
      backgroundColor={AppColors.surface}
      indicatorColor={AppColors.primarySoft}
      iconColor={{ default: AppColors.textMuted, selected: AppColors.link }}
      labelStyle={{ default: { color: AppColors.textMuted }, selected: { color: AppColors.link } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="categories">
        <NativeTabs.Trigger.Label>Categories</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'square.grid.2x2', selected: 'square.grid.2x2.fill' }}
          md="category"
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="cart">
        <NativeTabs.Trigger.Label>Cart</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'cart', selected: 'cart.fill' }} md="shopping_cart" />
        {/* No badge when the cart is empty */}
        <NativeTabs.Trigger.Badge>{itemCount > 0 ? String(itemCount) : undefined}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Label>Account</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }}
          md="account_circle"
        />
        <NativeTabs.Trigger.Badge>{newUpdates > 0 ? String(newUpdates) : undefined}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
