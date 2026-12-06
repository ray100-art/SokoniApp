-- M-Pesa payments: the shopper gets a payment request (an "STK push") on their
-- phone, enters their M-Pesa PIN, and the order moves from Awaiting payment to
-- Processing as soon as Safaricom confirms.
-- Run once in the Supabase SQL Editor after 20_reviews_and_tracking.sql.
--
-- Who does what:
--   * The app never talks to Safaricom and never sees the M-Pesa keys. It asks
--     the "payments" Edge Function (supabase/functions/payments) to send the
--     request. The keys are kept as Edge Function secrets.
--   * The Edge Function uses the functions below, which only it can call (they
--     are granted to service_role, the server's own role, never to the app).
--   * Safaricom sends the result to the Edge Function, which records it with
--     mpesa_finish. That marks the payment paid (or failed) and, when paid,
--     moves the order to Processing.
--
-- M-Pesa starts switched OFF. Until an admin switches it on (Admin > More >
-- Payments), M-Pesa orders work as before: they start as Processing and no
-- money is taken. Switch it on only after the Edge Function is deployed.
begin;

-- ---------------------------------------------------------------------------
-- The on/off switch
-- ---------------------------------------------------------------------------

-- One row only (id is always true)
create table if not exists public.payment_settings (
  id             boolean primary key default true check (id),
  mpesa_enabled  boolean not null default false,
  updated_at     timestamptz not null default now()
);
insert into public.payment_settings (id) values (true) on conflict do nothing;
alter table public.payment_settings enable row level security;
revoke all on public.payment_settings from anon, authenticated;

-- Which payment ways are live, for checkout. Public: it holds no secrets.
create or replace function public.get_payment_settings()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('mpesa', coalesce((select mpesa_enabled from public.payment_settings), false));
$$;
revoke all on function public.get_payment_settings() from public;
grant execute on function public.get_payment_settings() to anon, authenticated;

create or replace function public.admin_set_mpesa_enabled(p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  if p_enabled is null then raise exception 'Choose on or off'; end if;
  update public.payment_settings set mpesa_enabled = p_enabled, updated_at = now();
end;
$$;
revoke all on function public.admin_set_mpesa_enabled(boolean) from public, anon;
grant execute on function public.admin_set_mpesa_enabled(boolean) to authenticated;

-- While M-Pesa is on, a new M-Pesa order starts as Awaiting payment instead of
-- Processing. (place_order itself is unchanged: this runs as the order is saved.)
-- Its items are still taken off stock straight away, so they're kept for the
-- shopper while they pay.
create or replace function public.mpesa_orders_await_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.payment_method = 'mpesa' and new.status = 'processing'
     and coalesce((select mpesa_enabled from public.payment_settings), false) then
    new.status := 'pending_payment';
  end if;
  return new;
end;
$$;
revoke all on function public.mpesa_orders_await_payment() from public, anon, authenticated;
drop trigger if exists mpesa_orders_await_payment on public.orders;
create trigger mpesa_orders_await_payment
  before insert on public.orders
  for each row execute function public.mpesa_orders_await_payment();

-- ---------------------------------------------------------------------------
-- Payment requests
-- ---------------------------------------------------------------------------

-- One row per payment request sent to a phone. An order can have several
-- (e.g. the shopper cancelled the first one and tried again).
--   sending  saved, about to go to Safaricom
--   pending  on the shopper's phone, waiting for their PIN
--   paid     Safaricom confirmed the money arrived (receipt has its number)
--   failed   cancelled, timed out, wrong PIN, not enough money, …
create table if not exists public.mpesa_payments (
  id                   uuid primary key default gen_random_uuid(),
  order_id             uuid not null references public.orders (id) on delete cascade,
  user_id              uuid not null references auth.users (id) on delete cascade,
  phone                text not null,         -- 2547XXXXXXXX: the phone that got the request
  amount               integer not null check (amount > 0),
  status               text not null default 'sending' check (status in ('sending', 'pending', 'paid', 'failed')),
  checkout_request_id  text unique,           -- Safaricom's id for the request
  merchant_request_id  text,
  result_code          text,                  -- Safaricom's answer: '0' paid, '1032' cancelled, …
  result_desc          text,
  receipt              text,                  -- M-Pesa receipt number, e.g. 'QKL4ABC123'
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index if not exists mpesa_payments_order_idx on public.mpesa_payments (order_id, created_at desc);

alter table public.mpesa_payments enable row level security;
revoke all on public.mpesa_payments from anon, authenticated;
grant select on public.mpesa_payments to authenticated;
-- Admins see every request (on the order page). Shoppers use get_my_order_payment.
drop policy if exists "Admins can view M-Pesa payments" on public.mpesa_payments;
create policy "Admins can view M-Pesa payments"
  on public.mpesa_payments for select to authenticated using ((select public.is_admin()));

-- The latest payment request for one of the caller's own orders (or null)
create or replace function public.get_my_order_payment(p_order_number text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', m.status, 'result_code', m.result_code, 'result_desc', m.result_desc,
    'receipt', m.receipt, 'phone', m.phone, 'amount', m.amount, 'created_at', m.created_at
  )
  from public.mpesa_payments m
  join public.orders o on o.id = m.order_id
  where o.order_number = p_order_number and o.user_id = (select auth.uid())
  order by m.created_at desc
  limit 1;
$$;
revoke all on function public.get_my_order_payment(text) from public, anon;
grant execute on function public.get_my_order_payment(text) to authenticated;

-- ---------------------------------------------------------------------------
-- For the Edge Function only (service_role)
-- ---------------------------------------------------------------------------

-- Step 1: checks that the order can be paid now and saves a new request.
-- p_user_id is the signed-in shopper, checked by the Edge Function.
-- p_phone must already be in the form 2547XXXXXXXX or 2541XXXXXXXX.
create or replace function public.mpesa_begin(p_user_id uuid, p_order_number text, p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order    public.orders;
  v_payment  uuid;
  v_recent   integer;
begin
  if not coalesce((select mpesa_enabled from public.payment_settings), false) then
    raise exception 'M-Pesa payments are switched off at the moment';
  end if;

  -- Locked, so two taps at once can't both send a request
  select * into v_order from public.orders
  where order_number = p_order_number and user_id = p_user_id
  for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.payment_method <> 'mpesa' then raise exception 'This order isn''t paid by M-Pesa'; end if;
  if exists (select 1 from public.mpesa_payments where order_id = v_order.id and status = 'paid') then
    raise exception 'This order is already paid';
  end if;
  if v_order.status <> 'pending_payment' then
    raise exception 'This order doesn''t need paying: it is %', lower(public.order_status_label(v_order.status));
  end if;
  if coalesce(p_phone, '') !~ '^254[17][0-9]{8}$' then
    raise exception 'Enter an M-Pesa phone number, like 0712 345 678';
  end if;
  -- M-Pesa's limit for one payment
  if v_order.total > 250000 then
    raise exception 'M-Pesa can take at most KSh 250,000 in one payment';
  end if;

  -- A request is on the phone for about a minute: don't send another meanwhile
  if exists (
    select 1 from public.mpesa_payments
    where order_id = v_order.id and status in ('sending', 'pending') and created_at > now() - interval '60 seconds'
  ) then
    raise exception 'A payment request was just sent. Check your phone, or wait a minute and try again.';
  end if;
  select count(*) into v_recent from public.mpesa_payments
  where order_id = v_order.id and created_at > now() - interval '1 hour';
  if v_recent >= 5 then
    raise exception 'Too many payment requests for this order. Please try again later.';
  end if;

  insert into public.mpesa_payments (order_id, user_id, phone, amount)
  values (v_order.id, p_user_id, p_phone, v_order.total)
  returning id into v_payment;

  return jsonb_build_object('payment_id', v_payment, 'amount', v_order.total, 'order_number', v_order.order_number);
end;
$$;

-- Step 2: what Safaricom said when the request was sent. With p_error, the
-- request never reached the phone.
create or replace function public.mpesa_request_sent(
  p_payment_id uuid, p_checkout_request_id text, p_merchant_request_id text, p_error text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_error is not null or p_checkout_request_id is null then
    update public.mpesa_payments
    set status = 'failed', result_desc = left(coalesce(p_error, 'No answer from M-Pesa'), 300), updated_at = now()
    where id = p_payment_id and status = 'sending';
  else
    update public.mpesa_payments
    set status = 'pending', checkout_request_id = p_checkout_request_id,
        merchant_request_id = p_merchant_request_id, updated_at = now()
    where id = p_payment_id and status = 'sending';
  end if;
end;
$$;

-- Step 3: the result (from Safaricom's callback, or from asking Safaricom).
-- Safe to call more than once: only a pending request changes.
-- Returns 'paid', 'failed', 'unknown' (no such request) or 'already paid'/'already failed'.
create or replace function public.mpesa_finish(
  p_checkout_request_id text, p_result_code text, p_result_desc text, p_receipt text, p_amount integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.mpesa_payments;
  v_order   public.orders;
begin
  select * into v_payment from public.mpesa_payments
  where checkout_request_id = p_checkout_request_id
  for update;
  if not found then return 'unknown'; end if;
  if v_payment.status <> 'pending' then return 'already ' || v_payment.status; end if;

  if p_result_code is distinct from '0' then
    update public.mpesa_payments
    set status = 'failed', result_code = left(p_result_code, 20), result_desc = left(p_result_desc, 300), updated_at = now()
    where id = v_payment.id;
    return 'failed';
  end if;

  -- The request fixes the amount, so a different amount means something is wrong:
  -- it's kept as failed for an admin to look at, and the order isn't marked paid.
  if p_amount is not null and p_amount <> v_payment.amount then
    update public.mpesa_payments
    set status = 'failed', result_code = '0', receipt = left(p_receipt, 30), updated_at = now(),
        result_desc = format('Paid amount KSh %s does not match the order total KSh %s', p_amount, v_payment.amount)
    where id = v_payment.id;
    return 'failed';
  end if;

  update public.mpesa_payments
  set status = 'paid', result_code = '0', result_desc = left(p_result_desc, 300),
      receipt = left(p_receipt, 30), updated_at = now()
  where id = v_payment.id;

  -- Move the order on. If it was cancelled meanwhile it stays cancelled: the
  -- admin order page then shows a paid request on a cancelled order (to refund).
  select * into v_order from public.orders where id = v_payment.order_id for update;
  if v_order.status = 'pending_payment' then
    update public.orders set status = 'processing', updated_at = now() where id = v_order.id;
    insert into public.order_events (order_id, from_status, to_status, note, actor)
    values (v_order.id, 'pending_payment', 'processing',
            'Paid by M-Pesa' || coalesce(' · receipt ' || left(p_receipt, 30), ''), null);
  end if;
  return 'paid';
end;
$$;

-- The newest request still waiting on a phone, for "check again"
create or replace function public.mpesa_latest_pending(p_user_id uuid, p_order_number text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.checkout_request_id
  from public.mpesa_payments m
  join public.orders o on o.id = m.order_id
  where o.order_number = p_order_number and o.user_id = p_user_id
    and m.status = 'pending' and m.checkout_request_id is not null
  order by m.created_at desc
  limit 1;
$$;

revoke all on function public.mpesa_begin(uuid, text, text) from public, anon, authenticated;
revoke all on function public.mpesa_request_sent(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.mpesa_finish(text, text, text, text, integer) from public, anon, authenticated;
revoke all on function public.mpesa_latest_pending(uuid, text) from public, anon, authenticated;
grant execute on function public.mpesa_begin(uuid, text, text) to service_role;
grant execute on function public.mpesa_request_sent(uuid, text, text, text) to service_role;
grant execute on function public.mpesa_finish(text, text, text, text, integer) to service_role;
grant execute on function public.mpesa_latest_pending(uuid, text) to service_role;

commit;
