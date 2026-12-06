// Everything on one order's page. The screen (src/app/admin/order/[id].tsx)
// loads the order and shows this.
//
// Phones: header, what to do next, items, customer, history; the main action
// sits in a bar pinned to the bottom of the screen.
// Wide screens: items and history on the left; status, actions, customer
// and totals in a narrower column on the right.
//
// Cancelling stays a quiet red link, never the big button, and always asks
// "Are you sure?" first.
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { AdminScreen } from '@/components/admin/admin-screen';
import { ConfirmDialog, type ConfirmRequest } from '@/components/admin/confirm-dialog';
import {
  ActionBar, Callout, DetailColumns, DetailHeader, Timeline, useDetailColumns, type TimelineEntry,
} from '@/components/admin/detail';
import { WaitingAge } from '@/components/admin/lists';
import { space, useAdminStyles, type AdminPalette } from '@/components/admin/theme';
import {
  ActionButton, createAdminStyles, Detail, Divider, Message, OrderStatusPill, Panel, PressRow, Section, Tag, TextButton, type Tone,
} from '@/components/admin/ui';
import type { IconName } from '@/components/icon';
import { ProductImage } from '@/components/shop/product-image';
import { ORDER_NEXT_STEPS, orderStatusLabel, setOrderStatus, type AdminOrder, type DbOrderStatus } from '@/data/admin-api';
import { deliveryOptions, paymentMethods } from '@/data/checkout';
import { formatMpesaPhone, mpesaOutcome } from '@/data/payments-api';
import { formatDateTime, formatPrice } from '@/utils/format';

type Step = {
  to: DbOrderStatus;
  label: string;
  done: string; // for "SK-10231 marked as shipped."
  danger?: boolean;
  confirm?: { title: string; message: string };
};

function units(count: number) {
  return `${count} ${count === 1 ? 'unit' : 'units'}`;
}

// The button for each next step, and whether it needs an "Are you sure?"
function stepFor(order: AdminOrder, to: DbOrderStatus): Step {
  const count = order.lines.reduce((sum, line) => sum + line.quantity, 0);
  const goBack = `Its ${units(count)} ${count === 1 ? 'goes' : 'go'} back into stock.`;
  switch (to) {
    case 'shipped':
      return { to, label: 'Mark as shipped', done: 'marked as shipped' };
    case 'delivered':
      return { to, label: 'Mark as delivered', done: 'marked as delivered' };
    case 'processing':
      return order.status === 'pending_payment'
        ? {
            to, label: 'Mark as paid', done: 'marked as paid',
            confirm: { title: `Mark ${order.orderNumber} as paid?`, message: `Only do this once ${formatPrice(order.total)} has reached you.` },
          }
        : {
            to, label: 'Restore order', done: 'restored',
            confirm: { title: `Restore ${order.orderNumber}?`, message: `It goes back to Processing and its ${units(count)} ${count === 1 ? 'is' : 'are'} taken from stock again.` },
          };
    case 'cancelled':
      return order.status === 'shipped'
        ? {
            to, label: 'Cancel: parcel came back', done: 'cancelled', danger: true,
            confirm: { title: `Cancel ${order.orderNumber}?`, message: `Use this only when the parcel is back in the shop. ${goBack}` },
          }
        : {
            to, label: 'Cancel order', done: 'cancelled', danger: true,
            confirm: { title: `Cancel ${order.orderNumber}?`, message: `${goBack} The customer isn’t told automatically, so let them know.` },
          };
    default:
      return { to, label: orderStatusLabel(to), done: 'updated' };
  }
}

// Where the order stands and what to do next, in one sentence
function situation(order: AdminOrder): { tone: Tone; icon: IconName; title: string; body: string } {
  switch (order.status) {
    case 'pending_payment':
      return order.payment === 'mpesa'
        ? {
            tone: 'neutral', icon: 'wallet', title: 'Awaiting payment',
            body: `The customer pays ${formatPrice(order.total)} by M-Pesa on their phone. The order moves to Processing by itself once M-Pesa confirms. Mark it as paid only if the money reached you another way.`,
          }
        : { tone: 'neutral', icon: 'wallet', title: 'Awaiting payment', body: `Mark it as paid once ${formatPrice(order.total)} has reached you.` };
    case 'processing': {
      const short = order.lines.filter((line) => line.short > 0);
      if (short.length > 0) {
        return {
          tone: 'warning', icon: 'warning', title: 'Can’t ship yet',
          body: `Waiting for ${short.map((line) => `${line.short} × ${line.title}`).join(', ')}. Restock to send it.`,
        };
      }
      return { tone: 'success', icon: 'package', title: 'Ready to ship', body: 'Everything is in stock. Pack it, send it, then mark it as shipped.' };
    }
    case 'shipped':
      return { tone: 'info', icon: 'truck', title: 'On its way', body: 'Mark it as delivered once the customer has it.' };
    case 'delivered':
      return { tone: 'success', icon: 'check', title: 'Delivered', body: 'Problems are handled as return requests.' };
    default: {
      // Paid by M-Pesa, then cancelled (or paid after cancelling): the money must go back
      const paid = order.mpesa.filter((request) => request.status === 'paid');
      if (paid.length > 0) {
        return {
          tone: 'warning', icon: 'warning', title: 'Cancelled, but paid',
          body: `The customer paid ${formatPrice(paid.reduce((sum, request) => sum + request.amount, 0))} by M-Pesa (receipt ${paid.map((request) => request.receipt ?? 'not given').join(', ')}). Refund them, or restore the order.`,
        };
      }
      return { tone: 'neutral', icon: 'close', title: 'Cancelled', body: 'Its units went back into stock. Restore it if it was cancelled by mistake.' };
    }
  }
}

// What each status change is called in the history
function eventTitle(from: DbOrderStatus, to: DbOrderStatus) {
  if (to === 'processing') return from === 'pending_payment' ? 'Marked as paid' : 'Restored';
  if (to === 'shipped') return 'Marked as shipped';
  if (to === 'delivered') return 'Marked as delivered';
  if (to === 'cancelled') return 'Cancelled';
  return orderStatusLabel(to);
}

const EVENT_TONES: Partial<Record<DbOrderStatus, Tone>> = { shipped: 'info', delivered: 'success', cancelled: 'danger', processing: 'success' };

// staleError: the last refresh failed, so this is the order as last loaded
export function OrderDetail({ order, staleError = '', onChanged }: { order: AdminOrder; staleError?: string; onChanged: () => void }) {
  const styles = useAdminStyles(createStyles);
  const twoColumns = useDetailColumns();
  const [busyStep, setBusyStep] = useState<DbOrderStatus | null>(null);
  const [result, setResult] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);

  const unshipped = order.status === 'pending_payment' || order.status === 'processing';
  const steps = ORDER_NEXT_STEPS[order.status].map((to) => stepFor(order, to));
  const mainSteps = steps.filter((step) => !step.danger);
  const dangerSteps = steps.filter((step) => step.danger);
  const shipBlocked = order.status === 'processing' && order.readiness !== 'ready';

  async function apply(step: Step, note: string) {
    await setOrderStatus(order.id, step.to, note);
    setResult({ tone: 'success', text: `${order.orderNumber} ${step.done}.` });
    onChanged();
  }

  function act(step: Step) {
    setResult(null);
    if (step.confirm) {
      setConfirm({
        ...step.confirm,
        confirmLabel: step.label,
        danger: step.danger,
        noteLabel: 'Note for the order history',
        run: (note) => apply(step, note),
      });
      return;
    }
    setBusyStep(step.to);
    apply(step, '')
      .catch((e: unknown) => setResult({ tone: 'error', text: e instanceof Error ? e.message : 'Something went wrong.' }))
      .finally(() => setBusyStep(null));
  }

  // The main buttons: filled green for moving the order forward
  const buttons = mainSteps.map((step) => {
    const blocked = step.to === 'shipped' && shipBlocked;
    return (
      <ActionButton key={step.to} label={step.label} grow
        variant={order.status === 'cancelled' ? 'secondary' : 'primary'} // restoring isn't the usual next step
        onPress={() => act(step)} busy={busyStep === step.to}
        disabled={blocked || (busyStep !== null && busyStep !== step.to)}
        accessibilityHint={blocked ? 'Restock the missing items first' : undefined} />
    );
  });
  const hasActions = buttons.length > 0 || !!result;
  const actionBar = hasActions && (
    <ActionBar message={result} hint={shipBlocked ? 'It can be shipped once the missing items are restocked.' : undefined}>
      {buttons.length > 0 ? buttons : undefined}
    </ActionBar>
  );

  // Cancelling: a quiet red link
  const dangerLinks = dangerSteps.length > 0 && (
    <View style={styles.dangerRow}>
      {dangerSteps.map((step) => (
        <TextButton key={step.to} label={step.label} icon="close" tone="danger"
          onPress={() => act(step)} disabled={busyStep !== null} />
      ))}
    </View>
  );

  const now = situation(order);
  const header = (
    <DetailHeader
      eyebrow="Order"
      title={order.orderNumber}
      meta={
        <>
          <Text style={styles.muted}>Placed {formatDateTime(order.createdAt)}</Text>
          {unshipped && <WaitingAge date={order.createdAt} prefix="Waiting " />}
        </>
      }
      badges={<OrderStatusPill status={order.status} />}
    />
  );
  const stale = !!staleError && <Message tone="error" text={`Showing the order as last loaded. ${staleError}`} />;
  const callout = <Callout tone={now.tone} icon={now.icon} title={now.title} body={now.body} />;

  const items = <Items order={order} unshipped={unshipped} withTotals={!twoColumns} />;
  const customer = <Customer order={order} />;
  const history = <History order={order} />;

  return (
    <AdminScreen title="Order details" footer={!twoColumns && actionBar ? actionBar : undefined}>
      {header}
      {stale}
      {twoColumns ? (
        <DetailColumns
          main={<>{items}{history}</>}
          side={
            <>
              <View style={styles.statusGroup}>
                {callout}
                {(hasActions || dangerLinks) && (
                  <Panel padded>
                    <View style={styles.sideActions}>
                      {actionBar}
                      {hasActions && dangerLinks && <Divider />}
                      {dangerLinks}
                    </View>
                  </Panel>
                )}
              </View>
              {customer}
              <Section title="Totals">
                <Panel padded><Totals order={order} /></Panel>
              </Section>
            </>
          }
        />
      ) : (
        <>
          <View style={styles.statusGroup}>
            {callout}
            {dangerLinks}
          </View>
          {items}
          {customer}
          {history}
        </>
      )}
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </AdminScreen>
  );
}

function Items({ order, unshipped, withTotals }: { order: AdminOrder; unshipped: boolean; withTotals: boolean }) {
  const styles = useAdminStyles(createStyles);
  const pieces = order.lines.reduce((sum, line) => sum + line.quantity, 0);
  return (
    <Section title="Items" subtitle={`${pieces} ${pieces === 1 ? 'item' : 'items'}. Tap one to restock it or see its stock.`}>
      <Panel>
        {order.lines.map((line, index) => {
          const options = Object.entries(line.options).map(([key, value]) => `${key}: ${value}`).join(' · ');
          const availability = !unshipped ? '' : line.short > 0 ? `${line.short} of ${line.quantity} short` : 'Available';
          return (
            <View key={line.id}>
              {index > 0 && <Divider />}
              <PressRow onPress={() => router.push({ pathname: '/admin/product/[id]', params: { id: line.productId } })}
                accessibilityLabel={[line.title, options, `${line.quantity} × ${formatPrice(line.price)}`, availability].filter(Boolean).join(', ')}>
                <View style={styles.line}>
                  <ProductImage source={line.image} style={styles.thumb} />
                  <View style={styles.lineText}>
                    <Text style={styles.body}>{line.title}</Text>
                    {!!options && <Text style={styles.muted}>{options}</Text>}
                    <Text style={[styles.muted, styles.number]}>{line.quantity} × {formatPrice(line.price)}</Text>
                    {!!availability && <Tag tone={line.short > 0 ? 'warning' : 'success'} label={availability} />}
                  </View>
                  <Text style={[styles.lineTotal, styles.number]}>{formatPrice(line.price * line.quantity)}</Text>
                </View>
              </PressRow>
            </View>
          );
        })}
        {withTotals && (
          <>
            <Divider />
            <View style={styles.totalsInside}><Totals order={order} /></View>
          </>
        )}
      </Panel>
    </Section>
  );
}

function Totals({ order }: { order: AdminOrder }) {
  const styles = useAdminStyles(createStyles);
  return (
    <View style={styles.totals}>
      <Detail label="Items" value={formatPrice(order.subtotal)} />
      <Detail label="Delivery" value={order.deliveryFee === 0 ? 'Free' : formatPrice(order.deliveryFee)} />
      <Detail label="Total" value={formatPrice(order.total)} strong />
    </View>
  );
}

function Customer({ order }: { order: AdminOrder }) {
  const styles = useAdminStyles(createStyles);
  const delivery = deliveryOptions.find((option) => option.id === order.delivery);
  const payment = paymentMethods.find((method) => method.id === order.payment);
  return (
    <Section title="Customer and delivery">
      <Panel padded>
        <View style={styles.customer}>
          <Text style={styles.strong}>{order.customer}</Text>
          <Pressable onPress={() => Linking.openURL(`tel:${order.phone.replace(/[^\d+]/g, '')}`)}
            accessibilityRole="link" accessibilityLabel={`Call ${order.customer} on ${order.phone}`}
            style={({ pressed }) => [styles.callLink, pressed && styles.pressed]}>
            <Text style={[styles.link, styles.number]}>{order.phone}</Text>
          </Pressable>
          <Text style={styles.body}>{order.address}, {order.town}</Text>
        </View>
        <Divider />
        <View style={[styles.totals, styles.afterDivider]}>
          <Detail label="Delivery" value={delivery ? `${delivery.name} (${delivery.days})` : order.delivery} />
          <Detail label="Payment" value={payment?.name ?? order.payment} />
        </View>
      </Panel>
    </Section>
  );
}

function History({ order }: { order: AdminOrder }) {
  const entries: TimelineEntry[] = [
    { key: 'placed', title: 'Order placed', time: order.createdAt, detail: `By ${order.customer}` },
    ...order.events.map((event) => event.byStaff ? {
      key: event.id,
      title: eventTitle(event.from, event.to),
      time: event.createdAt,
      tone: EVENT_TONES[event.to],
      note: event.note ? { label: 'Staff note', text: event.note } : undefined,
    } : {
      // Done by the shop itself, e.g. "Paid by M-Pesa · receipt QKL4ABC123"
      key: event.id,
      title: event.note ?? eventTitle(event.from, event.to),
      time: event.createdAt,
      tone: EVENT_TONES[event.to],
    }),
    ...order.mpesa.map((request): TimelineEntry => ({
      key: `mpesa-${request.id}`,
      title: `M-Pesa request for ${formatPrice(request.amount)} sent to ${formatMpesaPhone(request.phone)}`,
      time: request.createdAt,
      detail: mpesaOutcome(request),
      tone: request.status === 'paid' ? 'success' : request.status === 'failed' ? 'danger' : 'neutral',
    })),
  ].sort((a, b) => a.time.getTime() - b.time.getTime());
  return (
    <Section title="History">
      <Timeline entries={entries} />
    </Section>
  );
}

const createStyles = (colors: AdminPalette) => StyleSheet.create({
  ...createAdminStyles(colors),
  pressed: { opacity: 0.7 },
  statusGroup: { gap: space.sm },
  sideActions: { gap: space.md },
  dangerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginLeft: -10 },

  line: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  thumb: { width: 56, height: 56, borderRadius: 10 },
  lineText: { flex: 1, minWidth: 0, gap: 3 },
  lineTotal: { fontSize: 15, lineHeight: 22, fontWeight: '600', color: colors.text },
  totalsInside: { padding: space.lg },
  totals: { gap: space.sm },
  afterDivider: { marginTop: space.md },

  customer: { gap: 2, marginBottom: space.md },
  callLink: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
});
