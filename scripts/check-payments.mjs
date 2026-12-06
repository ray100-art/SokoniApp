// Checks the "payments" Edge Function (supabase/functions/payments/index.ts)
// without Supabase or Safaricom: the function's code runs here in Node, its
// database calls go to a throwaway in-memory Postgres with every migration,
// and a pretend Safaricom answers its M-Pesa requests.
// Run with: node scripts/check-payments.mjs
import assert from 'node:assert/strict';

import { createTestDb } from './test-db.mjs';

const db = await createTestDb();
const ANN = '00000000-0000-0000-0000-00000000000b';
const BEN = '00000000-0000-0000-0000-00000000000c';
const ADMIN = '00000000-0000-0000-0000-00000000000a';
await db.exec(`
  insert into auth.users (id, email, raw_user_meta_data) values
    ('${ADMIN}', 'admin@test', '{}'), ('${ANN}', 'ann@test', '{}'), ('${BEN}', 'ben@test', '{}');
  insert into public.admins (user_id) values ('${ADMIN}');
  update public.products set stock = 50 where id = 'p4';
`);

// ---------------------------------------------------------------------------
// Pretend Supabase (its database API and sign-in check) and pretend Safaricom
// ---------------------------------------------------------------------------
const SUPABASE = 'https://test-project.supabase.co';
const SECRETS = {
  MPESA_ENV: 'sandbox',
  MPESA_CONSUMER_KEY: 'ck',
  MPESA_CONSUMER_SECRET: 'cs',
  MPESA_SHORTCODE: '174379',
  MPESA_PASSKEY: 'pass',
  MPESA_CALLBACK_SECRET: 'callback-secret-123',
  SUPABASE_URL: SUPABASE,
  SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test',
};
let env = { ...SECRETS };
globalThis.Deno = { env: { get: (name) => env[name] }, serve: () => {} };

const TOKENS = { 'Bearer ann-token': ANN, 'Bearer ben-token': BEN };
const safaricom = { stk: [], queries: 0, nextStk: 'accept', nextQuery: 'processing', tokensIssued: 0 };
let checkoutCount = 0;
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

globalThis.fetch = async (url, init = {}) => {
  const headers = init.headers ?? {};
  const body = init.body ? JSON.parse(init.body) : null;

  if (url === `${SUPABASE}/auth/v1/user`) {
    const id = TOKENS[headers.Authorization];
    return id ? json(200, { id }) : json(401, { message: 'invalid JWT' });
  }

  if (url.startsWith(`${SUPABASE}/rest/v1/rpc/`)) {
    assert.equal(headers.apikey, 'sb_secret_test', 'database calls use the server key');
    const name = url.slice(`${SUPABASE}/rest/v1/rpc/`.length);
    const names = Object.keys(body);
    const sql = `select public.${name}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')}) as r`;
    await db.exec('set role service_role;');
    try {
      const result = await db.query(sql, names.map((n) => body[n]));
      return json(200, result.rows[0].r ?? null);
    } catch (error) {
      return json(400, { message: error.message });
    } finally {
      await db.exec('reset role;');
    }
  }

  if (url === 'https://sandbox.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials') {
    assert.equal(headers.Authorization, `Basic ${btoa('ck:cs')}`);
    safaricom.tokensIssued += 1;
    return json(200, { access_token: 'daraja-token', expires_in: '3599' });
  }

  if (url.startsWith('https://sandbox.safaricom.co.ke/mpesa/')) {
    assert.equal(headers.Authorization, 'Bearer daraja-token');
    assert.equal(body.BusinessShortCode, '174379');
    assert.match(body.Timestamp, /^\d{14}$/);
    assert.equal(body.Password, btoa(`174379pass${body.Timestamp}`));

    if (url.endsWith('/stkpush/v1/processrequest')) {
      safaricom.stk.push(body);
      if (safaricom.nextStk === 'refuse') {
        return json(400, { requestId: 'r1', errorCode: '400.002.02', errorMessage: 'Bad Request - Invalid PhoneNumber' });
      }
      checkoutCount += 1;
      return json(200, {
        MerchantRequestID: `m-${checkoutCount}`, CheckoutRequestID: `ws_CO_${checkoutCount}`,
        ResponseCode: '0', ResponseDescription: 'Success. Request accepted for processing',
        CustomerMessage: 'Success. Request accepted for processing',
      });
    }
    if (url.endsWith('/stkpushquery/v1/query')) {
      safaricom.queries += 1;
      if (safaricom.nextQuery === 'processing') {
        return json(500, { requestId: 'r2', errorCode: '500.001.1001', errorMessage: 'The transaction is being processed' });
      }
      return json(200, { ResponseCode: '0', MerchantRequestID: 'm', CheckoutRequestID: body.CheckoutRequestID, ResultCode: '1032', ResultDesc: 'Request cancelled by user' });
    }
  }
  throw new Error(`Unexpected request to ${url}`);
};

// The function's own messages about problems, kept to check
const logged = [];
console.error = (...args) => logged.push(args.map(String).join(' '));

const { handler, toMpesaPhone, darajaTimestamp } = await import('../supabase/functions/payments/index.ts');

const FUNCTION_URL = `${SUPABASE}/functions/v1/payments`;
async function call(body, { token = 'ann-token', url = FUNCTION_URL, method = 'POST' } = {}) {
  const response = await handler(new Request(url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  }));
  return { status: response.status, body: await response.json().catch(() => null) };
}
const safaricomAnswer = (body, key = SECRETS.MPESA_CALLBACK_SECRET) =>
  call(body, { token: null, url: `${FUNCTION_URL}?key=${encodeURIComponent(key)}` });
const paidAnswer = (checkoutId, amount, receipt) => ({
  Body: { stkCallback: {
    MerchantRequestID: 'm', CheckoutRequestID: checkoutId, ResultCode: 0, ResultDesc: 'The service request is processed successfully.',
    CallbackMetadata: { Item: [
      { Name: 'Amount', Value: amount }, { Name: 'MpesaReceiptNumber', Value: receipt },
      { Name: 'TransactionDate', Value: 20261205103015 }, { Name: 'PhoneNumber', Value: 254712345678 },
    ] },
  } },
});

const placeMpesaOrder = async (uid) => {
  await db.exec(`set test.uid = '${uid}'; set role authenticated;`);
  try {
    return (await db.query(
      `select id, order_number, status, total from public.place_order($1::jsonb, 'standard', 'mpesa', 'Ann W', '0712345678', 'Nairobi', 'Moi Avenue 12')`,
      [JSON.stringify([{ product_id: 'p4', quantity: 1 }])])).rows[0];
  } finally {
    await db.exec('reset role; reset test.uid;');
  }
};
const latestPayment = async (orderId) => (await db.query(
  'select * from public.mpesa_payments where order_id = $1 order by created_at desc limit 1', [orderId])).rows[0];
const orderStatus = async (id) => (await db.query('select status from public.orders where id = $1', [id])).rows[0].status;
const ageRequests = (orderId) => db.query(`update public.mpesa_payments set created_at = created_at - interval '2 minutes' where order_id = $1`, [orderId]);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
assert.equal(toMpesaPhone('0712 345 678'), '254712345678');
assert.equal(toMpesaPhone('+254 712-345-678'), '254712345678');
assert.equal(toMpesaPhone('254112345678'), '254112345678');
assert.equal(toMpesaPhone('712345678'), '254712345678');
assert.equal(toMpesaPhone('0812345678'), null);
assert.equal(toMpesaPhone('07123'), null);
// Kenya time (UTC+3): 21:30:15 UTC on 5 December is 00:30:15 on 6 December
assert.equal(darajaTimestamp(new Date('2026-12-05T21:30:15Z')), '20261206003015');

// ---------------------------------------------------------------------------
// Requests the function refuses
// ---------------------------------------------------------------------------
const preflight = await handler(new Request(FUNCTION_URL, { method: 'OPTIONS' }));
assert.equal(preflight.status, 200);
assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), '*', 'the web app may call it');
assert.equal((await call(null, { method: 'GET' })).status, 405);

env = { ...SECRETS, MPESA_PASSKEY: '' };
const notSetUp = await call({ action: 'pay', orderNumber: 'SK-1', phone: '0712345678' });
assert.deepEqual([notSetUp.status, notSetUp.body.error], [503, "M-Pesa payments aren't set up yet."]);
assert.ok(logged.some((line) => line.includes('passkey')), 'the log names the missing setting');
env = { ...SECRETS };

assert.equal((await call({ action: 'pay', orderNumber: 'SK-1', phone: '0712345678' }, { token: null })).status, 401);
assert.equal((await call({ action: 'pay', orderNumber: 'SK-1', phone: '0712345678' }, { token: 'made-up' })).status, 401);
assert.equal((await call({ action: 'refund', orderNumber: 'SK-1' })).status, 400);

// M-Pesa switched off: the database refuses
const offOrder = await placeMpesaOrder(ANN);
const off = await call({ action: 'pay', orderNumber: offOrder.order_number, phone: '0712345678' });
assert.deepEqual([off.status, off.body.error], [400, 'M-Pesa payments are switched off at the moment']);
await db.query(`update public.payment_settings set mpesa_enabled = true`);

// ---------------------------------------------------------------------------
// Paying: request sent, Safaricom answers "paid", the order moves on
// ---------------------------------------------------------------------------
const order1 = await placeMpesaOrder(ANN);
assert.equal(order1.status, 'pending_payment');
assert.equal((await call({ action: 'pay', orderNumber: order1.order_number, phone: '07' })).body.error,
  'Enter an M-Pesa phone number, like 0712 345 678');
const otherShopper = await call({ action: 'pay', orderNumber: order1.order_number, phone: '0712345678' }, { token: 'ben-token' });
assert.deepEqual([otherShopper.status, otherShopper.body.error], [400, 'Order not found']);

const paid = await call({ action: 'pay', orderNumber: ` ${order1.order_number} `, phone: '0712 345 678' });
assert.deepEqual(paid, { status: 200, body: { status: 'pending' } });
const push = safaricom.stk.at(-1);
assert.equal(push.Amount, order1.total, 'the database decides the amount');
assert.deepEqual([push.PhoneNumber, push.PartyA, push.PartyB], ['254712345678', '254712345678', '174379']);
assert.equal(push.TransactionType, 'CustomerPayBillOnline');
assert.equal(push.AccountReference, order1.order_number);
assert.equal(push.CallBackURL, `${SUPABASE}/functions/v1/payments?key=callback-secret-123`);
let payment = await latestPayment(order1.id);
assert.deepEqual([payment.status, payment.checkout_request_id, payment.merchant_request_id], ['pending', 'ws_CO_1', 'm-1']);

// A second tap straight away is refused by the database (one a minute)
const again = await call({ action: 'pay', orderNumber: order1.order_number, phone: '0712345678' });
assert.match(again.body.error, /just sent/);
assert.equal(safaricom.stk.length, 1, 'no second request reached Safaricom');

// "Check" while the shopper is still typing their PIN
assert.deepEqual((await call({ action: 'check', orderNumber: order1.order_number })).body, { status: 'pending' });

// Answers without the secret key, or with a wrong one, change nothing
const forged = paidAnswer('ws_CO_1', order1.total, 'FAKE000000');
assert.equal((await safaricomAnswer(forged, 'guess')).status, 404);
assert.equal((await safaricomAnswer(forged, '')).status, 404);
assert.equal((await latestPayment(order1.id)).status, 'pending');

const answer = await safaricomAnswer(paidAnswer('ws_CO_1', order1.total, 'QKL4ABC123'));
assert.deepEqual(answer, { status: 200, body: { ResultCode: 0, ResultDesc: 'Accepted' } });
payment = await latestPayment(order1.id);
assert.deepEqual([payment.status, payment.receipt], ['paid', 'QKL4ABC123']);
assert.equal(await orderStatus(order1.id), 'processing');
// Safaricom sometimes sends the same answer twice
assert.equal((await safaricomAnswer(paidAnswer('ws_CO_1', order1.total, 'QKL4ABC123'))).status, 200);
assert.equal(safaricom.tokensIssued, 1, 'the Safaricom token is reused');

// An answer for a request nobody saved is accepted, and logged for checking
assert.equal((await safaricomAnswer(paidAnswer('ws_CO_404', 100, 'QKL4ZZZ999'))).status, 200);
assert.ok(logged.some((line) => line.includes('unknown request') && line.includes('QKL4ZZZ999')));
assert.equal((await safaricomAnswer({ hello: 'world' })).status, 400);

// ---------------------------------------------------------------------------
// Not paid: cancelled on the phone, found by "check"
// ---------------------------------------------------------------------------
const order2 = await placeMpesaOrder(ANN);
await call({ action: 'pay', orderNumber: order2.order_number, phone: '0712345678' });
safaricom.nextQuery = 'cancelled';
assert.deepEqual((await call({ action: 'check', orderNumber: order2.order_number })).body, { status: 'failed' });
payment = await latestPayment(order2.id);
assert.deepEqual([payment.status, payment.result_code, payment.result_desc], ['failed', '1032', 'Request cancelled by user']);
assert.equal(await orderStatus(order2.id), 'pending_payment', 'still waiting for payment');
assert.deepEqual((await call({ action: 'check', orderNumber: order2.order_number })).body, { status: 'none' });

// Safaricom refuses the request: the shopper gets a plain message
await ageRequests(order2.id);
safaricom.nextStk = 'refuse';
const refused = await call({ action: 'pay', orderNumber: order2.order_number, phone: '0712345678' });
assert.deepEqual(refused, { status: 502, body: { error: "M-Pesa couldn't send the payment request. Please try again in a moment." } });
payment = await latestPayment(order2.id);
assert.deepEqual([payment.status, payment.result_desc], ['failed', 'Bad Request - Invalid PhoneNumber']);
safaricom.nextStk = 'accept';

// A Till number instead of a Paybill
env = { ...SECRETS, MPESA_TILL_NUMBER: '5123456' };
await ageRequests(order2.id);
assert.equal((await call({ action: 'pay', orderNumber: order2.order_number, phone: '0112345678' })).status, 200);
assert.deepEqual([safaricom.stk.at(-1).TransactionType, safaricom.stk.at(-1).PartyB, safaricom.stk.at(-1).PhoneNumber],
  ['CustomerBuyGoodsOnline', '5123456', '254112345678']);
env = { ...SECRETS };

console.log('PASS: payments function: settings and sign-in checks, phone numbers and Kenya time, sending requests, secret callback address, paid and repeated answers, unknown answers logged, checking a request, cancelled and refused requests, Till numbers');
