# NovaMart

### Shop Smarter. Live Better.

NovaMart is a modern, mobile-first, full-stack e-commerce application designed to provide a simple, secure and enjoyable online shopping experience.

The project combines a premium user interface with a maintainable full-stack architecture, with the goal of evolving into a real-world e-commerce business.

## Project Status

Currently under active development.

| Phase | Description | Status |
|---|---|---|
| Phase 1 | Project Foundation | Completed |
| Phase 2 | Authentication UI | Implemented — Staging integration pending |
| Phase 3 | Database and Real Authentication | Upcoming |
| Phase 4 | Product Catalogue and Shopping Cart | Planned |
| Phase 5 | Checkout and Payment Integration | Planned |
| Phase 6 | Customer Order Management | Planned |
| Phase 7 | Administrator Dashboard | Planned |
| Phase 8 | Security, Testing and Deployment | Planned |

## Features

### Implemented

- Responsive e-commerce landing page
- Professional shared application navbar
- Animated hero image carousel
- Light and dark mode switching
- Persistent theme preferences
- Product search and category filtering
- Product price sorting
- Product preview dialogs
- Responsive product and category cards
- Mobile-friendly navigation
- Custom branding and favicon
- Accessible user interface
- Responsive customer registration interface
- Responsive customer sign-in interface
- Forgot password interface
- Reusable authentication layout
- Reusable authentication form components
- Password visibility controls
- Client-side authentication form validation
- User-friendly validation messages
- Unique high-resolution authentication photographs
- Automatic image fallback
- Responsive navigation across customer-facing pages

### Upcoming Features

- Supabase database integration
- Real customer registration and authentication
- Email verification
- Secure session management
- Password recovery and reset functionality
- Protected customer account pages
- Secure sign-out functionality
- Product listing and individual product pages
- Shopping cart and quantity management
- Guest checkout
- Secure Paystack payment integration
- Payment verification and webhooks
- Customer order management
- Protected administrator dashboard
- Product and inventory management
- Production deployment

## Technology Stack

| Technology | Purpose | Status |
|---|---|---|
| Next.js | Full-stack framework | Integrated |
| React | User interface | Integrated |
| TypeScript | Type-safe development | Integrated |
| Tailwind CSS | Responsive styling | Integrated |
| Lucide React | Icons | Integrated |
| Manrope | Heading typography | Integrated |
| Inter | Body typography | Integrated |
| Supabase | Database and authentication | Planned |
| PostgreSQL | Relational database | Planned |
| Zod | Schema and input validation | Planned |
| Paystack | Payment processing | Planned |
| Vercel | Production deployment | Planned |
| Git and GitHub | Version control | Integrated |

## Architecture

NovaMart uses the Next.js App Router and a modular monolithic architecture.

Frontend and backend functionality will exist within a single Next.js application, with clearly separated responsibilities and reusable components.

The architecture is designed to support future expansion without requiring an unnecessary complete rewrite.

### Architectural Principles

- Separation of concerns
- Reusable components
- Modular application structure
- Type-safe development
- Server-side validation
- Secure authentication and authorization
- Responsive and accessible user interfaces
- Maintainable and scalable code
- Consistent error handling
- Secure environment variable management
- Performance-conscious development

### Current Application Structure

```text
novamart/
├── public/
│   └── images/
├── src/
│   ├── app/
│   │   ├── forgot-password/
│   │   │   └── page.tsx
│   │   ├── login/
│   │   │   └── page.tsx
│   │   ├── register/
│   │   │   └── page.tsx
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   └── components/
│       ├── auth/
│       │   ├── auth-form.css
│       │   ├── auth-layout.tsx
│       │   ├── auth-product-image.tsx
│       │   ├── forgot-password-form.tsx
│       │   ├── login-form.tsx
│       │   ├── password-input.tsx
│       │   └── register-form.tsx
│       ├── navbar.tsx
│       ├── storefront.tsx
│       └── theme-toggle.tsx
├── package.json
├── README.md
└── tsconfig.json
```

The structure above highlights the primary application files and is not an exhaustive listing of every project file.

## Brand Identity

NovaMart features a premium Ocean Teal design system with consistent light and dark themes.

### Brand Colours

| Colour | Hex Code |
|---|---|
| Ocean Teal | #0F766E |
| Warm Ivory | #F9FAF7 |
| Charcoal | #20312F |
| Soft Seafoam | #E4F3EF |
| Soft Coral | #F28B70 |
| Dark Background | #101F1D |
| Dark Primary | #2DD4BF |

### Typography

| Font | Purpose |
|---|---|
| Manrope | Headings and prominent interface elements |
| Inter | Body text, navigation and form elements |

### Design Principles

- Clean and professional visual presentation
- Mobile-first responsive design
- Consistent typography and spacing
- Accessible interface components
- High-quality realistic product photographs
- Consistent light and dark themes
- User-friendly navigation
- Friendly and understandable error messages
- Appropriate animations and visual feedback
- Loading indicators for actual pending operations

## Application Routes

| Route | Description | Status |
|---|---|---|
| `/` | E-commerce landing page | Implemented |
| `/register` | Customer registration interface | UI Implemented |
| `/login` | Customer sign-in interface | UI Implemented |
| `/forgot-password` | Password recovery interface | UI Implemented |

Additional routes will be introduced as development progresses.

## Phase 2 — Authentication UI

Phase 2 introduces responsive customer authentication interfaces and reusable application navigation.

### Implemented Authentication Features

- Customer registration form
- Customer sign-in form
- Forgot password form
- Reusable authentication layout
- Shared application navbar
- Reusable password input component
- Password visibility toggle
- Email address validation
- Password validation
- Confirm password validation
- User-friendly form validation messages
- Unique professional authentication photographs
- Responsive layouts across different screen sizes
- Persistent light and dark themes
- Improved authentication form spacing
- Accessible form controls

### Registration Interface

The registration interface provides the following fields:

- Full name
- Email address
- Password
- Confirm password

The form performs client-side validation and provides clear feedback when invalid information is entered.

### Sign-in Interface

The sign-in interface provides:

- Email address field
- Password field
- Password visibility toggle
- Forgot password navigation
- Create an account navigation
- Client-side form validation

### Forgot Password Interface

The password recovery interface provides:

- Email address field
- Email address validation
- Send reset link button
- Back to sign in navigation
- User-friendly validation feedback

### Current Authentication Status

The authentication interfaces have been implemented.

Actual customer accounts, password storage, authentication sessions, email verification and password reset emails are not yet connected.

Real authentication functionality will be implemented using Supabase Auth in Phase 3.

The current forms are intended for interface and validation testing only. They do not simulate successful account creation, authentication or password recovery.

## Getting Started

### Prerequisites

Ensure the following tools are installed:

- Node.js
- npm
- Git
- Visual Studio Code (recommended)

### Development Environment

The project has been developed using:

| Tool | Version |
|---|---|
| Node.js | 24.22.0 |
| npm | 11.19.1 |
| Next.js | 16.4.6 |

### Installation

Clone the repository:

```bash
git clone https://github.com/julietmbah/novamart.git
```

Navigate into the project:

```bash
cd novamart
```

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Open the application at:

http://localhost:3001

### Production Build

Create an optimized production build:

```bash
npm run build
```

Start the production server on port 3001:

```bash
npm run start -- --port 3001
```

Open the production application locally at:

http://localhost:3001

## Environment Variables

Environment-specific configuration will be introduced during backend integration.

Planned environment variables will support:

- Supabase database configuration
- Supabase authentication configuration
- Payment gateway configuration
- Application environment settings
- Secure server-side credentials

Sensitive environment variables must never be committed to GitHub.

Public environment variable examples will be documented in an `.env.example` file when backend integration begins.

Actual credentials will be stored in `.env.local` during local development and configured securely in the production hosting environment.

## Code Quality

### ESLint

Run ESLint to identify code quality issues:

```bash
npm run lint
```

### TypeScript

Run TypeScript checks:

```bash
npx tsc --noEmit
```

### Production Compilation

Create a production build:

```bash
npm run build
```

All code quality checks must pass before a feature is promoted to staging.

## Quality Assurance

### Latest Verified Results

| Check | Status |
|---|---|
| ESLint validation | Passed |
| TypeScript validation | Passed |
| Production compilation | Passed |
| Static page generation | Passed |
| Page optimization | Passed |
| Authentication route compilation | Passed |

The Phase 2 production build completed successfully without compilation or TypeScript errors.

### Interface Testing

Interface testing covers:

- Application navigation
- Form validation
- Password visibility controls
- Image loading and fallback behaviour
- Light and dark theme functionality
- Persistent theme preferences
- Mobile navigation
- Responsive screen layouts
- User-friendly feedback
- Authentication page accessibility

### Responsive Design Targets

The application is designed to support:

| Device Category | Reference Width |
|---|---|
| Small mobile | 320px |
| Mobile | 390px |
| Tablet | 768px |
| Laptop | 1024px |
| Desktop | 1440px |

Responsive behaviour should be verified whenever new interfaces are introduced.

## Git Branch Strategy

NovaMart follows a structured Git branching workflow to maintain code quality and support controlled feature integration.

| Branch | Purpose |
|---|---|
| `main` | Stable production releases |
| `staging` | Pre-production testing |
| `dev` | Development integration |
| `feature/*` | Individual feature development |
| `fix/*` | Bug fixes and corrective changes |

### Integration Workflow

```text
feature/* or fix/*
        |
        v
       dev
        |
        v
     staging
        |
        v
      main
```

All new features and fixes are developed on dedicated branches before being tested and merged through GitHub Pull Requests.

The `main` branch is reserved for stable production releases.

### Development Workflow

1. Synchronize the local development branch.
2. Create a dedicated feature or fix branch.
3. Implement the required changes.
4. Run the applicable code quality checks.
5. Review and update project documentation.
6. Commit the changes using a descriptive commit message.
7. Push the branch to GitHub.
8. Create a Pull Request into `dev`.
9. Review and merge the Pull Request.
10. Synchronize the local development branch.
11. Create a Pull Request from `dev` into `staging`.
12. Verify the staging application.
13. Promote staging into `main` when a production release is approved.

### Commit Message Convention

The project uses descriptive Conventional Commit-style messages.

Examples:

```text
feat: implement customer authentication interfaces
fix: resolve authentication form spacing
docs: update project documentation
refactor: extract shared navigation components
style: improve responsive application layout
test: add authentication validation tests
chore: update project dependencies
```

## Security

NovaMart is being developed with security as a core architectural requirement.

### Current Security Considerations

- Client-side authentication form validation
- Type-safe application development
- User-friendly validation messages
- No simulated successful authentication
- No storage of sample authentication credentials
- No exposure of raw backend errors through authentication forms

Client-side validation alone is not considered a security boundary. Server-side validation and authorization will be implemented during backend integration.

### Planned Security Implementations

- Secure server-side authentication
- Server-side authorization
- Database Row Level Security
- Server-side input validation
- Secure session management
- Email verification
- Secure password recovery
- Protected customer routes
- Role-based access control
- Protected administrator routes
- Rate limiting for sensitive operations
- Protection against unauthorized data access
- Secure payment initialization
- Server-side payment verification
- Authenticated payment webhooks
- Protection of customer information
- Secure environment variable management
- Security logging and monitoring
- Production security testing

Sensitive credentials, private keys, access tokens and customer information must never be committed to GitHub.

## Development Roadmap

### Phase 1 — Project Foundation

- [x] Project initialization
- [x] Git and GitHub configuration
- [x] Development branch configuration
- [x] Project foundation
- [x] Brand identity and typography
- [x] Responsive landing page
- [x] Professional navigation bar
- [x] Light and dark mode
- [x] Persistent theme preferences
- [x] Animated hero carousel
- [x] Product search
- [x] Category filtering
- [x] Product sorting
- [x] Product preview dialogs
- [x] Production build validation
- [x] Development integration
- [x] Staging integration

### Phase 2 — Authentication UI

- [x] Authentication feature branch
- [x] Authentication folder structure
- [x] Reusable theme toggle
- [x] Shared application navbar
- [x] Reusable authentication layout
- [x] Customer registration interface
- [x] Customer sign-in interface
- [x] Forgot password interface
- [x] Reusable password input
- [x] Password visibility controls
- [x] Client-side form validation
- [x] User-friendly validation messages
- [x] Professional authentication photographs
- [x] Authentication form spacing improvements
- [x] ESLint validation
- [x] TypeScript validation
- [x] Production build validation
- [x] Authentication feature integration into dev
- [ ] Final responsive interface verification
- [ ] Documentation integration into dev
- [ ] Phase 2 staging integration
- [ ] Staging build verification

### Phase 3 — Database and Real Authentication

- [ ] Authentication backend feature branch
- [ ] Supabase project configuration
- [ ] Supabase dependency installation
- [ ] Environment variable configuration
- [ ] Supabase browser client
- [ ] Supabase server client
- [ ] PostgreSQL database schema
- [ ] Customer profile management
- [ ] Database Row Level Security
- [ ] Server-side input validation
- [ ] Real customer registration
- [ ] Email verification
- [ ] Secure customer sign-in
- [ ] Secure session management
- [ ] Authentication request loading indicators
- [ ] User-friendly authentication error handling
- [ ] Password recovery email integration
- [ ] Password reset interface and functionality
- [ ] Protected customer account pages
- [ ] Authentication-aware navigation
- [ ] Secure sign-out functionality
- [ ] Authentication security testing
- [ ] Production build validation
- [ ] Development integration
- [ ] Staging integration

### Phase 4 — Product Catalogue and Shopping Cart

- [ ] Product database schema
- [ ] Product category management
- [ ] Product catalogue
- [ ] Individual product details
- [ ] Product image management
- [ ] Product search
- [ ] Product filtering and sorting
- [ ] Product pagination
- [ ] Inventory availability
- [ ] Shopping cart functionality
- [ ] Cart quantity management
- [ ] Remove items from cart
- [ ] Cart persistence
- [ ] Cart total calculations
- [ ] Guest shopping support

### Phase 5 — Checkout and Payment Integration

- [ ] Checkout interface
- [ ] Guest checkout
- [ ] Registered customer checkout
- [ ] Customer delivery information
- [ ] Delivery fee configuration
- [ ] Order summary
- [ ] Paystack integration
- [ ] Secure payment initialization
- [ ] Server-side payment verification
- [ ] Payment webhook integration
- [ ] Successful payment confirmation
- [ ] Failed payment handling
- [ ] Payment transaction records
- [ ] Payment security testing

### Phase 6 — Customer Order Management

- [ ] Customer account dashboard
- [ ] Customer profile updates
- [ ] Customer address management
- [ ] Order creation
- [ ] Order history
- [ ] Individual order details
- [ ] Order status tracking
- [ ] Payment history
- [ ] Order confirmation emails
- [ ] Customer account security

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
- [ ] Authentication security testing
- [ ] Authorization testing
- [ ] Database security testing
- [ ] Payment integration testing
- [ ] Responsive interface testing
- [ ] Accessibility review
- [ ] Performance optimization
- [ ] Production environment configuration
- [ ] Database backup strategy
- [ ] Error monitoring
- [ ] Production deployment
- [ ] Post-deployment verification
- [ ] Final project documentation

## Demonstration Products

The current product images, descriptions and prices are illustrative and are used for development purposes.

Real product information will be introduced when the product catalogue and database integration are implemented.

The current storefront does not process real customer orders or payments.

## Future Scalability

NovaMart is designed to support gradual expansion as the application grows.

Potential future improvements include:

- Advanced product recommendations
- Customer reviews and ratings
- Wishlist functionality
- Promotional campaigns
- Discount and coupon management
- Advanced inventory management
- Enhanced reporting and analytics
- Additional payment options
- Delivery service integrations
- Improved caching strategies
- Background job processing
- Dedicated backend services where justified by application complexity

Future architectural changes will be driven by actual business and technical requirements.

## Repository

GitHub:

https://github.com/julietmbah/novamart

---

**NovaMart — Shop Smarter. Live Better.**