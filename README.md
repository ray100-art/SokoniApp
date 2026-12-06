# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **src/app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **example** directory and create a blank **src/app** directory where you can start developing.

### Other setup steps

- To set up ESLint for linting, run `npx expo lint`, or follow our guide on ["Using ESLint and Prettier"](https://docs.expo.dev/guides/using-eslint/)
- If you'd like to set up unit testing, follow our guide on ["Unit Testing with Jest"](https://docs.expo.dev/develop/unit-testing/)
- Learn more about the TypeScript setup in this template in our guide on ["Using TypeScript"](https://docs.expo.dev/guides/typescript/)

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.

## Backorders

Products can be ordered beyond their stock, up to 99 units per cart line, when `allow_backorder` is on. Zero-stock products then show "Available on backorder". The sample listings (`collection-*`, `burst-*`) have it off, so they show "Sold out" until a seller confirms the item, price and stock.

For an existing Supabase database, run `supabase/10_allow_backorders.sql` in the SQL Editor, then reload the app. For a fresh setup, run it after the earlier numbered SQL files. If you run `03` or `05` again afterwards, set `allow_backorder = false` on their rows again. Until the migration runs, the app and checkout keep the old stock limits.

Stock can go below zero: -3 means 3 units are owed to customers, and `order_items.backordered` records how many units of each line are waiting. Restock by adding to stock (`stock = stock + 10`), not by overwriting it, so owed units are counted.

Run `supabase/11_restock_cancelled_orders.sql` after `10`. When you change an order's status to `cancelled`, its units go back into stock and its `sold` count drops. Changing it back takes them again. Deleting an order that hasn't shipped also returns its units. Re-running `02_seed.sql` updates the listings but leaves stock and sold counts alone.

Shoppers see backorders on the product page (for example, "2 in stock, 3 on backorder"), in My orders and on the order page, until the order ships.

## Order tracking, reviews and wishlist

Run `supabase/20_reviews_and_tracking.sql` once in the SQL Editor, after `19`. Then:

- **Order tracking**: an order page shows when each step happened: placed, preparing to ship, on the way, delivered, or when it was cancelled. Shoppers see only the status and time, never staff notes.
- **Reviews**: once an order is delivered, each item on its page has **Write a review**, or your stars and **Edit review** if you've written one. **Account → My reviews** lists items to review and your reviews, with **Edit** and **Remove**. A removed review's item can be reviewed again. Reviews are public without the shopper's name.
- **Product pages** show the average rating, how many reviews gave each number of stars, and the reviews, 10 at a time with **Show more reviews**.
- **Wishlist** items that got cheaper since you saved them say so, e.g. "KSh 200 less than when you saved it". Items saved before you run `20` count from that day's price.

Until `20` has run, order pages show the steps without dates, product pages show the 20 newest reviews, and editing or removing a review shows a message asking for the update.

## Shop admin

The app has admin screens for running the shop: an overview of what needs doing, orders, products and stock, return requests and reports. Only accounts listed in the database's `admins` table can open them. Everyone else is sent back to the shop. The database also checks this on every admin action, so hiding the screens isn't the only protection. The app never holds a Supabase service key.

### Setting it up

1. In the Supabase SQL Editor, run these files one at a time, in this order. Each must finish without errors before you run the next.
   - `supabase/12_admin_role.sql`: who is an admin, and what admins can read.
   - `supabase/13_stock_movements.sql`: a log of every stock change, plus restock and stock-count actions.
   - `supabase/14_order_admin.sql`: order status changes, the ready-to-ship check and the overview.
   - `supabase/15_returns_admin.sql`: handling return requests.
   - `supabase/16_ship_lock.sql`: makes **Mark as shipped** safe when two admins work at once (it locks the order's products while checking stock).
   - `supabase/17_product_editor.sql`: adding products, editing their details, and uploading product photos (admins only).
   - `supabase/18_search_and_sales.sql`: finding orders by phone number however it was typed, and the sales report.
   - `supabase/19_reports.sql`: orders by status, best sellers by order value, and what's owed of each best seller, for Reports.
2. Make your own account an admin. Sign up in the app first, then run this with your email:

   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'you@example.com';
   ```

   To remove an admin, run `delete from public.admins where user_id = '…';`.
3. Sign out of the app and back in. **Account → Shop admin → Admin** now appears.

### Using it

- **Add a product** with **Products → Add product**. Give it a photo, name, category, price and the units on the shelf now. The opening stock goes into the stock history like a delivery. A product can be added off sale, so you can finish it before customers see it. New products take backorders unless you switch **Allow backorders** off in the form.
- **Edit a product's details** (name, category, description, options, photo, free delivery, flash deal) with **Edit details** on its admin page. Price, stock, on sale and backorders have their own forms on that page. If another admin saved the same product while you were editing, your save is refused and nothing is overwritten. Load their changes and try again.
- Photos are shrunk to at most 1,200 pixels and saved as new files in the `product-images` bucket under `uploads/`. Replacing a photo doesn't delete the old file.
- Products can't be deleted, because orders and the stock history point at them. Switch one **off sale** to hide it from the shop.
- **Restock from the product's admin page** (Products → the product → Restock → **Add to stock**), not by editing `stock` in the Table Editor. The button adds to stock and records why. Table Editor edits are still logged, but only as "manual edit". Use **Count stock** when you've counted what's on the shelf; the app works out the right number, keeping units already promised to unshipped orders in mind.
- An order can only be marked **Shipped** when every unit in it is on the shelf. Shelf units go to the oldest orders first, so the order list shows which orders are ready and which are still waiting for stock.
- Cancelling an order puts its units back into stock. Marking a return **Received** lets you choose whether its units go back into stock. Leave that off for damaged goods.
- **Refunded** only records that you've sent the money back. The app never sends money itself: refund M-Pesa payments from your M-Pesa business account (the receipt number is in the order's history).
- **Search orders** by order number, customer name or phone. A phone search finds the order however the number was typed: `0712 345 678`, `+254712345678` and `712345678` all find the same orders.
- **Reports**: **More → Reports**, or **Reports** next to Today on the Overview. Pick the last 7 days, 30 days or 12 weeks to see:
  - the ordered value, how it compares with the period before, and the number of orders, average order, and cancelled and refunded value;
  - ordered value or number of orders per day (or per week). Point at or tap a bar for its numbers, or use **Show as table**;
  - **Orders by status**: the orders placed in the period, by where they stand now, cancelled ones included. Tap a status, or **View orders**, to open those orders in Orders. The list then shows only orders placed on those days, with a chip such as "Placed 29 Nov – 5 Dec"; tap its cross to see every day again;
  - **Best sellers**, by pieces or by order value, with how many units customers are still owed.

  Ordered value counts every order that isn't cancelled or refunded, at its total including delivery, on the day it was placed (Nairobi time). It's not money received: it includes orders that are still awaiting payment. (Refunds are taken off once `23` has run; see "Star ratings, refunds and cards" below.)
- Notes you add to orders and returns are for staff only. Customers see the new status, not your notes.

### Checking the SQL

`node scripts/check-admin-sql.mjs` runs migrations `01`–`24` in a temporary in-memory database and tests the admin rules: who can act, stock maths, ready-to-ship, order and return status changes, adding and editing products, phone search, the sales report and orders by status. It also tests the shopper features from `20` (order timelines, editing reviews, review pages and wishlist prices) the M-Pesa rules from `21`, cancelling unpaid orders from `22`, the ratings, refunds and card rules from `23`, and order updates from `24`. It doesn't touch your real Supabase project.

`node scripts/check-payments.mjs` runs the `payments` Edge Function against the same kind of temporary database, with a pretend Safaricom: sending a request, a paid answer, a cancelled one, a wrong callback key and a slow answer. It never contacts Safaricom.

## M-Pesa payments

Shoppers who choose M-Pesa at checkout get a payment request on their phone (an "STK push"). They enter their M-Pesa PIN there, and the order moves from **Awaiting payment** to **Processing** by itself. If they cancel or the request times out, the order page lets them try again.

M-Pesa is **off** until you switch it on. While it's off, M-Pesa orders are taken without payment, as before.

How it fits together:

- The app asks a Supabase **Edge Function** called `payments` (`supabase/functions/payments/index.ts`) to send the request. The function holds your M-Pesa keys, so they never go into the app.
- Safaricom sends the result back to that function, which saves it in the database (`supabase/21_mpesa_payments.sql`). The database checks the amount before it marks an order paid.

### 1. Get test keys from Safaricom (sandbox)

1. Create an account on the [Safaricom Daraja portal](https://developer.safaricom.co.ke) and sign in.
2. Under **My Apps**, create an app with **Lipa Na M-Pesa Sandbox** (M-Pesa Express) ticked.
3. Copy the app's **Consumer Key** and **Consumer Secret**.
4. For the sandbox, the shortcode is `174379`. Its **passkey** is shown on the Daraja **APIs → M-Pesa Express** page (the simulator fills it in for you).

### 2. Run the SQL

In the Supabase SQL Editor, run `supabase/21_mpesa_payments.sql` once, after `20`.

### 3. Add the Edge Function

1. In the Supabase dashboard, open **Edge Functions → Deploy a new function → Via Editor**.
2. Name it exactly `payments`.
3. Replace the example code with everything in `supabase/functions/payments/index.ts`, then deploy.
4. Open the function's **Details** and switch **Verify JWT** (also called "Enforce JWT verification") **off**, then save. Safaricom can't sign in, so the function checks the shopper's sign-in itself instead.

If you use the Supabase CLI instead: `supabase functions deploy payments --no-verify-jwt`.

### 4. Add the secrets

In **Edge Functions → Secrets**, add:

| Name | Value |
|---|---|
| `MPESA_ENV` | `sandbox` (later `production`) |
| `MPESA_CONSUMER_KEY` | your app's Consumer Key |
| `MPESA_CONSUMER_SECRET` | your app's Consumer Secret |
| `MPESA_SHORTCODE` | `174379` in the sandbox; your Paybill number when live |
| `MPESA_PASSKEY` | the passkey for that shortcode |
| `MPESA_CALLBACK_SECRET` | a long random password you make up (letters and numbers only, at least 20 characters). It goes into the address Safaricom answers to, so nobody else can send fake results. |

Optional:

- `MPESA_TILL_NUMBER`: only if you take payments to a **Till** (Buy Goods) rather than a Paybill. Then `MPESA_SHORTCODE` is the till's store number and this is the till number.
- `SOKONI_SECRET_KEY`: only if your project uses the new API keys and has no legacy service role key. Use a secret key (`sb_secret_…`) from **Project Settings → API Keys**. Otherwise the function uses the service role key Supabase gives it.

Supabase doesn't allow secret names starting with `SUPABASE_`; the names above are fine. The secrets stay on Supabase's servers: never put them in the app or in `.env`.

### 5. Switch it on and test

1. In the app, open **Admin → More → Payments** and switch **M-Pesa payments** on.
2. Order a cheap product, choose M-Pesa and use your own Safaricom number. A request appears on the phone.
3. Enter your PIN. Within a few seconds the order page shows **Payment received**, and in the admin the order's history lists each request with its result and receipt number.

If nothing arrives, open **Edge Functions → payments → Logs**. A missing setting is named there, for example `payments: missing settings: MPESA_PASSKEY`.

### Going live

1. On Daraja, use **Go Live** to link your own Paybill or Till to the app. Safaricom then emails the live passkey.
2. Change the secrets: `MPESA_ENV` to `production`, the live Consumer Key and Secret, your shortcode and the live passkey (and `MPESA_TILL_NUMBER` for a till).
3. Make one small real payment to check everything before telling customers.

### Good to know

- While a request is still waiting on the phone, a new one can't be sent for a minute. One order can have at most 5 requests an hour. Orders up to KSh 250,000 can be paid (M-Pesa's own limit).
- Awaiting payment orders hold their stock like any other order. See "Unpaid orders" below.
- If an order is cancelled and then paid, it stays cancelled and its admin page says **Cancelled, but paid**: refund the customer from your M-Pesa account, or restore the order.
- Cards aren't connected to a card provider. While M-Pesa is on, checkout doesn't offer cards, and once `23` has run the database refuses card orders too. While M-Pesa is off (test mode), card orders are taken without payment.

## Unpaid orders

Run `supabase/22_unpaid_orders.sql` once in the SQL Editor, after `21`. Then:

- Customers can cancel their own order while it's **Awaiting payment** (**Cancel order** on the order page). Its items go back into stock.
- Orders still awaiting payment after 24 hours can be cancelled in one go: **Admin → More → Payments → Cancel unpaid orders**.
- Neither happens while a payment request may still be on the customer's phone, so a payment can't arrive for an order just cancelled. If one ever does, the admin order page says **Cancelled, but paid**.

To cancel them automatically every hour, open **Integrations → Cron** in the Supabase dashboard (enable it if asked), then run this in the SQL Editor:

```sql
select cron.schedule('cancel-unpaid-orders', '0 * * * *', $$select public.expire_unpaid_orders()$$);
```

To stop it: `select cron.unschedule('cancel-unpaid-orders');`.

## Star ratings, refunds and cards

Run `supabase/23_ratings_refunds_cards.sql` once in the SQL Editor, after `22`. It:

- **Shows only real ratings.** The sample products came with made-up ratings and review counts. Now every product's stars come from its real reviews, and a product with none says "No reviews yet". If you run `02_seed.sql` again, run `23` again after it.
- **Takes refunds off Reports.** An order whose return is marked **Refunded** no longer counts as a sale, like a cancelled order. Reports shows the refunded value on its own line.
- **Refuses card orders while M-Pesa is on**, so nobody can skip paying by choosing card.

## Order updates

Run `supabase/24_order_updates.sql` once in the SQL Editor, after `23`. Then customers see **Account → Order updates**: when an order is paid, shipped, delivered or cancelled, and when a return is approved, declined, received or refunded. Tapping an update opens the order (or Returns).

- The Account tab shows how many updates are new. Opening Order updates clears it.
- The app checks for new updates when it's opened or brought back to the front, and each time Account is opened.
- It shows the last 90 days. Your notes on orders and returns are never shown, only the change and its time.
- These are in-app updates, not phone notifications. Phone (push) notifications and SMS need extra accounts (Expo push with Apple/Google, or an SMS provider) and can be added later.

## Building the app for the stores

The build settings are in `eas.json`. Builds run on Expo's servers (EAS), so you don't need Android Studio or Xcode.

1. Sign in: `npx eas-cli@latest login` (make a free Expo account first).
2. Test build for Android phones: `npx eas-cli@latest build --profile preview --platform android`. It makes an `.apk` you can install from the link it prints.
3. Store builds: `npx eas-cli@latest build --profile production --platform android` (or `ios`). The build number goes up by itself each time.
4. The first build asks for the app's ID, for example `com.yourname.sokoni`. Choose it carefully: it can't change once the app is in a store.

Before publishing:

- Google sign-in on phones returns to the app through the link `reactnativeapp://login`. It must be listed in Supabase under **Authentication → URL Configuration → Redirect URLs**.
- iOS store builds need an Apple Developer account; Google Play needs a Google Play developer account.
