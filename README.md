# Finance

Expenses, invoicing and P&L for a business that trades under one name or several.

- **Expenses** — record spending per business, attach the proof, and split it into gateway charges, GST and net revenue
- **Invoices** — raise them from a delivery order, a customer's GST certificate or a quotation deck; email them; record instalments against them
- **Reports** — dashboard, P&L by business and category, Excel export

Runs on **Supabase** (database + file storage) and **Vercel** (hosting). Those are the only two accounts you need.

---

## Setting it up

### 1. Create a Supabase project

At [supabase.com](https://supabase.com), create a project and note the database password you choose — it isn't shown again.

### 2. Deploy to Vercel

Import this repository at [vercel.com/new](https://vercel.com/new). Before the first deploy, add these under **Settings → Environment Variables**. There are only four, and everything else is entered inside the app afterwards.

| Variable | Where it comes from |
| --- | --- |
| `DATABASE_URL` | Supabase → Project Settings → Database → Connection string → **Transaction pooler** (port 6543) |
| `DIRECT_URL` | Same screen, **Session pooler** (port 5432). Used to apply migrations during the build |
| `AUTH_SECRET` | Generate one: `openssl rand -base64 32` |
| `NEXT_PUBLIC_APP_NAME` | What the app calls itself, e.g. your company name |

Database migrations run automatically on every deploy, so there is no separate migration step.

### 3. Open the site

The first visit lands on **`/setup`**. It creates your administrator account and your first business, then locks itself permanently — once an account exists, `/setup` is unreachable.

If your deployment URL is public before you get there, set `SETUP_TOKEN` to any random string first; `/setup` will then also ask for it.

### 4. Enter your storage and email credentials

Sign in and open **Settings → System**:

- **File storage** — your Supabase project URL and `service_role` key. The private bucket is created for you when you save. Needed before anyone can attach a screenshot, delivery order or payment proof.
- **Outgoing email** — your SMTP host, username and password, with a **Send test email** button so you can prove they work before relying on them. Optional; everything except emailing invoices works without it.

Both take effect immediately, with no redeploy. Secrets are encrypted before being stored, and are never sent back to a browser once saved — the form shows only whether one is present.

If you would rather configure the deployment entirely from environment variables, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET` and the `SMTP_*` set still work and are used as the fallback. `.env.example` lists them.

> `DATABASE_URL` and `AUTH_SECRET` are the two things that can't be moved into Settings: the app needs the first to read the settings table at all, and the second to verify that whoever is asking to change it is an admin.

### 5. Fill in your invoice details

**Invoice Settings** is where the business's identity lives: legal name, address, GST registration and GSTIN, logo, signature, bank block, invoice numbering, colours and the covering email. Nothing about your business is in the source code, so none of this needs a developer.

Add more businesses under **Companies**; each gets its own identity, numbering series and members.

---

## Running it locally

```bash
npm install
cp .env.example .env.local   # then fill it in
npx prisma migrate deploy
npm run dev
```

Open <http://localhost:3000>.

```bash
npm test        # money-path checks: GST breakup, numbering, parsing, email
npm run lint
```

---

## How access works

Two mechanisms, applied by every page and every route on its own — there is no proxy layer, and Next.js is explicit that a proxy should not be the security boundary.

- **Role** — `ADMIN` manages users, businesses, invoice settings and the item catalog, and is the only role that can delete an invoice. `MEMBER` does the day-to-day work.
- **Membership** — a `CompanyMember` row grants access to one business. Everything scoped to a business (expenses, invoices, payments, reports, uploaded files) is filtered by it. Admins reach every business.

Roles are read from the database on each request, so removing an account or demoting an admin takes effect immediately rather than whenever their session happens to expire.

Uploaded files live in a private bucket. The only way to read one is `/api/uploads/[filename]`, which resolves the file to the record that references it and checks membership before streaming a byte.

---

## Provisioning without the browser

For automated deployments, `npm run db:seed` creates the first admin from `SEED_ADMIN_NAME`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` and optionally `SEED_COMPANY_NAME`. Most people should use `/setup` instead.
