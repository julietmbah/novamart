# NovaMart

### Shop Smarter. Live Better.

NovaMart is a mobile-first, full-stack e-commerce portfolio project combining a premium shopping experience with a secure, maintainable application architecture. Version 1 is a single-vendor portfolio demonstration for recruiters, GitHub and learning. The deployment target is a public demo using isolated test data and Paystack test payments only, not a commercial shop accepting real orders or money.

## Project Status

**Last updated: 18 December 2026**

NovaMart is under active development. The customer storefront, authentication, database-backed shopping, test checkout, customer order/payment history and administrator dashboard are implemented. Phase 7.3 (Administrator Dashboard Analytics and KPIs) passed local verification and was committed and pushed to `feature/admin-auth-rbac` at commit `0b6fc53`. Phases 7.4.1 and 7.4.2 were committed and pushed to `feature/admin-auth-rbac` at `2a005aa` after the owner confirmed automatic filters, successful SQL execution, compilation and draft creation in the browser (22 products: 21 active and one draft). Phase 7.4.3 product editing was confirmed working by the owner; its commit/push has not yet been reported. Phase 7.4.4 prepares secure Storage-backed product image management and awaits local SQL, compile, actual upload and browser verification. The administrator feature branch still requires reviewed integration into `dev` and `staging`.

| Phase | Description | Status |
|---|---|---|
| 1 | Project foundation | Completed |
| 2 | Authentication UI | Completed |
| 3 | Database and real authentication | Implemented and integrated |
| 4 | Product catalogue and shopping cart | Implemented and integrated |
| 5 | Checkout and payment integration | Implemented — Paystack test mode only |
| 5.9 | Order confirmation and receipts | Implemented — test orders |
| 6 | Customer order and payment history | Implemented — delivery tracking follows in Phase 8 |
| 7.1 | Administrator authentication and RBAC | Implemented |
| 7.2 | Administrator portal and dashboard UI | Implemented |
| 7.2.1–7.2.2 | Loading states and persistent administrator workspace | Implemented |
| 7.3 | Administrator dashboard analytics and KPIs | Implemented — locally verified |
| 7.4.1 | Administrator product listing and automatic filters | Implemented — owner-confirmed |
| 7.4.2 | Administrator product draft creation | Implemented — owner-confirmed and pushed |
| 7.4.3 | Edit existing product information | Implemented — owner-confirmed |
| 7.4.4 | Product image upload and gallery management | Implemented in update — local verification pending |
| 7.4.5–7.4.7 | Complete administrator product management | Planned |
| 8 | Order fulfilment and delivery management | Planned — simulated deliveries |
| 9 | Security, test payment readiness and portfolio deployment | Planned |

**Current development branch:** `feature/admin-auth-rbac`.

**Current milestone:** Phase 7.4.4 — product image management.

**Next milestone after verification:** Phase 7.4.5 — product variants and pricing.

Payments, inventory processing and sales figures currently support development/test workflows. No live payment launch, production readiness or complete security audit is claimed. Additional commercial management modules are future enhancements, not requirements for the first portfolio release.

## Table of Contents

- [Features](#features)
- [Technology Stack](#technology-stack)
- [Architecture](#architecture)
- [Brand Identity](#brand-identity)
- [Application Routes](#application-routes)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Database and Authentication Setup](#database-and-authentication-setup)
- [Customer Shopping and Account Integration](#customer-shopping-and-account-integration)
- [Checkout and Payments](#checkout-and-payments)
- [Administrator Portal](#administrator-portal)
- [Phase 7.3 — Dashboard Analytics and KPIs](#phase-73--dashboard-analytics-and-kpis)
- [Phase 7.4.1 — Administrator Product Listing](#phase-741--administrator-product-listing)
- [Phase 7.4.2 — Add Products](#phase-742--add-products)
- [Phase 7.4.3 — Edit Products](#phase-743--edit-products)
- [Phase 7.4.4 — Product Images](#phase-744--product-images)
- [Code Quality and Quality Assurance](#code-quality-and-quality-assurance)
- [Git Branch Strategy](#git-branch-strategy)
- [Security](#security)
- [Development Roadmap](#development-roadmap)
- [Demonstration Products](#demonstration-products)
- [Future Scalability](#future-scalability)

## Features

### Storefront and shared interface

- Responsive public landing page, animated hero carousel, shared navbar, mobile navigation and custom favicon.
- Database-backed product catalogue, search, filtering, sorting, pagination and individual product details.
- Product and category cards with realistic photographs, image fallbacks, product variants and stock availability.
- Responsive light/dark themes, persistent theme preference, accessible controls and reusable components.
- Centralized custom styling in `src/app/globals.css` alongside Tailwind CSS.

### Customer authentication and account management

- Real Supabase Auth registration, email confirmation, resend confirmation, login, password recovery and reset.
- Branded authentication emails delivered through Brevo SMTP.
- Automatic PostgreSQL customer profile creation with restricted permissions and Row Level Security (RLS).
- Cookie-based sessions, session-refresh proxy, server-side Zod validation and protected account routes.
- Professional account dashboard, editable name and phone, verified read-only email, password visibility controls, authentication-aware navigation and sign-out.
- Guest and signed-in carts, account cart synchronization, account wishlist and server-calculated price/stock quotes.
- Protected order history and payment history, order details and re-buy workflow.

### Checkout and payments

- Guest and registered-customer checkout, delivery information, saved addresses and delivery options.
- Server-calculated order totals and delivery fees, order creation and payment status handling.
- Paystack test-mode initialization, server-side verification and signed webhook processing.
- Stock reservations, expiry and recovery handling, verified test inventory finalization and duplicate-processing protections.
- Test order confirmation and receipts, with an optional explicitly allowlisted test receipt email worker.

### Administration

- Separate administrator sign-in, access-denied experience and role-protected workspace.
- Seven database-backed administrator roles, permission-filtered navigation and server-enforced route authorization.
- Responsive dashboard with collapsible desktop sidebar, mobile drawer, profile menu and theme controls.
- Persistent navigation and content-only skeleton shimmer during requests.
- Real database-derived KPIs, sales and order charts, stock alerts, recent orders and test transactions.
- 7-, 30- and 90-day reporting filters, manual refresh and permission-specific data visibility.
- Read-only administrator product catalogue with server-side search, filtering, sorting, pagination, images, product status, variant pricing and reservation-aware stock.
- Authorized product draft creation with category and brand choices, exact naira pricing, starting inventory, input validation and creation audit events.
- Authorized editing of existing product metadata, including name, SKU, slug, descriptions, category and brand. Version checks prevent overwriting changed details, and changes are audited.
- Multiple product photo uploads, previews, descriptions, primary image selection, gallery ordering, replacement and removal using private Supabase Storage. Existing external demo photos remain supported.
- Navigation and protected placeholder pages for other future management modules; variants, pricing changes, publishing, archiving and the remaining management operations are not yet implemented.

## Technology Stack

| Technology | Purpose |
|---|---|
| Next.js App Router 16.4.6 | Full-stack framework, routing and server rendering |
| React 19.3 | User interface |
| TypeScript | Type safety |
| Tailwind CSS 4 and CSS variables | Responsive design system |
| Lucide React | Icons |
| Manrope and Inter | Heading and body typography |
| Supabase Auth and PostgreSQL | Authentication, relational database, RLS and RPCs |
| Zod | Schema and input validation |
| Brevo | Authentication email via custom SMTP |
| Paystack | Payment processing — test mode only |
| Resend | Optional allowlisted test order-confirmation email worker |
| Vercel | Planned portfolio demo hosting |
| Git, GitHub and npm | Version control and package management |

## Architecture

NovaMart uses a modular monolith built on the Next.js App Router. UI components, server actions, route handlers, validation, authorization and database access are separated into typed modules. Supabase provides hosted PostgreSQL and authentication.

### Architectural Principles

- Prefer reusable typed components and framework-native capabilities.
- Authorize protected operations on the server and enforce database isolation with RLS and restricted RPCs.
- Compute prices, stock availability, delivery fees and payment status on the server; do not trust client-supplied amounts or permissions.
- Separate client-safe configuration from privileged server-only operations.
- Provide consistent, accessible and responsive loading, success, empty and error states.
- Design for gradual expansion and measurable performance improvements.

### Current Application Structure

```text
novamart/
├── public/images/
├── scripts/
│   ├── reconcile-test-payments.mjs
│   └── send-test-order-confirmation-emails.mjs
├── src/
│   ├── app/
│   │   ├── account/
│   │   │   ├── page.tsx
│   │   │   ├── orders/
│   │   │   └── payments/
│   │   ├── admin/
│   │   │   ├── (workspace)/
│   │   │   │   ├── layout.tsx
│   │   │   │   ├── page.tsx
│   │   │   │   ├── products/
│   │   │   │   │   ├── new/
│   │   │   │   │   └── [productId]/
│   │   │   │   │       ├── edit/
│   │   │   │   │       └── images/
│   │   │   │   └── [section]/
│   │   │   ├── login/
│   │   │   └── access-denied/
│   │   ├── api/
│   │   │   ├── account/
│   │   │   ├── admin/
│   │   │   ├── auth/
│   │   │   ├── cart/
│   │   │   ├── catalogue/
│   │   │   ├── checkout/
│   │   │   ├── shopping/
│   │   │   └── webhooks/paystack/
│   │   ├── auth/
│   │   ├── cart/
│   │   ├── checkout/
│   │   ├── products/
│   │   │   └── [slug]/
│   │   ├── wishlist/
│   │   ├── login/
│   │   ├── register/
│   │   ├── forgot-password/
│   │   ├── reset-password/
│   │   ├── resend-verification/
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/
│   │   ├── account/
│   │   ├── admin/
│   │   ├── auth/
│   │   ├── cart/
│   │   ├── catalogue/
│   │   ├── checkout/
│   │   ├── ui/
│   │   └── wishlist/
│   ├── lib/
│   │   ├── admin/
│   │   ├── auth/
│   │   ├── cart/
│   │   ├── catalogue/
│   │   ├── checkout/
│   │   ├── shopping/
│   │   └── supabase/
│   └── proxy.ts
├── supabase/
│   ├── migrations/
│   └── seeds/
├── tests/
├── .gitignore
├── next.config.ts
├── package.json
├── package-lock.json
├── tsconfig.json
└── README.md
```

The tree highlights the main modules, not every source file. The `(workspace)` route group does not change the published administrator URLs. Do not create duplicate administrator page files outside that route group.

## Brand Identity

NovaMart uses a premium Ocean Teal, Warm Ivory, Charcoal, Seafoam and Soft Coral design system.

### Brand Colours

| Element | Light mode | Dark mode |
|---|---|---|
| Primary | `#0F766E` | `#2DD4BF` |
| Background | `#F9FAF7` | `#101F1D` |
| Surface | `#FFFFFF` | `#1B302C` |
| Foreground | `#20312F` | `#F3F7F5` |
| Secondary text | `#647570` | `#A9C0B9` |
| Borders | `#DCE7E3` | `#35504A` |
| Seafoam | `#E4F3EF` | `#253D37` |
| Accent Coral | `#F28B70` | `#F28B70` |

### Typography

| Font | Purpose |
|---|---|
| Manrope | Headings and prominent labels |
| Inter | Body text, navigation, descriptions and forms |

### Design Principles

- Professional, mobile-first layouts with comfortable spacing and readable typography.
- Consistent branding across public, authentication, shopping, account and administrator pages.
- Realistic photographs, smooth transitions and restrained animations.
- Accessible focus states and touch-friendly controls.
- Actual loading spinners or skeleton shimmer during pending operations, with understandable error messages. The administrator sidebar and header must remain visible and stable; only page content shimmers. Avoid artificial loading delays and decorative ellipses or unnecessary truncation of UI text.
- Shared design tokens and custom CSS in `src/app/globals.css`; no separate page-specific custom stylesheets.

## Application Routes

### Customer and public pages

| Route | Purpose |
|---|---|
| `/` | Landing page |
| `/products` | Main shopping catalogue |
| `/products/[slug]` | Product details and variant selection |
| `/cart` | Shopping cart |
| `/wishlist` | Signed-in customer wishlist |
| `/checkout` | Guest or registered-customer checkout |
| `/checkout/payment` | Payment callback, status and receipt flow |
| `/register`, `/login` | Customer registration and login |
| `/forgot-password`, `/reset-password` | Account recovery |
| `/resend-verification` | Resend email confirmation |
| `/auth/confirm`, `/auth/verified`, `/auth/verification-failed` | Verification handlers and results |
| `/auth/recovery`, `/auth/recovery/failed`, `/auth/reset-password` | Recovery handlers and reset flow |
| `/account` | Protected customer account/profile |
| `/account/orders` | Protected customer order history |
| `/account/payments` | Protected customer payment history |

The customer-facing reset entry point is `/reset-password`. Successful ordinary customer sign-in defaults to `/products`; supported return paths must be validated as safe internal destinations. Guests can browse, add products to the cart and use guest checkout.

### Administrator pages

| Route | Purpose |
|---|---|
| `/admin/login` | Administrator sign-in |
| `/admin/access-denied` | Unauthorized access feedback |
| `/admin` | Role-protected dashboard and analytics |
| `/admin/products` | Role-protected product listing and Add product entry point |
| `/admin/products/new` | Role-protected product draft creation |
| `/admin/products/[productId]/edit` | Role-protected existing product metadata editing |
| `/admin/products/[productId]/images` | Role-protected product upload and image gallery management |
| `/admin/[section]` | Role-protected remaining planned management modules |

The module slugs are `products`, `categories`, `inventory`, `orders`, `payments`, `customers`, `promotions`, `shipping`, `reviews`, `administrators`, `audit`, `reports` and `settings`. The products route now provides a functional listing, draft creation, metadata editing and photo management workflow; navigation availability does not imply that the other modules are operational.

### Server API routes

| Endpoint | Responsibility |
|---|---|
| `/api/auth/status` | Customer authentication status |
| `/api/shopping` | Account cart and wishlist |
| `/api/cart/quote` | Authoritative cart pricing and availability |
| `/api/catalogue/availability` | Catalogue availability |
| `/api/checkout/customer` | Checkout customer details |
| `/api/checkout/shipping` | Delivery options and fees |
| `/api/checkout/orders` | Order preparation |
| `/api/checkout/payment/start` | Test payment initialization |
| `/api/checkout/payment/verify` | Server-side test payment verification |
| `/api/checkout/receipt` | Authorized test receipt |
| `/api/webhooks/paystack` | Signed test payment events |
| `/api/account/orders`, `/api/account/payments` | Owner-authorized history |
| `/api/admin/session` | Administrator session status |
| `/api/admin/products/[productId]/images` | Authorized upload and gallery mutations |
| `/api/catalogue/images/[productId]/[fileName]` | RLS-protected delivery of uploaded images |

Dashboard analytics and product listing use the authenticated Supabase RPCs `admin_dashboard_analytics` and `admin_list_products` on the server, not separate public analytics or administration listing APIs.

## Getting Started

### Prerequisites and development environment

- Node.js 24 recommended (verified version: 24.22.0); Node 22.15+ or 24+ is needed for the administrator navigation regression test.
- npm (previously used: 11.19.1), Git and a code editor such as VS Code.
- A separate Supabase development project, with test accounts and demo data.
- Paystack test credentials for checkout verification; no live payment keys.
- Windows PowerShell commands are used below.

### Fresh installation

```powershell
git clone https://github.com/julietmbah/novamart.git
cd novamart
git switch feature/admin-auth-rbac
npm ci
```

Use the appropriate branch for the milestone under test. Once changes are integrated, use the relevant integration branch instead. Configure the environment and apply the database migrations described below before starting the application.

```powershell
npm run dev
```

Open [http://localhost:3001](http://localhost:3001). Administrator login is available at [http://localhost:3001/admin/login](http://localhost:3001/admin/login).

### Production build (local verification)

```powershell
npx next typegen
npm run lint
npx tsc --noEmit
npm run build
npm run start
```

The existing npm scripts use port 3001. Stop the development server before starting the optimized build. Running a successful local production build is not a live deployment.

### Applying incremental updates

1. Stop all NovaMart servers. Check the active feature branch and review the working tree.
2. Back up affected files or commit a verified checkpoint without secrets.
3. Extract an update archive into a temporary directory and review its contents; copy only the listed new or modified files into the existing project root. Use literal paths for route group and dynamic segment folder names in PowerShell.
4. Merge changes into `src/app/globals.css` and `README.md` if they have newer local edits. Never overwrite environment files or remove unrelated routes.
5. Apply only new, unapplied database migrations in timestamp order. Do not rerun recorded migrations or seeds.
6. Run the relevant regression tests, type generation, lint, TypeScript, build and browser checks before committing.

When upgrading from the pre-7.2.2 administrator layout, the dashboard and dynamic module pages move from `src/app/admin/page.tsx` and `src/app/admin/[section]/page.tsx` to `src/app/admin/(workspace)/`. Back up and remove only those old duplicates after verifying the replacement files exist; leave `src/app/account/page.tsx`, administrator login and access-denied pages intact. Existing installations already on 7.2.2 or 7.3 do not need to repeat the move.

All installation instructions, project progress, migration notes, verification procedures and roadmaps are maintained in this root README. Future update packages should include only new or modified project files; no separate phase-specific INSTALL.md is needed.

## Environment Variables

Use a local ignored `.env.local` file. If a tracked `.env.example` is available in your checkout, copy it only if `.env.local` does not exist. Otherwise create the file and use the placeholders below.

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
```

The publishable key is intended for client use with appropriate database policies. Never replace it with a privileged secret or service-role key.

### Development test checkout

The following additional settings are server-only. Enable test features only on an isolated development project after applying the applicable migrations and configuring delivery rates.

```dotenv
SUPABASE_SERVICE_ROLE_KEY=your-development-service-role-key
PAYSTACK_SECRET_KEY=your-paystack-test-secret-key
NOVAMART_PAYMENT_CALLBACK_URL=http://localhost:3001/checkout/payment
NOVAMART_ENABLE_ORDER_PREPARATION=false
NOVAMART_ENABLE_TEST_PAYMENTS=false
NOVAMART_ENABLE_TEST_INVENTORY=false
NOVAMART_ENABLE_TEST_WEBHOOKS=false
PAYSTACK_WEBHOOK_SIGNING_SECRET=your-configured-webhook-signing-secret
NOVAMART_ALLOW_LEGACY_TEST_WEBHOOK_SIGNATURE=false
```

Change the relevant feature flags to `true` for the intended development test. The payment server requires a Paystack secret beginning with `sk_test_`. Verify the webhook signature configuration against the actual development endpoint; leave the legacy-signature compatibility flag disabled unless deliberately needed for a reviewed test. The callback must use the `/checkout/payment` route with HTTPS or local loopback HTTP.

Do not expose privileged credentials to client-side code or use a `NEXT_PUBLIC_` prefix for them. Do not commit tunnel credentials, authentication tokens, customer information or populated environment files.

### Optional test receipt email worker

Authentication email continues to use Brevo SMTP. The separate test receipt worker uses Resend and requires explicit enablement and an exact recipient allowlist:

```dotenv
NOVAMART_ENABLE_TEST_RECEIPT_EMAILS=false
NOVAMART_TEST_RECEIPT_EMAIL_ALLOWLIST=
NOVAMART_RECEIPT_EMAIL_FROM=
RESEND_API_KEY=
```

Only enable this worker with controlled test recipient addresses, a verified sending identity and test payments/inventory enabled. It must never send unattended live order email.

### Secret checks

```powershell
git check-ignore -v .env.local
git ls-files .env.local
```

The second command should return no tracked file. Keep any example environment file limited to placeholders.

## Database and Authentication Setup

### Migrations

Use your established Supabase migration workflow or execute complete migration files individually in the development project's SQL Editor. On a fresh development database, apply these files in timestamp order from `supabase/migrations/`:

- `20261129000100_create_customer_profiles.sql`
- `20261204000100_create_product_catalogue.sql`
- `20261204000300_create_product_variants.sql`
- `20261204000600_create_customer_shopping.sql`
- `20261207000100_create_checkout_foundation.sql`
- `20261208000100_manage_customer_addresses.sql`
- `20261209000100_manage_delivery_options.sql`
- `20261209000200_create_checkout_order.sql`
- `20261209000300_initialize_test_payments.sql`
- `20261209000400_verify_test_webhooks.sql`
- `20261211000100_reserve_test_inventory.sql`
- `20261217000100_checkout_test_receipts.sql`
- `20261217000200_customer_order_history.sql`
- `20261217000300_customer_payment_history.sql`
- `20261217000400_admin_rbac.sql`
- `20261218000100_admin_dashboard_analytics.sql`
- `20261218000200_admin_product_listing.sql`
- `20261218000300_admin_create_product_draft.sql`
- `20261218000400_admin_edit_product_info.sql`
- `20261218000500_admin_product_images.sql`

These migrations establish customer profiles, catalogue and variants, account shopping, checkout and addresses, delivery, orders, test payments, webhooks, test inventory reservations, receipts, customer history, administrator RBAC, dashboard analytics, the administrator product listing, secure product draft creation, product metadata editing and private Storage-backed image management.

For an existing database, apply **only** migrations not already applied. Never blindly rerun historical migrations on a populated environment. Maintain migration history and back up data before schema changes.

### Demo data and delivery configuration

The optional files under `supabase/seeds/` are for development catalogue data, not production inventory:

- `20261204000200_seed_demo_catalogue.sql`
- `20261204000400_seed_demo_variants.sql`
- `20261204000500_seed_demo_colours.sql`

On a fresh development database, run the seeds after the required product catalogue and variant schema migrations, following their timestamp order. Do not reseed an existing catalogue unnecessarily. Development-only shipping examples and delivery-rate scripts are in `tests/checkout-demo-shipping.sql` and `tests/checkout-delivery-rates.demo.sql`; review their contents and use test rates only.

### Authentication and email setup

- Enable Supabase email authentication, customer registration and required email confirmation.
- Configure the local Site URL as `http://localhost:3001` and allow the intended confirmation and recovery destinations.
- Configure Brevo custom SMTP in Supabase Auth settings with a verified sender and branded templates.
- Confirmation template destination: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`.
- Recovery template destination: `{{ .SiteURL }}/auth/recovery?token_hash={{ .TokenHash }}&type=recovery`.
- Keep SMTP credentials in the Supabase dashboard, not in source code. Use an authenticated sending domain and HTTPS URLs for an approved production environment.
- Review confirmation, recovery, expiry, resend behaviour and inbox placement using test accounts.

## Customer Shopping and Account Integration

### Behaviour and security

- Guests retain browser-local items. The old `novamart-cart-v1` data is migrated into `novamart-guest-cart-v2` without reseeding. Existing browser carts cannot be retrospectively attributed to a user; the first verified account that signs in receives the guest cart.
- Verified accounts persist product IDs, variant IDs and quantities, plus saved product IDs, in `customer_shopping`. No client-supplied price is saved. Database RLS permits reading only the owning account. All writes use an authenticated, ownership-checked RPC with a per-account row lock. Direct client table writes are revoked. Merge tokens protect against repeated imports, including retries after a lost response.
- Guest quantities are added to existing matching variants, capped by available stock and the existing 99-unit/50-line limits. Unavailable guest selections are skipped; existing account selections are retained, including selections that subsequently become unavailable. The UI reports adjusted merges. Wishlist limit is 100 unique products; wishlist requires sign-in and is product-level rather than variant-level.
- Account changes update the local store immediately after confirmed writes. Other active devices refresh every 15 seconds and on focus, visibility or reconnect; no realtime publication or WebSocket is required. This is online, eventual synchronization, not an offline queue. Modern browsers use Web Locks for guest-cart operations across tabs; browsers without Web Locks fall back to uncoordinated local storage writes.
- Sign-out clears the in-memory account snapshot. A signed-in customer's cart is not copied into the guest cart. Auth events notify other tabs. Account mutations carry the expected account ID and the server verifies it independently. Recovery pages do not import guest carts.
- If the shopping API is unavailable the UI presents a retry state instead of silently treating the user as a guest. After a failed or timed-out write, check the refreshed state before retrying; ordinary add operations are not idempotent across manual retries.
- `/wishlist` provides add/remove, product details, selection and add-to-cart actions. Guest wishlist actions go to login. The existing sign-in redirect to `/products` is preserved. The mobile navigation and desktop account dropdown expose the wishlist.
- Cart and wishlist actions do not reserve stock. The separate Phase 5 test checkout workflow handles stock reservations and finalization. Verify mutation origin checks on the actual production host/reverse proxy during deployment.

### Shopping regression and acceptance checklist

Use two verified test accounts in a development database and two separate browser profiles/devices. Do not use real customers for destructive tests.

1. Add a base product and a specific variant as a guest; reload and confirm persistence. Sign into account A with an existing cart, and confirm matching quantities merge once. Reload twice; no duplication. Check stock-limited and unavailable guest items.
2. Add, decrement, increment and remove items in account A. Confirm the navbar count and order summary match. Verify current database prices and stock are displayed, and out-of-stock increases fail.
3. Sign into A in a second browser. Confirm both devices converge within approximately 15 seconds while visible or immediately after focus/refresh. Try concurrent adds, stale quantity changes and removals.
4. Save and remove favourites from the shop and details page; verify `/wishlist`, reload and second-device synchronization. Try a variant product and an out-of-stock product.
5. Sign out; the account cart and wishlist must disappear locally. Sign into B and confirm A's cart/wishlist are absent. Return to A and verify its original records are intact. Try this in another tab too.
6. As account B, attempt a direct SELECT on A's row using the browser Supabase client; expect zero rows. Attempt a direct INSERT/UPDATE/DELETE on `customer_shopping`; expect permission denied. Attempt `mutate_customer_shopping` with `p_user` set to A's ID; expect permission denied. Repeat with anonymous session; no access. Try malformed action/quantity and cross-origin POST requests; expect rejection. Do not use service-role credentials for RLS checks.
7. Disconnect network during merge and retry after reconnecting. Confirm guest data is retained until confirmed and imported no more than once. Check API-failure UI and logout during synchronization.
8. Verify light/dark mode, mobile/tablet/desktop navigation, card heights, wishlist heart placement, dropdown keyboard escape/outside-click, empty states, skeletons and no horizontal overflow.

Run `node tests/shopping-store.mock.mjs` for mocked client-store regressions. The account history and re-buy workflows should also be checked with distinct verified test accounts; another customer's order/payment records must never be disclosed.

## Checkout and Payments

### Development workflow

1. Configure test credentials, delivery options and the appropriate test feature flags.
2. Add available products to the cart and complete checkout as a guest and as a verified customer.
3. Confirm addresses, delivery rates, stock and totals against the database. Monetary values are handled as integer kobo.
4. Initialize payment through Paystack's test environment and return to `/checkout/payment`.
5. Confirm that server-side verification checks the expected reference, amount, currency and payment result. Webhooks must be authenticated; a redirect or browser-supplied success value alone must not mark an order paid.
6. Verify pending and failed attempts, reservation expiry, fresh attempts, retries, duplicate webhook processing and inventory finalization. An uncertain payment must not automatically create a second charge.
7. Check the confirmed test receipt and order/payment history. Verify ownership isolation and guest receipt access.

For webhook tests, expose only the intended development webhook endpoint via an approved HTTPS tunnel and configure the corresponding test webhook in Paystack. Do not expose unrelated local routes or include tunnel credentials in Git.

### Test operations

Run the reconciliation script only from a trusted development machine with test configuration:

```powershell
node --env-file=.env.local scripts/reconcile-test-payments.mjs
```

It checks up to 50 pending/initialized test attempts connected to the configured development database and records verified successes; it does not initialize a new payment.

After deliberately enabling the optional test email worker and setting the allowlist and sender, run:

```powershell
node --env-file=.env.local --experimental-transform-types scripts/send-test-order-confirmation-emails.mjs
```

The worker claims eligible test jobs, uses idempotency keys and records their outcomes. Email failure does not undo an already confirmed order.

### Current limitations

Only test-mode Paystack processing is supported. Real settlements, refunds, production inventory operations, live order fulfilment and production email automation require additional implementation and testing. Never ship goods or infer real revenue from the test data.

## Administrator Portal

### Phase 7.1 — Administrator authentication and RBAC

Administrator accounts use Supabase Auth, with verified email and active administrator membership required. Administrator membership and permissions are maintained in the private `novamart_admin` schema, not in client-controlled profile metadata.

The `20261217000400_admin_rbac.sql` migration provides administrator membership, role permissions, a sign-in audit table and restricted RPCs including `admin_session`, `admin_has_permission` and `admin_record_signin`.

| Role | Assigned capabilities |
|---|---|
| `super_admin` | All defined permissions (wildcard) |
| `store_admin` | Dashboard, products, inventory, orders, customers, reports |
| `product_manager` | Dashboard, products, inventory |
| `order_manager` | Dashboard, order management |
| `finance_manager` | Dashboard, payments, reports |
| `customer_support` | Dashboard, customer read, order read |
| `analyst` | Dashboard and aggregate reports |

These are permission assignments, not a claim that every management workflow has been implemented. Only super administrators receive the wildcard permission.

For initial development access, create or identify a dedicated verified Auth user. A trusted database operator provisions the membership in `novamart_admin.members` with the correct Auth user UUID, role and active status. Do not allow self-registration as an administrator or perform the assignment from an untrusted client. Never publish a real administrator's UUID, email or credentials in documentation. Production administrators must use private, controlled mailboxes and MFA when the production enforcement is implemented.

### Phase 7.2 — Administrator interface

- Professional split-screen login with password visibility, recovery, loading and errors.
- Dashboard, collapsible desktop sidebar, mobile drawer, theme toggle and account menu.
- Permission-filtered module navigation and consistent access-denied feedback.
- Ordinary customers cannot become administrators through customer sign-in or by directly visiting an administrator route.
- Password recovery uses the shared customer recovery route; return to `/admin/login` after completing the recovery flow.

### Phase 7.2.1–7.2.2 — Loading and persistent workspace

The authorized sidebar and header live in `src/app/admin/(workspace)/layout.tsx`. Every protected page independently validates the session and applicable permissions. Login and access-denied pages stay outside this shared layout.

Only the main page content uses skeleton shimmer while data is pending. The existing sidebar/header remain mounted and preserve their navigation state. Initial authorization displays a neutral status message, not a simulated administrator shell. No artificial delay is added to force a skeleton to appear.

### Browser access checks

- As a signed-out visitor, open `/admin` and `/admin/products`; expect the administrator sign-in flow.
- As a verified ordinary customer, visit the same direct URLs; expect access denial.
- Sign in as the development super administrator, verify role and permissions, theme, sidebar and mobile drawer, and test sign-out.
- With limited-role test accounts, verify forbidden links remain hidden and direct unauthorized module URLs are denied on the server.
- Collapse the sidebar and navigate between dashboard and modules. Only content may shimmer and the sidebar state should remain stable.
- Verify customer account, catalogue and shopping routes remain unaffected.

## Phase 7.3 — Dashboard Analytics and KPIs

### Implemented data and behavior

The dashboard reads actual development database records rather than placeholder or fabricated metrics. The period filter supports 7, 30 and 90 calendar days including today, using the Africa/Lagos time zone. A manual refresh reloads current results.

| Metric | Definition |
|---|---|
| Confirmed test sales | Sum of eligible paid order totals in NGN, once per order, by paid time; requires finalized inventory and a matching verified successful Paystack test payment |
| Total orders | NGN checkout orders created in the selected period, including unpaid orders |
| Order status breakdown | Current statuses of orders created in the period |
| Customers | Verified customer profiles excluding administrator members; total is a current snapshot, with new customers for the selected period |
| Active products | Current active catalogue products |
| Inventory alerts | Current sellable base/variant SKU availability after unexpired held reservations; low/out-of-stock counts and up to eight prioritized alerts |
| Recent orders | Up to eight orders in the selected period |
| Recent test transactions | Up to eight Paystack test payment attempts in the selected period |

Test sales include delivery fees and exclude review-required, cancelled/expired, refunded or partially refunded records. They represent simulated gross order value, **not settled revenue, actual sales proceeds, net revenue or profit**. Product and inventory counts are current snapshots and need not change when the date filter changes. Product thresholds apply to individual variants according to existing checkout availability semantics.

The dashboard uses responsive charts, legitimate zero states, error/retry feedback and content-only loading. An unavailable, unauthorized or invalid analytics response must show an error, not invented values or zeros.

### Authorization and data minimization

All dashboard analytics require `dashboard.read`. The SQL RPC independently verifies the caller's permission and returns only authorized data.

| Permission | Analytics access |
|---|---|
| `reports.read` | Aggregate analytics, not detailed records by itself |
| `orders.read` or `orders.manage` | Order detail previews and relevant order aggregates |
| `payments.manage` | Recent test payment attempts and relevant financial aggregates |
| `products.manage` or `inventory.manage` | SKU alerts and relevant catalogue/inventory aggregates |
| `customers.read` | Customer counts |
| Super administrator wildcard | All permitted dashboard data |

Analytics use the authenticated Supabase user session, not a service-role client. The restricted, read-only `admin_dashboard_analytics` RPC uses a fixed search path and checks role permissions independently of the page. The server validates the response and permitted projection. Contact details, checkout keys, authorization URLs, guest tokens and provider transaction IDs are not returned by this dashboard.

### Installation and verification

Phase 7.3 builds upon the working Phase 7.2.2 workspace layout. It does not require new credentials, dependencies, route moves, seed changes or modifications to checkout/payment/inventory processing.

For an installation that has not yet received Phase 7.3:

1. Confirm `src/app/admin/(workspace)/layout.tsx` exists and follow the incremental update procedure above.
2. In the development Supabase SQL Editor, execute the complete contents of `supabase/migrations/20261218000100_admin_dashboard_analytics.sql` once. This creates the read-only analytics RPC.
3. Run the complete `tests/admin-dashboard-analytics.verify.sql` script in the same development database. Use a verified development super administrator and an ordinary customer; limited existing roles are also checked. Expect successful completion with no result rows and a PASS notice where available. The verifier does not change business data.
4. Run the administrator regression and compilation checks below.
5. Verify the live dashboard in the browser.

### Browser acceptance checklist

- Verify that the dashboard displays database-derived values and the Paystack test-mode context.
- Select 7, 30 and 90 days; confirm totals and charts against the SQL verifier. Check manual refresh.
- Review order statuses, inventory counts and alert quantities, latest orders and latest test attempts.
- Check that zero values represent successful queries and an empty dataset, not a failed request.
- Verify dark/light themes, responsive layout and content-only shimmer; sidebar and header remain persistent.
- Verify denied customers, limited-role data projections and unchanged customer checkout/order/payment history.

## Phase 7.4.1 — Administrator Product Listing

### Functionality

Open `/admin/products` using an authorized administrator account. The dashboard Products card now links to the implemented catalogue instead of a planned-module placeholder.

- Real development database records, including active, draft and archived products.
- Catalogue-wide product status counts; filtered result counts are displayed separately.
- Case-insensitive literal search across name, parent SKU, variant SKU, brand and slug. Search input is limited to 100 characters; wildcard characters are not interpreted as patterns.
- Automatic search: results update 300 ms after the administrator stops typing. Category, product status, stock, sorting and page-size selections update immediately, with no Apply filters button. All filters stay combined and reset pagination to page one. Clear filters resets the form and results; Refresh list reloads the current results.
- Inactive categories are labelled hidden. Administrator-facing interface wording is kept clear and avoids unnecessary database terminology.
- Sort by recent update, creation date, name, minimum effective price or available units. Stable ID tie-breaking prevents overlap between pages with unchanged data.
- Server-side pagination with 10, 20 or 50 products per page; out-of-range valid pages clamp to the last page. Changing filters resets to the first page.
- Product photograph/fallback, names/SKUs, brand, category, subcategory, effective price, stock, variant count, publication status and Africa/Lagos update date. Storefront links appear only for published products.
- Empty results and loading/error states, a manual refresh and content-only skeleton shimmer. Sidebar/header remain mounted on navigation.

### Pricing and inventory semantics

Base products use their own price and inventory. Variant products use active variants only for price range and availability; parent stock is not added. The price range includes all active variants, even variants that are out of stock. A product with no active variants displays no active variant price and zero available units.

Available units subtract unexpired held reservations separately for each SKU, clamped to zero. Product stock state is out of stock when no units are available; low stock when at least one active SKU is at or below the parent low-stock threshold but some units remain available; otherwise in stock. This may classify a product with an unavailable variant as low stock even when another variant has sufficient stock. Stock values for draft or archived products describe inventory, not storefront visibility.

### Authorization and scope

Both `dashboard.read` and `products.manage` are required on the server page and independently in the restricted `admin_list_products` RPC. The existing super administrator, store administrator and product manager roles can access the listing. Other roles and ordinary customers cannot access unpublished catalogue records through this RPC.

The Phase 7.4.1 listing function is read-only, validates input, uses fixed SQL and a pinned search path, and returns only list fields. It introduces no service-role client, direct table grants or storefront RLS changes. Product draft creation, metadata editing and image management are introduced separately in Phases 7.4.2–7.4.4; other mutations remain future phases.

### Installation

1. Confirm Phase 7.3 is working and committed (checkpoint `0b6fc53`), then stop the running server and review the incremental update ZIP.
2. Extract the new/modified files into the existing NovaMart root. Merge any local CSS or README edits. No route deletions, dependency changes, new credentials, seeds or environment variables are necessary.
3. In the development Supabase SQL Editor, execute the entire `supabase/migrations/20261218000200_admin_product_listing.sql` file once, after the preceding migrations.
4. Execute the entire `tests/admin-product-listing.verify.sql` file in the same development database. The read-only verifier checks grants, source counts, price and stock calculations, search, filters, pagination, existing administrator roles and customer denial. It requires one active verified super administrator and one verified ordinary customer. Expect successful completion and a PASS notice where available.
5. Run these checks from the NovaMart root:

```powershell
npx next typegen
node tests/admin-rbac.mock.mjs
node tests/admin-navigation.mock.mjs
node tests/admin-loading.mock.mjs
node tests/admin-analytics.mock.mjs
node tests/admin-products.mock.mjs
npm run lint
npx tsc --noEmit
npm run build
npm run dev
```

### Browser acceptance checklist

- Sign in as the development super administrator and open Products. Verify actual records, summary counts, images/fallbacks, status and variant prices.
- Type a product name, parent SKU, variant SKU or brand and wait briefly for results without pressing a button. Confirm focus stays in the search field. Select category, product status and stock filters, change sorting and page size, and confirm each applies immediately. Test combining a typed search with a selection, clearing filters, no-match results, and browser back/forward. Refreshing an unchanged list preserves the current page.
- Change the page size and move between pages. Check previous/next boundaries and URL preservation when returning with the browser back button.
- Compare available units to development inventory/reservations, including a multi-variant product; do not change inventory in this phase.
- Confirm collapse state and navigation persist while product content loads, with no fake loading delays or sidebar shimmer. Check mobile horizontal table scroll, keyboard navigation and both themes.
- Verify an ordinary customer and any unauthorized limited administrator cannot access `/admin/products` directly. If a store administrator or product manager test account exists, verify it can access the listing.
- Check the dashboard analytics, storefront catalogue, cart, checkout and customer-account routes for regressions.

### Verification status

The initial product listing was owner-confirmed with 21 products in the development database. The subsequent automatic-filter and plain-language update was also confirmed working by the project owner. Phase 7.4.1 is accepted locally and was committed and pushed together with Phase 7.4.2 at `2a005aa`.

The five administrator Node regression files and eight independent checkout/receipt/customer-history regression files passed in the preparation workspace. Full dependency installation and dependency-based regression tests were blocked by an unavailable offline npm package; Next.js compilation, lint, TypeScript, live SQL execution, browser/visual acceptance and actual data comparisons must be verified locally. The update does not perform a GitHub push or change a live database. Only mark the milestone complete and commit it after successful local verification.

## Phase 7.4.2 — Add Products

### Functionality

Open Products in the administrator workspace and select **Add product**, or navigate to `/admin/products/new`.

- Product name, unique product code (SKU), readable web address (slug), optional brand, optional short description and required full description.
- The web address is suggested from the product name and can be edited. A Use name button restores the suggestion.
- Select an active category; the optional subcategory list shows only active subcategories belonging to that category and clears when the category changes.
- Brand suggestions are drawn from existing products; a new brand name can also be typed. Dedicated brand management is a future enhancement; existing catalogue categories and brand inputs are sufficient for the portfolio release.
- Selling price and optional higher original price are entered in NGN and converted exactly to integer kobo. Prices range from ₦0.01 to ₦21,474,836.47; stock and low-stock alert quantities are nonnegative integers.
- Save draft creates a base product with no images or options. The administrator sees success feedback and can open the Drafts filter or add another product.
- Errors are explained beside the relevant fields; input is retained when validation fails. Submitting disables the form while saving, and the database prevents duplicate product codes and web addresses.
- Responsive, readable form layout, light/dark mode support, keyboard-accessible controls, existing administrator shell and content-only loading skeleton.

The product always starts in the **draft** state. Featured/new-arrival flags and variant mode start false. Draft products are hidden from customers under existing storefront RLS. Product editing is available in Phase 7.4.3 and the Add images action opens Phase 7.4.4 after a successful draft creation. Variants, pricing changes, publication, archival and stock adjustment continue in later milestones; no inactive feature buttons are presented.

### Authorization and validation

The server route, server action and restricted database functions all require both `dashboard.read` and `products.manage`. Existing verified Super Administrator, Store Administrator and Product Manager accounts have the necessary permissions; ordinary customers and other limited roles do not.

The read-only function `admin_product_form_options()` returns only active categories, matching active subcategories and up to 200 existing brand suggestions. The write function `admin_create_product_draft(...)` accepts only validated draft fields, enforces category membership, requires positive integer kobo prices and a higher optional original price, normalizes the SKU/slug and checks existing product and variant codes case-insensitively. An advisory transaction lock serializes concurrent creation of the same normalized SKU, and the existing unique product constraints enforce SKU/slug uniqueness. Future SKU write functions must follow the same lock convention; privileged database operators should not bypass the validation.

The function inserts a draft with fixed NGN currency and records an audit event `product_draft_created:<product UUID>` with the verified actor in the same transaction. It uses the signed-in user's session, not a service-role client. No direct table write grants, storefront RLS changes or public listing modifications are introduced.

### Installation and verification

1. Confirm the Phase 7.4.1 automatic-filter update is working, then save a Git checkpoint before extracting the new update archive. Stop the running server.
2. Extract the update's new and changed files into the existing project root. There are no dependency, environment, seed or route-removal changes. The portfolio-roadmap edition also updates the planned module labels to match Phases 8 and 9, without changing administrator permissions or existing product creation functionality.
3. If not already applied, execute the complete contents of `supabase/migrations/20261218000300_admin_create_product_draft.sql` in the development Supabase SQL Editor, after the previously applied migrations. If already applied successfully, skip this migration and run the verification below.
4. Execute the complete contents of `tests/admin-product-create.verify.sql` in the same development SQL Editor as an operator with permission to test existing roles. The verifier requires an active category, verified ordinary customer and verified active super administrator. It creates temporary verification drafts inside an explicit transaction, checks exact values, duplicate code/address protection, invalid categories, existing role access, audit events and storefront isolation, and ends with ROLLBACK. All verification product and audit rows are rolled back; identity sequence gaps are possible. If a statement raises an error, run ROLLBACK before retrying. Never execute only the creation portions of the test file.
5. Run the local verification commands:

```powershell
npx next typegen
node tests/admin-rbac.mock.mjs
node tests/admin-navigation.mock.mjs
node tests/admin-loading.mock.mjs
node tests/admin-analytics.mock.mjs
node tests/admin-products.mock.mjs
node tests/admin-product-create.mock.mjs
npm run lint
npx tsc --noEmit
npm run build
npm run dev
```

### Browser acceptance checklist

- Open Products and select Add product. The sidebar and header remain stable; the loading skeleton affects page content only.
- Type a name and confirm the suggested web address; edit it manually, then use Use name to reset it.
- Select categories and verify that the subcategory options update and a previous subcategory is cleared.
- Complete a development-only example using an unused product code and valid price/stock. Save the draft. Confirm the success message, select View drafts, and find the product by its name/code.
- Attempt the same SKU on a different web address and the same web address with a different code. Both must be rejected without another product being created. Test original price below selling price, a negative quantity and required inputs.
- Confirm the saved draft is absent from the customer storefront and its direct public product URL. Confirm that a customer and unauthorized limited roles cannot access the Add product route or create an administrator draft.
- Check Cancel, Add another product, keyboard navigation, mobile widths, dark mode, existing automatic filters and product listing.
- Only commit the Phase 7.4.2 change after the database verifier, application checks and browser acceptance pass. Do not publish a development test product.

### Verification status

The six administrator Node regression files passed in the preparation workspace and on the owner's computer. The owner reported successful route generation, ESLint, TypeScript and optimized build (44 generated pages), successful SQL execution, and confirmed that Classic Wireless Headphones (NM-TEST-001) saved as a draft and appeared in the administrator list. The remainder of the browser checklist and any unreported negative-path checks should be covered in regression testing. Phases 7.4.1 and 7.4.2 were committed and pushed at `2a005aa`.

## Phase 7.4.3 — Edit Products

### Functionality

Open Products and select **Edit product** under the product name. The editor uses the immutable product UUID, not its editable public web address. It works with draft, active and archived products.

- Existing product name, code (SKU), web address, descriptions, category, subcategory and brand are prefilled.
- Renaming does not automatically change the existing web address. Use name explicitly generates a new address. Existing shared links may stop working if an active product address changes; redirects for old addresses are not implemented.
- Subcategory choices follow the selected category; changing category clears the prior subcategory. An unavailable existing category/subcategory must be corrected before saving.
- Clear success/error feedback, keyboard-accessible inputs, responsive theme support, and content-only skeleton shimmer with the existing sidebar/header.
- Price, original price, stock, images, variant options, featured flags and publication status are deliberately outside this edit form. Existing values are preserved. Changes to active product metadata are reflected in the storefront; draft and archived products remain unpublished.

### Authorization and consistency

The server page, server action and database functions independently check administrator permissions. `admin_get_product_for_edit(uuid)` reads only editable fields, status and a version token. `admin_update_product_info(...)` accepts a fixed whitelist of metadata fields and requires the version token from the original form. It locks the product row before comparing the token, rejecting stale edits to metadata/status instead of overwriting them. Stock and price changes do not invalidate the metadata token and cannot be overwritten by this RPC.

The normalized SKU lock matches draft creation. The update excludes its own product from duplicate SKU/slug checks, rejects variant SKU conflicts and requires valid active category/subcategory relationships. Database unique constraints protect concurrent slug updates. Changed metadata and `product_info_updated:<product UUID>` audit events commit atomically; unchanged submissions do not update the timestamp or add an audit event. There is no service-role client, direct table grant, storefront RLS change or product deletion.

### Installation and verification

1. Keep the committed Phase 7.4.2 checkpoint (`2a005aa`). Stop the running development server and extract the Phase 7.4.3 incremental ZIP into the project root. No dependencies, environment variables or seeds change.
2. Run the complete contents of `supabase/migrations/20261218000400_admin_edit_product_info.sql` in the development Supabase SQL Editor (if not already applied).
3. Run the complete contents of `tests/admin-product-edit.verify.sql` in the same development SQL Editor. It requires an active verified super administrator, verified ordinary customer and active category; it checks the existing administrator roles, duplicate product/variant codes, duplicate slugs, invalid categories, stale version rejection, missing products, unchanged metadata submissions, storefront isolation, protected fields and audit. All temporary fixture rows roll back, including temporary images and variants; identity sequence gaps are possible. Run ROLLBACK if any statement fails. Never execute only the fixture creation sections.
4. Run all administrator regression tests and application checks:

```powershell
npx next typegen
node tests/admin-rbac.mock.mjs
node tests/admin-navigation.mock.mjs
node tests/admin-loading.mock.mjs
node tests/admin-analytics.mock.mjs
node tests/admin-products.mock.mjs
node tests/admin-product-create.mock.mjs
node tests/admin-product-edit.mock.mjs
npm run lint
npx tsc --noEmit
npm run build
npm run dev
```

### Browser acceptance checklist

- Open Products, select the Draft filter and choose Edit product under Classic Wireless Headphones (NM-TEST-001).
- Change the name to Classic Wireless Headphones Pro, update the short description and save. Confirm the existing web address remains unchanged unless Use name is selected.
- Verify the edited name, unchanged SKU, ₦25,000 selling price, 20 available units and Draft status in the list; the product count remains unchanged. Verify the draft is still hidden from customers.
- Reopen the form and verify saved values. Change category and verify subcategories reset. Test a duplicate product/variant SKU and duplicate web address; confirm the original values remain when a save fails.
- Open the same draft in two tabs, save a description change in one, then attempt to save the older form in the other. Confirm the conflict message and reopen the product to see the newer data.
- Verify Cancel does not write, invalid/missing product IDs show a clear error, unauthorized customers/limited roles cannot read or edit through the route or RPC, and existing storefront, checkout, filters and product creation continue to work.
- Check dark/light themes, mobile form layout, keyboard focus, and content-only skeleton shimmer. Do not publish the draft; it will be used for the image-management phase.

### Verification status

All seven administrator Node mock regression files passed in the preparation workspace. The owner subsequently confirmed that the editing phase was working; detailed local regression results and the Phase 7.4.3 commit/push have not been reported. Save the verified checkpoint before installing the next update.

## Phase 7.4.4 — Product Images

### Functionality

Open Products and select **Images** beside Edit product. Alternatively, choose Add images after creating a draft or Manage images after saving product details. The gallery supports:

- Selecting or dragging and dropping multiple JPG, PNG or WebP files from your computer, previewing them and editing their descriptions before uploading.
- Up to eight images per product and 3 MiB (3,145,728 bytes) per file. Uploads are processed sequentially with actual completed-file progress to keep each request bounded. Existing galleries above this limit may be reduced or have individual photographs replaced.
- An automatically selected primary image on the first upload. The primary image appears first in administrator lists, storefront galleries, cart and wishlist. Other images can be reordered with arrow buttons.
- Changing image descriptions, replacing an image without first removing the old image, and removing an image after confirmation. Removing the primary image promotes the first remaining image.
- Existing external demo image URLs are preserved. Replacing or removing those references does not delete files from the external provider.
- Responsive gallery, keyboard-accessible controls, dark/light theme and a content-only loading skeleton. Product prices, inventory, category, variants and publication status are not changed.

### Storage and authorization

The migration provisions the **private** `novamart-product-images` bucket with size and MIME restrictions and immutable object names. It refuses to reuse an incompatible existing bucket. Storage RLS limits authenticated writes to one-use reservations issued to verified administrators with both dashboard and product permissions. A private reservation table tracks pending, attached and retired paths. Upload bytes go through the Supabase Storage API using the signed-in administrator session; no service-role key or direct SQL changes to `storage.objects` are used. A server request checks the origin, session, size, MIME type and basic file signature.

`product_images.image_url` stores a relative `/api/catalogue/images/<product UUID>/<image UUID>.<extension>` URL for uploaded photos. The same-origin delivery handler downloads from the private bucket using the requesting user's session (or anon role) and returns private, no-store image responses. Storage RLS permits public access only if an image row is visible through existing published-product RLS. Draft and archived uploads are therefore not public; existing third-party demo photos may already be public at their original URLs. Authorized administrators can see unpublished photos. Object URLs are not arbitrary remote sources; the renderer permits the existing demo host and the validated local delivery paths only.

Reserve and attach operations check a gallery version under the parent product row lock. Successful attachments or replacements update the catalogue metadata and audit event atomically. Primary changes, descriptions, ordering and removal also check the version and audit changes. Storage object deletion follows retirement of an unreferenced metadata path; failed or expired uploads can be cleaned through Retry Storage cleanup. Never delete Storage metadata directly in SQL. Orphan cleanup can remain pending if network/storage operations fail; expired reservations become eligible after 20 minutes. An administrator can intentionally share files they are authorized to access; upload only intended public product photos. The format signature check does not fully decode, resize, strip EXIF or malware-scan photos. Production media processing and quota/rate-limit review remain future hardening work.

### Installation and verification

1. Confirm Phase 7.4.3 is working; commit and push it before extracting the new update. Stop the running server. Extract the Phase 7.4.4 incremental ZIP into the existing project root. No environment variables or dependencies are introduced.
2. In the development Supabase SQL Editor run all of `supabase/migrations/20261218000500_admin_product_images.sql`. In Storage, check that `novamart-product-images` exists and is **private**, with the configured restrictions. Do not make the bucket public to fix access errors.
3. Run the entire `tests/admin-product-images.verify.sql` in the development SQL Editor. It requires a verified active super administrator, a verified ordinary customer and an active category. The verifier exercises bucket configuration, grants/policies, reservation cancellation/expiry protection, missing upload rejection, image count, gallery primary/order/description/remove, stale and cross-product guards, existing roles, protected fields and audit. Database fixtures roll back. No actual Storage object metadata or bytes are inserted or deleted by this SQL test; run the browser checks below for real object access and cleanup. If a SQL statement errors, run ROLLBACK before retrying.
4. Run these checks locally:

```powershell
npx next typegen
node tests/admin-rbac.mock.mjs
node tests/admin-navigation.mock.mjs
node tests/admin-loading.mock.mjs
node tests/admin-analytics.mock.mjs
node tests/admin-products.mock.mjs
node tests/admin-product-create.mock.mjs
node tests/admin-product-edit.mock.mjs
node tests/admin-product-images.mock.mjs
npm run lint
npx tsc --noEmit
npm run build
npm run dev
```

### Browser acceptance checklist

- Open Products, select the Draft filter, then Images under the headphones draft NM-TEST-001. Confirm the status remains Draft.
- Choose one real JPG/PNG/WebP photo you have permission to upload (less than 3 MiB). Preview it and upload. Verify it appears in the gallery as primary, Storage has the uploaded object, the product list now displays the thumbnail and product counts, price and stock remain unchanged.
- Add two other photos. Choose a different primary, reorder other images, edit a description, replace a photo, and confirm removal of a test photo. Check that the replacement keeps the slot, removed/retired files are no longer available to customers, and the selected primary is the list thumbnail. Verify the old managed file was physically removed through Storage or report any cleanup retry message.
- Confirm a non-image file renamed to JPG, SVG, oversized file and the ninth new image are rejected. Try an upload while another tab changes the same gallery; it should fail safely and require a refresh. Verify a customer or limited unauthorized administrator cannot open the image manager or perform direct mutations.
- Copy a managed photo's same-origin delivery URL from an authorized browser's image element. Open it in a separate signed-out browser/private window and verify a draft photo returns 404. For a published test product (use an isolated test item and restore the original gallery), verify the new image is visible in storefront and via that URL for the guest. Also test a normal authenticated customer and existing external demo thumbnails, cart/wishlist and product details.
- Verify primary selection, replacement/removal and cleanup in actual Storage. SQL mock tests cannot prove Storage API availability. Never make the bucket public; resolve any Storage policy issue instead. The draft must stay unpublished throughout its editing and photo testing.
- Verify the sidebar/header remain visible during skeleton loading, mobile layout, keyboard focus and both themes. Do not skip local lint, type checking and optimized build before committing.

### Verification status

All eight administrator Node mock regression files passed in the preparation workspace. Actual Supabase SQL execution, Storage operations, full Next.js lint/compilation and browser checks need to be performed on the owner's computer. No live database or Storage objects were changed and no push was performed in preparation.

References: [Supabase Storage buckets](https://supabase.com/docs/guides/storage/buckets/fundamentals), [Storage access control](https://supabase.com/docs/guides/storage/security/access-control), [Storage schema and API operations](https://supabase.com/docs/guides/storage/schema/design).

## Code Quality and Quality Assurance

### Standard checks

Run from the NovaMart root:

```powershell
npx next typegen
npm run lint
npx tsc --noEmit
npm run build
```

To inspect custom styles:

```powershell
Get-ChildItem src -Recurse -Filter *.css | Select-Object FullName
```

All custom CSS belongs in `src/app/globals.css`. Do not introduce page-specific custom stylesheets.

### Administrator regression tests

```powershell
node tests/admin-rbac.mock.mjs
node tests/admin-navigation.mock.mjs
node tests/admin-loading.mock.mjs
node tests/admin-analytics.mock.mjs
node tests/admin-products.mock.mjs
node tests/admin-product-create.mock.mjs
node tests/admin-product-edit.mock.mjs
node tests/admin-product-images.mock.mjs
```

The tests cover role validation, customer denial, wildcard isolation, navigation guards, persistent workspace structure, accessible page-only loading, permission projections, invalid analytics responses, supported ranges, exact money handling, zero states, chart grouping, product listing query validation and pagination.

Additional shopping, checkout, receipt, inventory and customer history mocked regression tests are located under `tests/`. SQL schema and security verification scripts use the `.verify.sql` suffix. Run applicable scripts against the isolated development database, review prerequisites and results, and use ordinary authenticated sessions for ownership/RLS checks rather than privileged service-role clients.

### Latest owner-verified results — Phase 7.4.2

| Check | Result |
|---|---|
| Next.js route type generation | Passed |
| Administrator RBAC mock | Passed |
| Administrator navigation mock | Passed |
| Administrator content-only loading mock | Passed |
| Administrator analytics mock | Passed |
| Administrator product listing and automatic filters mock | Passed |
| Administrator product draft creation mock | Passed |
| ESLint | Passed |
| TypeScript | Passed |
| Next.js optimized build | Passed (44/44 generated during build) |
| Development analytics SQL verification | Successful, no result rows |
| Dashboard database data | Owner-confirmed via browser |
| 7-, 30- and 90-day filters | Owner-confirmed |
| Persistent administrator sidebar and loading | Owner-confirmed working |
| Product creation and draft listing | Owner-confirmed in browser |
| Phase 7.4.3 product edit | Owner-confirmed working; detailed local checks/push not reported |
| Phase 7.4.4 mock regression | Passed in preparation workspace; local SQL/Storage/build/browser checks pending |
| Portfolio deployment security review | Pending |

The earlier profile isolation script passed its tested owner-read/update, denied cross-profile and anonymous permission checks. Isolated tests and successful builds are not a comprehensive authorization audit or evidence of production readiness.

### Troubleshooting

- If generated `.next/types/` files are missing or stale, stop running servers first. Remove only the generated `.next` folder, then regenerate route types and re-run TypeScript:

```powershell
Remove-Item -LiteralPath ".next" -Recurse -Force -ErrorAction SilentlyContinue
npx next typegen
npx tsc --noEmit
```

- If VS Code still reports deleted generated files, restart the TypeScript server or reload the editor.
- If repeated development recompilations or Suspense fallbacks recur, inspect the first complete server-side error. Stop the server and verify the optimized build with `npm run build` followed by `npm run start`. Do not remove authorization or loading boundaries just to suppress an error.
- The Node `MODULE_TYPELESS_PACKAGE_JSON` warning observed in the administrator mocks is non-blocking when tests pass. Do not change the project module type solely to silence it.
- Git LF-to-CRLF conversion warnings are not build failures; review the actual staged diff.

### Interface and responsive testing

Check validation, accessible controls, keyboard navigation, request feedback, image fallbacks, mobile navigation, theme persistence, protected redirects, expired recovery links, account isolation, profile persistence and cross-device shopping. Test loading and error states as well as successful requests.

| Device | Reference width |
|---|---|
| Small mobile | 320px |
| Mobile | 390px |
| Tablet | 768px |
| Laptop | 1024px |
| Desktop | 1440px |

These are responsive testing targets, not a claim that every current page has been verified at every width.

## Git Branch Strategy

| Branch | Purpose |
|---|---|
| `main` | Approved stable portfolio demo releases |
| `staging` | Pre-deployment testing |
| `dev` | Development integration |
| `feature/*` | Individual features |
| `fix/*` | Corrective changes |

```text
feature/* or fix/* → dev → staging → main
```

1. Synchronize `dev` and create an appropriately named feature or fix branch.
2. Implement and test without disrupting existing functionality.
3. Update this README, review the exact changed files and verify secrets are excluded.
4. Commit and push the feature branch after appropriate verification.
5. Merge through reviewed GitHub pull requests into `dev`, then into `staging`.
6. Verify staging before promoting an approved portfolio demo release to `main`.

Phases 5 and 6 have been developed and integrated through the customer checkout/history work. The administrator Phase 7.3 checkpoint is locally verified, committed and pushed at `0b6fc53`. Phases 7.4.1 and 7.4.2 were owner-confirmed and pushed at `2a005aa`. Phase 7.4.3 is owner-confirmed working; save its Git checkpoint before installing Phase 7.4.4. Administrator branch integration remains pending.

### Commit conventions

```text
feat(admin): implement role-protected dashboard analytics and KPIs
fix: resolve password recovery redirect
refactor: centralize application styling
docs: update project roadmap
style: improve responsive account layout
test: verify customer profile isolation
chore: update project dependencies
```

Use `git status`, `git diff --cached --stat` and `git diff --cached --check` before every commit. Stage the intended files explicitly; do not accidentally include unreviewed local configuration, credentials or historical installation guides.

## Security

### Implemented safeguards

- Supabase-managed credentials, verified emails and cookie-based sessions with a refresh proxy.
- PostgreSQL `public.profiles` ownership checks; customer email is managed by Auth and read-only in the profile interface.
- Server-side validation, generic recovery responses and restricted database grants/RLS.
- Account shopping ownership verification with restricted mutation RPCs and merge protection.
- Authoritative server-side checkout totals, stock checks, payment verification, authenticated webhooks and duplicate-processing safeguards for test workflows.
- Authorized customer order, payment and receipt access; no card number or CVV storage by NovaMart.
- Private administrator membership/permission tables, active membership and verified-session checks, server-protected workspace and module routes.
- Role-projected dashboard queries with least-privilege access and sign-in audit events.
- Environment-specific configuration; secrets stay in private local or hosting configuration.

### Remaining portfolio deployment security work

- Enforce administrator MFA and private controlled administrator mailboxes; review account provisioning, deactivation and privilege changes.
- Expand administrator audit logging to in-scope product and order mutations, with appropriate retention and access controls.
- Verify sensitive request, server-action and provider logging so credentials, recovery links and tokens cannot leak.
- Review rate limits, session expiry, secure cookies, redirects, recovery replay, request origin and actual reverse-proxy behavior.
- Perform end-to-end cross-account and cross-role authorization testing, including direct server and database requests.
- Verify test payment failure, retry, idempotency, webhook replay and concurrency scenarios; keep live-money processing disabled.
- Use HTTPS, isolated demo data, protected environment variables, safe test email settings, backups, basic monitoring and dependency reviews. Do not publish privileged credentials or real customer data.
- Complete security, accessibility, performance and deployment verification before launch.

Successful builds, hidden links and client-side validation are not security boundaries. Use test data and controlled accounts throughout development. Do not commit secrets, private customer records or administrator identity details.

## Development Roadmap

### Phases 1–3 — Foundation and authentication

- [x] Project initialization, Git workflow, branding, responsive storefront and shared theme.
- [x] Customer registration, login, password visibility, recovery and reset interfaces.
- [x] Supabase profiles/authentication, RLS, cookie sessions and Zod validation.
- [x] Brevo SMTP, email confirmation, resend and password recovery.
- [x] Protected account dashboard, profile editing and sign-out.
- [x] Core build verification and development/staging integration.
- [ ] Comprehensive session, responsive and cross-customer security review (Phase 9).

### Phase 4 — Catalogue and shopping

- [x] Database catalogue, categories/brands, product details, images and variants.
- [x] Search, filters, sorting, pagination and availability.
- [x] Guest cart, persisted customer cart, quantity controls and wishlist.
- [x] Account shopping integration, safe sign-in navigation and server quotes.
- [ ] Comprehensive two-account, concurrent-device and failure-path regression review before launch.

### Phase 5 — Checkout and payment integration

- [x] Guest and registered-customer checkout, address management and delivery fees.
- [x] Server-side order creation, totals and payment initialization.
- [x] Paystack test verification, signed webhooks and payment records.
- [x] Development inventory reservations, expiry and recovery.
- [ ] Comprehensive test-mode payment and security validation (Phase 9).

### Phase 5.9 — Order confirmation and receipts

- [x] Professional confirmation and authorized receipts for test orders.
- [x] Optional allowlisted test order-confirmation email worker.

### Phase 6 — Customer order management

- [x] Customer dashboard, account order details/history and payment history.
- [x] Re-buy workflow and authorized receipt access.
- [ ] Customer-facing fulfilment and delivery tracking (Phase 8).

### Phase 7 — Administrator dashboard

- [x] 7.1 Administrator authentication and role-based access control.
- [x] 7.2 Professional administrator portal and workspace UI.
- [x] 7.2.1–7.2.2 Accessible page-content skeletons and persistent sidebar/header.
- [x] 7.3 Database-backed dashboard analytics and KPIs.
- [x] 7.4.1 Product listing, automatic search, filtering and pagination — owner-confirmed.
- [x] 7.4.2 Create products — draft creation owner-confirmed and pushed.
- [x] 7.4.3 Edit product information — owner-confirmed working.
- [ ] 7.4.4 Product image management — prepared, awaiting SQL and actual Storage/browser verification.
- [ ] 7.4.5 Variants and pricing.
- [ ] 7.4.6 Activation, draft and archive workflows.
- [ ] 7.4.7 Product management security and regression verification.
Phase 7.4.4 is the current milestone; complete local verification before continuing to 7.4.5. The remaining product management work should keep permissions, audit records, storefront visibility and available stock consistent.

### Phase 8 — Order fulfilment and delivery management

- [ ] 8.1 Administrator order list, search, filters and order details.
- [ ] 8.2 Controlled order status changes with permission checks and audit history.
- [ ] 8.3 Fulfilment workflow, simulated shipment and delivery status updates.
- [ ] 8.4 Customer-facing order tracking and status timeline tied to the same order.
- [ ] 8.5 Inventory consistency and regression tests for reservations, confirmed orders, cancellation and fulfilment; prevent double stock deductions.

Use simulated delivery events and test orders only. Real dispatch, carrier integration and production notifications are not required for the portfolio release.

### Phase 9 — Security, test payment readiness and portfolio deployment

- [ ] 9.1 Security review: RLS, cross-account and cross-role isolation, server action/RPC authorization, protected administrator access, audit events, rate limits, secrets and dependency checks.
- [ ] 9.2 End-to-end test-mode checkout, payment callback, signed webhook, retry/idempotency, inventory, receipt and order-tracking verification.
- [ ] 9.3 Responsive layout, accessibility, loading/error states, performance and regression testing.
- [ ] 9.4 Prepare an isolated demo database with sample products and orders, HTTPS, private environment configuration, appropriate email settings and basic monitoring. Keep Paystack test mode; do not expose administrator credentials or real customer data.
- [ ] 9.5 Review feature branch integration into dev/staging/main, finalize README with setup steps, architecture, screenshots, limitations and a recruiter-friendly walkthrough.
- [ ] 9.6 Deploy the portfolio demo to Vercel, configure intended callback URLs and test webhooks, run post-deployment smoke tests and add the verified demo URL to GitHub.

Deployment is gated on successful security and functional verification. The public demo is not a production-ready commercial platform and must not accept live payments or ship actual goods.

## Demonstration Products

The landing page and database catalogue use illustrative product images, descriptions, variants, prices and inventory for development. Optional seeds populate the development catalogue. Dashboard metrics reflect the configured database and change as its test records change. They are not evidence of actual sales, live customers or production inventory.

## Future Scalability

The following standalone administration modules and commercial capabilities are optional future enhancements, not blockers for Phase 9:

- Dedicated categories and brands management, advanced inventory controls and bulk adjustments.
- Payment reconciliation and refunds, advanced customer management, promotions and coupons, and reviews moderation.
- Administrator and role management UI, audit log viewer, reports/exports and store settings.
- Real shipping carrier integrations, real-money payments, production notifications and commercial operations (only after a separate readiness review).
- Advanced recommendations, personalized shopping, caching and background processing.

The administrator navigation retains protected placeholders for future features. They are not implemented management screens. Basic inventory consistency, order management and simulated shipping remain part of Phase 8. Separate backend services should be introduced only when technical or business needs justify them.

## Repository

[GitHub — NovaMart](https://github.com/julietmbah/novamart)

---

**NovaMart — Shop Smarter. Live Better.**
