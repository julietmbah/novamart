# NovaMart

### Shop Smarter. Live Better.

NovaMart is a mobile-first, full-stack e-commerce portfolio project combining a premium shopping experience with a secure, maintainable application architecture. Version 1 is a single-vendor store designed to grow into a real commercial platform.

## Project Status

**Last updated: 18 December 2026**

NovaMart is under active development. The customer storefront, authentication, database-backed shopping, test checkout, customer order/payment history and administrator dashboard are implemented. Phase 7.3 (Administrator Dashboard Analytics and KPIs) has passed local verification and is ready for commit on `feature/admin-auth-rbac`. The administrator feature branch still requires reviewed integration into `dev` and `staging`.

| Phase | Description | Status |
|---|---|---|
| 1 | Project foundation | Completed |
| 2 | Authentication UI | Completed |
| 3 | Database and real authentication | Implemented and integrated |
| 4 | Product catalogue and shopping cart | Implemented and integrated |
| 5 | Checkout and payment integration | Implemented — Paystack test mode only |
| 6 | Customer order and payment history | Implemented |
| 7.1 | Administrator authentication and RBAC | Implemented |
| 7.2 | Administrator portal and dashboard UI | Implemented |
| 7.2.1–7.2.2 | Loading states and persistent administrator workspace | Implemented |
| 7.3 | Administrator dashboard analytics and KPIs | Implemented — locally verified |
| 7.4–7.17 | Administrator management modules and hardening | Planned |
| 8 | Production security, testing and deployment | Planned |

**Current development branch:** `feature/admin-auth-rbac`.

**Next milestone:** Phase 7.4.1 — administrator product listing, search, filters and pagination.

Payments, inventory processing and sales figures currently support development/test workflows. No live payment launch, production readiness or complete security audit is claimed.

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
- Navigation and protected placeholder pages for future management modules; CRUD operations for those modules are not yet implemented.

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
| Vercel | Planned production hosting |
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
| `/admin/[section]` | Role-protected planned management modules |

The module slugs are `products`, `categories`, `inventory`, `orders`, `payments`, `customers`, `promotions`, `shipping`, `reviews`, `administrators`, `audit`, `reports` and `settings`. Navigation availability does not imply that the module is operational.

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

Dashboard analytics use the authenticated Supabase RPC `admin_dashboard_analytics` on the server, not a separate public analytics API.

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

These migrations establish customer profiles, catalogue and variants, account shopping, checkout and addresses, delivery, orders, test payments, webhooks, test inventory reservations, receipts, customer history, administrator RBAC and dashboard analytics.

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
```

The tests cover role validation, customer denial, wildcard isolation, navigation guards, persistent workspace structure, accessible page-only loading, permission projections, invalid analytics responses, supported ranges, exact money handling, zero states and chart grouping.

Additional shopping, checkout, receipt, inventory and customer history mocked regression tests are located under `tests/`. SQL schema and security verification scripts use the `.verify.sql` suffix. Run applicable scripts against the isolated development database, review prerequisites and results, and use ordinary authenticated sessions for ownership/RLS checks rather than privileged service-role clients.

### Latest verified results — Phase 7.3

| Check | Result |
|---|---|
| Next.js route type generation | Passed |
| Administrator RBAC mock | Passed |
| Administrator navigation mock | Passed |
| Administrator content-only loading mock | Passed |
| Administrator analytics mock | Passed |
| ESLint | Passed after correcting JSX apostrophe |
| TypeScript | Passed |
| Next.js optimized build | Passed (42/42 generated during build) |
| Development analytics SQL verification | Successful, no result rows |
| Dashboard database data | Owner-confirmed via browser |
| 7-, 30- and 90-day filters | Owner-confirmed |
| Persistent administrator sidebar and loading | Owner-confirmed working |
| Full production security and deployment review | Pending |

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
| `main` | Approved stable production releases |
| `staging` | Pre-production testing |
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
6. Verify staging before promoting an approved production release to `main`.

Phases 5 and 6 have been developed and integrated through the customer checkout/history work. The administrator Phase 7.3 checkpoint is locally verified; commit/push and integration of the latest changes are not yet recorded as completed.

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

### Remaining production security work

- Enforce administrator MFA and private controlled administrator mailboxes; review account provisioning, deactivation and privilege changes.
- Expand administrator audit logging to future management mutations, with appropriate retention and access controls.
- Verify sensitive request, server-action and provider logging so credentials, recovery links and tokens cannot leak.
- Review rate limits, session expiry, secure cookies, redirects, recovery replay, request origin and actual reverse-proxy behavior.
- Perform end-to-end cross-account and cross-role authorization testing, including direct server and database requests.
- Verify payment failure, retry, idempotency, queue and concurrency scenarios before any live-money enablement; design refund and reconciliation workflows separately.
- Use HTTPS, environment isolation, authenticated email domains, backups, monitoring, dependency reviews and production incident procedures.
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
- [ ] Comprehensive session, responsive and cross-customer security review (Phase 8).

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
- [x] Development inventory reservations, expiry/recovery, confirmation and test receipts.
- [ ] Comprehensive production payment/security validation and live-money configuration.

### Phase 6 — Customer order management

- [x] Customer dashboard, account order details/history and payment history.
- [x] Re-buy workflow and authorized receipt access.
- [x] Optional allowlisted test order-confirmation email worker.
- [ ] Live fulfilment/delivery tracking and production notification workflows.

### Phase 7 — Administrator dashboard

- [x] 7.1 Administrator authentication and role-based access control.
- [x] 7.2 Professional administrator portal and workspace UI.
- [x] 7.2.1–7.2.2 Accessible page-content skeletons and persistent sidebar/header.
- [x] 7.3 Database-backed dashboard analytics and KPIs.
- [ ] 7.4.1 Product listing, search, filtering and pagination — **next milestone**.
- [ ] 7.4.2 Create products.
- [ ] 7.4.3 Edit product information.
- [ ] 7.4.4 Product image management.
- [ ] 7.4.5 Variants and pricing.
- [ ] 7.4.6 Activation, draft and archive workflows.
- [ ] 7.4.7 Product management security and regression verification.
- [ ] 7.5 Categories and brands.
- [ ] 7.6 Inventory management.
- [ ] 7.7 Order management and fulfilment.
- [ ] 7.8 Payments and refunds management.
- [ ] 7.9 Customer management.
- [ ] 7.10 Promotions and coupons.
- [ ] 7.11 Shipping and delivery management.
- [ ] 7.12 Reviews and ratings moderation.
- [ ] 7.13 Administrator and role management.
- [ ] 7.14 Comprehensive audit logs.
- [ ] 7.15 Reports and authorized exports.
- [ ] 7.16 Store settings.
- [ ] 7.17 Administrator security hardening and regression testing.

The subdivisions of Phase 7.4 and later are the proposed implementation sequence; adjust scope as each feature is designed and validated.

### Phase 8 — Security, testing and deployment

- [ ] Comprehensive application and authorization testing, including database, payment and concurrency checks.
- [ ] Accessible responsive interface and performance review.
- [ ] Production environment setup, secrets, HTTPS and authenticated email domains.
- [ ] Database backups, monitoring and operational readiness.
- [ ] Approved live payment setup and end-to-end production verification.
- [ ] Vercel deployment and post-deployment verification.
- [ ] Final project documentation and release checklist.

## Demonstration Products

The landing page and database catalogue use illustrative product images, descriptions, variants, prices and inventory for development. Optional seeds populate the development catalogue. Dashboard metrics reflect the configured database and change as its test records change. They are not evidence of actual sales, live customers or production inventory.

## Future Scalability

Potential extensions include advanced recommendations, personalized shopping, additional payment and delivery integrations, improved caching, background processing, and richer management capabilities. Separate backend services should be introduced only when technical or business needs justify them.

## Repository

[GitHub — NovaMart](https://github.com/julietmbah/novamart)

---

**NovaMart — Shop Smarter. Live Better.**
