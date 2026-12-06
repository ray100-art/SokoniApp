-- Unpaid orders: an order that's Awaiting payment (M-Pesa, see 21) holds its
-- stock. This lets the shopper cancel it, and cancels orders that stay unpaid
-- for 24 hours, so their stock goes back on the shelf.
-- Run once in the Supabase SQL Editor after 21_mpesa_payments.sql.
--
-- Cancelling works like an admin cancelling: the trigger from 11 puts the
-- units back into stock, and the change is kept in the order's history.
-- An order is never cancelled while a payment request may still be on the
-- shopper's phone, so a payment can't arrive for an order just cancelled.
begin;

-- How long an order may wait for payment, and how long a payment request is
-- treated as possibly still on the phone (M-Pesa gives up after about a minute).
create or replace function public.unpaid_order_hours()
returns integer language sql immutable as $$ select 24 $$;

-- Cancels one unpaid order (the order must already be locked FOR UPDATE).
create or replace function public.cancel_unpaid_order(p_order_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.set_stock_context(null, null, p_note);
  update public.orders set status = 'cancelled', updated_at = now() where id = p_order_id;
  perform public.set_stock_context(null, null, null);
  -- No staff member did this, so actor is empty and the note is the title
  insert into public.order_events (order_id, from_status, to_status, note, actor)
  values (p_order_id, 'pending_payment', 'cancelled', p_note, null);
end;
$$;
revoke all on function public.cancel_unpaid_order(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The shopper cancels their own unpaid order
-- ---------------------------------------------------------------------------

create or replace function public.cancel_my_unpaid_order(p_order_number text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders
  where order_number = p_order_number and user_id = (select auth.uid())
  for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.status <> 'pending_payment' then
    raise exception 'Only an order that''s awaiting payment can be cancelled here. Contact us to cancel this order.';
  end if;
  if exists (select 1 from public.mpesa_payments where order_id = v_order.id and status = 'paid') then
    raise exception 'This order is already paid. Contact us to cancel it.';
  end if;
  if exists (
    select 1 from public.mpesa_payments
    where order_id = v_order.id and status in ('sending', 'pending') and created_at > now() - interval '2 minutes'
  ) then
    raise exception 'A payment request may still be on your phone. Wait two minutes, then try again.';
  end if;

  perform public.cancel_unpaid_order(v_order.id, 'Cancelled by the customer before paying');
end;
$$;
revoke all on function public.cancel_my_unpaid_order(text) from public, anon;
grant execute on function public.cancel_my_unpaid_order(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Orders not paid in time
-- ---------------------------------------------------------------------------

-- Cancels every order that has waited for payment longer than
-- unpaid_order_hours(). Returns how many were cancelled.
-- Run it on a schedule (see "Unpaid orders" in the README), or an admin can
-- run it from Admin > More > Payments.
create or replace function public.expire_unpaid_orders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_count integer := 0;
begin
  -- From the app only admins may run this. The schedule and the server
  -- run it without a signed-in user.
  if (select auth.uid()) is not null then
    perform public.require_admin();
  end if;

  for v_order in
    select o.* from public.orders o
    where o.status = 'pending_payment'
      and o.created_at < now() - make_interval(hours => public.unpaid_order_hours())
      and not exists (select 1 from public.mpesa_payments m where m.order_id = o.id and m.status = 'paid')
      and not exists (
        select 1 from public.mpesa_payments m
        where m.order_id = o.id and m.status in ('sending', 'pending') and m.created_at > now() - interval '2 minutes'
      )
    order by o.created_at
    for update of o skip locked
  loop
    perform public.cancel_unpaid_order(v_order.id, format('Not paid within %s hours', public.unpaid_order_hours()));
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.expire_unpaid_orders() from public, anon;
grant execute on function public.expire_unpaid_orders() to authenticated, service_role;

commit;
