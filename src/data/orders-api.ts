// Placing orders and reading them back, from the Supabase database.
//
// The app only sends WHAT was ordered (product ids, quantities, choices) and
// WHERE to deliver. The database's place_order function looks up the real
// prices, allows backorders, works out delivery and totals, and saves the order.
// The security rules let each account read only its own orders.

import type { CartItem } from '@/context/cart';
import { supabase } from '@/lib/supabase';

import type { DeliveryOptionId, PaymentMethodId } from './checkout';
import { photoFromPath, type Photo } from './shop-api';

export type DeliveryAddress = {
  fullName: string;
  phone: string;
  town: string;
  details: string; // street, building, house number, landmark
};

export type OrderStatus = 'Awaiting payment' | 'Processing' | 'Shipped' | 'Delivered' | 'Cancelled';

export type OrderItem = {
  key: string;
  productId: string;
  title: string;
  price: number; // the price paid
  quantity: number;
  backordered: number; // how many of `quantity` were out of stock when ordered
  options: Record<string, string>;
  image?: Photo;
};

export type Order = {
  id: string; // the order number shoppers see, e.g. "SK-10001"
  createdAt: Date;
  status: OrderStatus;
  items: OrderItem[];
  address: DeliveryAddress;
  delivery: DeliveryOptionId;
  payment: PaymentMethodId;
  subtotal: number;
  deliveryFee: number;
  total: number;
};

// ---------------------------------------------------------------------------

type OrderItemRow = {
  id: number;
  product_id: string;
  title: string;
  price: number;
  quantity: number;
  backordered?: number; // missing until supabase/10_allow_backorders.sql has run
  options: Record<string, string> | null;
  image_path: string | null;
};

type OrderRow = {
  order_number: string;
  created_at: string;
  status: string;
  delivery_option: DeliveryOptionId;
  payment_method: PaymentMethodId;
  recipient_name: string;
  phone: string;
  town: string;
  address_details: string;
  subtotal: number;
  delivery_fee: number;
  total: number;
  order_items?: OrderItemRow[];
};

// Database status -> the words shown in the app (also used by the admin screens)
export const STATUS_LABELS: Record<string, OrderStatus> = {
  pending_payment: 'Awaiting payment',
  processing: 'Processing',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

const ORDER_COLUMNS =
  'order_number, created_at, status, delivery_option, payment_method, recipient_name, phone, town, address_details, subtotal, delivery_fee, total, ' +
  // (*) so the backordered column is read once 10_allow_backorders.sql has run,
  // without breaking order screens on a database that doesn't have it yet
  'order_items (*)';

function toOrder(row: OrderRow): Order {
  return {
    id: row.order_number,
    createdAt: new Date(row.created_at),
    status: STATUS_LABELS[row.status] ?? 'Processing',
    items: (row.order_items ?? [])
      .sort((a, b) => a.id - b.id)
      .map((item) => ({
        key: String(item.id),
        productId: item.product_id,
        title: item.title,
        price: item.price,
        quantity: item.quantity,
        backordered: item.backordered ?? 0,
        options: item.options ?? {},
        image: photoFromPath(item.image_path),
      })),
    address: {
      fullName: row.recipient_name,
      phone: row.phone,
      town: row.town,
      details: row.address_details,
    },
    delivery: row.delivery_option,
    payment: row.payment_method,
    subtotal: row.subtotal,
    deliveryFee: row.delivery_fee,
    total: row.total,
  };
}

// Units in this order still waiting for stock. Only counted until the order
// ships: once it has shipped (or was cancelled) nothing is waiting any more.
export function backorderedUnits(order: Order): number {
  if (order.status !== 'Awaiting payment' && order.status !== 'Processing') return 0;
  return order.items.reduce((sum, item) => sum + item.backordered, 0);
}

export const BACKORDER_NOTE = "Some items are on backorder. We'll send your order as soon as they're restocked.";

function errorMessage(error: { message: string }) {
  const message = error.message.toLowerCase();
  if (message.includes('fetch') || message.includes('network')) {
    return "Couldn't connect. Check your internet connection and try again.";
  }
  // place_order's own messages are written for shoppers, e.g. 'Only 3 left of "Kettle"'
  return error.message;
}

// ---------------------------------------------------------------------------

export type NewOrder = {
  items: CartItem[];
  address: DeliveryAddress;
  delivery: DeliveryOptionId;
  payment: PaymentMethodId;
};

// Returns the new order's number (and whether it waits for an M-Pesa payment),
// or an error message to show
export async function placeOrder(order: NewOrder): Promise<{ orderId?: string; awaitingPayment?: boolean; error?: string }> {
  const { data, error } = await supabase.rpc('place_order', {
    p_items: order.items.map((item) => ({
      product_id: item.productId,
      quantity: item.quantity,
      options: item.options,
    })),
    p_delivery_option: order.delivery,
    p_payment_method: order.payment,
    p_recipient_name: order.address.fullName,
    p_phone: order.address.phone,
    p_town: order.address.town,
    p_address_details: order.address.details,
  });
  if (error) return { error: errorMessage(error) };
  const saved = data as { order_number: string; status: string };
  return { orderId: saved.order_number, awaitingPayment: saved.status === 'pending_payment' };
}

// The signed-in shopper's orders, newest first
export async function getMyOrders(): Promise<Order[]> {
  const rows: OrderRow[] = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await supabase.from('orders').select(ORDER_COLUMNS)
      .order('created_at', { ascending: false }).order('order_number')
      .range(offset, offset + 99);
    if (error) throw new Error(errorMessage(error));
    const page = data as unknown as OrderRow[];
    rows.push(...page);
    if (page.length < 100) break;
  }
  return rows.map(toOrder);
}

// One order by its number, e.g. "SK-10001" (null if it isn't theirs or doesn't exist)
export async function getOrder(orderNumber: string): Promise<Order | null> {
  const { data, error } = await supabase
    .from('orders')
    .select(ORDER_COLUMNS)
    .eq('order_number', orderNumber)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return data ? toOrder(data as unknown as OrderRow) : null;
}

// ---------------------------------------------------------------------------
// Cancelling an unpaid order
// ---------------------------------------------------------------------------

// How long an order waits for payment before the shop cancels it
// (unpaid_order_hours() in supabase/22_unpaid_orders.sql)
export const UNPAID_ORDER_HOURS = 24;

// Cancels one of your orders that's awaiting payment; its items go back on
// sale. Paid and processing orders can't be cancelled here.
export async function cancelUnpaidOrder(orderNumber: string): Promise<void> {
  const { error } = await supabase.rpc('cancel_my_unpaid_order', { p_order_number: orderNumber });
  if (!error) return;
  // 22_unpaid_orders.sql hasn't been run yet
  if (error.code === 'PGRST202') throw new Error("This order can't be cancelled from the app yet. Please contact us to cancel it.");
  throw new Error(errorMessage(error));
}

// ---------------------------------------------------------------------------
// When each step happened
// ---------------------------------------------------------------------------

export type OrderEvent = { status: OrderStatus; at: Date };

// The dates an order changed status (shipped, delivered, …), oldest first,
// from get_my_order_timeline (supabase/20_reviews_and_tracking.sql). The dates
// are extra detail: if they can't be loaded (no connection, or the database
// update hasn't been run) the order page simply shows the steps without them.
export async function getOrderTimeline(orderNumber: string): Promise<OrderEvent[]> {
  const { data, error } = await supabase.rpc('get_my_order_timeline', { p_order_number: orderNumber });
  if (error || !Array.isArray(data)) return [];
  return (data as { status: string; changed_at: string }[])
    .filter((row) => row.status in STATUS_LABELS)
    .map((row) => ({ status: STATUS_LABELS[row.status], at: new Date(row.changed_at) }));
}
