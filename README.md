# ChitFund Pro

Mobile-first web app (installable PWA) for managing chit fund groups, collections,
manual auction entries and Gmail overdue reminders. Data lives in Postgres (Supabase).

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the folder structure, data layer,
database design, business rules and screen list.

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
```

With no `DATABASE_URL`, `npm run dev` runs on **built-in demo data** (a yellow banner says so).
Demo logins are defined in `src/lib/db/seed.ts`. Nothing is saved between restarts.

## Connect the database (Supabase)

1. Create a free project at <https://supabase.com> (pick the Mumbai region for India) and
   note the database password you set.
2. In the project, open **Connect** and copy the **Transaction pooler** connection string
   (port `6543`), replacing `[YOUR-PASSWORD]` with that password.
3. Copy `.env.example` to `.env.local`, then fill in `DATABASE_URL` and the `SEED_*` logins.
4. Create the tables:
   ```bash
   npm run db:setup
   ```
5. Create your logins (or drop `-- --users-only` to also load ~770 demo records):
   ```bash
   npm run db:seed -- --users-only
   ```
6. `npm run dev` now reads and writes your Supabase database. On Vercel, add the same
   `DATABASE_URL` under Project → Settings → Environment Variables.

> **Security:** `db:setup` turns on Row Level Security with no policies, so Supabase's public
> REST API (anon key) cannot read any table. Only the app's `DATABASE_URL` role can.
>
> **Editing in Supabase:** if anyone adds, edits or deletes payments directly in the Table
> Editor, run `npm run db:recalc` to rebuild each member's paid total.

## Gmail notifications

Every day at **9:00 AM IST** the app checks every active group. Members whose installment is
still unpaid after the due day + grace days go into **one overdue report email** (a table per
group), and each group also gets an alert under the 🔔 bell. Groups with *Email reminders to
customers* turned on also email customers who have an email address, on the schedule set in
**More → Notifications & email** (default: 2 days before, on the due date, every 3 days while
overdue). Nothing is sent twice for the same day, group and customer; every email is logged
in the `NotificationLog` table.

1. **Create a Gmail App Password** (the app can't use your normal Gmail password):
   - Sign in to the Gmail account that should send the emails and turn on
     **2-Step Verification** (Google Account → Security).
   - Open <https://myaccount.google.com/apppasswords>, create one named "ChitFund" and
     copy the 16 letters.
2. In `.env.local` (and in Vercel → Settings → Environment Variables when deployed) set:
   ```bash
   GMAIL_USER=yourbusiness@gmail.com
   GMAIL_APP_PASSWORD=abcd efgh ijkl mnop
   OWNER_NOTIFY_EMAIL=sridhar@gmail.com
   CRON_SECRET=<random string, see .env.example>
   APP_URL=https://your-app.vercel.app
   ```
   Restart the app after changing them.
3. Open **More → Notifications & email** and press **Send test email**. **Preview** shows
   today's report without sending it; **Run now** does exactly what the 9 AM job does.

Who gets the report: `OWNER_NOTIFY_EMAIL`, plus every user with **Email overdue reports**
switched on under More → Users (e.g. the collector). Seeded `*.test` addresses are skipped.

### The daily schedule

- **On Vercel:** `vercel.json` already schedules `/api/cron/overdue` at 03:30 UTC
  (= 9:00 AM IST). Set `CRON_SECRET` in Vercel's environment variables; Vercel then sends it
  with each call. On the free Hobby plan Vercel may run it any time within that hour.
- **Anywhere else:** call it once a day from any scheduler (e.g. cron-job.org) with the header
  `Authorization: Bearer <CRON_SECRET>`:
  ```bash
  curl -H "Authorization: Bearer $CRON_SECRET" https://your-app.vercel.app/api/cron/overdue
  ```
  Calling it more than once a day is harmless.

## Reports

**More → Reports** (owner only). Every report opens on screen and saves as **Excel** or
**PDF**; on a phone the share button sends the PDF straight to WhatsApp, Gmail, etc.

| Report | What it shows | Also opened from |
|---|---|---|
| Group collection | Month-wise expected vs collected (with each month's auction), then every member: months paid, paid, outstanding, overdue, won | Group → Info |
| Defaulters list | Everyone past due day + grace days, by group, with phone and area | |
| Customer statement | One customer's groups and full payment history (good to send to the customer) | Customer profile → Statement |
| Monthly summary | For a calendar month: installments due vs paid, cash received, Cash/UPI/Bank split, who collected it, auctions, every payment | |
| Auction history | Every auction: date, group, winner, discount, prize, entered by, notes | |

- Files are made on the phone itself, so nothing is uploaded anywhere. Excel files keep real numbers
  (₹ in Indian format) and real dates, so totals and filters work in Excel and Google Sheets.
- PDFs use the app's font (Plus Jakarta Sans, `public/fonts`, SIL Open Font License), which has the ₹ sign.
  It covers English letters only: names typed in Tamil or another script show as boxes in the PDF
  (they are fine on screen and in Excel).

## Settings

**More** holds: edit profile (name and sign-in email; changing the email asks for your password),
change password, the **Dark / Light / Auto** theme (saved on that phone), and for the owner
Notifications & email and Users.

## Sign-in and roles

- Set `AUTH_SECRET` in `.env.local` (48+ random characters; the command is in `.env.example`).
  Production refuses to start without it. Changing it signs everyone out.
- `npm run db:seed` creates two users from the `SEED_*` values: an **Owner** and a **Collector**.
  Set real passwords there before seeding a live base, or change them later in the app.
- The owner manages people under **More → Users**: add, change role, disable, reset password.
  Disabling someone or resetting their password signs them out everywhere.

| | Owner | Collector |
|---|---|---|
| View dashboard, groups, customers, search | ✓ | ✓ |
| Record payments | ✓ | ✓ |
| Create/edit groups, add customers & members | ✓ | |
| Enter, edit and delete auction results; delete payments | ✓ | |
| Reports, settings, manage users | ✓ | |

Roles are checked on the server for every action, not just by hiding buttons.

## Running a second server

`next dev` and `next build` share the `.next` folder, so a second server would overwrite the
first one's build. Give it its own folder (and demo data) like this:

```bash
NEXT_DIST_DIR=.next-demo DATABASE_URL= npx next dev -p 3001
```

Open it at `http://127.0.0.1:3001` (not `localhost`), so its sign-in cookie doesn't replace
the main server's.

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build && npm start` | Production build (enables the service worker / "Install app") |
| `npm test` | Unit tests (dues maths, business rules, SQL filters, seed, sign-in and role checks, payments, auctions, notifications) |
| `npm run typecheck` / `npm run lint` | TypeScript / ESLint |
| `npm run db:setup` | Create the database tables/columns (safe to re-run; **re-run it after updating the app**, e.g. step 9 added a `Settings` table) |
| `npm run db:seed` | Load demo data (`-- --reset` **deletes all records** in the app's tables first; `-- --users-only` creates just the two logins) |
| `npm run demo` | A second copy of the app on built-in demo data at `http://127.0.0.1:3001`, for showing clients (real data untouched) |
| `npm run db:backup` | Save every record to `backups/chitfund-<date>.json` (read-only; keep the file private) |
| `npm run db:clear` | Show what would be deleted to start on real data; `-- --yes` **deletes everything except Users** |
| `npm run db:recalc` | Rebuild members' paid totals from the Payments table |
| `npm run icons` | Regenerate the PNG app icons |

## Build progress

- [x] 1. Project setup, design system, layout + bottom nav, PWA
- [x] 2. Airtable data-access layer + seed script
- [x] 3. Auth + Users & Roles (Owner / Collector)
- [x] 4. Groups (list, create with the 10–50 rule, detail)
- [x] 5. Customers + Memberships
- [x] 6. Global search (all groups per customer)
- [x] 7. Payments + month grid + receipts
- [x] 8. Manual auction entry
- [x] 9. Gmail notifications + cron + bell
- [x] 10. Reports + Settings

Business rules (member limits, grace days, payment modes) live in `src/lib/rules.ts`.
