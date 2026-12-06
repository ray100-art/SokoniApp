// Payments: switch M-Pesa payments on or off, and cancel orders that were
// never paid.
//
// On: customers who choose M-Pesa get a payment request on their phone after
// placing the order, and the order waits as "Awaiting payment" until M-Pesa
// confirms. Off: M-Pesa orders are taken without payment, as in test mode.
// Switch it on only once the "payments" Edge Function is deployed with your
// M-Pesa keys (README: "M-Pesa payments").
import { useCallback, useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { AdminScreen } from '@/components/admin/admin-screen';
import { AdminError, AdminLoading } from '@/components/admin/states';
import { useAdminStyles, type AdminPalette } from '@/components/admin/theme';
import { ConfirmDialog, type ConfirmRequest } from '@/components/admin/confirm-dialog';
import { ActionButton, createAdminStyles, Message, Panel, Section, ToggleRow } from '@/components/admin/ui';
import { expireUnpaidOrders, getAdminPaymentSettings, setMpesaEnabled } from '@/data/admin-api';
import { UNPAID_ORDER_HOURS } from '@/data/orders-api';
import { useAdminQuery } from '@/hooks/use-admin-query';

export default function AdminPayments() {
  const styles = useAdminStyles(createStyles);
  const { data, error, isLoading, reload } = useAdminQuery(useCallback(() => getAdminPaymentSettings(), []));
  // The switch moves at once; it's put back if saving fails
  const [choice, setChoice] = useState<boolean>();
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ tone: 'success' | 'error'; text: string }>();
  const mpesa = choice ?? data?.mpesa ?? false;
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [expired, setExpired] = useState<string>();

  function askToExpire() {
    setExpired(undefined);
    setConfirm({
      title: 'Cancel unpaid orders?',
      message: `Every order still awaiting payment after ${UNPAID_ORDER_HOURS} hours is cancelled, and its items go back into stock. Orders with a payment request on the customer's phone right now are left alone.`,
      confirmLabel: 'Cancel unpaid orders',
      danger: true,
      run: async () => {
        const count = await expireUnpaidOrders();
        setExpired(count === 0
          ? `No orders have been awaiting payment for more than ${UNPAID_ORDER_HOURS} hours.`
          : `Cancelled ${count} unpaid ${count === 1 ? 'order' : 'orders'}.`);
      },
    });
  }

  async function change(enabled: boolean) {
    setChoice(enabled);
    setSaving(true);
    setResult(undefined);
    try {
      await setMpesaEnabled(enabled);
      setResult({
        tone: 'success',
        text: enabled ? 'M-Pesa payments are on. New M-Pesa orders wait for payment.' : 'M-Pesa payments are off. New M-Pesa orders are taken without payment.',
      });
      reload();
    } catch (problem) {
      setChoice(undefined);
      setResult({ tone: 'error', text: problem instanceof Error ? problem.message : 'Could not save. Try again.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminScreen title="Payments">
      {isLoading && !data && <AdminLoading label="Loading payment settings" />}
      {!isLoading && !data && <AdminError message={error} onRetry={reload} />}
      {data && (
        <>
          <Section title="M-Pesa">
            <Panel padded>
              <ToggleRow label="M-Pesa payments" value={mpesa} onChange={change} disabled={saving}
                detail={mpesa
                  ? 'On: customers get a payment request on their phone. Orders wait as Awaiting payment until M-Pesa confirms, then move to Processing by themselves.'
                  : 'Off: M-Pesa orders are taken without payment, as in test mode.'} />
            </Panel>
            {result && <Message tone={result.tone} text={result.text} />}
            <Text style={styles.muted}>
              Switch this on only after the payments Edge Function is deployed with your M-Pesa keys. The steps are under
              &quot;M-Pesa payments&quot; in the README. Each order page shows its payment requests in the history.
            </Text>
          </Section>
          <Section title="Unpaid orders">
            <Panel padded>
              <Text style={styles.body}>
                Orders awaiting payment hold their stock. Customers can cancel their own unpaid orders, and orders not
                paid within {UNPAID_ORDER_HOURS} hours are cancelled automatically if the schedule from the README
                (&quot;Unpaid orders&quot;) is set up. You can also do it now.
              </Text>
              <ActionButton label="Cancel unpaid orders" variant="secondary" onPress={askToExpire} />
            </Panel>
            {expired && <Message tone="success" text={expired} />}
          </Section>
          <Section title="Cards and cash">
            <Panel padded>
              <Text style={styles.body}>
                Card payments aren&apos;t connected to a card provider. While M-Pesa is on, customers aren&apos;t offered
                cards; while it&apos;s off, card orders are taken without payment, as in test mode. Cash on delivery
                orders are paid to the rider.
              </Text>
            </Panel>
          </Section>
        </>
      )}
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </AdminScreen>
  );
}

const createStyles = (colors: AdminPalette) => StyleSheet.create({
  ...createAdminStyles(colors),
});
