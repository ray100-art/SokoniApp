// Order updates: "Payment received", "On its way", "Refund sent", …
// They come from get_my_order_updates (supabase/24_order_updates.sql): every
// status change of the shopper's own orders and returns, newest first.
//
// Which updates are new is remembered on this device: the time of the newest
// update the shopper has seen. Anything after it counts as new, and the
// Account tab shows how many.
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { authStorage } from '@/lib/auth-storage';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

export type OrderUpdate = {
  key: string;
  kind: 'order' | 'return';
  orderNumber: string;
  title: string; // "On its way"
  body: string; // "Order SK-10042 has been shipped."
  at: Date;
};

type UpdateRow = { kind: string; order_number: string; from_status: string; to_status: string; changed_at: string };

// The words for one change. Unknown statuses give null and aren't shown.
function describe(row: UpdateRow): { title: string; body: string } | null {
  const order = `order ${row.order_number}`;
  const Order = `Order ${row.order_number}`;
  if (row.kind === 'return') {
    switch (row.to_status) {
      case 'approved': return { title: 'Return approved', body: `Your return request for ${order} was approved.` };
      case 'declined': return { title: 'Return declined', body: `Your return request for ${order} was declined.` };
      case 'received': return { title: 'Return received', body: `We received the items you sent back from ${order}.` };
      case 'refunded': return { title: 'Refund sent', body: `Your refund for ${order} has been sent.` };
      default: return null;
    }
  }
  switch (row.to_status) {
    case 'processing':
      if (row.from_status === 'pending_payment') return { title: 'Payment received', body: `Thank you! We're getting ${order} ready.` };
      if (row.from_status === 'cancelled') return { title: 'Order back on', body: `${Order} is no longer cancelled. We're getting it ready.` };
      return { title: 'Being prepared', body: `We're getting ${order} ready.` };
    case 'shipped': return { title: 'On its way', body: `${Order} has been shipped.` };
    case 'delivered': return { title: 'Delivered', body: `${Order} was delivered. Something wrong? You can request a return.` };
    case 'cancelled':
      if (row.from_status === 'pending_payment') return { title: 'Order cancelled', body: `${Order} was cancelled before it was paid.` };
      return { title: 'Order cancelled', body: `${Order} was cancelled.` };
    case 'pending_payment': return { title: 'Waiting for payment', body: `${Order} is waiting for payment.` };
    default: return null;
  }
}

// The signed-in shopper's updates, newest first. Empty without a database.
export async function getOrderUpdates(): Promise<OrderUpdate[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await supabase.rpc('get_my_order_updates');
  // 24_order_updates.sql not run yet: no updates rather than an error
  if (error?.code === 'PGRST202') return [];
  if (error) throw new Error(error.message);
  return (data as UpdateRow[]).flatMap((row, index) => {
    const words = describe(row);
    if (!words) return [];
    return [{
      key: `${row.kind}-${row.order_number}-${row.changed_at}-${index}`,
      kind: row.kind === 'return' ? 'return' : 'order',
      orderNumber: row.order_number,
      ...words,
      at: new Date(row.changed_at),
    } satisfies OrderUpdate];
  });
}

// ---------------------------------------------------------------------------
// Which updates are new
// ---------------------------------------------------------------------------

const seenKey = (userId: string) => `sokoni.updatesSeen.${userId}`;

// When the newest update this shopper has seen happened (null: none seen yet)
export function getSeenAt(userId: string): Date | null {
  try {
    const saved = authStorage.getItem(seenKey(userId));
    return saved ? new Date(saved) : null;
  } catch {
    return null;
  }
}

// Remember that the shopper has now seen every update up to the newest one
export function markUpdatesSeen(userId: string, updates: OrderUpdate[]) {
  const newest = updates[0]?.at;
  if (!newest) return;
  const seen = getSeenAt(userId);
  if (seen && seen >= newest) return;
  try {
    authStorage.setItem(seenKey(userId), newest.toISOString());
  } catch {
    // Can't save: the count just stays until next time
  }
  if (newCount.userId === userId) setNewCount(userId, 0);
}

// How many updates are new, shared by everything that shows it (the Account
// tab and the Account screen)
let newCount = { userId: null as string | null, count: 0 };
const listeners = new Set<() => void>();
function setNewCount(userId: string | null, count: number) {
  if (newCount.userId === userId && newCount.count === count) return;
  newCount = { userId, count };
  listeners.forEach((listener) => listener());
}

let loading: Promise<void> | null = null;
// Loads the updates again and counts the new ones. On a device that has never
// opened Updates, only the last 7 days count as new, so a long-time shopper
// isn't greeted with "50 new".
export function refreshNewUpdateCount(userId: string | undefined) {
  if (!userId) {
    setNewCount(null, 0);
    return;
  }
  if (loading) return;
  loading = getOrderUpdates()
    .then((updates) => {
      const seen = getSeenAt(userId) ?? new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      setNewCount(userId, updates.filter((update) => update.at > seen).length);
    })
    .catch(() => {
      // No connection: keep the last count
    })
    .finally(() => {
      loading = null;
    });
}

// The number of new updates for the signed-in shopper. Checks again when the
// shopper changes and whenever the app comes back to the front.
export function useNewUpdateCount(userId: string | undefined) {
  useEffect(() => {
    refreshNewUpdateCount(userId);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshNewUpdateCount(userId);
    });
    return () => subscription.remove();
  }, [userId]);
  const current = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    () => newCount,
    () => newCount,
  );
  return current.userId === (userId ?? null) ? current.count : 0;
}
