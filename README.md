# NovaMart

**Shop Smarter. Live Better.**

NovaMart is a responsive, full-stack, single-vendor e-commerce application. It brings customer shopping, account management, secure checkout and store administration together in one platform.

Built with Next.js, TypeScript and Supabase, NovaMart is designed around maintainable code, reliable inventory management and a consistent shopping experience.

> **Project status:** Core shopping and administration workflows are implemented. Staging is deployed. The public release supports an opt-in test checkout; no real payments or commercial deliveries are enabled. Hosted features require the reviewed configuration and verification described below.

## Features

| Customer storefront | Administration |
| --- | --- |
| Product catalogue, search, filters and pagination | Dashboard analytics and performance indicators |
| Product images, colours, sizes and availability | Product creation, editing and image management |
| Shopping cart and wishlist | Automatic unique SKUs, pricing and stock controls |
| Registration, email verification and password recovery | Product publishing, unpublishing and archiving |
| Checkout, delivery estimates and test payments | Order management, status updates and fulfilment |
| Order history, receipts and delivery tracking | Role-based access, MFA and audit history |

The storefront and administrator workspace support responsive layouts, light/dark themes and accessible loading and feedback states.

## Technology stack

| Layer | Technology |
| --- | --- |
| Application | Next.js 16 (App Router), React 19, TypeScript |
| Interface | Tailwind CSS, CSS modules, Lucide icons |
| Data and authentication | Supabase (PostgreSQL, Auth, Storage, RLS) |
| Payments | Paystack test API and signed webhooks |
| Email | Brevo SMTP; optional Resend test receipts |
| Development and hosting | Node.js, npm, GitHub, Vercel |

## Architecture

NovaMart uses Next.js Server Components, Server Actions and API routes to connect its interface to Supabase and payment services. Server-side validation and database functions enforce business rules, including authoritative pricing, stock reservations, order ownership and administrator permissions.

```text
novamart/
├── src/
│   ├── app/          # Storefront, account, admin pages and APIs
│   ├── components/   # Feature-based UI and reusable components
│   ├── lib/          # Business logic, validation and service clients
│   └── proxy.ts      # Request and session handling
├── supabase/
│   ├── migrations/  # Database schema, functions and access policies
│   └── seeds/       # Sample catalogue data
├── scripts/         # Database setup, diagnostics and deployment checks
├── config/          # Safe environment configuration template
├── tests/           # Regression, SQL and concurrency checks
├── public/          # Static assets
└── README.md
```

## Getting started

### 1. Install dependencies

Requires Node.js 24 (recommended), npm, Git and a Supabase project for testing. Commands below use Windows PowerShell.

```powershell
git clone https://github.com/julietmbah/novamart.git
cd novamart
git switch dev
npm ci
```

Use `dev` for development, `staging` for protected online testing and `main` for the public release.

### 2. Configure the environment

Create an ignored `.env.local` in the project root:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
NOVAMART_ENABLE_ORDER_PREPARATION=false
NOVAMART_ENABLE_TEST_PAYMENTS=false
NOVAMART_ENABLE_TEST_INVENTORY=false
NOVAMART_ENABLE_TEST_WEBHOOKS=false
NOVAMART_ENABLE_TEST_RECEIPT_EMAILS=false
NOVAMART_ALLOW_LEGACY_TEST_WEBHOOK_SIGNATURE=false
```

Use the API URL and publishable key from your own Supabase project. The [configuration template](config/demo.env.example) lists the remaining settings. Keep all privileged credentials server-side and out of Git. Enable transactional features only in a separately configured, controlled test environment.

### 3. Prepare the database

For a **new, empty test project only**, the database generator combines the ordered migrations, sample products, variants and delivery rates into one SQL file.

```powershell
node scripts/prepare-demo-database.mjs --plan
$sql = Join-Path $env:TEMP ("novamart-bootstrap-" + [guid]::NewGuid().ToString("N") + ".sql")
node scripts/prepare-demo-database.mjs --output $sql
notepad $sql
```

Run the generated SQL once in the correct Supabase SQL Editor, then run the [readiness report](tests/deployment-demo-readiness.inspect.sql) before creating accounts. The generator itself does not connect to a database.

For an existing project, back up data and apply only unapplied [migrations](supabase/migrations/) in timestamp order. Do not rerun the bootstrap, duplicate seeds or push unmanaged migration history.

### 4. Configure authentication and administrator access

In Supabase Auth, enable email/password sign-in, email confirmation and authenticator-app (TOTP) MFA. Set the local Site URL to `http://localhost:3001`, configure your verified SMTP sender, and use these email template destinations:

- Confirmation: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`
- Recovery: `{{ .SiteURL }}/auth/recovery?token_hash={{ .TokenHash }}&type=recovery`

A trusted database operator must provision a separate, confirmed staff account in `novamart_admin.members` using the verified Auth user UUID, appropriate role and active status. Customers cannot assign themselves administrator permissions. Email-code verification can be activated for staff sign-in in the test environment; until activated, the authenticator-app policy remains in place. With the email-only policy, sign in using a password and a one-time email code valid for 10 minutes. Existing development databases must receive the [MFA migration](supabase/migrations/20261225000100_admin_mfa.sql) before using the updated administrator login.

### 5. Start the application

```powershell
npm run dev
```

| Page | Local URL |
| --- | --- |
| Storefront | [localhost:3001](http://localhost:3001) |
| Product catalogue | [localhost:3001/products](http://localhost:3001/products) |
| Customer account | [localhost:3001/account](http://localhost:3001/account) |
| Administrator portal | [localhost:3001/admin/login](http://localhost:3001/admin/login) |

## Testing and verification

```powershell
npx next typegen
node tests/run-regression.mjs
npm run lint
npx tsc --noEmit
npm run build
```

Run the local optimized application with `npm run start` after a successful build and stop any existing server on port 3001 first.

The [test suite](tests/) covers authentication, role restrictions, catalogue management, stock reservations, payment handling and order fulfilment. Database verifiers and concurrency tests must be run separately against an appropriate test database. Run the full regression suite before merging release changes. Automated tests do not replace hosted verification.

## Security

- Separate customer and administrator authentication, with database-enforced administrator verification (authenticator or password + email code in the test environment) and audited staff sessions.
- Database row-level security (RLS), restricted RPC functions and server-side authorization.
- Order ownership checks, exact payment amounts, signed webhook verification and duplicate-processing protection.
- Reservation-aware inventory, immutable SKUs and controlled order status transitions.
- Private image storage policies and server-only payment credentials.

Never commit passwords, keys, customer data or filled environment files. Successful tests are not a complete security audit.

## Deployment

NovaMart uses Vercel and an isolated hosted Supabase project. Keep private local development accounts, orders and credentials isolated. Staging and production share the hosted test database; test accounts, stock and orders can affect both.

1. Complete branch integration and final regression checks.
2. Copy [config/demo.env.example](config/demo.env.example) to a private file outside the repository. Fill the two distinct project references, the hosted-test API URL and its publishable key; leave transactional flags disabled and privileged keys blank.
3. For local isolated verification, keep the template's localhost URLs and run:

   ```powershell
   $demoEnv = Join-Path $env:LOCALAPPDATA "NovaMart\demo.env"
   node --env-file="$demoEnv" scripts/check-deployment.mjs --local --probe
   node scripts/start-isolated-local.mjs "$demoEnv"
   ```

4. After local acceptance, configure a protected Vercel Preview with exact HTTPS authentication and callback URLs, Preview environment settings, system environment variables and the `npm run build` command.
5. Verify hosted authentication, controlled MFA recovery, permissions, email delivery, rate limits and responsive functionality. Review privacy, image rights and the applicable hosting plan before going public.

The build guard permits GitHub `main` production deployment only with explicit `NOVAMART_PUBLIC_RELEASE_APPROVED=true` and the exact HTTPS production domain. Hosted test checkout requires `NOVAMART_HOSTED_TEST_CHECKOUT=true`, all three test checkout flags, the isolated project server key and a Paystack test secret. Privileged keys must never be public. Administrator email verification requires the database migration, Brevo credentials and separate trusted activation after both deployments are ready. Keep Preview protected and its webhooks disabled. Keep the service non-commercial on the Vercel Hobby plan. See the Phase 10 configuration template and the Phase 10.1 installation guide. Email-only verification is weaker than authenticator-based MFA; retain stronger verification before real commercial use.

## Project roadmap

- [x] Storefront, customer accounts, shopping and test checkout
- [x] Administrator catalogue, pricing, stock and publication
- [x] Order management, delivery tracking and security hardening
- [x] Isolated local environment and administrator MFA
- [x] Protected staging deployment
- [ ] Final hosted security verification
- [x] Initial public release
- [ ] Hosted test checkout and administrator email verification activation
- [ ] Future enhancements: promotions, refunds, advanced inventory and live commercial operations

---

**NovaMart — Shop Smarter. Live Better.**
