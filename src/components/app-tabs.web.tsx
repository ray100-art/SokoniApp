import { Tabs, TabList, TabSlot, TabTrigger } from 'expo-router/ui';

import { WebTabButton as TabButton, WebTopBar as TopBar } from '@/components/web-tab-bar';
import { useAuth } from '@/context/auth';
import { useCart } from '@/context/cart';
import { useNewUpdateCount } from '@/data/updates-api';

// The web tab bar: a white bar across the top with the Sokoni name and the tabs.
// The phone version is in app-tabs.tsx.
export default function AppTabs() {
  const { itemCount } = useCart();
  const { user } = useAuth();
  const newUpdates = useNewUpdateCount(user?.id); // new order updates

  return (
    <Tabs>
      <TabSlot style={{ height: '100%' }} />
      {/* The TabTriggers must be TabList's direct children (that's how it finds
          the tabs), so the bar's layout lives in TopBar, which wraps them. */}
      <TabList asChild>
        <TopBar>
          <TabTrigger name="index" href="/" asChild>
            <TabButton>Home</TabButton>
          </TabTrigger>
          <TabTrigger name="categories" href="/categories" asChild>
            <TabButton>Categories</TabButton>
          </TabTrigger>
          <TabTrigger name="cart" href="/cart" asChild>
            <TabButton>{itemCount > 0 ? `Cart (${itemCount})` : 'Cart'}</TabButton>
          </TabTrigger>
          <TabTrigger name="profile" href="/profile" asChild>
            <TabButton>{newUpdates > 0 ? `Account (${newUpdates} new)` : 'Account'}</TabButton>
          </TabTrigger>
        </TopBar>
      </TabList>
    </Tabs>
  );
}
