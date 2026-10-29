# ChitFund Pro — Architecture

## 1. Folder structure

```
chitfund/
├─ public/
│  ├─ manifest.webmanifest        # PWA manifest (standalone, dark theme colour)
│  ├─ sw.js                       # service worker (app-shell cache, offline page)
│  ├─ offline.html
│  └─ icons/                      # 192/512 + maskable app icons
├─ src/
│  ├─ app/
│  │  ├─ (auth)/login/            # Login screen
│  │  ├─ (app)/                   # Authenticated shell: top bar + bottom nav
│  │  │  ├─ page.tsx              # Dashboard
│  │  │  ├─ groups/               # Groups list, /new (3-step wizard), /[id] (detail tabs)
│  │  │  ├─ search/               # Global customer search
│  │  │  ├─ customers/[id]/       # Customer profile (all groups, history)
│  │  │  ├─ payments/             # Record payment quick flow + recent payments
│  │  │  ├─ notifications/        # In-app notification list
│  │  │  ├─ reports/              # Reports + Excel/PDF export
│  │  │  └─ more/                 # Settings, users (owner only), theme
│  │  ├─ api/
│  │  │  ├─ auth/[...nextauth]/   # NextAuth credentials
│  │  │  ├─ groups/ customers/ memberships/ payments/ auctions/ users/ search/
│  │  │  └─ cron/overdue/         # Daily Gmail overdue job (CRON_SECRET protected)
│  │  ├─ layout.tsx               # Fonts, theme provider, PWA registration
│  │  └─ globals.css              # Design tokens (Tailwind v4 @theme)
│  ├─ components/
│  │  ├─ ui/                      # Button, Card, Sheet, Input, Badge, Skeleton, ProgressRing…
│  │  ├─ layout/                  # TopBar, BottomNav, Fab, PageTransition
│  │  └─ features/                # GroupCard, StatCard, PaymentGrid, AuctionSheet…
│  ├─ lib/
│  │  ├─ db/                      # Airtable data-access layer (ONLY place that talks to Airtable)
│  │  │  ├─ client.ts             # base + rate-limited queue (5 req/s) + 429 backoff
│  │  │  ├─ groups.ts customers.ts memberships.ts payments.ts auctions.ts users.ts
│  │  │  └─ cache.ts              # short-lived server cache, invalidated on writes
│  │  ├─ email/                   # Nodemailer Gmail transport + HTML templates
│  │  ├─ rules.ts                 # Business constants (MIN_MEMBERS=20, MAX_MEMBERS=50…)
│  │  ├─ format.ts                # ₹ Indian formatting, DD-MM-YYYY, IST helpers
│  │  └─ validation.ts            # Zod schemas shared by client + server
│  └─ types/
├─ scripts/seed.ts                # Seeds Airtable with demo data
├─ docs/ARCHITECTURE.md
├─ .env.example
└─ vercel.json                    # Cron schedule
```

## 2. Airtable base design

Create one base named **ChitFund** with these tables. Field names must match exactly.

| Table | Field | Airtable type | Notes |
|---|---|---|---|
| **Users** | Name | Single line text (primary) | |
| | Email | Email | unique (enforced in code) |
| | PasswordHash | Single line text | bcrypt |
| | Role | Single select | `Owner`, `Collector` |
| | Active | Checkbox | |
| | NotifyByEmail | Checkbox | receives daily overdue email |
| | CreatedAt | Created time | |
| **Groups** | GroupName | Single line text (primary) | unique (enforced in code) |
| | ChitValue | Currency (₹, 0 dp) | |
| | MemberLimit | Number (integer) | 20–50 |
| | DurationMonths | Number (integer) | |
| | MonthlyInstallment | Currency | |
| | StartDate | Date (D/M/YYYY) | |
| | DueDay | Number (1–28) | |
| | GraceDays | Number | |
| | Status | Single select | `Active`, `Completed` |
| | CustomerRemindersEnabled | Checkbox | per-group customer emails |
| | Memberships | Link → Memberships | |
| | MemberCount | Count (Memberships) | |
| **Customers** | Name | Single line text (primary) | |
| | Phone | Phone number | unique (enforced in code) |
| | Email | Email | optional |
| | Area | Single line text | to tell apart same names |
| | Address | Long text | |
| | Nominee | Single line text | |
| | Photo | Attachment | |
| | Memberships | Link → Memberships | |
| | GroupNames | Lookup (Memberships → GroupName) | |
| **Memberships** | UniqueKey | Formula (primary): `{CustomerId} & "-" & {GroupId}` | duplicate guard |
| | Customer | Link → Customers | |
| | Group | Link → Groups | |
| | CustomerId / GroupId | Lookup of record IDs | used by UniqueKey |
| | TicketNo | Number | unique within a group |
| | JoinedOn | Date | |
| | HasWonAuction | Checkbox | |
| | Payments | Link → Payments | |
| | TotalPaid | Rollup SUM(Payments.Amount) | |
| **Payments** | Receipt | Autonumber (primary) | |
| | Membership | Link → Memberships | |
| | MonthNo | Number | |
| | Amount | Currency | partial allowed |
| | PaidOn | Date | |
| | Mode | Single select | `Cash`, `UPI`, `Bank` |
| | Reference | Single line text | |
| | RecordedBy | Link → Users | audit |
| **Auctions** | Label | Formula (primary) | |
| | Group | Link → Groups | |
| | MonthNo | Number | one per group per month |
| | Winner | Link → Memberships | |
| | BidDiscount | Currency | |
| | PrizeAmountPaid | Currency | |
| | AuctionDate | Date | |
| | Notes | Long text | |
| | EnteredBy | Link → Users | audit |
| **NotificationLog** | Subject | Single line text (primary) | |
| | Type | Single select | `OwnerDigest`, `CustomerReminder`, `Test` |
| | Group | Link → Groups | |
| | Customer | Link → Customers | |
| | Recipient | Email | |
| | DedupeKey | Single line text | `date|group|customer|type` |
| | SentAt | Date with time | |
| | Status | Single select | `Sent`, `Failed` |
| | Read | Checkbox | in-app bell |

Airtable has no unique constraints, so `lib/db` checks for duplicates before every write
(same customer in the same group, duplicate phone, duplicate group name, two auctions in one month).

## 3. Screen list

| # | Screen | Route | Who |
|---|---|---|---|
| 1 | Login | `/login` | All |
| 2 | Dashboard | `/` | All |
| 3 | Groups list | `/groups` | All |
| 4 | Create group wizard | `/groups/new` | Owner |
| 5 | Group detail (Members · Payments · Auctions · Info) | `/groups/[id]` | All (edit: Owner) |
| 6 | Auction entry (bottom sheet) | on group detail | Owner |
| 7 | Global search | `/search` | All |
| 8 | Customer profile | `/customers/[id]` | All |
| 9 | Record payment | `/payments` + sheets | All |
| 10 | Notifications | `/notifications` | All |
| 11 | Reports | `/reports` | Owner |
| 12 | More / Settings / Users | `/more` | All (Users: Owner) |
