# ChitFund Pro — Architecture

## 1. Folder structure

```
chitfund/
├─ public/
│  ├─ sw.js                       # service worker (offline page, static asset cache)
│  ├─ offline.html
│  └─ icons/                      # 192/512 + maskable app icons (npm run icons)
├─ scripts/
│  ├─ db-setup.ts                 # creates the Airtable tables/fields (Meta API)
│  ├─ db-seed.ts                  # loads demo data into Airtable
│  ├─ db-recalc.ts                # rebuilds PaidTotal after manual Airtable edits
│  └─ generate-icons.mjs
├─ src/
│  ├─ app/
│  │  ├─ (app)/                   # authenticated shell: top bar + bottom nav + "+" button
│  │  │  ├─ page.tsx              # Dashboard
│  │  │  ├─ groups/ search/ payments/ notifications/ more/ …
│  │  │  ├─ loading.tsx           # skeletons while Airtable loads
│  │  │  └─ error.tsx             # "couldn't load your data"
│  │  ├─ manifest.ts              # PWA manifest
│  │  └─ layout.tsx
│  ├─ components/ui | layout | features
│  ├─ lib/
│  │  ├─ db/                      # data-access layer (the ONLY code that touches storage)
│  │  │  ├─ index.ts              # server-only entry: import from "@/lib/db"
│  │  │  ├─ driver.ts             # Driver interface + portable Filter language
│  │  │  ├─ airtable-driver.ts    # official `airtable` package, 5 req/s limiter, retries
│  │  │  ├─ memory-driver.ts      # demo mode + tests
│  │  │  ├─ formula.ts            # Filter → Airtable filterByFormula (escaped)
│  │  │  ├─ rate-limiter.ts       # sliding-window limiter + backoff
│  │  │  ├─ cache.ts              # short TTL cache, invalidated on writes
│  │  │  ├─ connection.ts         # picks Airtable or demo
│  │  │  ├─ schema.ts             # table + field names (single source of truth)
│  │  │  ├─ seed.ts               # deterministic demo data
│  │  │  └─ users | groups | customers | memberships | payments | auctions | notifications | settings .ts
│  │  ├─ services/               # dashboard, groups, customers, search, payments, auctions, reports (screen data)
│  │  ├─ dues.ts                  # due/overdue maths (pure, tested)
│  │  ├─ collect.ts  auction.ts   # payment / auction sheet defaults (pure, shared with the client)
│  │  ├─ notify/                  # overdue report + reminders (pure), email HTML, Gmail mailer, daily run
│  │  ├─ reports/                 # report figures (pure), ReportDoc model, Excel (.xlsx) and PDF writers
│  │  ├─ dates.ts  format.ts  rules.ts  validation.ts (Zod)
│  └─ types/
├─ tests/                         # vitest
└─ .env.example
```

## 2. Data layer

```
UI (server components / API routes)
        │  import { addMember, listGroups, … } from "@/lib/db"
        ▼
Repositories  ── business rules (20–50 members, no duplicate member, one auction/month…)
        │  Driver interface (select / find / create / update / destroy + Filter)
        ▼
AirtableDriver ── rate limiter (5 req/s) ── retry/backoff on 429 & 5xx ── airtable npm
MemoryDriver   ── used automatically in development when no Airtable keys are set
```

- **Reads** of small tables (groups, customers, memberships, users, auctions) are cached
  for 2 minutes; payments and notifications for 30 seconds. Every write clears its table's cache.
- **Writes** re-check business rules against fresh (uncached) data first.
- Payments are never fetched in full: always filtered by group, member, customer or date range.
- Swapping to Postgres later means writing one new `Driver`; repositories and UI stay the same.

### Sign-in (`src/lib/auth`)

```
browser ──cookie cf_session (httpOnly JWT, HS256, AUTH_SECRET)──▶ middleware.ts
                                   no/invalid token → /login?next=…   (401 for /api)
page / server action ──▶ requireUser() / requirePermission("…")
                         ├─ user still exists and is Active
                         ├─ token's password fingerprint == current hash (reset ⇒ signed out)
                         └─ role read from Airtable on each request (role change applies at once)
```

- `token.ts` is edge-safe (middleware); `session.ts` is server-only.
- "Remember me" = 30-day cookie, otherwise 12 hours / until the browser closes.
- Login reads users uncached, compares against a dummy hash for unknown emails (no account probing),
  and locks an email for 15 minutes after 5 wrong passwords (per server instance).
- `permissions.ts` is the single role table used by both the server checks and the UI.

### Notifications (`src/lib/notify`)

```
Vercel Cron 03:30 UTC ──Bearer CRON_SECRET──▶ /api/cron/overdue ─┐
Owner: More → Notifications & email → "Run now" ─────────────────┴─▶ runOverdueCheck(today)
   buildOverdueReport()  ─▶ one HTML email to OWNER_NOTIFY_EMAIL + opted-in users (Gmail/Nodemailer)
   customerReminders()   ─▶ one email per due customer (groups with reminders on)
   NotificationLog       ◀─ every attempt (Sent / Failed / Skipped), keyed digest|date|group, reminder|date|group|customer
   bell badge            ◀─ unread entries (successful customer reminders are logged as read)
```

### Reports (`src/lib/reports`)

```
/reports/* page (server) ─▶ services/reports.ts ─▶ build.ts (pure) ─▶ ReportDoc {facts, tables}
        │                                                                 │
        └── renders facts + tables on screen ◀────────────────────────────┤
            ExportBar (browser, loaded on tap) ─▶ xlsx.ts (fflate zip) ───┤─▶ download / share sheet
                                               ─▶ pdf.ts (pdf-lib + /fonts/*.ttf)
```

One `ReportDoc` drives the screen, the Excel file and the PDF, so they always agree.
Values stay raw (numbers, ISO dates) and each writer formats them.

### Airtable latency

A new HTTPS connection to Airtable costs ~3.5s from India; a reused one ~0.4s. Node closes idle
connections after 5s by default, so `airtable-driver.ts` gives `https.globalAgent` a 60-second
keep-alive. Only the first request after a server start pays the full connection cost.

## 3. Airtable base design

`npm run db:setup` creates all of this for you. Field names must not be renamed.

Airtable's API cannot create formula, rollup, lookup or count fields, and formulas cannot
filter on linked-record IDs. So:

- every link field has a plain-text twin holding the record ID (`GroupId`, `CustomerId`, …), which the app queries;
- the link fields are still created, so the base is easy to browse inside Airtable;
- each member's running total (`PaidTotal`) is updated by the app on every payment.
  If someone edits payments directly in Airtable, run `npm run db:recalc`.

| Table | Fields |
|---|---|
| **Users** | Name · Email · PasswordHash (bcrypt) · Role (Owner/Collector) · Active · NotifyByEmail · CreatedAt |
| **Groups** | GroupName · ChitValue (₹) · MemberLimit (20–50) · DurationMonths · MonthlyInstallment (₹) · StartDate · DueDay (1–28) · GraceDays · Status (Active/Completed) · CustomerReminders · CreatedAt |
| **Customers** | Name · Phone (10 digits, unique) · Email · Area · Address · Nominee · CreatedAt |
| **Memberships** | Key (`customerId:groupId`) · Customer ⇄ · Group ⇄ · CustomerId · GroupId · TicketNo · JoinedOn · HasWonAuction · PaidTotal (₹) |
| **Payments** | ReceiptNo · Membership ⇄ · MembershipId · GroupId · CustomerId · MonthNo · Amount (₹) · PaidOn · Mode (Cash/UPI/Bank) · Reference · RecordedBy ⇄ · RecordedById · CreatedAt |
| **Auctions** | Label · Group ⇄ · GroupId · MonthNo · Winner ⇄ · WinnerMembershipId · BidDiscount (₹) · PrizeAmountPaid (₹) · AuctionDate · Notes · EnteredBy ⇄ · EnteredById |
| **NotificationLog** | Subject · Type (OwnerDigest/CustomerReminder/Test) · GroupId · CustomerId · Recipient · DedupeKey · SentAt · Status (Sent/Failed/Skipped) · Read · Detail |
| **Settings** | Key · Value (JSON) · UpdatedAt — e.g. `notifications` holds the customer reminder schedule |

⇄ = linked-record field.

### Business rules enforced in `src/lib/db`

| Rule | Where |
|---|---|
| Group has 20–50 members; limit can't drop below current members | `groups.ts`, `validation.ts` |
| Group names unique (case-insensitive) | `groups.ts` |
| Phone numbers unique, normalised to 10 digits | `customers.ts` |
| Same customer never twice in the same group; many groups allowed | `memberships.ts` |
| Group full / completed groups refuse new members; ticket numbers unique | `memberships.ts` |
| Members with payments or a win can't be removed | `memberships.ts` |
| Batch add (`addMembers`): all-or-nothing, tickets fill the lowest free numbers | `memberships.ts` |
| Chit value, installment, duration, start date frozen once any payment exists | `groups.ts` |
| Customers can be deleted only if never in a group and never paid | `customers.ts` |
| Payments: no future dates; never more than what is left for the whole chit | `payments.ts` |
| Payments are recorded by owners and collectors (saved as RecordedBy); only owners delete | `payments/actions.ts` |
| One auction per group per month; winner must be in the group; nobody wins twice | `auctions.ts` |
| Auctions: only months that have started (or next month, if held early); no future dates; prize ≤ chit value − discount | `auctions.ts` |
| Editing an auction's winner moves the "has won" mark; deleting it lets the member win again | `auctions.ts` |
| Auction results are entered, edited and deleted by owners only (saved as EnteredBy) | `groups/actions.ts` |
| Emails unique; at least one active owner always remains | `users.ts` |
| Overdue = unpaid after due day + grace days, active groups only | `notify/overdue.ts` |
| One report email per day covering every overdue group; one reminder per customer per group per day (`DedupeKey`) | `notify/run.ts` |
| Without Gmail, alerts still reach the bell (`Skipped`); a later run that can email updates the same entry | `notify/run.ts` |
| `/api/cron/overdue` needs `Authorization: Bearer CRON_SECRET`; run/test/schedule are owner-only | `api/cron`, `more/notifications/actions.ts` |

## 4. Dues calculation (`src/lib/dues.ts`)

- Month *N* is due on `DueDay` of the *N*th calendar month from the start (month 1 never before the start date).
- A month is **overdue** once `GraceDays` have passed after its due date.
- Payments go to the oldest unpaid month first, so status only needs `PaidTotal`:
  **paid** · **due** (unpaid, inside grace) · **partial** (part-paid, inside grace) · **overdue** · **upcoming** (nothing due yet).

## 5. Screen list

| # | Screen | Route | Who |
|---|---|---|---|
| 1 | Login | `/login` | All |
| 2 | Dashboard | `/` | All |
| 3 | Groups list | `/groups` | All |
| 4 | Create group wizard | `/groups/new` | Owner |
| 5 | Group detail (Members · Payments · Auctions · Info) | `/groups/[id]` | All (edit: Owner) |
| 6 | Auction entry (bottom sheet) + group picker | on group detail, `/auctions` | Owner |
| 7 | Global search | `/search` | All |
| 8 | Customer profile | `/customers/[id]` | All |
| 9 | Record payment | `/payments` + sheets | All |
| 10 | Notifications (bell, filter by group) | `/notifications` | All |
| 10b | Notifications & email settings | `/more/notifications` | Owner |
| 11 | Reports hub · collection · defaulters · statement · monthly · auctions | `/reports`, `/reports/*` | Owner |
| 12 | More / Settings (profile, password, theme) / Users | `/more` | All (Users: Owner) |
