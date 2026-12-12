# Sokoni

**A Kenyan shopping app for Android and the web, built once in TypeScript.**

[![Checks](https://github.com/briandungu/SokoniApp/actions/workflows/checks.yml/badge.svg)](https://github.com/briandungu/SokoniApp/actions/workflows/checks.yml)
[![Live web app](https://img.shields.io/badge/Live-sokonikenya.netlify.app-00C7B7?logo=netlify&logoColor=white)](https://sokonikenya.netlify.app)
[![Download for Android](https://img.shields.io/badge/Download-Android%20APK-3DDC84?logo=android&logoColor=white)](https://github.com/briandungu/SokoniApp/releases/latest/download/Sokoni.apk)
[![Case study](https://img.shields.io/badge/Case%20study-briandungu.github.io-0a58b8)](https://briandungu.github.io/work/sokoni/)

<a href="https://sokonikenya.netlify.app"><img src="docs/sokoni-home.webp" alt="Sokoni home page with search, shopping categories, flash deals and product cards" width="100%"></a>

Shoppers browse 266 products across 14 categories, catch flash deals, search, save a wishlist, check out to saved addresses, pay with M-Pesa, follow each order, request returns and leave reviews. Store staff run stock, orders, returns, payments and sales reports from an admin console in the same app.

## Features

**For shoppers**
- Catalogue with categories, search, flash deals, product options and paged reviews
- A cart that survives restarts, and checkout to saved addresses
- M-Pesa STK Push: the payment request appears on the shopper's phone and the order updates itself when they pay
- Order history with a status timeline, in-app order updates, returns with tracked status and reviews after delivery
- A wishlist that remembers the price you saved at, and light and dark themes

**For store staff**
- An overview of what needs doing, order fulfilment and phone-number search that works however the number was typed
- A product editor with photo upload, restocks and stock counts, with every stock change logged
- Return handling, payment settings and sales reports by day or week, by status and by best seller

## How it is built

```mermaid
flowchart LR
  app["Expo Router app<br/>Android + web"] --> sb["Supabase<br/>Auth · Storage"]
  app --> db[("PostgreSQL<br/>functions + row-level security")]
  app --> fn["Edge Function<br/>payments"]
  fn <--> mpesa["Safaricom Daraja<br/>M-Pesa STK Push"]
  fn --> db
```

- **The business rules live in the database.** Orders are placed by a PostgreSQL function that checks stock, prices and limits in one transaction, so a modified client cannot produce a wrong total or oversell an item.
- **Row-level security on every table.** Shoppers only ever see their own orders, addresses and reviews, and every admin action is checked again inside the database. The app never holds a service key.
- **Payments stay on the server.** The M-Pesa keys live in a Supabase Edge Function, which also receives Safaricom's callback and records the result. The database checks the amount before marking an order paid.
- **Unpaid orders don't lock stock forever.** An expiry job cancels orders left unpaid and puts their items back.
- **One codebase, two platforms.** Expo Router serves Android and the web, with web-specific pieces only where the platforms differ.

## Tech stack

| Part | Built with |
|---|---|
| App | React Native 0.88, Expo 58, Expo Router, TypeScript, React 19 |
| Backend | Supabase: PostgreSQL, Auth, Storage, Edge Functions (Deno) |
| Payments | Safaricom Daraja, M-Pesa Express (STK Push) |
| Delivery | Netlify (web), EAS Build (signed Android APK, published as a GitHub release) |

## Project layout

```
src/app/         Screens, using Expo Router file-based routing (shop, account, admin)
src/components/  Shared UI
src/lib/         Supabase client, storage and helpers
supabase/        Numbered SQL migrations and the payments Edge Function
scripts/         Checks that run the SQL and the payments function against a temporary database
docs/            Setup and operations guide
```

## Running it

```bash
npm install
npx expo start
```

Then open it in the web browser, an Android emulator or Expo Go. Setting up your own Supabase project, the shop admin, M-Pesa and store builds is covered step by step in **[docs/operations.md](docs/operations.md)**.

## Checks

```bash
npm run typecheck   # TypeScript, no emit
npm test            # every offline check in scripts/, in order
```

The checks cover the cart, addresses, wishlist, reviews, returns, order tracking and appearance settings. `check-admin-sql.mjs` runs every migration in a throwaway in-memory Postgres and tests the shop and admin rules. `check-payments.mjs` runs the payments function against a pretend Safaricom. None of them touch the real Supabase project, and GitHub Actions runs them on every push.

---

Built by [Brian Ndung'u](https://briandungu.github.io) · [LinkedIn](https://www.linkedin.com/in/brian-ndung-u-7a0a31345/)
