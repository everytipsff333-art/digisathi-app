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

Set a private random `NEXTAUTH_SECRET` (at least 32 bytes), a private
`FIELD_ENCRYPTION_KEY` (64 hexadecimal characters), and a private
`DEMO_PASSWORD` (at least 12 characters and no more than 72 UTF-8 bytes) in the
local `.env`. Generate the field key with `openssl rand -hex 32`. Never commit
`.env` or use demo accounts in a live system.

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
- `/admin/profile` — Admin name and login email
- `/admin/products` — catalog and fixed commission rules
- `/admin/campaigns` — campaign details, product associations, and status
- `/admin/announcements` — platform, live-product, or active-campaign
  announcements for one or all active Partners
- `/admin/notifications` — notifications addressed to the Admin account
- `/admin/leads` — pipeline, status, and employee assignment
- `/admin/commissions` — commission review
- `/admin/payouts` — demo payout review
- `/admin/audit` — searchable, date-filtered audit history
- `/admin/reports` — database-driven summaries
- `/admin/settings` — support contact, fixed role/payout policies, and
  non-secret security configuration status

**Employee**

- `/employee` — overview
- `/employee/partners` — currently assigned partners, encrypted phone details,
  and profile verification
- `/employee/leads` — currently assigned leads with date, status, product, and
  Partner filters
- `/employee/followups` — free-text activity notes, India-time scheduling, and
  upcoming/past filters
- `/employee/performance` — assigned-work statistics and last successful login
- `/employee/reports` — date-filtered assigned-work reports and CSV exports
- `/employee/profile` — own profile
- `/employee/notifications` — notifications addressed to the Employee account

**Partner**

- `/partner` — overview
- `/partner/profile` — own profile
- `/partner/team` — assigned Employee contacts
- `/partner/notifications` — Partner announcements and account messages
- `/partner/products` — available products
- `/partner/campaigns` — active campaigns
- `/partner/referrals` — submit and track referrals
- `/partner/leads` — own leads
- `/partner/commissions` — own commission records
- `/partner/payouts` — own demo payout requests/history
- `/partner/reports` — date-filtered partner reports and CSV exports

## Demo workflow

Partners can submit a referral against an active product with customer consent.
Submitted customer fields are encrypted before storage; legacy plaintext fields
remain readable for existing records. An assigned Employee can move a lead to
Pending review, approve it with a positive credit amount, reject it with a
reason, or mark it Action Required with an optional credit or explicit Skip
Balance. Lead approval and wallet credit are atomic. Admins control assignment,
announcements, and non-final lead workflow states.

Partners can generate a single-use product referral link and share it through
the phone's native share sheet or a copy-link fallback. The URL contains a
256-bit random token; only its SHA-256 hash is stored. Links expire after seven
days, can be submitted once, and are limited to 20 generated links per Partner
per hour. Public submissions require explicit consent and encrypt personal
fields before storage; the consent timestamp is recorded with each referral.
The page clearly warns that this demo must not receive
real personal information and does not send an application to a financial
provider.

Wallet balances come from immutable ledger entries and open withdrawal
reservations. Partners can request a withdrawal using encrypted UPI/bank
details. Admins approve or reject requests and record actual manual partial or
full payments with references. Recording a payment does not transfer money.

Dashboards and reports query the current database; empty databases show zero
records. Admin, Employee, and Partner reports support inclusive date filters and
role-scoped CSV downloads. Admin exports also include product and campaign
performance aggregated from linked products' leads and commissions in the
selected period. CSV files omit customer identity/contact fields and neutralize
spreadsheet formulas; exports are capped at 5,000 rows. The seed includes
fictional examples for trying the workflow.

## Checks

```bash
npm run db:generate
npm run typecheck
npm run lint
npm test
npm run build
```

## Cloudflare deployment

This project uses the OpenNext Cloudflare adapter. Configure the Worker build
command as `npm run cf:build` and the deploy command as `npm run cf:deploy`.
Both `open-next.config.ts` and `wrangler.jsonc` are source-controlled; do not
depend on deployment-time migration to create them. The Hyperdrive `id` in
`wrangler.jsonc` is the production Hyperdrive configuration bound as
`HYPERDRIVE`. Keep `remote: true` on that binding so OpenNext's deployment
platform proxy uses the remote Hyperdrive configuration instead of requiring a
local Postgres connection string.

The current `wrangler.jsonc` defines only the base Worker configuration; it
does not define isolated `preview` or named production environments. The
`cf:preview` script uses that base configuration, including its remote
Hyperdrive binding. Treat previews as potentially connected to the configured
database: do not run one against production data. Set up and verify a separate
preview Worker and non-production database before previewing. Runtime secrets
are not declared in source configuration and must be managed through Cloudflare
secret settings.

Keep the existing Hyperdrive configuration and origin unchanged unless the
owner explicitly approves an infrastructure change. The existing connection
uses the Supabase Transaction Pooler endpoint (project `qxeuryqqoqwiymepbkoz`,
Tokyo, port `6543`, username `postgres.qxeuryqqoqwiymepbkoz`). The Worker gets
its PostgreSQL connection from the existing `HYPERDRIVE` binding; it does not
read `DATABASE_URL` or `DIRECT_URL` at runtime. `DATABASE_URL` is required for
the local app's Prisma runtime fallback. `DIRECT_URL` is read by
`prisma.config.ts` for Prisma CLI commands and must be available only in the
authorized migration environment; use the Supabase Session Pooler endpoint
(port `5432`). Do not configure `DIRECT_URL` as a general Worker variable.
Never print or commit either connection string.

Cloudflare recommends a direct Supabase endpoint for Hyperdrive because both
Hyperdrive and the Supabase Transaction Pooler pool connections. This setup
retains the required transaction-pooler endpoint, limits the Worker-side pool,
and must be smoke-tested against the live Supabase project before relying on it.

Required Worker runtime configuration:

- `NEXTAUTH_URL`: `https://digisathi-app.everytipsff333.workers.dev`.
- `NEXTAUTH_SECRET` (secret): private random value of at least 32 bytes.
- `HYPERDRIVE`: binding to the production Hyperdrive configuration ID.
- `FIELD_ENCRYPTION_KEY` (secret): exactly 32 random bytes encoded as 64 hex
  characters. Keep the existing key stable; replacing it without re-encrypting
  stored PAN, referral, and payout data makes that data undecryptable.

`DEMO_PASSWORD` is only needed by the local seed script and is not required by
the Worker. `DIRECT_URL` belongs in the separately controlled migration
environment, not in the Worker. `DATABASE_URL` is required for local runtime
and tools that explicitly use it; the deployed Worker uses `HYPERDRIVE`.

Do not replace existing production secrets just to match these names. Verify
secret presence and binding names in Cloudflare without displaying values.
OpenNext receives Worker bindings from `wrangler`; the
`nodejs_compat_populate_process_env` flag makes configured variables available
to code that reads `process.env`, including NextAuth and field encryption.

## Migration review — not applied

`20261207050000_multi_credit_and_payout_idempotency` preserves existing rows,
removes the one-commission/one-wallet-entry-per-lead unique indexes so an
Action Required credit and a later approval can coexist, and adds a nullable,
unique payout-request idempotency key. Existing payout rows receive `NULL`,
which remains valid under PostgreSQL unique-index semantics. The base migrations
create the exact index names being replaced.

`20261207050500_secure_referral_links` adds a new table and indexes for hashed,
single-use share tokens and a nullable consent timestamp on `Referral`. Existing
rows are not backfilled, updated, or deleted. Rolling it back loses generated
link history and consent timestamps recorded after application.
Its foreign keys prevent deleting referenced Partners/products and allow a
deleted lead to leave the link record intact. Both migrations are forward-only
drafts and have not been applied. Rolling back the first migration after
multi-credit records exist cannot restore the unique lead indexes without
reconciling duplicates; rolling back the referral-link migration would discard
link history. Back up the database and prefer a forward repair; do not apply or
roll back either migration without owner approval and a recovery plan.

`20261207051000_employee_workspace_support` adds nullable `User.lastLoginAt`
and `PartnerProfile.phoneEncrypted` columns. It does not update, delete, or
backfill existing rows; existing users will have no last-login value until
their next successful sign-in, and existing Partners must submit a phone
number. Phone values are encrypted using the existing `FIELD_ENCRYPTION_KEY`.
The migration has not been applied. Rolling it back after deployment drops
last-login history and any encrypted phone values entered since application;
back up first and prefer forward repair. No migration or rollback is authorized
by this review.

## Project map

- `src/app/admin`, `src/app/employee`, `src/app/partner`: role-protected routes
- `src/app/actions.ts`: server-validated mutations and ownership checks
- `src/app/referral-actions.ts`: partner link creation and public referral submission
- `src/app/api/reports/export/route.ts`: role-scoped CSV exports
- `src/lib/auth`: credentials login and server-side authorization
- `src/components/panels`: responsive navigation, dashboards, and data views
- `prisma/schema.prisma`: PostgreSQL application models and relationships
- `prisma/migrations`: additive, versioned schema migrations
- `prisma/seed.mjs`: repeatable local-only demo accounts and records

This is a development demo, not a production-ready financial service. Provider
or KYC integrations, production-grade privacy notices, consent versioning and
retention controls, approved live commission rules, and real payout processing
require separate authorization, agreements, security/compliance review,
operational controls, and provider-specific work.
