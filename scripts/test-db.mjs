// A throwaway in-memory Postgres (PGlite) with every Sokoni migration loaded,
// for the check scripts. Nothing here touches the real Supabase database.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

export const MIGRATIONS = [
  '01_schema.sql', '02_seed.sql', '03_photo_collection.sql', '04_shopping_categories.sql',
  '05_burst_collection.sql', '06_saved_addresses.sql', '07_return_requests.sql', '08_product_reviews.sql',
  '09_wishlist.sql', '10_allow_backorders.sql', '11_restock_cancelled_orders.sql', '12_admin_role.sql',
  '13_stock_movements.sql', '14_order_admin.sql', '15_returns_admin.sql', '16_ship_lock.sql',
  '17_product_editor.sql', '18_search_and_sales.sql', '19_reports.sql',
  '20_reviews_and_tracking.sql', '21_mpesa_payments.sql', '22_unpaid_orders.sql',
  '23_ratings_refunds_cards.sql',
  '24_order_updates.sql',
];

export async function createTestDb() {
  const db = new PGlite();

  // Just enough of Supabase: the auth schema, auth.uid(), storage and the roles
  // (service_role is the server's own role, used by the Edge Function)
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema storage;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    -- Uploaded files. In Supabase this table already exists with its security rules switched on.
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon, authenticated;
    grant select, insert on storage.objects to anon, authenticated;
  `);
  for (const file of MIGRATIONS) {
    try {
      await db.exec(readFileSync(new URL(`../supabase/${file}`, import.meta.url), 'utf8'));
    } catch (error) {
      throw new Error(`${file} failed: ${error.message}`);
    }
  }
  return db;
}
