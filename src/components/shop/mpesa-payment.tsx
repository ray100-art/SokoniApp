// "Pay with M-Pesa" on the page of an order that's awaiting payment.
//
// What the shopper sees, in order:
//   1. Pay with M-Pesa  the phone number (theirs from checkout) and a button
//   2. Check your phone a request is on their phone: they enter their PIN there.
//                       We watch for Safaricom's answer every few seconds.
//   3. Paid             the order page reloads and shows the order as Processing.
// If the request is cancelled, times out or fails, they're back at 1 with the
// reason. If no answer comes for 90 seconds they can check again or send a new one.
//
// The money side happens on our server: see src/data/payments-api.ts.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { TextField } from '@/components/auth/text-field';
import type { Palette } from '@/constants/colors';
import { useAppearance, useThemedStyles } from '@/context/appearance';
import {
  checkMpesaPayment, failureMessage, formatMpesaPhone, getOrderPayment, MPESA_WAIT_MS,
  requestMpesaPayment, type MpesaRequest,
} from '@/data/payments-api';
import { UNPAID_ORDER_HOURS } from '@/data/orders-api';
import { formatPrice } from '@/utils/format';
import { isValidKenyanPhone } from '@/utils/validation';

const POLL_MS = 4000; // how often to look for the answer
const SAFARICOM_CHECKS_MS = [20_000, 45_000, 75_000]; // when to also ask Safaricom directly
const STOP_WATCHING_MS = 10 * 60_000; // give up watching after 10 minutes

// The latest request, and since when (on this phone's clock) we've been waiting for it.
// undefined while loading; null when there's no request yet.
type Tracked = { request: MpesaRequest | null | undefined; since: number };

export function MpesaPayment({ orderNumber, total, defaultPhone, autoSend, onAutoSendUsed, onPaid }: {
  orderNumber: string;
  total: number;
  defaultPhone: string;
  autoSend: boolean; // send the first request straight away (just after checkout)
  onAutoSendUsed: () => void;
  onPaid: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const { colors } = useAppearance();

  const [tracked, setTracked] = useState<Tracked>({ request: undefined, since: 0 });
  const [now, setNow] = useState(() => Date.now());
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [phone, setPhone] = useState(defaultPhone);
  const [phoneError, setPhoneError] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [checking, setChecking] = useState(false);
  const busy = useRef(false);

  // Keeps "since" for the same request; a new request starts a new wait. The
  // server's time is only trusted up to the full wait, in case the clocks differ.
  const adopt = useCallback((latest: MpesaRequest | null) => {
    setNow(Date.now());
    setTracked((previous) => {
      const same = latest && previous.request && previous.request.createdAt.getTime() === latest.createdAt.getTime();
      if (same) return { request: latest, since: previous.since };
      const age = latest ? Math.min(Math.max(Date.now() - latest.createdAt.getTime(), 0), MPESA_WAIT_MS) : 0;
      return { request: latest, since: Date.now() - age };
    });
  }, []);

  const send = useCallback(async (to: string) => {
    if (busy.current) return; // a second tap mustn't send a second request
    if (!isValidKenyanPhone(to)) {
      setPhoneError('Enter an M-Pesa phone number, like 0712 345 678');
      return;
    }
    busy.current = true;
    setSending(true);
    setSendError('');
    setPhoneError('');
    const error = await requestMpesaPayment(orderNumber, to.trim());
    const latest = await getOrderPayment(orderNumber).catch(() => undefined);
    busy.current = false;
    setSending(false);
    if (latest !== undefined) adopt(latest);
    setSendError(error);
  }, [orderNumber, adopt]);

  // The latest request when the card opens (and the first one after checkout)
  const first = useRef({ autoSend, phone: defaultPhone, onAutoSendUsed });
  useEffect(() => {
    let active = true;
    getOrderPayment(orderNumber).then((latest) => {
      if (!active) return;
      setLoadError('');
      adopt(latest);
      if (first.current.autoSend && !latest) {
        first.current.autoSend = false;
        first.current.onAutoSendUsed();
        void send(first.current.phone);
      }
    }).catch(() => {
      if (active) setLoadError('Could not load the payment. Check your connection and try again.');
    });
    return () => { active = false; };
  }, [orderNumber, adopt, send, loadAttempt]);

  // While a request is on the phone: look for the answer every few seconds,
  // and now and then ask Safaricom directly in case its answer is slow
  const request = tracked.request;
  const waitingSince = request && (request.status === 'pending' || request.status === 'sending') ? tracked.since : null;
  useEffect(() => {
    if (waitingSince === null) return;
    let active = true;
    let ticking = false;
    const asked = new Set<number>();
    const timer = setInterval(async () => {
      if (ticking) return;
      const age = Date.now() - waitingSince;
      if (age > STOP_WATCHING_MS) { clearInterval(timer); return; }
      ticking = true;
      const due = SAFARICOM_CHECKS_MS.find((at) => age >= at && !asked.has(at));
      if (due !== undefined) {
        asked.add(due);
        await checkMpesaPayment(orderNumber).catch(() => undefined);
      }
      const latest = await getOrderPayment(orderNumber).catch(() => undefined);
      ticking = false;
      if (!active) return;
      if (latest !== undefined) adopt(latest);
      else setNow(Date.now());
    }, POLL_MS);
    return () => { active = false; clearInterval(timer); };
  }, [waitingSince, orderNumber, adopt]);

  // Paid: the order page reloads, showing the order as Processing
  const paid = request?.status === 'paid';
  useEffect(() => {
    if (paid) onPaid();
  }, [paid, onPaid]);

  async function checkAgain() {
    setChecking(true);
    await checkMpesaPayment(orderNumber).catch(() => undefined);
    const latest = await getOrderPayment(orderNumber).catch(() => undefined);
    setChecking(false);
    if (latest !== undefined) adopt(latest);
  }

  // ---------------------------------------------------------------------------

  if (request === undefined) {
    return (
      <View style={styles.card}>
        <Text style={styles.title} accessibilityRole="header">Pay with M-Pesa</Text>
        {loadError ? (
          <>
            <Text style={styles.error} accessibilityRole="alert">{loadError}</Text>
            <Pressable onPress={() => setLoadAttempt((n) => n + 1)} accessibilityRole="button" style={styles.textButton}>
              <Text style={styles.link}>Try again</Text>
            </Pressable>
          </>
        ) : <ActivityIndicator color={colors.link} accessibilityLabel="Loading payment" />}
      </View>
    );
  }

  if (paid) {
    return (
      <View style={[styles.card, styles.paidCard]} accessibilityLiveRegion="polite">
        <Text style={styles.title} accessibilityRole="header">Payment received</Text>
        <Text style={styles.body}>
          {formatPrice(request.amount)} paid by M-Pesa{request.receipt ? ` · receipt ${request.receipt}` : ''}.
        </Text>
      </View>
    );
  }

  const waiting = waitingSince !== null && now - waitingSince < MPESA_WAIT_MS;
  const late = waitingSince !== null && !waiting && request?.status === 'pending';

  if (waiting && request) {
    return (
      <View style={[styles.card, styles.waitingCard]}>
        <Text style={styles.title} accessibilityRole="header">Check your phone</Text>
        <Text style={styles.body} accessibilityLiveRegion="polite">
          We sent a payment request for {formatPrice(request.amount)} to {formatMpesaPhone(request.phone)}.
          Enter your M-Pesa PIN on that phone to pay.
        </Text>
        <View style={styles.waitingRow}>
          <ActivityIndicator color={colors.link} />
          <Text style={styles.muted}>Waiting for M-Pesa…</Text>
        </View>
      </View>
    );
  }

  // The form: first request, after a failure, or when no answer came in time
  const failure = !sendError && request?.status === 'failed' ? failureMessage(request)
    : !sendError && request?.status === 'sending' ? "The payment request didn't go through. Try again." : '';
  return (
    <View style={styles.card}>
      <Text style={styles.title} accessibilityRole="header">{late ? 'Waiting for M-Pesa' : 'Pay with M-Pesa'}</Text>
      {late && request ? (
        <>
          <Text style={styles.body} accessibilityLiveRegion="polite">
            We haven&apos;t heard back from M-Pesa about the request sent to {formatMpesaPhone(request.phone)}.
            If you&apos;ve paid, check again. If no request appeared, send a new one.
          </Text>
          <Pressable onPress={checkAgain} disabled={checking} accessibilityRole="button"
            accessibilityState={{ busy: checking }}
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
            {checking && <ActivityIndicator size="small" color={colors.link} />}
            <Text style={styles.link}>{checking ? 'Checking…' : 'Check again'}</Text>
          </Pressable>
        </>
      ) : (
        <Text style={styles.body}>
          Your order is saved. Pay {formatPrice(total)} to confirm it: a payment request will appear on your phone.
          Orders not paid within {UNPAID_ORDER_HOURS} hours are cancelled.
        </Text>
      )}
      {!!failure && <Text style={styles.error} accessibilityRole="alert">{failure}</Text>}
      {!!sendError && <Text style={styles.error} accessibilityRole="alert">{sendError}</Text>}
      <TextField
        label="M-Pesa phone number"
        placeholder="0712 345 678"
        hint="The payment request will appear on this phone"
        value={phone}
        onChangeText={(text) => { setPhone(text); setPhoneError(''); }}
        error={phoneError}
        keyboardType="phone-pad"
        autoComplete="tel"
        editable={!sending}
        returnKeyType="send"
        onSubmitEditing={() => send(phone)}
      />
      <Pressable onPress={() => send(phone)} disabled={sending} accessibilityRole="button"
        accessibilityLabel={`${late || failure ? 'Send a new payment request' : 'Send payment request'} for ${formatPrice(total)}`}
        accessibilityState={{ busy: sending, disabled: sending }}
        style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}>
        {sending ? <ActivityIndicator color={colors.white} />
          : <Text style={styles.buttonText}>{late || failure ? 'Send a new request' : `Pay ${formatPrice(total)}`}</Text>}
      </Pressable>
    </View>
  );
}

const createStyles = (AppColors: Palette) => StyleSheet.create({
  card: { backgroundColor: AppColors.surface, borderRadius: 16, padding: 16, gap: 12 },
  waitingCard: { backgroundColor: AppColors.primarySoft },
  paidCard: { backgroundColor: AppColors.successBg },
  title: { fontSize: 17, fontWeight: '700', color: AppColors.text },
  body: { fontSize: 15, lineHeight: 22, color: AppColors.label },
  muted: { fontSize: 14, color: AppColors.textMuted },
  error: { fontSize: 14, lineHeight: 20, color: AppColors.error },
  link: { fontSize: 15, fontWeight: '600', color: AppColors.link },
  waitingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  textButton: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  secondaryButton: {
    minHeight: 44, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center',
    borderRadius: 22, borderWidth: 1, borderColor: AppColors.border,
  },
  pressed: { opacity: 0.7 },
  button: {
    minHeight: 50, paddingVertical: 10, borderRadius: 25, backgroundColor: AppColors.primary, // grows with large text
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24,
  },
  buttonPressed: { backgroundColor: AppColors.primaryPressed },
  buttonText: { fontSize: 16, fontWeight: '700', color: AppColors.white, textAlign: 'center' },
});
