import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppScreen } from '@/components/app-screen';
import { Avatar } from '@/components/avatar';
import { Icon, type IconName } from '@/components/icon';
import type { Palette } from '@/constants/colors';
import { useAppearance, useThemedStyles } from '@/context/appearance';
import { useAuth } from '@/context/auth';
import { orderStages } from '@/data/order-stages';
import { refreshNewUpdateCount, useNewUpdateCount } from '@/data/updates-api';

const stageIcons: Record<string, IconName> = {
  'to-pay': 'wallet', 'to-ship': 'package', 'to-receive': 'truck', received: 'check',
};

export default function AccountScreen() {
  const styles = useThemedStyles(createStyles);
  const { colors, mode } = useAppearance();
  const { user, signOut, isAdmin } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  // A sign-out error belongs to the session it happened in: hide it once someone else (or no one) is signed in
  const [failedSignOut, setFailedSignOut] = useState<{ userId: string; message: string } | null>(null);
  const signOutError = failedSignOut && failedSignOut.userId === user?.id ? failedSignOut.message : '';

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    setFailedSignOut(null);
    const userId = user?.id;
    try {
      const result = await signOut();
      if (result.error && userId) setFailedSignOut({ userId, message: result.error });
    } finally {
      setSigningOut(false);
    }
  }
  // New order updates: checked again each time Account is opened
  const newUpdates = useNewUpdateCount(user?.id);
  const userId = user?.id;
  useFocusEffect(useCallback(() => { refreshNewUpdateCount(userId); }, [userId]));
  const appearanceLabel = mode === 'system' ? 'Device settings' : mode === 'dark' ? 'Dark mode' : 'Light mode';

  return (
    <AppScreen inTabs>
      <View style={styles.page}>
        <View style={styles.heading}>
          <View style={styles.copy}>
            <Text style={styles.title} accessibilityRole="header">Account</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Open settings" onPress={() => router.push('/settings')}
            style={({ pressed }) => [styles.settingsButton, pressed && styles.pressed]}>
            <Icon name="settings" size={23} color={colors.text} />
          </Pressable>
        </View>

        <View style={styles.hero}>
          <View style={styles.identity}>
            <View style={styles.avatarRing}>
              {user ? <Avatar name={user.name} size={60} /> : <Icon name="person" size={42} color={colors.link} />}
            </View>
            <View style={styles.copy}>
              <Text style={styles.name} accessibilityRole="header">{user ? user.name || 'Your Sokoni account' : 'Welcome to Sokoni'}</Text>
              {!!user?.email && <Text style={styles.email}>{user.email}</Text>}
            </View>
          </View>
          {user ? (
            <Pressable onPress={() => router.push('/edit-profile')} accessibilityRole="button"
              style={({ pressed }) => [styles.heroFooter, pressed && styles.pressed]}>
              <Text style={styles.heroLink}>Edit profile</Text>
              <Icon name="chevron" size={19} color={colors.link} />
            </Pressable>
          ) : (
            <View style={styles.guestContent}>
              <Text style={styles.guestDescription}>Sign in to track orders, save items and manage your deliveries.</Text>
              <Pressable onPress={() => router.push('/login')} accessibilityRole="button"
                style={({ pressed }) => [styles.signIn, pressed && styles.pressed]}>
                <Text style={styles.signInText}>Sign in</Text><Icon name="chevron" size={20} color={colors.white} />
              </Pressable>
              <Pressable onPress={() => router.push('/signup')} accessibilityRole="link" style={styles.createAccount}>
                <Text style={styles.heroLink}>Create an account</Text>
              </Pressable>
            </View>
          )}
        </View>

        {user && <>
          <View style={styles.card}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle} accessibilityRole="header">My orders</Text>
              <Pressable onPress={() => router.push('/orders')} accessibilityRole="button" style={styles.viewAll}>
                <Text style={styles.link}>View all</Text><Icon name="chevron" size={17} color={colors.link} />
              </Pressable>
            </View>
            <View style={styles.orderGrid}>
              {orderStages.filter(stage => stage.id !== 'all' && stage.id !== 'cancelled').map(stage => (
                <Pressable key={stage.id} accessibilityRole="button" accessibilityLabel={`View orders: ${stage.label}`}
                  onPress={() => router.push({ pathname: '/orders', params: { status: stage.id } })}
                  style={({ pressed }) => [styles.orderItem, pressed && styles.pressed]}>
                  <View style={styles.orderIcon}><Icon name={stageIcons[stage.id]} size={25} color={colors.link} /></View>
                  <Text style={styles.orderLabel}>{stage.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={styles.group}>
            <Text style={styles.groupLabel} accessibilityRole="header">Shopping</Text>
            <View style={styles.card}>
              <MenuRow icon="bell" label="Order updates" href="/updates"
                detail={newUpdates > 0 ? `${newUpdates} new ${newUpdates === 1 ? 'update' : 'updates'}` : 'Payments, deliveries and returns'}
                highlight={newUpdates > 0} />
              <View style={styles.divider} />
              <MenuRow icon="heart" label="Wishlist" href="/wishlist" />
              <View style={styles.divider} />
              <MenuRow icon="star" label="Reviews" href="/reviews" />
              <View style={styles.divider} />
              <MenuRow icon="returns" label="Returns & refunds" href="/returns" />
            </View>
          </View>

          <View style={styles.group}>
            <Text style={styles.groupLabel} accessibilityRole="header">Account details</Text>
            <View style={styles.card}>
              <MenuRow icon="person" label="Personal details" detail={user.phone || 'Add your contact details'} href="/edit-profile" />
              <View style={styles.divider} />
              <MenuRow icon="pin" label="Saved addresses" href="/addresses" />
            </View>
          </View>

          {/* Only accounts in the database's admins table see this */}
          {isAdmin && (
            <View style={styles.group}>
              <Text style={styles.groupLabel} accessibilityRole="header">Shop admin</Text>
              <View style={styles.card}>
                <MenuRow icon="package" label="Admin" detail="Orders, stock, products and returns" href={'/admin' as Href} />
              </View>
            </View>
          )}
        </>}

        <View style={styles.group}>
          <Text style={styles.groupLabel} accessibilityRole="header">Preferences</Text>
          <View style={styles.card}>
            <MenuRow icon="settings" label="Appearance" detail={appearanceLabel} href="/settings" />
          </View>
        </View>

        {!!signOutError && <Text accessibilityRole="alert" style={styles.signOutText}>{signOutError}</Text>}
        {user && <Pressable onPress={handleSignOut} disabled={signingOut} accessibilityState={{ disabled: signingOut, busy: signingOut }} accessibilityRole="button"
          style={({ pressed }) => [styles.signOut, pressed && styles.pressed]}>
          <Icon name="logout" size={19} color={colors.error} /><Text style={styles.signOutText}>{signingOut ? 'Signing out…' : 'Sign out'}</Text>
        </Pressable>}
      </View>
    </AppScreen>
  );
}

// highlight: the detail is news (e.g. "2 new updates"), so it's shown in the link colour
function MenuRow({ icon, label, detail, href, highlight = false }: { icon: IconName; label: string; detail?: string; href: Href; highlight?: boolean }) {
  const styles = useThemedStyles(createStyles);
  const { colors } = useAppearance();
  return <Pressable onPress={() => router.push(href)} accessibilityRole="button" style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
    <View style={styles.rowIcon}><Icon name={icon} size={21} color={colors.link} /></View>
    <View style={styles.copy}><Text style={styles.rowLabel}>{label}</Text>{detail && <Text style={[styles.detail, highlight && styles.detailNew]}>{detail}</Text>}</View>
    <Icon name="chevron" size={20} color={colors.textMuted} />
  </Pressable>;
}

const createStyles = (colors: Palette) => StyleSheet.create({
  page: { width: '100%', maxWidth: 680, alignSelf: 'center', gap: 24 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingTop: 8 },
  copy: { flex: 1, minWidth: 0, gap: 6 },
  title: { color: colors.text, fontSize: 30, lineHeight: 38, fontWeight: '700' },
  settingsButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  hero: { backgroundColor: colors.surface, borderRadius: 12, overflow: 'hidden' },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 20 },
  avatarRing: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  name: { color: colors.text, fontSize: 22, lineHeight: 29, fontWeight: '600' },
  email: { color: colors.textMuted, fontSize: 14, lineHeight: 21, flexShrink: 1 },
  heroFooter: { minHeight: 52, paddingHorizontal: 20, paddingVertical: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  heroLink: { color: colors.link, fontSize: 16, lineHeight: 24, fontWeight: '600', flexShrink: 1 },
  guestContent: { paddingHorizontal: 20, paddingBottom: 20, gap: 16 },
  guestDescription: { color: colors.textMuted, fontSize: 16, lineHeight: 24 },
  signIn: { minHeight: 52, padding: 14, borderRadius: 8, backgroundColor: colors.primaryPressed, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  signInText: { color: colors.white, fontSize: 16, lineHeight: 24, fontWeight: '600' },
  createAccount: { minHeight: 48, paddingVertical: 10, alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: colors.surface, borderRadius: 12, overflow: 'hidden' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', paddingHorizontal: 20, paddingTop: 8, gap: 8 },
  sectionTitle: { color: colors.text, fontSize: 20, lineHeight: 28, fontWeight: '600' },
  viewAll: { minHeight: 48, minWidth: 48, flexDirection: 'row', alignItems: 'center', gap: 4 },
  link: { color: colors.link, fontSize: 16, lineHeight: 24, fontWeight: '500' },
  orderGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8, paddingTop: 8, paddingBottom: 20, rowGap: 16 },
  orderItem: { flexGrow: 1, flexBasis: '25%', minWidth: 76, minHeight: 72, alignItems: 'center', paddingHorizontal: 4, paddingVertical: 8, gap: 10 },
  orderIcon: { height: 32, justifyContent: 'center' },
  orderLabel: { color: colors.text, fontSize: 14, lineHeight: 21, textAlign: 'center' },
  detail: { color: colors.textMuted, fontSize: 14, lineHeight: 21 },
  detailNew: { color: colors.link, fontWeight: '600' },
  group: { gap: 12 },
  groupLabel: { color: colors.text, fontSize: 20, lineHeight: 28, fontWeight: '600', marginLeft: 4 },
  row: { minHeight: 64, paddingHorizontal: 20, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', gap: 16 },
  rowIcon: { width: 24, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { color: colors.text, fontSize: 16, lineHeight: 24, fontWeight: '500' },
  rowPressed: { backgroundColor: colors.inputBg },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 60, marginRight: 20 },
  signOut: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, alignSelf: 'stretch', paddingHorizontal: 24, paddingVertical: 12, borderRadius: 12, backgroundColor: colors.surface },
  signOutText: { color: colors.error, fontSize: 16, lineHeight: 24, fontWeight: '500' },
  pressed: { opacity: 0.75 },
});
