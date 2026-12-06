// Everything the admin screens read and change, in one place.
//
// Reading: admins may read all orders, products and returns (the database's
// security rules allow it only for accounts in the admins table).
// Changing: only through the admin_* database functions, which check again
// that you're an admin and enforce the shop's rules (e.g. an order can only
// ship when all its items are in stock). Their error messages are written
// for you, so screens show them as they are.

import { supabase } from '@/lib/supabase';

import { STATUS_LABELS, type OrderStatus } from './orders-api';
import { photoFromPath, type Photo, type ProductOption } from './shop-api';

// ---------------------------------------------------------------------------
// Shared
// ---------------------------------------------------------------------------

export type DbOrderStatus = 'pending_payment' | 'processing' | 'shipped' | 'delivered' | 'cancelled';
export type ReturnStatus = 'requested' | 'approved' | 'declined' | 'received' | 'refunded';

// Where an unshipped order stands
export type Readiness = 'ready' | 'waiting_for_stock' | 'awaiting_payment';

export const READINESS_LABELS: Record<Readiness, string> = {
  ready: 'Ready to ship',
  waiting_for_stock: 'Waiting for stock',
  awaiting_payment: 'Awaiting payment',
};

export const RETURN_STATUS_LABELS: Record<ReturnStatus, string> = {
  requested: 'Requested',
  approved: 'Approved',
  declined: 'Declined',
  received: 'Received',
  refunded: 'Refunded',
};

export const RETURN_REASON_LABELS: Record<string, string> = {
  damaged: 'Damaged',
  wrong_item: 'Wrong item',
  missing_items: 'Missing items',
  not_as_described: 'Not as described',
  other: 'Other',
};

// What an admin may do next with an order (the database enforces the same)
export const ORDER_NEXT_STEPS: Record<DbOrderStatus, DbOrderStatus[]> = {
  pending_payment: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['delivered', 'cancelled'],
  cancelled: ['processing'],
  delivered: [],
};

export const RETURN_NEXT_STEPS: Record<ReturnStatus, ReturnStatus[]> = {
  requested: ['approved', 'declined'],
  approved: ['received'],
  received: ['refunded'],
  declined: [],
  refunded: [],
};

export const LOW_STOCK_LIMIT = 5;

export function orderStatusLabel(status: string): OrderStatus {
  return STATUS_LABELS[status] ?? 'Processing';
}

// Supabase reports problems as { error }. Turn them into thrown errors with
// a message worth showing.
function fail(error: { message: string }): never {
  const message = error.message ?? '';
  if (/fetch|network/i.test(message)) {
    throw new Error("Couldn't connect. Check your internet connection and try again.");
  }
  if (/permission denied|Not allowed/i.test(message)) {
    throw new Error('This needs an admin account.');
  }
  if (/function .* does not exist|Could not find the function/i.test(message)) {
    throw new Error('The admin database update isn’t installed yet. Run migrations 12 to 19 in Supabase.');
  }
  if (/phone_key/.test(message)) {
    throw new Error('Searching by phone needs the latest database update. Run supabase/18_search_and_sales.sql in Supabase.');
  }
  throw new Error(message || 'Something went wrong. Please try again.');
}

function check<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) fail(result.error);
  return result.data as T;
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

export type Dashboard = {
  readyToShip: number;
  waitingForStock: number;
  awaitingPayment: number;
  restockNeededCount: number;
  restockNeeded: { productId: string; title: string; owed: number; ordersWaiting: number }[];
  returnRequests: number;
  lowStockCount: number;
  lowStock: { productId: string; title: string; stock: number }[];
  today: { orders: number; orderedValue: number };
  oldest: { id: string; orderNumber: string; customer: string; total: number; createdAt: Date; state: Readiness }[];
};

type DashboardJson = {
  ready_to_ship: number;
  waiting_for_stock: number;
  awaiting_payment: number;
  restock_needed_count: number;
  restock_needed: { product_id: string; title: string; owed: number; orders_waiting: number }[];
  return_requests: number;
  low_stock_count: number;
  low_stock: { product_id: string; title: string; stock: number }[];
  today: { orders: number; ordered_value: number };
  oldest: { id: string; order_number: string; customer: string; total: number; created_at: string; state: Readiness }[];
};

export async function getDashboard(): Promise<Dashboard> {
  const d = check(await supabase.rpc('admin_dashboard', { p_low_stock: LOW_STOCK_LIMIT })) as DashboardJson;
  return {
    readyToShip: d.ready_to_ship,
    waitingForStock: d.waiting_for_stock,
    awaitingPayment: d.awaiting_payment,
    restockNeededCount: d.restock_needed_count,
    restockNeeded: d.restock_needed.map((r) => ({ productId: r.product_id, title: r.title, owed: r.owed, ordersWaiting: r.orders_waiting })),
    returnRequests: d.return_requests,
    lowStockCount: d.low_stock_count,
    lowStock: d.low_stock.map((p) => ({ productId: p.product_id, title: p.title, stock: p.stock })),
    today: { orders: d.today.orders, orderedValue: d.today.ordered_value },
    oldest: d.oldest.map((o) => ({
      id: o.id, orderNumber: o.order_number, customer: o.customer, total: o.total,
      createdAt: new Date(o.created_at), state: o.state,
    })),
  };
}

// ---------------------------------------------------------------------------
// Days in Nairobi
// ---------------------------------------------------------------------------
// The reports and the Orders date filter talk about whole days in Nairobi,
// written "2026-12-05" (a "day key"). Kenya keeps UTC+3 all year (no summer
// time), so a Nairobi day always starts at 00:00 +03:00.

export type DayRange = { from: string; to: string }; // day keys, both days included

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

// "2026-12-05" -> that day at midnight on this device, for showing it. The
// date is already the Nairobi one, so the device's time zone mustn't move it.
export function dateFromDayKey(text: string) {
  const [year, month, day] = text.split('-').map(Number);
  return new Date(year, month - 1, day);
}

// The other way round: a date shown on this device -> "2026-12-05"
export function dayKeyOf(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// The moment a Nairobi day begins, for database filters: "2026-12-05T00:00:00+03:00"
function nairobiStart(dayKey: string) {
  return `${dayKey}T00:00:00+03:00`;
}

// "2026-12-05" -> "2026-12-06"
function nextDayKey(dayKey: string) {
  const date = dateFromDayKey(dayKey);
  return dayKeyOf(new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1));
}

// A date range from the address (?from=2026-11-29&to=2026-12-05), or null when
// it's missing or doesn't make sense (so a broken link shows every order)
export function parseDayRange(from?: string, to?: string): DayRange | null {
  if (!from || !to || !DAY_KEY.test(from) || !DAY_KEY.test(to) || from > to) return null;
  if (Number.isNaN(dateFromDayKey(from).getTime()) || Number.isNaN(dateFromDayKey(to).getTime())) return null;
  return { from, to };
}

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------
// Worked out by admin_sales_report (supabase/18_search_and_sales.sql, with
// more added by 19_reports.sql and 23_ratings_refunds_cards.sql): every order
// that isn't cancelled or refunded, at its total (delivery included), on the
// day it was placed in Nairobi. Ordered value, not money received.

export type SalesPeriod = '7d' | '30d' | '12w';

export const SALES_PERIODS: { id: SalesPeriod; label: string; before: string }[] = [
  { id: '7d', label: 'Last 7 days', before: 'the 7 days before' },
  { id: '30d', label: 'Last 30 days', before: 'the 30 days before' },
  { id: '12w', label: 'Last 12 weeks', before: 'the 12 weeks before' },
];

// One bar of the chart: a day, or a week (Monday to Sunday; this week so far)
export type SalesBucket = { start: Date; finish: Date; orders: number; value: number };

// owed: units of it customers are waiting for right now (null before 19_reports.sql)
export type BestSeller = { productId: string; title: string; units: number; value: number; orders: number; owed: number | null };

// Orders placed in the period, by where they stand now (cancelled included)
export type StatusCount = { status: DbOrderStatus; orders: number; value: number };

export type SalesReport = {
  period: SalesPeriod;
  step: 'day' | 'week';
  from: Date;
  to: Date;
  range: DayRange; // the same days as day keys, for links to Orders
  buckets: SalesBucket[];
  totals: { orders: number; value: number; units: number };
  previous: { orders: number; value: number };
  cancelled: { orders: number; value: number };
  // Refunded orders placed in the period (null until 23_ratings_refunds_cards.sql
  // has been run: until then refunds are still counted as sales)
  refunded: { orders: number; value: number } | null;
  bestSellers: BestSeller[]; // most pieces first
  // The parts below come from 19_reports.sql; null until it has been run
  bestByValue: BestSeller[] | null; // most value first: a list of its own, not bestSellers re-sorted
  statuses: StatusCount[] | null;
};

type BestSellerJson = { product_id: string; title: string; units: number; value: number; orders: number; owed?: number };

type SalesReportJson = {
  period: SalesPeriod;
  step: 'day' | 'week';
  from: string;
  to: string;
  buckets: { start: string; finish: string; orders: number; value: number }[];
  totals: { orders: number; value: number; units: number };
  previous: { orders: number; value: number };
  cancelled: { orders: number; value: number };
  refunded?: { orders: number; value: number };
  best_sellers: BestSellerJson[];
  best_by_value?: BestSellerJson[];
  statuses?: { status: DbOrderStatus; orders: number; value: number }[];
};

function toBestSeller(b: BestSellerJson): BestSeller {
  return {
    productId: b.product_id, title: b.title, units: b.units, value: Number(b.value), orders: b.orders,
    owed: typeof b.owed === 'number' ? b.owed : null,
  };
}

export async function getSalesReport(period: SalesPeriod): Promise<SalesReport> {
  const r = check(await supabase.rpc('admin_sales_report', { p_period: period })) as SalesReportJson;
  return {
    period: r.period,
    step: r.step,
    from: dateFromDayKey(r.from),
    to: dateFromDayKey(r.to),
    range: { from: r.from, to: r.to },
    buckets: r.buckets.map((b) => ({ start: dateFromDayKey(b.start), finish: dateFromDayKey(b.finish), orders: b.orders, value: Number(b.value) })),
    totals: { orders: r.totals.orders, value: Number(r.totals.value), units: r.totals.units },
    previous: { orders: r.previous.orders, value: Number(r.previous.value) },
    cancelled: { orders: r.cancelled.orders, value: Number(r.cancelled.value) },
    refunded: r.refunded ? { orders: r.refunded.orders, value: Number(r.refunded.value) } : null,
    bestSellers: r.best_sellers.map(toBestSeller),
    bestByValue: r.best_by_value ? r.best_by_value.map(toBestSeller) : null,
    statuses: r.statuses ? r.statuses.map((s) => ({ status: s.status, orders: s.orders, value: Number(s.value) })) : null,
  };
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

export type OrderFilter = 'ready' | 'waiting' | DbOrderStatus | 'all';

export const ORDER_FILTERS: { id: OrderFilter; label: string }[] = [
  { id: 'ready', label: 'Ready to ship' },
  { id: 'waiting', label: 'Waiting for stock' },
  { id: 'pending_payment', label: 'Awaiting payment' },
  { id: 'processing', label: 'Processing' },
  { id: 'shipped', label: 'Shipped' },
  { id: 'delivered', label: 'Delivered' },
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'all', label: 'All' },
];

export type AdminOrderSummary = {
  id: string;
  orderNumber: string;
  status: DbOrderStatus;
  customer: string;
  phone: string;
  total: number;
  pieces: number;
  createdAt: Date;
  readiness?: Readiness; // only for orders that haven't shipped
  unitsShort: number;
};

type ReadinessRow = { order_id: string; status: DbOrderStatus; ready: boolean; units_short: number };

function readinessOf(row: ReadinessRow | undefined): Readiness | undefined {
  if (!row) return undefined;
  if (row.status === 'pending_payment') return 'awaiting_payment';
  return row.ready ? 'ready' : 'waiting_for_stock';
}

// Characters that mean something in database filters are removed from searches
function cleanSearch(text: string) {
  return text.trim().replace(/[^\p{L}\p{N}+\- ]/gu, '').slice(0, 40);
}

// The digits of a phone search, the way the database keeps them in phone_key
// (the last 9 digits of the number): "0712 345 678" and "+254712345678" both
// become 712345678. Null when it isn't a phone search: it has letters (a name,
// or an order number like SK-1042) or fewer than 4 digits.
function phoneSearchKey(text: string) {
  if (/\p{L}/u.test(text)) return null;
  let digits = text.replace(/\D/g, '');
  if (digits.startsWith('254')) digits = digits.slice(3);
  else if (digits.startsWith('0')) digits = digits.slice(1);
  return digits.length >= 4 ? digits.slice(-9) : null;
}

export const ORDER_PAGE_SIZE = 50;

type OrderRow = {
  id: string; order_number: string; status: DbOrderStatus; recipient_name: string; phone: string;
  total: number; created_at: string; order_items: { quantity: number }[];
};

// How many orders to read at a time while looking for Ready or Waiting ones
const READINESS_BATCH = 500;

// Unshipped orders (to fulfil) come oldest first; finished ones newest first.
// "Ready" and "Waiting" aren't stored in the database: they're worked out from
// stock. For those two, we read paid orders a batch at a time and keep the
// matching ones, until we have enough to fill the page or run out of orders.
// range: only orders placed on those days (Nairobi time), as the Reports
// screen counts them.
export async function getAdminOrders(
  filter: OrderFilter, search: string, limit = ORDER_PAGE_SIZE, range: DayRange | null = null,
): Promise<AdminOrderSummary[]> {
  const toFulfil = filter === 'ready' || filter === 'waiting' || filter === 'pending_payment' || filter === 'processing';
  const byReadiness = filter === 'ready' || filter === 'waiting';
  const words = cleanSearch(search);
  const phoneKey = phoneSearchKey(words);

  // A fresh request for one stretch of the list (from, to: row numbers)
  function page(from: number, to: number) {
    let request = supabase
      .from('orders')
      .select('id, order_number, status, recipient_name, phone, total, created_at, order_items (quantity)')
      .order('created_at', { ascending: toFulfil })
      .order('id');
    if (byReadiness) request = request.eq('status', 'processing');
    else if (filter !== 'all') request = request.eq('status', filter);
    if (range) {
      // From the start of the first day up to (not including) the day after the last
      request = request.gte('created_at', nairobiStart(range.from)).lt('created_at', nairobiStart(nextDayKey(range.to)));
    }
    if (words) {
      // Order number, name, the phone as typed, or the phone however it was typed
      const phone = phoneKey ? `,phone_key.like.*${phoneKey}*` : '';
      request = request.or(`order_number.ilike.*${words}*,phone.ilike.*${words}*,recipient_name.ilike.*${words}*${phone}`);
    }
    return request.range(from, to);
  }

  // Readiness and the first stretch of orders are read at the same time
  const firstSize = byReadiness ? READINESS_BATCH : limit;
  const [readinessResult, firstPage] = await Promise.all([supabase.rpc('admin_order_readiness'), page(0, firstSize - 1)]);
  const ready = new Map((check(readinessResult) as ReadinessRow[]).map((r) => [r.order_id, r]));

  const toSummary = (row: OrderRow): AdminOrderSummary => ({
    id: row.id,
    orderNumber: row.order_number,
    status: row.status,
    customer: row.recipient_name,
    phone: row.phone,
    total: row.total,
    pieces: row.order_items.reduce((sum, item) => sum + item.quantity, 0),
    createdAt: new Date(row.created_at),
    readiness: readinessOf(ready.get(row.id)),
    unitsShort: ready.get(row.id)?.units_short ?? 0,
  });

  let rows = check(firstPage) as OrderRow[];
  if (!byReadiness) return rows.map(toSummary);

  const wanted = filter === 'ready' ? 'ready' : 'waiting_for_stock';
  const found: AdminOrderSummary[] = [];
  for (let offset = 0; ; ) {
    found.push(...rows.map(toSummary).filter((o) => o.readiness === wanted));
    if (found.length >= limit || rows.length < READINESS_BATCH) break; // page full, or no more orders
    offset += READINESS_BATCH;
    rows = check(await page(offset, offset + READINESS_BATCH - 1)) as OrderRow[];
  }
  return found.slice(0, limit);
}

export type AdminOrderLine = {
  id: number;
  productId: string;
  title: string;
  price: number;
  quantity: number;
  short: number; // units still waiting for stock (0 once shipped)
  options: Record<string, string>;
  image?: Photo;
};

// byStaff: false when the shop did it by itself (e.g. M-Pesa confirmed a payment)
export type OrderEvent = { id: number; from: DbOrderStatus; to: DbOrderStatus; note: string | null; byStaff: boolean; createdAt: Date };

// One M-Pesa payment request sent to the customer's phone (see 21_mpesa_payments.sql)
export type AdminMpesaRequest = {
  id: string;
  status: 'sending' | 'pending' | 'paid' | 'failed';
  phone: string;
  amount: number;
  receipt: string | null;
  resultCode: string | null;
  resultDesc: string | null;
  createdAt: Date;
};

export type AdminOrder = {
  id: string;
  orderNumber: string;
  status: DbOrderStatus;
  readiness?: Readiness;
  createdAt: Date;
  updatedAt: Date;
  customer: string;
  phone: string;
  town: string;
  address: string;
  delivery: string;
  payment: string;
  subtotal: number;
  deliveryFee: number;
  total: number;
  lines: AdminOrderLine[];
  events: OrderEvent[];
  mpesa: AdminMpesaRequest[]; // oldest first
};

// An order's M-Pesa requests. Empty when there are none, or when
// 21_mpesa_payments.sql hasn't been run yet.
async function getOrderMpesaRequests(orderId: string): Promise<AdminMpesaRequest[]> {
  const { data, error } = await supabase.from('mpesa_payments').select('*')
    .eq('order_id', orderId).order('created_at');
  if (error || !data) return [];
  return (data as {
    id: string; status: AdminMpesaRequest['status']; phone: string; amount: number; receipt: string | null;
    result_code: string | null; result_desc: string | null; created_at: string;
  }[]).map((row) => ({
    id: row.id, status: row.status, phone: row.phone, amount: row.amount, receipt: row.receipt,
    resultCode: row.result_code, resultDesc: row.result_desc, createdAt: new Date(row.created_at),
  }));
}

export async function getAdminOrder(orderNumber: string): Promise<AdminOrder | null> {
  const row = check(await supabase
    .from('orders')
    .select('*, order_items (*), order_events (*)')
    .eq('order_number', orderNumber)
    .maybeSingle()) as null | {
      id: string; order_number: string; status: DbOrderStatus; created_at: string; updated_at?: string;
      recipient_name: string; phone: string; town: string; address_details: string;
      delivery_option: string; payment_method: string; subtotal: number; delivery_fee: number; total: number;
      order_items: { id: number; product_id: string; title: string; price: number; quantity: number; options: Record<string, string> | null; image_path: string | null }[];
      order_events: { id: number; from_status: DbOrderStatus; to_status: DbOrderStatus; note: string | null; actor: string | null; created_at: string }[];
    };
  if (!row) return null;

  const unshipped = row.status === 'pending_payment' || row.status === 'processing';
  const shortages = unshipped
    ? new Map((check(await supabase.rpc('admin_order_lines', { p_order_id: row.id })) as { order_item_id: number; short: number }[])
      .map((l) => [l.order_item_id, l.short]))
    : new Map<number, number>();
  const lines = row.order_items
    .sort((a, b) => a.id - b.id)
    .map((item) => ({
      id: item.id,
      productId: item.product_id,
      title: item.title,
      price: item.price,
      quantity: item.quantity,
      short: shortages.get(item.id) ?? 0,
      options: item.options ?? {},
      image: photoFromPath(item.image_path),
    }));
  const anyShort = lines.some((line) => line.short > 0);
  const mpesa = row.payment_method === 'mpesa' ? await getOrderMpesaRequests(row.id) : [];

  return {
    id: row.id,
    orderNumber: row.order_number,
    status: row.status,
    readiness: !unshipped ? undefined : row.status === 'pending_payment' ? 'awaiting_payment' : anyShort ? 'waiting_for_stock' : 'ready',
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at ?? row.created_at),
    customer: row.recipient_name,
    phone: row.phone,
    town: row.town,
    address: row.address_details,
    delivery: row.delivery_option,
    payment: row.payment_method,
    subtotal: row.subtotal,
    deliveryFee: row.delivery_fee,
    total: row.total,
    lines,
    events: row.order_events
      .sort((a, b) => a.id - b.id)
      .map((e) => ({ id: e.id, from: e.from_status, to: e.to_status, note: e.note, byStaff: e.actor !== null, createdAt: new Date(e.created_at) })),
    mpesa,
  };
}

export async function setOrderStatus(orderId: string, status: DbOrderStatus, note: string) {
  check(await supabase.rpc('admin_set_order_status', { p_order_id: orderId, p_status: status, p_note: note.trim() || null }));
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

export type ProductFilter = 'all' | 'owed' | 'low' | 'off_sale' | 'no_backorder';

export const PRODUCT_FILTERS: { id: ProductFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'owed', label: 'Owed' },
  { id: 'low', label: 'Low or sold out' },
  { id: 'off_sale', label: 'Off sale' },
  { id: 'no_backorder', label: 'Backorder off' },
];

export type AdminProduct = {
  id: string;
  title: string;
  categoryId: string;
  price: number;
  originalPrice: number | null;
  isActive: boolean;
  allowBackorder: boolean;
  stock: number;
  sold: number;
  image?: Photo;
  unshippedUnits: number; // in orders that haven't shipped
  onShelf: number; // physically in the shop: stock + unshipped units
  owed: number; // units customers are waiting for
  ordersWaiting: number;
};

type ProductRow = {
  id: string; title: string; category_id: string; price: number; original_price: number | null;
  is_active: boolean; allow_backorder?: boolean; stock: number; sold: number; image_path: string | null;
};
type StockRow = { product_id: string; unshipped_units: number; owed: number; orders_waiting: number };

function toAdminProduct(row: ProductRow, stock: StockRow | undefined): AdminProduct {
  const unshippedUnits = stock?.unshipped_units ?? 0;
  return {
    id: row.id,
    title: row.title,
    categoryId: row.category_id,
    price: row.price,
    originalPrice: row.original_price,
    isActive: row.is_active,
    allowBackorder: row.allow_backorder === true,
    stock: row.stock,
    sold: row.sold,
    image: photoFromPath(row.image_path),
    unshippedUnits,
    onShelf: Math.max(0, row.stock + unshippedUnits),
    owed: stock?.owed ?? 0,
    ordersWaiting: stock?.orders_waiting ?? 0,
  };
}

const PRODUCT_COLUMNS = 'id, title, category_id, price, original_price, is_active, allow_backorder, stock, sold, image_path';

export async function getAdminProducts(filter: ProductFilter, search: string): Promise<AdminProduct[]> {
  const rows: ProductRow[] = [];
  const words = cleanSearch(search);
  for (let offset = 0; ; offset += 500) {
    let request = supabase.from('products').select(PRODUCT_COLUMNS).order('title').order('id');
    if (words) request = request.or(`title.ilike.*${words}*,id.ilike.*${words}*`);
    if (filter === 'off_sale') request = request.eq('is_active', false);
    if (filter === 'no_backorder') request = request.eq('allow_backorder', false);
    // The same products as the Overview's watch list (admin_dashboard in
    // 14_order_admin.sql): a few left, or sold out with backorders off.
    // Sold-out ones count only if they have sold, like on the Overview.
    if (filter === 'low') {
      request = request.eq('is_active', true)
        .or(`and(stock.gte.1,stock.lte.${LOW_STOCK_LIMIT}),and(stock.lte.0,allow_backorder.is.false,sold.gt.0)`);
    }
    const page = check(await request.range(offset, offset + 499)) as ProductRow[];
    rows.push(...page);
    if (page.length < 500) break;
  }
  const stock = new Map((check(await supabase.rpc('admin_product_stock')) as StockRow[]).map((s) => [s.product_id, s]));
  const products = rows.map((row) => toAdminProduct(row, stock.get(row.id)));
  return filter === 'owed' ? products.filter((p) => p.owed > 0).sort((a, b) => b.owed - a.owed) : products;
}

export type StockReason = 'order' | 'cancel' | 'uncancel' | 'order_deleted' | 'restock' | 'adjustment' | 'return' | 'manual_edit';

export const STOCK_REASON_LABELS: Record<StockReason, string> = {
  order: 'Ordered',
  cancel: 'Order cancelled',
  uncancel: 'Order restored',
  order_deleted: 'Order deleted',
  restock: 'Restocked',
  adjustment: 'Stock count',
  return: 'Return received',
  manual_edit: 'Edited in Supabase',
};

export type StockMovement = {
  id: number;
  change: number;
  stockAfter: number;
  reason: StockReason;
  orderNumber?: string;
  note: string | null;
  actor: string | null; // who did it (a user id); empty for Table Editor edits
  createdAt: Date;
};

// The rest of a product's details, for the Details section of its admin page
export type ProductAbout = {
  categoryName: string;
  description: string;
  options: ProductOption[];
  freeShipping: boolean;
  isFlashDeal: boolean;
};

export async function getAdminProduct(id: string): Promise<{ product: AdminProduct; about: ProductAbout; history: StockMovement[] } | null> {
  const [productResult, stockResult, historyResult] = await Promise.all([
    supabase.from('products')
      .select(`${PRODUCT_COLUMNS}, description, options, free_shipping, is_flash_deal, categories (name)`)
      .eq('id', id).maybeSingle(),
    supabase.rpc('admin_product_stock'),
    supabase.from('stock_movements').select('*').eq('product_id', id).order('id', { ascending: false }).limit(50),
  ]);
  const row = check(productResult) as unknown as (ProductRow & {
    description: string; options: ProductOption[] | null; free_shipping: boolean; is_flash_deal: boolean;
    categories: { name: string } | null;
  }) | null;
  if (!row) return null;
  const stock = (check(stockResult) as StockRow[]).find((s) => s.product_id === id);
  const movements = check(historyResult) as {
    id: number; change: number; stock_after: number; reason: StockReason; order_id: string | null; note: string | null;
    actor: string | null; created_at: string;
  }[];

  // Show order numbers, not internal ids
  const orderIds = [...new Set(movements.map((m) => m.order_id).filter((v): v is string => !!v))];
  const numbers = new Map<string, string>();
  if (orderIds.length > 0) {
    const orders = check(await supabase.from('orders').select('id, order_number').in('id', orderIds)) as { id: string; order_number: string }[];
    orders.forEach((o) => numbers.set(o.id, o.order_number));
  }

  return {
    product: toAdminProduct(row, stock),
    about: {
      categoryName: row.categories?.name ?? row.category_id,
      description: row.description,
      options: row.options ?? [],
      freeShipping: row.free_shipping,
      isFlashDeal: row.is_flash_deal,
    },
    history: movements.map((m) => ({
      id: m.id,
      change: m.change,
      stockAfter: m.stock_after,
      reason: m.reason,
      orderNumber: m.order_id ? numbers.get(m.order_id) : undefined,
      note: m.note,
      actor: m.actor ?? null,
      createdAt: new Date(m.created_at),
    })),
  };
}

export async function restockProduct(id: string, units: number, note: string) {
  check(await supabase.rpc('admin_restock', { p_product_id: id, p_units: units, p_note: note.trim() || null }));
}

export async function countStock(id: string, countedOnShelf: number, note: string) {
  check(await supabase.rpc('admin_adjust_stock', { p_product_id: id, p_counted: countedOnShelf, p_note: note.trim() }));
}

export async function updateProduct(id: string, changes: { price: number; originalPrice: number | null; isActive: boolean; allowBackorder: boolean }) {
  check(await supabase.rpc('admin_update_product', {
    p_product_id: id,
    p_price: changes.price,
    p_original_price: changes.originalPrice,
    p_is_active: changes.isActive,
    p_allow_backorder: changes.allowBackorder,
  }));
}

// ---------------------------------------------------------------------------
// Adding products and editing their details (supabase/17_product_editor.sql)
// ---------------------------------------------------------------------------

// What the "Edit details" form changes. Price, stock, on sale and backorders
// have their own forms on the product's page.
export type ProductDetails = {
  categoryId: string;
  title: string;
  description: string;
  options: ProductOption[]; // e.g. Colour: Black, White
  imagePath: string | null; // the photo's file in the product-images bucket
  freeShipping: boolean;
  isFlashDeal: boolean;
};

// The same details exactly as the database has them. Sent back when saving,
// so the database can tell whether someone else changed them meanwhile.
type DetailsRow = {
  category_id: string; title: string; description: string; options: ProductOption[];
  image_path: string | null; free_shipping: boolean; is_flash_deal: boolean;
};

export type EditableProduct = {
  id: string;
  details: ProductDetails;
  loaded: DetailsRow; // as loaded, untouched
};

export async function getEditableProduct(id: string): Promise<EditableProduct | null> {
  const row = check(await supabase.from('products')
    .select('category_id, title, description, options, image_path, free_shipping, is_flash_deal')
    .eq('id', id).maybeSingle()) as DetailsRow | null;
  if (!row) return null;
  return {
    id,
    loaded: row,
    details: {
      categoryId: row.category_id,
      title: row.title,
      description: row.description,
      options: row.options ?? [],
      imagePath: row.image_path,
      freeShipping: row.free_shipping,
      isFlashDeal: row.is_flash_deal,
    },
  };
}

// Everything a new product needs on top of its details
export type NewProduct = ProductDetails & {
  price: number;
  originalPrice: number | null; // the "was" price
  openingStock: number; // units on the shelf right now
  isActive: boolean; // on sale straight away
  allowBackorder: boolean;
};

// Adds a product and returns its id
export async function createProduct(product: NewProduct): Promise<string> {
  const row = check(await supabase.rpc('admin_create_product', {
    p_category_id: product.categoryId,
    p_title: product.title,
    p_description: product.description,
    p_options: product.options,
    p_image_path: product.imagePath,
    p_price: product.price,
    p_original_price: product.originalPrice,
    p_opening_stock: product.openingStock,
    p_is_active: product.isActive,
    p_allow_backorder: product.allowBackorder,
    p_free_shipping: product.freeShipping,
    p_is_flash_deal: product.isFlashDeal,
  })) as { id: string };
  return row.id;
}

// Shown when someone else saved this product's details first
export const DETAILS_CONFLICT = /Someone else changed this product/;

export async function updateProductDetails(product: EditableProduct, details: ProductDetails) {
  check(await supabase.rpc('admin_update_product_details', {
    p_product_id: product.id,
    p_expected: product.loaded,
    p_category_id: details.categoryId,
    p_title: details.title,
    p_description: details.description,
    p_options: details.options,
    p_image_path: details.imagePath,
    p_free_shipping: details.freeShipping,
    p_is_flash_deal: details.isFlashDeal,
  }));
}

// ---------------------------------------------------------------------------
// Returns
// ---------------------------------------------------------------------------

export type ReturnFilter = 'open' | ReturnStatus | 'all';

export const RETURN_FILTERS: { id: ReturnFilter; label: string }[] = [
  { id: 'open', label: 'To handle' },
  { id: 'requested', label: 'Requested' },
  { id: 'approved', label: 'Approved' },
  { id: 'received', label: 'Received' },
  { id: 'refunded', label: 'Refunded' },
  { id: 'declined', label: 'Declined' },
  { id: 'all', label: 'All' },
];

export type AdminReturnSummary = {
  id: string;
  status: ReturnStatus;
  reason: string;
  orderNumber: string;
  customer: string;
  total: number;
  createdAt: Date;
};

type ReturnRow = {
  id: string; status: ReturnStatus; reason: string; notes: string; created_at: string; restocked?: boolean;
  orders: { id: string; order_number: string; recipient_name: string; phone: string; total: number } | null;
};

export const RETURN_PAGE_SIZE = 50;

export type AdminReturnPage = {
  returns: AdminReturnSummary[]; // the first `limit` returns for this filter
  total: number; // how many returns the filter has in all
  newCount: number; // how many of those are new requests
};

// Open returns come oldest first (they need handling); the rest newest first.
// The counts come from the database, so they're right even when only the
// first page is shown.
export async function getAdminReturns(filter: ReturnFilter, limit = RETURN_PAGE_SIZE): Promise<AdminReturnPage> {
  let request = supabase
    .from('return_requests')
    .select('id, status, reason, notes, created_at, orders (id, order_number, recipient_name, phone, total)', { count: 'exact' })
    .order('created_at', { ascending: filter === 'open' || filter === 'requested' })
    .order('id');
  if (filter === 'open') request = request.in('status', ['requested', 'approved', 'received']);
  else if (filter !== 'all') request = request.eq('status', filter);

  // New requests are part of "To handle" and "All" only
  const countsNew = filter === 'open' || filter === 'all';
  const [page, fresh] = await Promise.all([
    request.range(0, limit - 1),
    countsNew
      ? supabase.from('return_requests').select('id', { count: 'exact', head: true }).eq('status', 'requested')
      : Promise.resolve(null),
  ]);
  const rows = check(page) as unknown as ReturnRow[];
  if (fresh?.error) fail(fresh.error);

  return {
    returns: rows.map((row) => ({
      id: row.id,
      status: row.status,
      reason: RETURN_REASON_LABELS[row.reason] ?? row.reason,
      orderNumber: row.orders?.order_number ?? '',
      customer: row.orders?.recipient_name ?? '',
      total: row.orders?.total ?? 0,
      createdAt: new Date(row.created_at),
    })),
    total: page.count ?? rows.length,
    newCount: fresh?.count ?? (filter === 'requested' ? page.count ?? rows.length : 0),
  };
}

export type ReturnEvent = { id: number; from: ReturnStatus; to: ReturnStatus; note: string | null; restocked: boolean; createdAt: Date };

export type AdminReturn = AdminReturnSummary & {
  notes: string;
  restocked: boolean;
  phone: string;
  items: { title: string; quantity: number }[];
  events: ReturnEvent[];
};

export async function getAdminReturn(id: string): Promise<AdminReturn | null> {
  const row = check(await supabase
    .from('return_requests')
    .select('*, orders (id, order_number, recipient_name, phone, total, order_items (title, quantity)), return_events (*)')
    .eq('id', id)
    .maybeSingle()) as null | (ReturnRow & {
      orders: ReturnRow['orders'] & { order_items: { title: string; quantity: number }[] };
      return_events: { id: number; from_status: ReturnStatus; to_status: ReturnStatus; note: string | null; restocked: boolean; created_at: string }[];
    });
  if (!row) return null;
  return {
    id: row.id,
    status: row.status,
    reason: RETURN_REASON_LABELS[row.reason] ?? row.reason,
    notes: row.notes,
    restocked: row.restocked === true,
    orderNumber: row.orders?.order_number ?? '',
    customer: row.orders?.recipient_name ?? '',
    phone: row.orders?.phone ?? '',
    total: row.orders?.total ?? 0,
    createdAt: new Date(row.created_at),
    items: row.orders?.order_items ?? [],
    events: row.return_events
      .sort((a, b) => a.id - b.id)
      .map((e) => ({ id: e.id, from: e.from_status, to: e.to_status, note: e.note, restocked: e.restocked, createdAt: new Date(e.created_at) })),
  };
}

export async function setReturnStatus(id: string, status: ReturnStatus, note: string, restock: boolean) {
  check(await supabase.rpc('admin_set_return_status', { p_return_id: id, p_status: status, p_note: note.trim() || null, p_restock: restock }));
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------

// Whether M-Pesa payments are switched on (from 21_mpesa_payments.sql)
export async function getAdminPaymentSettings(): Promise<{ mpesa: boolean }> {
  const { data, error } = await supabase.rpc('get_payment_settings');
  if (error) {
    throw new Error(error.message.includes('get_payment_settings')
      ? 'Payments need a database update: run supabase/21_mpesa_payments.sql in the Supabase SQL Editor.'
      : 'Could not load this. Check your connection and try again.');
  }
  return { mpesa: (data as { mpesa?: boolean } | null)?.mpesa === true };
}

export async function setMpesaEnabled(enabled: boolean) {
  check(await supabase.rpc('admin_set_mpesa_enabled', { p_enabled: enabled }));
}

// Cancels every order still awaiting payment after 24 hours (their items go
// back on sale). Returns how many were cancelled. The same runs on a schedule
// if one is set up (README: "Unpaid orders").
export async function expireUnpaidOrders(): Promise<number> {
  const { data, error } = await supabase.rpc('expire_unpaid_orders');
  if (error?.code === 'PGRST202') {
    throw new Error('This needs a database update: run supabase/22_unpaid_orders.sql in the Supabase SQL Editor.');
  }
  return check({ data: data as number | null, error }) ?? 0;
}
