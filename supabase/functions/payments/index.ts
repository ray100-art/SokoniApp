// Supabase Edge Function "payments": M-Pesa payments (STK push) for Sokoni.
// It runs on Supabase's servers, not in the app, so the M-Pesa keys stay secret.
// How to deploy it and set its secrets: see "M-Pesa payments" in the README.
//
// It answers three kinds of request:
//   1. From the app, signed in:  { action: "pay", orderNumber, phone }
//      Sends a payment request to the phone. The shopper enters their PIN there.
//   2. From the app, signed in:  { action: "check", orderNumber }
//      Asks Safaricom about the latest request, in case its answer (3) is late.
//   3. From Safaricom: the result of a request, sent to
//      .../functions/v1/payments?key=<MPESA_CALLBACK_SECRET>
//      Only Safaricom knows that address, because only this function gives it out.
//
// Everything is saved through the database functions in
// supabase/21_mpesa_payments.sql, which also move a paid order to Processing.
//
// No imports: the whole function is this one file, so it can be pasted into the
// Supabase dashboard's editor.

// ---------------------------------------------------------------------------
// Settings (Edge Function secrets)
// ---------------------------------------------------------------------------

type Config = {
  daraja: string;            // Safaricom's API address
  consumerKey: string;
  consumerSecret: string;
  shortcode: string;         // your Paybill (or the till's store number)
  passkey: string;
  transactionType: string;   // 'CustomerPayBillOnline' (Paybill) or 'CustomerBuyGoodsOnline' (Till)
  partyB: string;            // where the money goes: the Paybill, or the till number
  callbackSecret: string;
  supabaseUrl: string;
  serverKey: string;         // the project's secret (service role) key, given by Supabase
};

const env = (name: string) => (Deno.env.get(name) ?? '').trim();

function readConfig(): Config | null {
  const config: Config = {
    daraja: env('MPESA_ENV') === 'production' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke',
    consumerKey: env('MPESA_CONSUMER_KEY'),
    consumerSecret: env('MPESA_CONSUMER_SECRET'),
    shortcode: env('MPESA_SHORTCODE'),
    passkey: env('MPESA_PASSKEY'),
    transactionType: env('MPESA_TILL_NUMBER') ? 'CustomerBuyGoodsOnline' : 'CustomerPayBillOnline',
    partyB: env('MPESA_TILL_NUMBER') || env('MPESA_SHORTCODE'),
    callbackSecret: env('MPESA_CALLBACK_SECRET'),
    supabaseUrl: env('SUPABASE_URL'),
    // Supabase gives every function this key. SOKONI_SECRET_KEY can replace it
    // (e.g. with an sb_secret_ key if the project's older keys are switched off).
    serverKey: env('SOKONI_SECRET_KEY') || env('SUPABASE_SERVICE_ROLE_KEY'),
  };
  const missing = Object.entries(config).filter(([, value]) => !value).map(([name]) => name);
  if (missing.length) {
    console.error('payments: missing settings:', missing.join(', '));
    return null;
  }
  return config;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

// Browsers (the web app) ask first whether they may call this function
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

// "0712 345 678", "+254712345678", "712345678" -> "254712345678" (null if not a Kenyan mobile)
export function toMpesaPhone(input: string): string | null {
  const digits = input.replace(/[\s\-()]/g, '').replace(/^\+/, '');
  const match = /^(?:254|0)?([17]\d{8})$/.exec(digits);
  return match ? `254${match[1]}` : null;
}

// Safaricom wants the time in Kenya as YYYYMMDDHHMMSS. Kenya is always UTC+3.
export function darajaTimestamp(now = new Date()): string {
  return new Date(now.getTime() + 3 * 60 * 60 * 1000).toISOString().replace(/\D/g, '').slice(0, 14);
}

// Compares two secrets without stopping at the first different letter, so
// response times don't give away how much of a guess was right
function sameSecret(a: string, b: string) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

// Calls a database function as the server (allowed to use the payment functions).
// Errors raised in the database come back as { error } in words for shoppers.
async function rpc(config: Config, name: string, args: Record<string, unknown>): Promise<{ data?: unknown; error?: string }> {
  const headers: Record<string, string> = { apikey: config.serverKey, 'Content-Type': 'application/json' };
  // Older projects' keys are JWTs (start with "eyJ") and also go in Authorization
  if (config.serverKey.startsWith('eyJ')) headers.Authorization = `Bearer ${config.serverKey}`;
  const response = await fetch(`${config.supabaseUrl}/rest/v1/rpc/${name}`, {
    method: 'POST', headers, body: JSON.stringify(args),
  });
  const text = await response.text();
  const body = text ? JSON.parse(text) : null;
  if (!response.ok) {
    console.error(`payments: ${name} failed`, response.status, text);
    return { error: body?.message ?? 'Something went wrong. Please try again.' };
  }
  return { data: body };
}

// Who is signed in, from the app's sign-in token (null if nobody)
async function signedInUser(config: Config, request: Request): Promise<string | null> {
  const token = request.headers.get('Authorization') ?? '';
  if (!token.startsWith('Bearer ')) return null;
  const response = await fetch(`${config.supabaseUrl}/auth/v1/user`, {
    headers: { apikey: config.serverKey, Authorization: token },
  });
  if (!response.ok) return null;
  const user = await response.json();
  return typeof user?.id === 'string' ? user.id : null;
}

// ---------------------------------------------------------------------------
// Talking to Safaricom (the "Daraja" API)
// ---------------------------------------------------------------------------

// A sign-in token from Safaricom, reused until shortly before it runs out
let cachedToken: { value: string; until: number } | null = null;

async function darajaToken(config: Config): Promise<string> {
  if (cachedToken && cachedToken.until > Date.now()) return cachedToken.value;
  const response = await fetch(`${config.daraja}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${btoa(`${config.consumerKey}:${config.consumerSecret}`)}` },
  });
  if (!response.ok) throw new Error(`Safaricom sign-in failed (${response.status})`);
  const body = await response.json();
  const seconds = Number(body.expires_in) || 3599;
  cachedToken = { value: body.access_token, until: Date.now() + (seconds - 60) * 1000 };
  return cachedToken.value;
}

async function darajaPost(config: Config, path: string, body: Record<string, unknown>) {
  const response = await fetch(`${config.daraja}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await darajaToken(config)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const answer = await response.json().catch(() => ({}));
  return { ok: response.ok, answer: answer as Record<string, unknown> };
}

// Every request carries the shortcode, a password made from it, and the time
function signed(config: Config) {
  const timestamp = darajaTimestamp();
  return {
    BusinessShortCode: config.shortcode,
    Password: btoa(`${config.shortcode}${config.passkey}${timestamp}`),
    Timestamp: timestamp,
  };
}

// ---------------------------------------------------------------------------
// 1. "pay": send a payment request to the shopper's phone
// ---------------------------------------------------------------------------

async function pay(config: Config, userId: string, orderNumber: string, rawPhone: string) {
  const phone = toMpesaPhone(rawPhone);
  if (!phone) return reply(400, { error: 'Enter an M-Pesa phone number, like 0712 345 678' });

  // The database checks the order is theirs and waiting for payment, and saves the request
  const begun = await rpc(config, 'mpesa_begin', { p_user_id: userId, p_order_number: orderNumber, p_phone: phone });
  if (begun.error) return reply(400, { error: begun.error });
  const { payment_id: paymentId, amount } = begun.data as { payment_id: string; amount: number };

  const callbackUrl = `${config.supabaseUrl}/functions/v1/payments?key=${encodeURIComponent(config.callbackSecret)}`;
  let checkoutId: string | null = null;
  let merchantId: string | null = null;
  let problem: string | null = null;
  try {
    const { ok, answer } = await darajaPost(config, '/mpesa/stkpush/v1/processrequest', {
      ...signed(config),
      TransactionType: config.transactionType,
      Amount: amount,
      PartyA: phone,
      PartyB: config.partyB,
      PhoneNumber: phone,
      CallBackURL: callbackUrl,
      AccountReference: orderNumber.slice(0, 12), // shown to the shopper, e.g. "SK-10001"
      TransactionDesc: 'Sokoni order',
    });
    if (ok && answer.ResponseCode === '0' && typeof answer.CheckoutRequestID === 'string') {
      checkoutId = answer.CheckoutRequestID;
      merchantId = typeof answer.MerchantRequestID === 'string' ? answer.MerchantRequestID : null;
    } else {
      problem = String(answer.errorMessage ?? answer.ResponseDescription ?? 'M-Pesa did not accept the request');
    }
  } catch (error) {
    problem = `Could not reach M-Pesa: ${(error as Error).message}`;
  }

  const saved = await rpc(config, 'mpesa_request_sent', {
    p_payment_id: paymentId,
    p_checkout_request_id: checkoutId,
    p_merchant_request_id: merchantId,
    p_error: problem,
  });
  if (saved.error && checkoutId) {
    // The request is on the phone but couldn't be saved: its result won't be matched
    console.error('payments: request sent but not saved', { paymentId, checkoutId, orderNumber });
  }
  if (problem) {
    console.error('payments: request not sent', orderNumber, problem);
    return reply(502, { error: "M-Pesa couldn't send the payment request. Please try again in a moment." });
  }
  return reply(200, { status: 'pending' });
}

// ---------------------------------------------------------------------------
// 2. "check": ask Safaricom how the latest request went
// ---------------------------------------------------------------------------

async function check(config: Config, userId: string, orderNumber: string) {
  const latest = await rpc(config, 'mpesa_latest_pending', { p_user_id: userId, p_order_number: orderNumber });
  if (latest.error) return reply(400, { error: latest.error });
  const checkoutId = latest.data as string | null;
  if (!checkoutId) return reply(200, { status: 'none' });

  try {
    const { answer } = await darajaPost(config, '/mpesa/stkpushquery/v1/query', {
      ...signed(config),
      CheckoutRequestID: checkoutId,
    });
    // Still on the phone: Safaricom answers with an error code instead of a result
    if (answer.ResultCode === undefined || answer.ResultCode === null) return reply(200, { status: 'pending' });
    // The answer has no receipt number; the callback adds it if it arrives later
    const finished = await rpc(config, 'mpesa_finish', {
      p_checkout_request_id: checkoutId,
      p_result_code: String(answer.ResultCode),
      p_result_desc: String(answer.ResultDesc ?? ''),
      p_receipt: null,
      p_amount: null,
    });
    return reply(200, { status: finished.error ? 'pending' : finished.data });
  } catch (error) {
    console.error('payments: check failed', (error as Error).message);
    return reply(200, { status: 'pending' });
  }
}

// ---------------------------------------------------------------------------
// 3. Safaricom's answer
// ---------------------------------------------------------------------------

type CallbackItem = { Name: string; Value?: string | number };

async function callback(config: Config, request: Request) {
  const body = await request.json().catch(() => null);
  const result = body?.Body?.stkCallback;
  if (!result || typeof result.CheckoutRequestID !== 'string') return reply(400, { ResultCode: 1, ResultDesc: 'Rejected' });

  const items: CallbackItem[] = result.CallbackMetadata?.Item ?? [];
  const value = (name: string) => items.find((item) => item.Name === name)?.Value;
  const amount = value('Amount');
  const receipt = value('MpesaReceiptNumber');

  const finished = await rpc(config, 'mpesa_finish', {
    p_checkout_request_id: result.CheckoutRequestID,
    p_result_code: String(result.ResultCode),
    p_result_desc: String(result.ResultDesc ?? ''),
    p_receipt: receipt === undefined ? null : String(receipt),
    p_amount: amount === undefined ? null : Math.round(Number(amount)),
  });
  if (finished.error) return reply(500, { ResultCode: 1, ResultDesc: 'Not saved' });
  if (finished.data === 'unknown') {
    // Keep the details: money may have been paid for a request we didn't save
    console.error('payments: answer for an unknown request', JSON.stringify(result));
  }
  return reply(200, { ResultCode: 0, ResultDesc: 'Accepted' });
}

// ---------------------------------------------------------------------------

export async function handler(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (request.method !== 'POST') return reply(405, { error: 'Use POST' });

  const config = readConfig();
  if (!config) return reply(503, { error: "M-Pesa payments aren't set up yet." });

  // Safaricom's answer comes with the secret key in the address
  const key = new URL(request.url).searchParams.get('key');
  if (key !== null) {
    if (!sameSecret(key, config.callbackSecret)) return reply(404, { error: 'Not found' });
    return callback(config, request);
  }

  const userId = await signedInUser(config, request);
  if (!userId) return reply(401, { error: 'Please sign in again.' });
  const body = await request.json().catch(() => ({}));
  const orderNumber = typeof body.orderNumber === 'string' ? body.orderNumber.trim() : '';
  if (!orderNumber) return reply(400, { error: 'Order not found' });

  if (body.action === 'check') return check(config, userId, orderNumber);
  if (body.action === 'pay') return pay(config, userId, orderNumber, String(body.phone ?? ''));
  return reply(400, { error: 'Unknown action' });
}

Deno.serve(handler);
