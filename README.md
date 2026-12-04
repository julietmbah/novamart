# NovaMart

### Shop Smarter. Live Better.

NovaMart is a mobile-first, full-stack e-commerce portfolio project that combines a premium shopping experience with a secure, maintainable application architecture. Version 1 is a single-vendor store designed to grow into a real commercial platform.

## Project Status

NovaMart is under active development. Phase 4 is on `feature/product-catalogue`. Phase 3 was reported merged into dev and staging; Phase 4 awaits integration testing and pull requests.

| Phase | Description | Status |
|---|---|---|
| Phase 1 | Project Foundation | Completed |
| Phase 2 | Authentication UI | Completed — integrated into staging |
| Phase 3 | Database and Real Authentication | Completed — reported integrated into dev and staging |
| Phase 4 | Product Catalogue and Shopping Cart | Implemented; live verification pending |
| Phase 5 | Checkout and Payment Integration | Planned |
| Phase 6 | Customer Order Management | Planned |
| Phase 7 | Administrator Dashboard | Planned |
| Phase 8 | Security, Testing and Deployment | Planned |

## Features

### Implemented

**Storefront and shared interface**

- Responsive public landing page with animated hero carousel.
- Shared navbar, mobile navigation and custom favicon.
- Demonstration product search, category filters, price sorting and product previews.
- Responsive category and product cards with realistic photographs and image fallbacks.
- Persistent light and dark themes, accessible controls and reusable UI components.
- Centralized custom styling in `src/app/globals.css` alongside Tailwind CSS.

**Customer authentication and account management**

- Responsive registration, sign-in, password recovery and reset forms.
- Reusable authentication layouts, password visibility controls and friendly validation feedback.
- Supabase Auth registration and sign-in with real customer accounts.
- Automatic PostgreSQL customer profile creation.
- Branded confirmation and password recovery emails delivered through Brevo SMTP.
- Email verification and resend-verification functionality.
- Cookie-based session management and session-refresh proxy.
- Server-side Zod validation, protected account routes and authentication-aware navigation.
- Professional customer account/profile dashboard.
- Editable name and phone number, verified email indicator and password recovery access.
- Sign-out, actual request loading states and success/error feedback.
- Profile-level Row Level Security (RLS) and restricted database permissions.

### Upcoming Features

- Guest shopping and guest or registered-customer checkout.
- Delivery addresses and order summaries.
- Secure Paystack payments, server-side verification and webhooks.
- Customer order history, order tracking and payment history.
- Protected administrator dashboard, product and order management, inventory and analytics.
- Production security review and deployment.

## Technology Stack

| Technology | Purpose | Status |
|---|---|---|
| Next.js App Router | Full-stack framework | Integrated |
| React | User interface | Integrated |
| TypeScript | Type safety | Integrated |
| Tailwind CSS | Responsive styling | Integrated |
| CSS variables and globals.css | Centralized design system | Integrated |
| Lucide React | Icons | Integrated |
| Manrope | Heading typography | Integrated |
| Inter | Body typography | Integrated |
| Supabase | Database and authentication | Integrated |
| PostgreSQL | Relational database | Integrated |
| Zod | Schema and input validation | Integrated |
| Brevo | Transactional email delivery | Integrated |
| Paystack | Payment processing | Planned |
| Vercel | Production deployment | Planned |
| Git and GitHub | Version control | Integrated |
| npm | Package management | Integrated |

## Architecture

NovaMart uses a modular monolith built on the Next.js App Router. UI components, server actions, route handlers, authentication utilities and database access are kept in clearly defined modules within one application. Supabase provides hosted PostgreSQL and authentication services.

### Architectural Principles

- Separate presentation, validation, authentication and data access responsibilities.
- Prefer reusable, typed components and framework-native capabilities.
- Authorize protected operations on the server and enforce database isolation with RLS.
- Provide consistent, accessible and responsive UI feedback.
- Keep credentials and privileged operations outside client bundles.
- Design for gradual expansion and measurable performance improvements.

### Current Application Structure

```text
novamart/
├── public/
│   └── images/
├── src/
│   ├── app/
│   │   ├── account/
│   │   │   └── page.tsx
│   │   ├── api/auth/status/
│   │   │   └── route.ts
│   │   ├── auth/
│   │   │   ├── confirm/route.ts
│   │   │   ├── recovery/
│   │   │   │   ├── route.ts
│   │   │   │   └── failed/page.tsx
│   │   │   ├── verified/page.tsx
│   │   │   └── verification-failed/page.tsx
│   │   ├── forgot-password/page.tsx
│   │   ├── login/page.tsx
│   │   ├── register/page.tsx
│   │   ├── resend-verification/page.tsx
│   │   ├── reset-password/page.tsx
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/
│   │   ├── auth/
│   │   │   ├── auth-layout.tsx
│   │   │   ├── auth-product-image.tsx
│   │   │   ├── forgot-password-form.tsx
│   │   │   ├── login-form.tsx
│   │   │   ├── password-input.tsx
│   │   │   ├── profile-form.tsx
│   │   │   ├── register-form.tsx
│   │   │   ├── resend-confirmation-form.tsx
│   │   │   ├── reset-password-form.tsx
│   │   │   ├── sign-out-button.tsx
│   │   │   └── use-navbar-auth.ts
│   │   ├── navbar.tsx
│   │   ├── storefront.tsx
│   │   └── theme-toggle.tsx
│   ├── lib/
│   │   ├── auth/
│   │   │   ├── account-actions.ts
│   │   │   ├── profile-schema.ts
│   │   │   ├── register-action.ts
│   │   │   ├── register-schema.ts
│   │   │   ├── session-actions.ts
│   │   │   └── session-schema.ts
│   │   └── supabase/
│   │       ├── client.ts
│   │       ├── server.ts
│   │       └── proxy.ts
│   └── proxy.ts
├── supabase/
│   └── migrations/
│       └── 20261129000100_create_customer_profiles.sql
├── .env.example
├── .gitignore
├── next.config.ts
├── postcss.config.mjs
├── package.json
├── package-lock.json
├── README.md
└── tsconfig.json
```

This tree highlights the primary files rather than every file in the local repository. The production build also reports `/auth/reset-password`; `/reset-password` is the intended customer-facing reset route.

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
- Consistent branding across public, authentication, account and future shopping pages.
- Realistic photographs, smooth transitions and restrained animations.
- Accessible focus states and touch-friendly controls.
- Actual loading spinners or skeletons during pending operations, with understandable error messages.
- Shared design tokens and custom CSS in `src/app/globals.css`; no separate page-specific custom stylesheets.

## Application Routes

| Route | Description | Status |
|---|---|---|
| `/` | Public landing page | Implemented |
| `/register` | Customer registration | Implemented |
| `/login` | Customer sign-in | Implemented |
| `/forgot-password` | Request password recovery | Implemented |
| `/reset-password` | Set a new password | Implemented |
| `/resend-verification` | Resend account confirmation | Implemented |
| `/auth/confirm` | Email confirmation handler | Implemented |
| `/auth/verified` | Verification result | Implemented |
| `/auth/verification-failed` | Verification failure screen | Implemented |
| `/auth/recovery` | Recovery link handler | Implemented |
| `/auth/recovery/failed` | Recovery failure screen | Implemented |
| `/account` | Protected account/profile dashboard | Implemented |
| `/api/auth/status` | Authentication status endpoint | Implemented |
| `/products` | Main shopping experience and catalogue | Phase 4 |
| `/categories` | Product categories | Phase 4 |
| `/products/[slug]` | Individual product details | Phase 4 |
| `/cart` | Shopping cart | Phase 4 |
| `/wishlist` | Customer wishlist | Phase 4 |
| `/checkout` | Checkout and payment | Phase 5 |
| `/account/orders` | Customer order history | Phase 6 |
| `/account/addresses` | Delivery address management | Phase 6 |

### Customer Navigation

Current flow:

```text
Register → Verify email → Sign in → /account
```

Planned Phase 4 flow:

```text
Register → Verify email → Sign in → /products
                                       ├── Product details
                                       ├── Shopping cart
                                       ├── Wishlist
                                       └── My account (/account)
```

The account/profile dashboard is for personal information and security, not the primary shopping interface. Once `/products` exists, the dashboard's shopping links will lead there, and sign-in will default to the shopping page. Future return destinations, including checkout, must be validated as safe internal paths. Guests will also be able to browse and shop.

## Phase 2 — Authentication UI

Phase 2 established the responsive authentication interface and shared navigation. The forms are now connected to real authentication through Phase 3.

### Implemented Authentication Features

- Shared navbar and authentication layout.
- Registration, login and forgot-password forms.
- Reusable password input with visibility toggle.
- Email and password validation and matching password confirmation.
- Clear field errors and accessible form controls.
- Distinct professional authentication photographs.
- Responsive layouts and persistent theme preferences.

### Registration Interface

Collects full name, email address, password and password confirmation. The form validates input, creates a real account and informs the customer that verification is required.

### Sign-in Interface

Accepts email and password, supports password visibility and links to registration, recovery and verification resend. Successful sign-in currently opens `/account`.

### Forgot Password Interface

Accepts the account email and requests a recovery link. The response avoids revealing whether an email belongs to an existing account. A valid recovery link allows the customer to set a new password.

### Current Authentication Status

Supabase Auth manages credentials and sessions. Registration, verification, sign-in, recovery and reset were successfully tested by the project owner. Profile updates, authentication-aware navigation, resend verification and the redesigned account page are implemented, with final browser and responsive verification still pending.

## Getting Started

### Prerequisites

- Node.js and npm
- Git
- VS Code (recommended)
- A Supabase development project for real authentication

### Development Environment

| Tool | Version used |
|---|---|
| Node.js | 24.22.0 |
| npm | 11.19.1 |
| Next.js | 16.4.6 |

The development environment is Windows with PowerShell. The application runs on port `3001`.

### Installation

```powershell
git clone https://github.com/julietmbah/novamart.git
cd novamart
npm ci
```

Check out the appropriate branch. Phase 3 is available locally on the authentication feature branch until integration is completed. Configure environment variables and the development database as described below before testing authentication.

```powershell
npm run dev
```

Open [http://localhost:3001](http://localhost:3001).

### Production Build

```powershell
npm run build
npm run start -- --port 3001
```

Open [http://localhost:3001](http://localhost:3001) to test the optimized local build.

## Environment Variables

Create `.env.local` from the tracked example if it does not exist:

```powershell
Copy-Item .env.example .env.local
```

Fill in the values from your own Supabase development project:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
```

The publishable key is intended for client use with appropriate database policies. Never substitute a privileged service-role or secret key for it.

### Database and Authentication Setup

- Apply `supabase/migrations/20261129000100_create_customer_profiles.sql` to a fresh development Supabase database using the SQL Editor or the established migration workflow.
- Enable the email authentication provider, customer sign-up and required email confirmation.
- Configure the local Site URL as `http://localhost:3001` and allow the confirmation and recovery destinations.
- Configure Brevo custom SMTP in Supabase Auth settings and use the verified sender and branded templates.
- Confirmation template destination: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`.
- Recovery template destination: `{{ .SiteURL }}/auth/recovery?token_hash={{ .TokenHash }}&type=recovery`.

SMTP credentials belong in the Supabase dashboard, not in the source code. Use an authenticated sending domain and HTTPS URLs before public production deployment. Test inbox placement, expired links and recovery behaviour in the deployment environment.

Paystack and production hosting configuration will be added in later phases.

Do not commit `.env.local`, private keys, customer credentials or access tokens. Keep `.env.example` limited to placeholders. Verify local secret protection before committing:

```powershell
git check-ignore -v .env.local
git ls-files .env.local
```

The second command should return no tracked file.

## Code Quality

### ESLint

```powershell
npm run lint
```

### TypeScript

```powershell
npx tsc --noEmit
```

### Production Compilation

```powershell
npm run build
```

### Centralized Styling Check

```powershell
Get-ChildItem src -Recurse -Filter *.css | Select-Object FullName
```

The only custom CSS file should be `src/app/globals.css`. Run the applicable checks before promoting feature changes through pull requests.

## Quality Assurance

### Latest Verified Results

| Check | Result |
|---|---|
| ESLint | Passed |
| TypeScript | Passed |
| Production compilation | Passed |
| Page generation | 17/17 generated |
| Page optimization | Passed |
| Authentication route compilation | Passed |
| Profile database isolation test | Passed |
| Centralized custom CSS | Verified — one file |
| Registration and email verification | User-confirmed pass |
| Sign-in and password reset | User-confirmed pass |
| Final redesigned dashboard browser tests | Pending confirmation |
| Phase 3 staging verification | Pending |

The database security script reported `PASS: All profile security tests passed`. It verified the tested role's ability to read/update its own profile and denial of cross-profile access and updates, plus the anonymous SELECT privilege check. This is not a comprehensive security audit or a substitute for end-to-end testing with distinct customer accounts.

### Interface Testing

Review the following whenever relevant pages change:

- Navigation, validation, password visibility and image fallback.
- Loading, success and failure feedback for actual requests.
- Mobile navigation, keyboard accessibility, and persistent light/dark themes.
- Profile editing, discard and refresh persistence.
- Signed-in navbar, sign-out, protected route redirects and resend confirmation.
- Expired/invalid recovery links and rate-limit behaviour.
- Session persistence and separate-customer browser isolation.

### Responsive Design Targets

| Device | Reference width |
|---|---|
| Small mobile | 320px |
| Mobile | 390px |
| Tablet | 768px |
| Laptop | 1024px |
| Desktop | 1440px |

These are test targets, not a claim that all current screens have been verified at every width.

## Git Branch Strategy

| Branch | Purpose |
|---|---|
| `main` | Stable production releases |
| `staging` | Pre-production testing |
| `dev` | Development integration |
| `feature/*` | Individual features |
| `fix/*` | Corrective changes |

### Integration Workflow

```text
feature/* or fix/* → dev → staging → main
```

Use GitHub Pull Requests for each integration. `main` is reserved for approved releases.

### Development Workflow

1. Synchronize `dev` and create a named feature or fix branch.
2. Implement and test the feature without disrupting existing functionality.
3. Update documentation and check the changed files for secrets.
4. Commit with a descriptive message and push the feature branch.
5. Open and merge a reviewed pull request into `dev`.
6. Synchronize local `dev` and open a `dev` to `staging` pull request.
7. Verify staging before promoting an approved production release to `main`.

Phase 2 and its documentation have been integrated into staging. Phase 3 remains on `feature/authentication-backend` pending final browser verification, commit and pull requests.

### Commit Message Convention

```text
feat: integrate real customer authentication
fix: resolve password recovery redirect
refactor: centralize application styling
docs: update authentication roadmap
style: improve responsive account layout
test: verify customer profile isolation
chore: update project dependencies
```

## Security

### Current Security Considerations

- Supabase-managed customer credentials and email confirmation.
- Server-side input validation and verified session checks for account operations.
- Cookie-based authentication with a session-refresh proxy.
- Restricted profile table permissions and RLS for authenticated customers.
- Automatic profile creation tied to the authentication user ID.
- Friendly UI errors and generic recovery/resend responses.
- Environment-specific configuration and ignored local credentials.

The `public.profiles` table holds the customer ID, name, phone, avatar URL and timestamps. Customers can read only their own row and update permitted profile fields. Email is managed by Supabase Auth and remains read-only in the current profile UI.

### Planned Security Implementations and Verification

- Verify sensitive request and server-action logging configuration so passwords and recovery tokens are not exposed.
- Verify rate limiting, session expiration, secure cookies, redirects and recovery replay behaviour.
- Test cross-customer access in the browser and perform a broader authorization review.
- Implement administrator roles, protected management routes and administrator MFA.
- Protect customer addresses, orders and payments through server-side authorization and RLS.
- Calculate prices and totals on the server, verify Paystack transaction details and authenticate webhooks.
- Prevent duplicate order/payment processing and never store card numbers or CVVs.
- Use HTTPS, secure production settings, monitoring, backups and dependency reviews.
- Perform production security testing before launch.

Do not treat client-side validation or a successful build as a security boundary. No secrets or private customer information should be committed to GitHub.

## Development Roadmap

### Phase 1 — Project Foundation

- [x] Project initialization and Git/GitHub setup
- [x] Development branch configuration and application foundation
- [x] Brand identity and typography
- [x] Responsive landing page and professional navbar
- [x] Light and dark mode and persistent theme preferences
- [x] Animated hero carousel
- [x] Demonstration product search, filtering and sorting
- [x] Product preview dialogs
- [x] Production build validation
- [x] Development integration
- [x] Staging integration

### Phase 2 — Authentication UI

- [x] Authentication feature branch and folder structure
- [x] Reusable theme toggle and shared navbar
- [x] Reusable authentication layout
- [x] Customer registration interface
- [x] Customer sign-in interface
- [x] Forgot password interface
- [x] Reusable password input and visibility controls
- [x] Client-side form validation and friendly feedback
- [x] Professional authentication photographs
- [x] Authentication form spacing improvements
- [x] ESLint and TypeScript validation
- [x] Production build validation
- [x] Authentication feature integration into dev
- [x] Phase 2 browser/interface verification
- [x] Documentation integration into dev
- [x] Phase 2 staging integration
- [x] Staging build verification

### Phase 3 — Database and Real Authentication

- [x] Authentication backend feature branch
- [x] Supabase project configuration
- [x] Supabase dependency installation
- [x] Environment variable configuration
- [x] Supabase browser client
- [x] Supabase server client
- [x] Authentication session proxy
- [x] PostgreSQL database schema
- [x] Customer profile management implementation
- [x] Automatic customer profile creation
- [x] Database Row Level Security
- [x] Server-side Zod validation
- [x] Real customer registration
- [x] Brevo SMTP integration
- [x] Branded authentication email templates
- [x] Email verification
- [x] Real customer sign-in
- [x] Cookie-based session management implementation
- [x] Authentication request loading indicators
- [x] User-friendly authentication error handling
- [x] Password recovery email integration
- [x] Password reset interface and functionality
- [x] Protected customer account page implementation
- [x] Authentication-aware navigation implementation
- [x] Sign-out functionality implementation
- [x] Resend verification email implementation
- [x] Professional customer account dashboard
- [x] Editable customer profile implementation
- [x] Centralized global CSS styling
- [x] Database profile isolation testing
- [x] ESLint validation
- [x] TypeScript validation
- [x] Production build validation
- [ ] Confirm sensitive authentication logging protection
- [ ] Final browser and responsive verification
- [ ] Session, sign-out and resend verification browser checks
- [ ] Cross-customer end-to-end authorization verification
- [ ] Development integration
- [ ] Staging integration
- [ ] Staging build verification

### Phase 4 — Product Catalogue and Shopping Cart

- [ ] Product database schema and category management
- [ ] Dedicated main shopping interface (`/products`)
- [ ] Product catalogue and individual product details
- [ ] Product image management
- [ ] Product search, filtering, sorting and pagination
- [ ] Inventory availability
- [ ] Shopping cart functionality and quantity management
- [ ] Remove items from cart
- [ ] Cart persistence and total calculations
- [ ] Guest shopping support
- [ ] Customer wishlist
- [ ] Product catalogue navigation from the account page
- [ ] Default post-login navigation to the shopping interface
- [ ] Safe internal return destinations for sign-in
- [ ] Responsive and functional testing
- [ ] Development and staging integration

### Phase 5 — Checkout and Payment Integration

- [ ] Checkout interface
- [ ] Guest checkout
- [ ] Registered customer checkout
- [ ] Customer delivery information
- [ ] Delivery fee configuration
- [ ] Order summary
- [ ] Paystack test integration
- [ ] Secure payment initialization
- [ ] Server-side payment verification
- [ ] Payment webhook integration
- [ ] Successful payment confirmation
- [ ] Failed and pending payment handling
- [ ] Payment transaction records
- [ ] Duplicate payment protection and payment security testing

### Phase 6 — Customer Order Management

- [x] Basic customer account dashboard (introduced in Phase 3)
- [x] Basic customer profile update implementation (introduced in Phase 3)
- [ ] Extend customer account dashboard with order-related features
- [ ] Customer address management
- [ ] Order creation
- [ ] Order history
- [ ] Individual order details
- [ ] Order status tracking
- [ ] Payment history
- [ ] Order confirmation emails
- [ ] Expanded customer account security and verification

### Phase 7 — Administrator Dashboard

- [ ] Administrator authentication
- [ ] Role-based authorization
- [ ] Protected administrator dashboard
- [ ] Product management
- [ ] Category management
- [ ] Inventory management
- [ ] Customer management
- [ ] Order management
- [ ] Payment monitoring
- [ ] Sales overview
- [ ] Dashboard analytics
- [ ] Administrator activity logging

### Phase 8 — Security, Testing and Deployment

- [ ] Comprehensive application testing
- [ ] Authentication and authorization security testing
- [ ] Database security testing
- [ ] Payment integration testing
- [ ] Responsive interface testing
- [ ] Accessibility review
- [ ] Performance optimization
- [ ] Production environment configuration
- [ ] Authenticated email domain and deliverability verification
- [ ] Database backup strategy
- [ ] Error monitoring
- [ ] Vercel production deployment
- [ ] Post-deployment verification
- [ ] Final project documentation

## Demonstration Products

The landing page currently uses illustrative product images, descriptions and prices. Phase 4 will introduce a database-backed catalogue with product and inventory records. The present storefront does not process real orders or payments.

## Future Scalability

After the initial release, possible extensions include:

- More advanced recommendations, customer reviews and ratings.
- Enhanced wishlist functionality and personalized shopping.
- Promotional campaigns, discounts and coupons.
- Expanded inventory management and business analytics.
- Additional payment options and delivery integrations.
- Improved caching and background processing.
- Separate backend services only when actual technical or business needs justify them.

## Repository

[GitHub — NovaMart](https://github.com/julietmbah/novamart)

---

**NovaMart — Shop Smarter. Live Better.**


## Phase 4 — Account shopping integration

This increment preserves the previous catalogue, UI redesign, guest shopping, authentication and price/stock quote endpoint. No additional npm dependencies are required.

### Installation

1. Stop the development server. Extract the replacement ZIP into the project root on `feature/product-catalogue`.
2. In the **development/staging** Supabase project's SQL Editor, execute the complete `supabase/migrations/20261204000600_create_customer_shopping.sql` file **once**, after the existing product and variant migrations. Alternatively use your established Supabase migration workflow, but do not apply the same migration twice. Do not rerun catalogue seeds.
3. Run `npm run lint`, `npx tsc --noEmit`, `npm run build`, and `npm run dev`. If dependency installation is required, use `npm ci` with the existing lockfile. The application still uses port 3001.
4. Run `node tests/shopping-store.mock.mjs` for mocked client-store regression checks.

### Behaviour and security

- Guests retain browser-local items. The old `novamart-cart-v1` data is migrated into `novamart-guest-cart-v2` without reseeding. Existing browser carts cannot be retrospectively attributed to a user; the first verified account that signs in receives the guest cart.
- Verified accounts persist product IDs, variant IDs and quantities, plus saved product IDs, in `customer_shopping`. No client-supplied price is saved. Database RLS permits reading only the owning account. All writes use an authenticated, ownership-checked RPC with a per-account row lock. Direct client table writes are revoked. Merge tokens protect against repeated imports, including retries after a lost response.
- Guest quantities are added to existing matching variants, capped by available stock and the existing 99-unit/50-line limits. Unavailable guest selections are skipped; existing account selections are retained, including selections that subsequently become unavailable. The UI reports adjusted merges. Wishlist limit is 100 unique products; wishlist requires sign-in and is product-level rather than variant-level.
- Account changes update the local store immediately after confirmed writes. Other active devices refresh every 15 seconds and on focus, visibility or reconnect; no realtime publication or WebSocket is required. This is online, eventual synchronization, not an offline queue. Modern browsers use Web Locks for guest-cart operations across tabs; browsers without Web Locks fall back to uncoordinated local storage writes.
- Sign-out clears the in-memory account snapshot. A signed-in customer's cart is not copied into the guest cart. Auth events notify other tabs. Account mutations carry the expected account ID and the server verifies it independently. Recovery pages do not import guest carts.
- If the shopping API is unavailable the UI presents a retry state instead of silently treating the user as a guest. After a failed or timed-out write, check the refreshed state before retrying; ordinary add operations are not idempotent across manual retries.
- `/wishlist` provides add/remove, product details, selection and add-to-cart actions. Guest wishlist actions go to login. The existing sign-in redirect to `/products` is preserved. The mobile navigation and desktop account dropdown expose the wishlist.
- Stock is not reserved by this feature. Checkout and payment remain Phase 5. Verify mutation origin checks on the actual production host/reverse proxy during deployment.

### Live acceptance checklist (not executed in the packaging environment)

Use two verified test accounts in a development database and two separate browser profiles/devices. Do not use real customers for destructive tests.

1. Add a base product and a specific variant as a guest; reload and confirm persistence. Sign into account A with an existing cart, and confirm matching quantities merge once. Reload twice; no duplication. Check stock-limited and unavailable guest items.
2. Add, decrement, increment and remove items in account A. Confirm the navbar count and order summary match. Verify current database prices and stock are displayed, and out-of-stock increases fail.
3. Sign into A in a second browser. Confirm both devices converge within approximately 15 seconds while visible or immediately after focus/refresh. Try concurrent adds, stale quantity changes and removals.
4. Save and remove favourites from the shop and details page; verify `/wishlist`, reload and second-device synchronization. Try a variant product and an out-of-stock product.
5. Sign out; the account cart and wishlist must disappear locally. Sign into B and confirm A's cart/wishlist are absent. Return to A and verify its original records are intact. Try this in another tab too.
6. As account B, attempt a direct SELECT on A's row using the browser Supabase client; expect zero rows. Attempt a direct INSERT/UPDATE/DELETE on `customer_shopping`; expect permission denied. Attempt `mutate_customer_shopping` with `p_user` set to A's ID; expect permission denied. Repeat with anonymous session; no access. Try malformed action/quantity and cross-origin POST requests; expect rejection. Do not use service-role credentials for RLS checks.
7. Disconnect network during merge and retry after reconnecting. Confirm guest data is retained until confirmed and imported no more than once. Check API-failure UI and logout during synchronization.
8. Verify light/dark mode, mobile/tablet/desktop navigation, card heights, wishlist heart placement, dropdown keyboard escape/outside-click, empty states, skeletons and no horizontal overflow.

Only after live verification should Phase 4 be committed and merged via GitHub pull requests. The full dependency install, full Next.js build and live SQL migration/RLS checks were not executed in the packaging environment.
