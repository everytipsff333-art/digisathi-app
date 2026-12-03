# DigiSathi foundation

DigiSathi is an India-focused financial product referral and partner platform.
This project is the initial Next.js foundation for the Admin, Employee, and
Partner workspaces.

> **Demo-only foundation:** sample dashboard figures and seeded accounts are
> fictional. This phase does not connect to financial providers, perform KYC,
> calculate commissions, or process payments. Do not enter real customer or
> identity information.

## What you need

- GitHub Codespaces or another development environment
- Node.js 24 or newer and npm
- Docker with Docker Compose for the included local PostgreSQL service, or an
  existing PostgreSQL database

No deployment or paid cloud service is needed to run the local demo.

## Start in Codespaces

Open the repository in a Codespace, then open its terminal and run:

```bash
npm install
cp .env.example .env
```

Edit `.env` and replace `NEXTAUTH_SECRET` with a private random value. In the
Codespaces terminal you can create one with:

```bash
openssl rand -base64 32
```

Set `DEMO_PASSWORD` to a private password with at least 12 characters. It is
used only by the local demo seed and must be 72 UTF-8 bytes or fewer. Never
commit `.env` or use these demo accounts in a live system.

Start the local database:

```bash
npm run db:up
```

If Docker is unavailable, use a PostgreSQL database you already control and
change `DATABASE_URL` in `.env`. Do not put database credentials in source
control.

Create the database tables and local demo accounts:

```bash
npm run db:generate
npm run db:migrate
npm run db:seed
```

Start the app:

```bash
npm run dev
```

Open the forwarded port 3000 in Codespaces. The demo sign-in emails are:

- `admin@demo.digisathi.test`
- `employee@demo.digisathi.test`
- `partner@demo.digisathi.test`

All three use the local `DEMO_PASSWORD` value from your `.env`. The same
password is deliberately used only to make this disposable demo easier to try.

To stop the local database, run `npm run db:down`. The database volume is
retained so your local demo data remains available.

## Checks

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Project map

- `src/app/admin`, `src/app/employee`, `src/app/partner`: role-protected panels
- `src/lib/auth`: credentials validation and server-side access checks
- `src/features/demo`: clearly labeled illustrative dashboard content
- `prisma/schema.prisma`: PostgreSQL user and role foundation
- `prisma/migrations`: versioned database schema changes
- `prisma/seed.mjs`: local-only demo accounts

Each protected page checks the signed-in user's active database account and
role on the server. Any future API route that exposes protected data must also
call the server-side permission helper; hiding a link in the interface is not
access control.

Provider/KYC integrations, approved commission rules, customer-consent flows,
and real payout processing must be designed only after the relevant
authorizations and agreements are confirmed.

This is a development foundation, not a production-ready financial service.
Before any live launch, add an approved account-provisioning process, sign-in
rate limits, security/compliance review, operational monitoring, and the
provider-specific authorization and integration work.
