// M-Pesa payments from the app's side.
//
// The app never talks to Safaricom itself and never holds any M-Pesa keys. It
// asks our "payments" Edge Function (supabase/functions/payments) to send a
// payment request to the shopper's phone, then watches the order's latest
// request in the database until Safaricom's answer arrives.
// The database side is supabase/21_mpesa_payments.sql.

import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';

import { supabase } from '@/lib/supabase';

// ---------------------------------------------------------------------------
// Is M-Pesa switched on?
// ---------------------------------------------------------------------------

export type PaymentSettings = { mpesa: boolean };

// Off when it can't be read (no connection, or 21_mpesa_payments.sql not run
// yet): checkout then works as before, without taking money.
export async function getPaymentSettings(): Promise<PaymentSettings> {
  const { data, error } = await supabase.rpc('get_payment_settings');
  if (error || !data) return { mpesa: false };
  return { mpesa: (data as { mpesa?: boolean }).mpesa === true };
}

// ---------------------------------------------------------------------------
// One payment request and how it went
// ---------------------------------------------------------------------------

export type MpesaRequest = {
  status: 'sending' | 'pending' | 'paid' | 'failed';
  resultCode: string | null;
  resultDesc: string | null;
  receipt: string | null; // M-Pesa receipt number once paid, e.g. "QKL4ABC123"
  phone: string; // 2547XXXXXXXX
  amount: number;
  createdAt: Date;
};

// The latest request for one of your orders (null if none yet)
export async function getOrderPayment(orderNumber: string): Promise<MpesaRequest | null> {
  const { data, error } = await supabase.rpc('get_my_order_payment', { p_order_number: orderNumber });
  if (error) throw new Error(error.message);
  if (!data) return null;
  const row = data as {
    status: MpesaRequest['status']; result_code: string | null; result_desc: string | null;
    receipt: string | null; phone: string; amount: number; created_at: string;
  };
  return {
    status: row.status,
    resultCode: row.result_code,
    resultDesc: row.result_desc,
    receipt: row.receipt,
    phone: row.phone,
    amount: row.amount,
    createdAt: new Date(row.created_at),
  };
}

// A request waits on the phone for about a minute. After this long without an
// answer we say so, and offer to check again or send a new one.
export const MPESA_WAIT_MS = 90_000;


// Why a request didn't go through, in plain words. The codes are Safaricom's.
export function failureMessage(request: MpesaRequest): string {
  switch (request.resultCode) {
    case '1032': return 'The payment was cancelled on the phone.';
    case '1037': return "The phone couldn't be reached in time. Make sure it's on and has signal, then try again.";
    case '1': return 'There wasn\'t enough money in M-Pesa. Top up, then try again.';
    case '2001': return 'The M-Pesa PIN was wrong. Try again.';
    case '1001': return 'Another M-Pesa payment was in progress on the phone. Wait a moment, then try again.';
    case '1019': return 'The request expired before it was paid. Try again.';
    case '0': return 'The payment needs checking by our team. Please contact us before paying again.';
    default: return "The payment didn't go through. Try again.";
  }
}

// The same, in a few words for the admin order history
export function mpesaOutcome(request: { status: MpesaRequest['status']; resultCode: string | null; resultDesc: string | null; receipt: string | null }) {
  if (request.status === 'paid') return request.receipt ? `Paid · receipt ${request.receipt}` : 'Paid';
  if (request.status === 'pending') return 'Waiting for the customer';
  if (request.status === 'sending') return 'Not sent';
  const reasons: Record<string, string> = {
    '1032': 'cancelled on the phone', '1037': 'phone not reachable', '1': 'not enough money',
    '2001': 'wrong PIN', '1001': 'another payment in progress', '1019': 'request expired',
  };
  return `Not paid: ${(request.resultCode && reasons[request.resultCode]) || request.resultDesc || 'failed'}`;
}

// "254712345678" -> "0712 345 678"
export function formatMpesaPhone(phone: string) {
  const local = phone.replace(/^254/, '0');
  return local.length === 10 ? `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}` : phone;
}

// ---------------------------------------------------------------------------
// Asking the Edge Function
// ---------------------------------------------------------------------------

// Its own messages are written for shoppers, e.g. "A payment request was just sent…"
async function callPayments(body: Record<string, string>): Promise<{ status?: string; error?: string }> {
  const { data, error } = await supabase.functions.invoke('payments', { body });
  if (!error) return data as { status?: string };
  if (error instanceof FunctionsHttpError) {
    const answer = await (error.context as Response).json().catch(() => null);
    if (typeof answer?.error === 'string') return { error: answer.error };
    if ((error.context as Response).status === 404) return { error: "M-Pesa payments aren't set up yet." };
  }
  if (error instanceof FunctionsFetchError) {
    return { error: "Couldn't connect. Check your internet connection and try again." };
  }
  return { error: 'Something went wrong. Please try again.' };
}

// Sends a payment request to the phone. Returns an error message, or '' when sent.
export async function requestMpesaPayment(orderNumber: string, phone: string): Promise<string> {
  const result = await callPayments({ action: 'pay', orderNumber, phone });
  return result.error ?? '';
}

// Asks Safaricom about the latest request, in case its answer is slow to
// arrive. The result lands in the database, so read it with getOrderPayment.
export async function checkMpesaPayment(orderNumber: string): Promise<void> {
  await callPayments({ action: 'check', orderNumber });
}
