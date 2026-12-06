-- Order updates for shoppers: the Updates screen in the app, with a count of
-- new ones on the Account tab ("your order has shipped", "your refund was
-- sent", …).
-- Run once in the Supabase SQL Editor after 23_ratings_refunds_cards.sql.
--
-- get_my_order_updates() lists the latest status changes of the caller's own
-- orders and return requests, newest first. Like the order timeline (20) it
-- gives only the change and its time: staff notes and who made the change
-- stay private.
--
-- Which updates are new is remembered on the shopper's device, so nothing is
-- stored here.
begin;

create or replace function public.get_my_order_updates()
returns table (
  kind         text,        -- 'order' or 'return'
  order_number text,
  from_status  text,
  to_status    text,
  changed_at   timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select * from (
    -- Order status changes: paid, shipped, delivered, cancelled, …
    select 'order'::text, o.order_number, e.from_status, e.to_status, e.created_at
    from public.order_events e
    join public.orders o on o.id = e.order_id
    where o.user_id = (select auth.uid())
      and e.created_at > now() - interval '90 days'
    union all
    -- Return request changes: approved, declined, received, refunded
    select 'return'::text, o.order_number, e.from_status, e.to_status, e.created_at
    from public.return_events e
    join public.return_requests r on r.id = e.return_id
    join public.orders o on o.id = r.order_id
    where r.user_id = (select auth.uid())
      and e.created_at > now() - interval '90 days'
  ) updates
  order by 5 desc
  limit 50;
$$;
revoke all on function public.get_my_order_updates() from public, anon;
grant execute on function public.get_my_order_updates() to authenticated;

commit;
