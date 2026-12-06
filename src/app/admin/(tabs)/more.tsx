import { router } from 'expo-router';
import { StyleSheet, Text } from 'react-native';

import { AdminScreen } from '@/components/admin/admin-screen';
import { useAdminStyles, type AdminPalette } from '@/components/admin/theme';
import { createAdminStyles, Divider, ListRow, PageTitle, Panel, Section } from '@/components/admin/ui';
import { goToShopHome } from '@/components/app-screen';
import { useAuth } from '@/context/auth';

// Everything that isn't one of the main tabs: reports, returns, payments, appearance, and the
// way back to the shop.
export default function AdminMore() {
  const styles = useAdminStyles(createStyles);
  const { user } = useAuth();

  return (
    <AdminScreen inTabs>
      <PageTitle title="More" />

      <Section title="Shop">
        <Panel>
          <ListRow icon="chart" label="Reports" detail="Sales, orders by status and best sellers"
            onPress={() => router.push('/admin/sales')} />
          <Divider />
          <ListRow icon="returns" label="Returns" detail="Approve, receive and refund return requests"
            onPress={() => router.push('/admin/returns')} />
          <Divider />
          <ListRow icon="wallet" label="Payments" detail="Switch M-Pesa payments on or off"
            onPress={() => router.push('/admin/payments')} />
        </Panel>
      </Section>

      <Section title="App">
        <Panel>
          <ListRow icon="palette" label="Appearance" detail="Light, dark or your device's setting"
            onPress={() => router.push('/settings')} />
          <Divider />
          <ListRow icon="store" label="Back to shop" detail="See Sokoni as customers do"
            onPress={goToShopHome} />
        </Panel>
      </Section>

      <Text style={styles.muted}>
        Signed in as {user?.email || user?.name || 'an admin'}. Admin access is given in the Supabase admins table.
      </Text>
    </AdminScreen>
  );
}

const createStyles = (colors: AdminPalette) => StyleSheet.create({
  ...createAdminStyles(colors),
});
