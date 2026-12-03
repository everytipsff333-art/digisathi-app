# DigiSathi demo platform

DigiSathi is an India-focused financial product referral and partner management
platform with separate Admin, Employee, and Partner workspaces.

> **Demo environment only:** seeded accounts and workflow records are fictional.
> The app can calculate configured fixed demo commissions and record demo payout
> requests, but does not connect to financial providers, perform KYC, or transfer
> money. Never enter real customer names, identity, contact, or financial data.

## Requirements

- Node.js 24 or newer and npm
- Docker Compose for the included PostgreSQL service, or an existing PostgreSQL
  database

## Local setup

```bash
npm install
cp .env.example .env
```

Set a private random `NEXTAUTH_SECRET` (at least 32 bytes) and a private
`DEMO_PASSWORD` (at least 12 characters and no more than 72 UTF-8 bytes) in the
local `.env`. Never commit `.env` or use demo accounts in a live system.

Start PostgreSQL, generate the client, apply migrations, seed fictional demo
records, and start the application:

```bash
npm run db:up
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

If Docker is unavailable, use a PostgreSQL database you control and set its
connection string in `.env`. Do not put database credentials in source control.
Open the forwarded port 3000 in Codespaces.

Sign in using one of these local demo emails and the `DEMO_PASSWORD` set in
`.env`:

- `admin@demo.digisathi.test`
- `employee@demo.digisathi.test`
- `partner@demo.digisathi.test`

The seed is repeatable and uses fictional names/labels. To stop the local
database, run `npm run db:down`; its Docker volume is retained.

## Role workspaces

Each route requires an active account with the matching role. Server actions
also check authorization, ownership, and validated inputs.

**Admin**

- `/admin` — overview
- `/admin/employees` — account management
- `/admin/partners` — account management and employee assignments
- `/admin/products` — catalog and fixed commission rules
- `/admin/campaigns` — campaign details, product associations, and status
- `/admin/leads` — pipeline, status, and employee assignment
- `/admin/commissions` — commission review
- `/admin/payouts` — demo payout review
- `/admin/reports` — database-driven summaries
- `/admin/settings` — supported platform settings

**Employee**

- `/employee` — overview
- `/employee/partners` — assigned partners only
- `/employee/leads` — assigned leads only
- `/employee/followups` — structured follow-up outcomes
- `/employee/performance` — assigned-work statistics
- `/employee/profile` — own profile

**Partner**

- `/partner` — overview
- `/partner/profile` — own profile
- `/partner/products` — available products
- `/partner/campaigns` — active campaigns
- `/partner/referrals` — submit and track referrals
- `/partner/leads` — own leads
- `/partner/commissions` — own commission records
- `/partner/payouts` — own demo payout requests/history

## Demo workflow

Partners can submit a referral against an active product. The system stores a
generic pseudonymous label rather than a customer name or contact information.
An assigned employee can update a lead to Contacted or In Progress and log a
fixed outcome. Admins control assignment and final lead status. Marking a lead
Completed creates a pending commission using the product's configured fixed
demo amount.

Partners can request a payout only against their approved demo commission
balance. Admins may approve, reject, or mark the request **DEMO COMPLETED**.
That status records a local demo workflow only: no money is moved or transferred.

Dashboards and reports query the current database; empty databases show zero
records. The seed includes fictional examples for trying the workflow.

## Checks

```bash
npm run db:generate
npm run typecheck
npm run lint
npm test
npm run build
```

## Project map

- `src/app/admin`, `src/app/employee`, `src/app/partner`: role-protected routes
- `src/app/actions.ts`: server-validated mutations and ownership checks
- `src/lib/auth`: credentials login and server-side authorization
- `src/components/panels`: responsive navigation, dashboards, and data views
- `prisma/schema.prisma`: PostgreSQL application models and relationships
- `prisma/migrations`: additive, versioned schema migrations
- `prisma/seed.mjs`: repeatable local-only demo accounts and records

This is a development demo, not a production-ready financial service. Provider
or KYC integrations, customer-consent flows, approved live commission rules,
and real payout processing require separate authorization, agreements,
security/compliance review, operational controls, and provider-specific work.
