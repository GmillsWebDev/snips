# Barbershop Booking App — Full Technical Plan

> **Stack:** SvelteKit · Supabase · Resend · Stripe (later)  
> **Scope:** UK-only, single timezone (`Europe/London`)  
> **MVP Target:** Solo barber / single chair, expandable to multi-chair shops

---

## Table of Contents

1. [Core Architecture](#1-core-architecture)
2. [The shop_type Model](#2-the-shop_type-model)
3. [Database Schema](#3-database-schema)
4. [Booking State Machine](#4-booking-state-machine)
5. [SvelteKit Route Structure](#5-sveltekit-route-structure)
6. [Supabase Edge Functions](#6-supabase-edge-functions)
7. [Resend Email Templates](#7-resend-email-templates)
8. [Row Level Security Strategy](#8-row-level-security-strategy)
9. [Solo → Multi Expansion Path](#9-solo--multi-expansion-path)
10. [Feature List by Priority](#10-feature-list-by-priority)
11. [Build Order — Recommended Phases](#11-build-order--recommended-phases)

---

## 1. Core Architecture

| Layer | Technology |
|---|---|
| Frontend | SvelteKit (SSR + client routing) |
| Backend / DB | Supabase (Postgres + RLS + Edge Functions) |
| Auth | Supabase Auth (email/password, magic link, guest flow) |
| Email | Resend (transactional) |
| Payments (later) | Stripe |
| Hosting | Netlify |

---

## 2. The `shop_type` Model

Every shop registers with a `plan_type` that gates features and determines UI rendering. This single field drives conditional logic throughout the entire app — routes, components, and DB queries all branch on it. Adding new plan tiers later (e.g. `franchise`) is trivial.

| Value | Who it's for | What it unlocks |
|---|---|---|
| `solo` | Single barber, single chair | Simplified booking (no barber/chair selection) |
| `multi` | Shop owner, multiple chairs | Full staff management, per-barber schedules, chair assignment |

---

## 3. Database Schema

### `shops`
```sql
id         uuid PK
owner_id   uuid → auth.users
name       text
slug       text UNIQUE        -- e.g. "cuts-by-dave" for public booking URL
plan_type  text               -- 'solo' | 'multi'
timezone   text DEFAULT 'Europe/London'
is_active  boolean DEFAULT true
created_at timestamptz
```

> Booking behaviour settings (auto_accept, booking_window_days, buffer_minutes) have moved to `shop_preferences`. Visual identity (logo_url, brand_colour) was already in `client_branding`. A trigger (`trigger_create_shop_defaults`) auto-inserts default rows into both `shop_preferences` and `shop_display_settings` whenever a new shop is created.

### `shop_preferences`
```sql
id                  uuid PK
shop_id             uuid UNIQUE → shops   -- 1:1; trigger-created for every new shop
auto_accept                boolean NOT NULL DEFAULT false
booking_window_days        integer NOT NULL DEFAULT 30
buffer_minutes             integer NOT NULL DEFAULT 0
deposit_required              boolean NOT NULL DEFAULT false
show_shop_page                boolean NOT NULL DEFAULT false
loyalty_enabled               boolean NOT NULL DEFAULT false
loyalty_points_per_booking    integer NOT NULL DEFAULT 10
loyalty_points_per_pence      integer NOT NULL DEFAULT 0   -- alternative: 1 point per N pence spent
notify_loyalty_tier_reached   boolean NOT NULL DEFAULT true
waitlist_enabled              boolean NOT NULL DEFAULT false
waitlist_mode                 text NOT NULL DEFAULT 'fifo'   -- 'fifo' | 'broadcast'
created_at          timestamptz
updated_at          timestamptz           -- auto-updated via handle_updated_at() trigger
```

### `shop_display_settings`
```sql
id                    uuid PK
shop_id               uuid UNIQUE → shops   -- 1:1; trigger-created for every new shop
info_panel_enabled    boolean NOT NULL DEFAULT false
info_panel_message    text NULL
info_panel_expires_at timestamptz NULL
created_at            timestamptz
updated_at            timestamptz           -- auto-updated via handle_updated_at() trigger
```

### `client_branding`
```sql
id                 uuid PK
shop_id            uuid UNIQUE → shops   -- 1:1; trigger-created for every new shop
color_primary      text NOT NULL DEFAULT '#2d5a27'   -- main brand colour
color_secondary    text NOT NULL DEFAULT '#8e4432'   -- accent / secondary colour
color_on_primary   text NOT NULL DEFAULT '#ffffff'   -- text on primary background
color_on_secondary text NOT NULL DEFAULT '#ffffff'   -- text on secondary background
-- CHECK: all four columns match ^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$
```

> All four colour columns are full hex strings with `#` prefix. The admin branding settings page validates and normalises 3-digit shorthand before writing. A WCAG AA contrast checker (`$lib/utils/contrast.ts`) warns the admin when either colour pair falls below 4.5:1.

### `barbers`
```sql
id          uuid PK
shop_id     uuid → shops
user_id     uuid → auth.users   -- nullable: owner can add barbers without accounts
name        text
email       text
phone       text
avatar_url  text
is_active   boolean DEFAULT true
```

> For `solo` plan: one barber row is auto-created on shop setup. The UI hides barber selection entirely.

### `chairs`
```sql
id          uuid PK
shop_id     uuid → shops
label       text               -- e.g. "Chair 1", "Alex's Station"
barber_id   uuid → barbers     -- nullable: chair can be unassigned
is_active   boolean
```

> For `solo` plan: one chair row is auto-created on setup and hidden from UI.

### `services`
```sql
id                   uuid PK
shop_id              uuid → shops
name                 text               -- e.g. "Skin Fade"
description          text
duration_minutes     int
price_pence          int                -- store in pence, display as £
deposit_amount_pence int NULL           -- nullable; per-service deposit override
is_active            boolean
display_order        int
```

### `availability_rules`
```sql
id           uuid PK
barber_id    uuid → barbers
day_of_week  int               -- 0=Sun, 6=Sat
shift_number int DEFAULT 1     -- 1 or 2; supports split shifts (e.g. morning + afternoon)
start_time   time
end_time     time
is_working   boolean
-- UNIQUE (barber_id, day_of_week, shift_number)
```

> Split shifts: a barber can have two rows per day (shift_number 1 and 2). `get-available-slots` generates one slot block per shift row and merges them.

### `blocked_slots`
```sql
id                   uuid PK
barber_id            uuid → barbers
start_at             timestamptz
end_at               timestamptz
reason               text               -- "Holiday", "Lunch", etc.
recurrence_pattern   text DEFAULT 'none' -- 'none' | 'daily' | 'weekly' | 'fortnightly' | 'monthly'
recurrence_id        uuid               -- nullable; shared across all rows in a series
recurrence_end_date  date               -- nullable; optional admin-set end date for the series
generated_until      date               -- nullable; stored on FIRST row of series only; date of last generated occurrence
```

> Recurring series: all occurrence rows share the same `recurrence_id`. `generated_until` is stamped only on the first row (lowest `start_at`) and points to the last generated occurrence date. Rows are pre-generated up to 18 months ahead or `recurrence_end_date`, whichever comes first.

### `customers`
```sql
id             uuid PK
user_id        uuid → auth.users   -- nullable for guests
shop_id        uuid → shops
first_name     text
last_name      text
email          text
phone          text
is_guest       boolean DEFAULT false
loyalty_points int DEFAULT 0
notes          text               -- owner-visible notes
created_at     timestamptz
```

### `customer_notification_preferences`
```sql
customer_id             uuid PK → customers (cascade delete)
email_confirmations     boolean DEFAULT true
email_reminders         boolean DEFAULT true
whatsapp_confirmations  boolean DEFAULT false
whatsapp_reminders      boolean DEFAULT false
sms_confirmations       boolean DEFAULT false
sms_reminders           boolean DEFAULT false
updated_at              timestamptz
```

> Separate table (not columns on `customers`) to keep the core record clean and allow new channels to be added without widening the customers table. Row is upserted on first save from account settings; defaults apply until then.

### `bookings`
```sql
id                  uuid PK
shop_id             uuid → shops
customer_id         uuid → customers
barber_id           uuid → barbers
chair_id            uuid → chairs
service_id          uuid → services
status              text               -- see state machine below
start_at            timestamptz
end_at              timestamptz        -- derived: start_at + service.duration
notes               text               -- customer-facing notes
internal_notes      text               -- owner/barber only
cancellation_reason             text
deposit_paid_pence              int DEFAULT 0
discount_code_id                uuid → discount_codes NULL
discount_amount_pence           integer NULL
loyalty_tier_id                 uuid → loyalty_reward_tiers NULL
loyalty_discount_amount_pence   integer NULL
created_by_staff                boolean NOT NULL DEFAULT false
created_at                      timestamptz
updated_at                      timestamptz
```

> `created_by_staff` (added Step 8.11, migration `20260825000000_bookings_created_by_staff.sql`) marks bookings created directly from the admin side (`/admin/bookings/new`) rather than the public flow. `on-booking-created` no-ops entirely when this is true — a staff-created booking's notification behaviour is controlled purely by which status it's inserted at and whether a follow-up UPDATE happens, not by any new email logic. See "Manual Booking Entry (Step 8.11)" in CLAUDE.md for the full design.

### `waitlist_entries`
```sql
id              uuid PK
shop_id         uuid → shops (cascade delete)
customer_id     uuid → customers (cascade delete)
service_id      uuid → services (cascade delete)
requested_date  date NOT NULL
position        integer NOT NULL DEFAULT 0   -- queue order for FIFO mode
status          text NOT NULL DEFAULT 'waiting'   -- 'waiting' | 'notified' | 'booked' | 'expired' | 'closed'
notified_at     timestamptz NULL
expires_at      timestamptz NULL   -- set on notify (now() + 24h); also stamped on manual "leave waitlist"
created_at      timestamptz NOT NULL DEFAULT now()
```

> Built in Step 8.7, replacing the original `waitlist` table design above (which is still present in the DB as an unused legacy table — never dropped, nothing reads or writes it). Uniqueness is enforced via a **partial** unique index on `(shop_id, customer_id, service_id, requested_date) WHERE status IN ('waiting', 'notified')` rather than a table-wide constraint, so a customer can rejoin the waitlist for the same shop/service/date after leaving (`closed`) or expiring (`expired`) — a table-wide constraint would have permanently blocked re-joining once a row existed in any status. See "Notes & Decisions Log" for the full story.
>
> Full status lifecycle (completed in a later session): `waiting` → `notified` (via `notifyWaitlist.ts`) → `booked` (booking confirmation, or `on-booking-updated`'s `accepted` case) → either stays `booked`, or reverts to `notified` if the shop then rejects that booking. `expire-waitlist` (daily cron) sweeps overdue `notified` entries to `expired`, tries to advance the FIFO queue behind them, and separately expires anything left `waiting`/`notified` for a date that's already passed.

### `reviews`
```sql
id           uuid PK
booking_id   uuid → bookings UNIQUE
customer_id  uuid → customers
rating       int                -- 1–5
comment      text
is_visible   boolean DEFAULT true
created_at   timestamptz
```

### `loyalty_reward_tiers`
```sql
id                  uuid PK
shop_id             uuid → shops
name                text NOT NULL
points_required     integer NOT NULL CHECK (points_required > 0)
reward_description  text NOT NULL
reward_value_pence  integer NULL          -- optional monetary equivalent (display only)
is_active           boolean NOT NULL DEFAULT true
display_order       integer NOT NULL DEFAULT 0
created_at          timestamptz
```

> Index on `(shop_id, display_order)`. RLS: owners have full CRUD; customers can read active tiers for their shop. Deletion is guarded — a tier cannot be deleted if any `loyalty_points_log` row references it by name (`note = tier.name`); the action returns a 400 with an inline error instead.

### `loyalty_points_log`
```sql
id          uuid PK
customer_id uuid → customers
booking_id  uuid → bookings NULL   -- null for manual adjustments and redemptions not tied to a booking
shop_id     uuid → shops
change      integer NOT NULL       -- positive = earned, negative = redeemed or adjusted
reason      text NOT NULL          -- 'booking_completed' | 'redeemed' | 'manual_adjustment'
note        text NULL              -- tier name when reason = 'redeemed'; free text for manual_adjustment
created_at  timestamptz
```

### `notification_log`
```sql
id                 uuid PK
booking_id         uuid → bookings NULL   -- nullable since Step 8.7 (waitlist notifications have no booking yet)
customer_id        uuid → customers NULL  -- added Step 8.7, for notifications not tied to a booking
type               text         -- 'confirmation' | 'accepted' | 'rejected' | 'cancelled' | 'reminder' | 'review_invite' | 'waitlist' | 'loyalty_tier_reached'
channel            text         -- 'email' | 'sms' | 'whatsapp'
status             text         -- 'sent' | 'failed' | 'bounced'
sent_at            timestamptz  -- defaults to now()
resend_message_id  text NULL    -- Resend's message id; renamed from the legacy `brevo_message_id` in Step 8.9
```

> Logged by each edge function immediately after a successful Resend API call. All current sends use `channel = 'email'` and `status = 'sent'`. The `sent_at` column auto-populates via a `DEFAULT now()` so edge functions don't need to supply it. The admin booking detail page queries this table and renders a "Notification history" panel showing all logged sends for that booking. `type = 'waitlist'` (an already-allowed CHECK value, predating Step 8.7) is used for waitlist-slot-available emails, logged against `customer_id` rather than `booking_id`. `type = 'loyalty_tier_reached'` (added Step 8.9) required widening the `type` CHECK constraint, since it wasn't one of the original allowed values. `resend_message_id` was `brevo_message_id` until Step 8.9 — a legacy column from before the Resend migration that had always been null since nothing ever wrote to it; renamed and wired up to actually capture Resend's returned message id on every logged send.

### `discount_codes`
```sql
id                     uuid PK
shop_id                uuid → shops
code                   text               -- normalised to uppercase; UNIQUE per shop
description            text
discount_type          text               -- 'percentage' | 'fixed'
discount_value         integer            -- percentage: 1–100; fixed: pence (e.g. 500 = £5)
min_spend_pence        integer NULL       -- NULL = no minimum
max_uses               integer NULL       -- NULL = unlimited
max_uses_per_customer  integer NULL       -- NULL = unlimited; 1 = single-use per customer
times_used             integer DEFAULT 0
valid_from             timestamptz NULL
valid_until            timestamptz NULL
is_active              boolean DEFAULT true
created_at             timestamptz
-- UNIQUE (shop_id, code)
```

### `discount_code_services`
```sql
discount_code_id  uuid → discount_codes (cascade delete)  PK
service_id        uuid → services       (cascade delete)  PK
-- No rows = code applies to all services; one or more rows = restricted to those services
```

### `discount_code_uses`
```sql
id                uuid PK
discount_code_id  uuid → discount_codes
customer_id       uuid → customers NULL  -- nullable for guest bookings
booking_id        uuid → bookings NULL
used_at           timestamptz
```

### `user_roles`
```sql
id       uuid PK
user_id  uuid → auth.users
shop_id  uuid → shops
role     text               -- 'owner' | 'barber' | 'receptionist'
```

---

## 4. Booking State Machine

```
                    ┌─────────┐
        (created)   │ PENDING │
                    └────┬────┘
                         │
           ┌─────────────┼──────────────┐
           ▼             ▼              ▼
       ACCEPTED       REJECTED      (auto-expired
           │          (notify)       after X hrs)
           │
     ┌─────┴──────┐
     ▼            ▼
COMPLETED      CANCELLED
               (by customer
                or owner)
     │
     ▼
(review invited)
```

| Transition | Who triggers it | Resend email fired |
|---|---|---|
| → PENDING | Customer | `bookingConfirmation` to customer; owner alert if not auto-accept |
| PENDING → ACCEPTED | Owner / auto-accept | `bookingAccepted` to customer |
| PENDING → REJECTED | Owner | `bookingRejected` to customer; if the booking redeemed loyalty points, they are auto-refunded (see Notes & Decisions Log) |
| ACCEPTED → CANCELLED | Customer or owner | `bookingCancelled` to customer; if cancelled by customer, plain alert to owner. If the booking redeemed loyalty points, the admin booking detail page prompts a manual refund (see Notes & Decisions Log) |
| ACCEPTED → COMPLETED | Owner marks done | `reviewInvite` to customer |
| ACCEPTED → NO_SHOW | Owner marks | No email; internal log only |

---

## 5. SvelteKit Route Structure

```
src/routes/
│
├── (public)/
│   ├── /                          Landing / marketing page
│   ├── book/[slug]/               Public booking flow (guest or authed)
│   │   ├── +page.svelte           Service → Barber (if multi) → Date/Time → Details
│   │   └── confirm/               Booking confirmation page
│   ├── reviews/[slug]/            Public reviews page
│   ├── login/
│   ├── register/
│   │   └── confirm/               Post-register email-sent confirmation
│   ├── forgot-password/
│   ├── reset-password/
│   ├── signout/
│   └── auth/callback/             Supabase OAuth / magic-link callback handler
│
├── (customer)/                    Authed customers
│   ├── dashboard/                 Upcoming + past bookings (tabbed), account settings link
│   ├── booking/[id]/              Booking detail + cancel action
│   ├── booking/[id]/review/       Review submission form (completed bookings only)
│   └── account/                   Profile (name, phone), notification prefs (email)
│
├── (admin)/                       Owner + staff
│   ├── dashboard/                 Today's bookings, quick stats, expiry alerts
│   ├── bookings/
│   │   ├── +page.svelte           All bookings (filterable by status / date / barber)
│   │   ├── new/                   Manual booking entry (staff-created walk-ins/phone bookings) + search-customers/ GET endpoint
│   │   ├── [id]/                  Booking detail, accept/reject, internal notes, notification history
│   │   └── export/                GET endpoint — CSV export with status/date-range filters
│   ├── calendar/                  Weekly calendar view (bookings positioned by time)
│   ├── customers/                 Customer list + loyalty points
│   │   └── [id]/                  Customer detail + loyalty log + manual adjust + redeem
│   ├── services/                  CRUD services (+ /new, /[id]/edit)
│   ├── barbers/                   CRUD barbers — multi plan only (not yet built)
│   ├── schedule/                  Availability rules (per barber, per day, split shifts)
│   ├── blocked-slots/             One-off + recurring blocked slots, expiry management
│   ├── analytics/                 Charts: bookings, revenue, popular services, retention
│   ├── reviews/                   Reviews list + visibility toggle
│   ├── discount-codes/            CRUD discount codes
│   ├── waitlist/                  Waitlist management — Upcoming/Past tabs, grouped by date then service, date-range filter, close entry
│   └── settings/                  Single page: booking prefs + loyalty + waitlist + notifications + display settings + branding
│       └── billing/               Plan management (future Stripe — not yet built)
│
└── api/
    └── validate-discount/         POST endpoint — validates a discount code at booking time
```

---

## 6. Supabase Edge Functions

| Function | Trigger | Purpose | Status |
|---|---|---|---|
| `on-booking-created` | DB webhook | Send `bookingConfirmation` via Resend; check auto-accept; alert owner if manual. No-ops entirely (returns `{skipped:true}`) when `booking.created_by_staff` is true — staff-created manual bookings (Step 8.11) manage their own status/notification flow via the insert-then-conditionally-update pattern instead | ✅ Built — `created_by_staff` guard added Step 8.11 |
| `on-booking-updated` | DB webhook | Send accepted / rejected / cancelled / review-invite emails based on new status, via per-status handler functions (`handleAccepted`/`handleRejected`/`handleCancelled`/`handleCompleted`) split out of the dispatcher to keep cyclomatic complexity down (JS-R1005). On `booking_completed`, also awards loyalty points (`awardLoyaltyPoints` helper, now returns the old/new balance instead of `void`) and checks whether the new balance crosses any active tier threshold (`checkLoyaltyTierReached` helper) — fires one `loyaltyTierReached` email per newly-crossed tier if so. Dedup is implicit: the check compares `oldBalance`/`newBalance` from this specific award, so a tier already passed on a prior booking can't refire — no separate `notification_log` lookup needed. On `accepted`, confirms a matching waitlist entry to `booked`. On `rejected`, reverts a `booked` waitlist entry back to `notified` and calls the `notifyWaitlist` shared helper (Step 8.7) to notify the waitlist for the freed-up date — both wrapped in try/catch so a failure here never affects the booking status update | ✅ Built (Step 8.9) — see "Loyalty Tier–Reached Notification (Step 8.9)" in CLAUDE.md |
| `send-reminders` | Cron (daily, `pg_cron` job) | Find accepted bookings within 24hrs, deduplicate via `notification_log`, send `bookingReminder`; respects `email_reminders` preference | ✅ Built — was found deployed with a broken `email_enabled` column reference (fixed in git in May, never redeployed); fixed and redeployed this session, see "Notes & Decisions Log" |
| `send-guest-booking-link` | HTTP (called by booking action) | Send magic link email to guest customers so they can manage their booking | ✅ Built |
| `get-available-slots` | HTTP (called by frontend, and by `notifyWaitlist`/`expire-waitlist` to re-check availability) | Compute open slots from rules, blocks & existing bookings; handles split shifts. Slot-grid walk jumps the cursor to the end of the latest conflicting booking/block instead of a fixed step, so it can't step clean over a real gap when adjacent bookings have mixed durations | ✅ Built — grid-jump algorithm fixed this session, see "Notes & Decisions Log" |
| `extend-recurring-blocks` | Cron (daily 3am UTC) | Top up recurring blocked slot series expiring within 14 days; fallback to manual extend UI | ✅ Built |
| `expire-waitlist` | Cron (daily, `pg_cron` job at `0 8 * * *` / 9am London) | Marks overdue `notified` entries `expired`; for each shop/service/date that just freed up, checks FIFO mode + a real waiting entry + live slot availability before re-triggering `notifyWaitlist`; separately expires any `waiting`/`notified` entries whose date has already passed | ✅ Built this session |
| `test-resend-connection` | HTTP (dev/admin only) | Test Resend API key and connectivity | ✅ Built |
| `expire-pending` | Cron (hourly, `pg_cron` job) | Auto-expire pending bookings older than X hrs | ✅ Built — deploy timestamp looks old but source hasn't changed since creation, so it isn't actually stale (verified this session) |
| `notify-waitlist` | DB webhook on cancel | Legacy standalone stub — queries the old `waitlist` table with pre-Resend (Brevo) email params. Superseded by Step 8.7's `notifyWaitlist` shared helper, which is called directly from `on-booking-updated` instead of via this function. Left deployed as-is (harmless dead code) rather than removed | ⚠️ Superseded, not deleted |

### Shared helpers (`supabase/functions/_shared/`)

| File | Purpose |
|---|---|
| `supabase.ts` | `createAdminClient()` — service-role Supabase client for edge functions |
| `sendEmail.ts` | `sendEmail({ to, subject, html })` — wraps Resend API, reads `RESEND_API_KEY` from env, throws on non-2xx |
| `notifyWaitlist.ts` | Added Step 8.7. `notifyWaitlist({ supabaseAdmin, shopId, cancelledDate })` — deliberately **no** `serviceId` param, matching is cross-service by design (a freed slot's duration may suit a shorter service than the one that just changed status). Checks `waitlist_enabled`, re-confirms a slot is actually open per-service via a live HTTP call to `get-available-slots`, then emails the front of the queue (fifo) or everyone waiting (broadcast). Entire body wrapped in try/catch, never throws — see "Notes & Decisions Log" |

---

## 7. Resend Email Templates

All templates live in `supabase/functions/_templates/` as TypeScript files. Each exports `getSubject({ shopName })` and the HTML builder function. Inline HTML only — no external CSS, no Resend template IDs. Dark-themed, brand-colour-aware, mobile-friendly table layout.

| File | Trigger | Recipient | Status |
|---|---|---|---|
| `bookingConfirmation.ts` | Booking created | Customer | ✅ Built |
| `bookingAccepted.ts` | Status → accepted | Customer | ✅ Built |
| `bookingRejected.ts` | Status → rejected | Customer | ✅ Built |
| `bookingCancelled.ts` | Status → cancelled | Customer | ✅ Built |
| `bookingReminder.ts` | 24hr cron | Customer | ✅ Built |
| `reviewInvite.ts` | Status → completed | Customer | ✅ Built |
| `waitlistNotification.ts` | Slot opens (a cancellation/rejection frees the date, and `get-available-slots` confirms a slot is actually open) | Waitlisted customer(s) | ✅ Built — wired via `notifyWaitlist.ts`, Step 8.7 |
| `loyaltyTierReached.ts` | Customer balance crosses a tier threshold after `booking_completed` | Customer | ✅ Built (Step 8.9) |

Owner alert emails (new booking request, customer cancellation) are plain HTML strings inlined in the edge function — not separate template files, as they are internal operational messages not customer-facing.

### Template params

All *booking-based* customer-facing templates accept: `shopName`, `customerName`, `serviceName`, `appointmentDate`, `colorPrimary`, `colorOnPrimary`. Additional per-template params:

- `bookingCancelled`: `cancelledBy: 'customer' | 'shop'` — changes heading and body copy
- `reviewInvite`: `reviewUrl: string` — CTA button link
- `waitlistNotification`: `bookingUrl: string` — CTA button link
- `bookingConfirmation` / `bookingAccepted`: optional `dashboardUrl?: string` — renders a subdued footer link ("Need to make changes? Visit your dashboard")

`loyaltyTierReached` is not booking-based (a tier crossing has no associated appointment), so it takes a different param shape: `shopName`, `customerName`, `tierName`, `rewardDescription`, `currentPoints`, `colorPrimary`, `colorOnPrimary`, `bookingUrl`. `getSubject({ tierName })` also diverges from the `{ shopName }` shape every other template's `getSubject` uses.

---

## 8. Row Level Security Strategy

| Table | Customer can | Barber can | Owner can |
|---|---|---|---|
| `bookings` | Read/create own | Read assigned | Full access |
| `customers` | Read/edit own | Read | Full access |
| `customer_notification_preferences` | Read/write own | — | Read (via shop) |
| `services` | Read active | Read | Full CRUD |
| `barbers` | Read active | Read own | Full CRUD |
| `reviews` | Read all, write own | Read | Read + hide |
| `loyalty_reward_tiers` | Read active | — | Full CRUD |
| `loyalty_points_log` | Read own | — | Read shop's |
| `discount_codes` | Validate only | — | Full CRUD |

---

## 9. Solo → Multi Expansion Path

The `plan_type` flag on the `shops` table keeps expansion clean and requires no schema migrations:

| Phase | What changes |
|---|---|
| **Now (solo)** | Barber/chair selection hidden in UI. One barber & one chair auto-created on shop setup. Simplified admin dashboard. |
| **Later (multi)** | Toggle `plan_type = 'multi'` on the shop record. The same codebase unlocks barber/chair selection in the booking flow, per-barber schedule management, and staff login roles. |

---

## 10. Feature List by Priority

### ✂️ Must Have (MVP)

**Customer Side**
- Book an appointment (select service, barber if multi, date/time)
- View and cancel their own upcoming bookings
- Email confirmation on booking and cancellation (Resend)
- Account creation / login (Supabase Auth)
- Guest booking (no account, just email + magic link)

**Owner / Admin Side**
- Dashboard showing all upcoming bookings
- Accept or reject booking requests
- Email notification sent to customer on accept/reject
- View full booking details (name, service, time, contact)

**System**
- Prevent double-booking (slot availability logic)
- Business hours configuration
- Service catalogue (name, duration, price)
- `solo` / `multi` plan_type flag

---

### 👍 Should Have

**Customer Side**
- Email reminder 24hrs before appointment (Resend via daily cron) ✅ Built (step 7.4)
- Rescheduling an existing booking

**Owner Side**
- Mark bookings as completed or no-show
- Block out time slots (holidays, breaks, days off)
- Basic analytics — bookings per day/week, popular services ✅ Built (step 8.4)
- Multiple barbers support (multi plan)

**System**
- Full booking status flow: Pending → Accepted → Completed / Cancelled / No-show
- Buffer time between appointments
- Max advance booking window (configurable, default 28 days)

---

### 💡 Could Have (V2)

**Customer Side**
- SMS reminders via Brevo
- Favourite barber preference
- View past booking history
- Leave a review / rating after completed appointment

**Owner Side**
- Weekly calendar view
- Export bookings to CSV ✅ Built (step 8.6)
- Per-barber schedule management
- Custom confirmation message templates

**System**
- Waitlist — notify customers when a cancelled slot opens ✅ Built (step 8.7)
- Coupon / discount codes
- Service packages (e.g. cut + beard)

---

### ✨ Nice to Have (Polish & Scale)

**Customer Side**
- Shareable public booking page (no login needed)
- WhatsApp notifications (Brevo)
- Loyalty points / stamp card system
- One-click "Book same again"

**Owner Side**
- Multi-location support
- Staff roles: barber vs. owner vs. receptionist
- Revenue reports and earnings per barber
- Fully branded email templates with shop logo

**System**
- Google Calendar two-way sync
- Online deposit / payment at time of booking (Stripe)
- PWA support — installable on mobile home screen
- Auto-close stale pending bookings after configurable hours

---

## 11. Build Order — Recommended Phases

| Phase | Name | What to build |
|---|---|---|
| **1** | Foundation | Supabase project, full schema, RLS policies, Auth setup, SvelteKit scaffold, env config |
| **2** | Public Booking Flow | `/book/[slug]` page, slot availability edge function, guest + authed booking, Brevo confirmation email |
| **3** | Admin Core | Dashboard, booking list, accept/reject actions, status updates, owner alert emails |
| **4** | Customer Portal | Login, my bookings page, cancel/reschedule, booking history |
| **5** | Services & Schedule | Service CRUD, availability rules, blocked slots UI |
| **6** | Notifications | 24hr reminder cron, waitlist notify, all cancellation emails |
| **7** | Polish | Reviews, loyalty points, analytics charts, discount codes, calendar view |
| **8** | Multi-barber | Unlock multi plan, barber management pages, per-chair scheduling |
| **9** | Payments | Stripe deposit integration at time of booking |

---

## Notes & Decisions Log

| Decision | Choice | Rationale |
|---|---|---|
| Auth strategy | Supabase Auth (email/password + magic link) | Built-in, integrates with RLS natively |
| Guest bookings | Yes — email + magic link to manage | Reduces friction for new customers |
| Default booking flow | Manual accept by owner | Gives owner control; auto-accept is opt-in per shop |
| Timezone handling | UK only (`Europe/London`) for now | Simplifies V1; can be made per-shop later |
| Price storage | Integer pence (e.g. 1500 = £15.00) | Avoids floating point issues |
| Slug | Per-shop unique slug for public booking URL | Allows white-label feel without custom domains |
| Plan gating | Single `plan_type` field on `shops` | Simple, no extra tables, easy to extend |
| Notification preferences | Separate `customer_notification_preferences` table (not columns on `customers`) | Keeps customers table clean; adding new channels (WhatsApp, SMS) is a targeted migration rather than widening a core table. WhatsApp and SMS columns exist from the start, defaulting to false, ready to activate when those integrations are built. |
| Blocked slots recurrence | `recurrence_pattern` enum (`none/daily/weekly/fortnightly/monthly`) + `recurrence_id`, `recurrence_end_date`, `generated_until` columns on `blocked_slots`. Full recurring UI built: create/edit/delete with single vs. future scope, booking-conflict warning flow, expiry alerts on dashboard and blocked-slots page, manual extend action, and `extend-recurring-blocks` daily cron as fallback. |
| Shop settings normalised out of `shops` | `auto_accept`, `booking_window_days`, `buffer_minutes` moved to `shop_preferences`; `logo_url`/`brand_colour` were already in `client_branding`. `shop_preferences` and `shop_display_settings` are 1:1 with shops, auto-created by trigger. `deposit_amount_pence` added to `services` for per-service deposit overrides. |
| Transactional email provider | Resend (not Brevo) | Simpler API, better developer experience; Brevo references in this doc are legacy |
| Customer name storage | `first_name` + `last_name` columns (not a single `name` column) | Enables proper personalisation in emails and UI without string splitting |
| Schedule time input UX | Debounced auto-save (700ms) via `fetch` — no submit button | Immediate submit on every keystroke caused excessive server hits and poor UX; debounce with per-row spinner/saved/error feedback is cleaner. Errors persist until corrected; success clears after 2s. |
| `client_branding` extended | Added `color_on_primary` + `color_on_secondary` columns (text, not null, default `#ffffff`); added hex check constraints on all four colour columns; `create_shop_defaults()` trigger updated to seed all four. Migration: `20260512000000_client_branding_on_colours.sql`. | Needed to properly support accessible colour-on-colour contrast without guessing the text colour from the background. |
| Loyalty tier–reached notification | When `on-booking-updated` awards points for a `booking_completed` event, it queries active tiers ordered by `points_required ASC` and checks whether the new balance crosses any threshold the old balance did not. If so — and `loyalty_tier_email_enabled = true` on `shop_preferences` — it fires `loyaltyTierReached` and inserts a `notification_log` row (`type = 'loyaltyTierReached'`, includes tier name). Deduplication: check for an existing row for the same customer + type within a 30-day window before sending. Respects customer `email_confirmations` preference. |
| Admin notification channel settings panel | A **Notifications** section in `/admin/settings` (between Loyalty Points and Display Settings) holds the `loyalty_tier_email_enabled` toggle. The panel is also the future home of per-channel toggles for SMS and WhatsApp (Coming Soon stubs present from the start so the UI structure is established before those integrations are wired). |
| Admin settings page — single route | Implemented as one `/admin/settings` page with three sections (Booking Preferences, Display Settings, Branding), not sub-routes as originally planned. Two form actions: `?/updatePreferences` and `?/updateBranding`. | Sub-routes would have been over-engineering for the current feature set; a single page with clearly labelled sections is simpler and still extensible. |
| WCAG contrast utility | `$lib/utils/contrast.ts` provides `hexToLinearRgb`, `getLuminance`, `getContrastRatio`, `getContrastRating`. Thresholds: < 3:1 = Fail, 3–4.49:1 = AA Large, ≥ 4.5:1 = AA Pass. Used in the branding section live preview. A soft pre-submit warning fires (with bypass) when either colour pair fails 4.5:1. | Button label text is normal-sized so 4.5:1 is the relevant threshold. Warning is soft (not blocking) so the admin can override if their design intent is deliberate. |
| Loyalty points scoped per shop | `loyalty_points_log` has a `shop_id` column; the customer detail page only shows log entries for the current admin's shop. A customer could in future earn points at multiple shops without cross-contamination. | Shops are independent businesses — one customer's balance at Shop A should not bleed into Shop B's loyalty programme. |
| Loyalty redemption is admin-only | Redemption is triggered from the admin booking detail page or the admin customer detail page, not by the customer. Customers see their balance and log on the dashboard but cannot self-redeem. | Redemption is a face-to-face conversation (the customer claims a reward at the chair). Giving customers a self-service redemption button introduces fraud risk and UX complexity without clear benefit for a solo/small-shop context. |
| Loyalty log colour scheme | `booking_completed` (earned) → green (`--color-accepted-text`). `manual_adjustment` positive → green. `manual_adjustment` negative → red (`--color-rejected-text`). `redeemed` → amber (#d97706). | Redeemed entries are intentionally positive events (the customer got a reward) — rendering them red alongside negative adjustments would be misleading. Amber distinguishes them from both earned (green) and penalised (red). |
| Tier deletion guard | Before hard-deleting a `loyalty_reward_tiers` row, the `?/deleteTier` action counts `loyalty_points_log` rows where `note = tier.name`. If count > 0, the action returns `fail(400, { deleteError, deletedTierId })` and the tier list shows an inline error for that row only. | Deleting a tier that appears in historical log entries would make those entries uninterpretable. The guard preserves auditability without requiring a soft-delete pattern on tiers. |
| Loyalty points refund on rejection is automatic; on cancellation it stays manual | `bookings.loyalty_points_redeemed` / `loyalty_points_refunded` (added in `20260520000000_booking_loyalty_redemption.sql`) track points spent at booking time. When the admin **cancels** a booking, the admin booking detail page shows an amber warning banner plus a "Refund N points to customer" button (`?/refundLoyaltyPoints`) — a manual, admin-triggered step. When the admin **rejects** a booking, the same refund logic now fires automatically inside `setBookingStatus` (in `+page.server.ts`), wrapped in try/catch so a refund failure never blocks the rejection response. | Rejection is entirely the shop's decision, made before the customer has had any appointment — there's no ambiguity about whether a refund is owed, so it's safe to automate. Cancellation can be customer- or shop-initiated and sometimes follows a conversation about partial responsibility, so the admin stays in the loop rather than the system silently reversing it. |
| Mobile date picker: continuous swipeable strip with peek affordance | `DatePicker.svelte`'s desktop view pages through the booking window 7 days at a time via prev/next arrows. Below a 640px breakpoint, the arrows are hidden and the strip instead renders every date in the booking window as one continuously swipeable row (`overflow-x: auto`, no scroll-snap). Card width and edge padding are computed in JS from the container's measured pixel width (via `ResizeObserver`) rather than CSS percentages, sized so exactly 4 full date cards are visible with a ~0.25-card-width sliver of the next/previous date peeking in at each edge. | Percentage-based sizing couldn't hit an exact peek ratio because the container's own peek-padding shrinks the box percentages resolve against — pixel math from a live measurement sidesteps that. `scroll-snap-type: mandatory` was tried first but forces the first card flush against the edge on load (there's nothing to peek at before day one), which also ate into and roughly doubled the trailing peek; dropping snap in favour of free scroll fixed both the initial-load state and kept the peek visible at any scroll position. |
| Waitlist uniqueness: partial index, not a table-wide constraint | `waitlist_entries` was originally created (`20260521000000_waitlist.sql`) with a table-wide `UNIQUE (shop_id, customer_id, service_id, requested_date)`. A follow-up migration (`20260521000001_waitlist_partial_unique.sql`) dropped it and replaced it with a **partial** unique index scoped to `WHERE status IN ('waiting', 'notified')`. | The table-wide constraint silently blocked a customer from ever rejoining the waitlist for the same shop/service/date once a row existed in *any* status — including `closed` (left voluntarily) or `expired` (missed their 24hr window). A partial index enforces "one active entry at a time" without permanently locking out re-joining. |
| Waitlist re-confirms availability before notifying, doesn't trust the trigger alone | `notifyWaitlist.ts` doesn't assume a cancelled/rejected booking means a slot is free — it makes a live HTTP call to `get-available-slots` with the freed date/service and bails out if `slots` comes back empty. | A shop can have multiple bookings on the same date; cancelling one doesn't guarantee the day (or that specific time) is actually bookable again if other bookings still fill it. Notifying the waitlist for a slot that isn't really open would be an obvious credibility hit. |
| Waitlist notification mode: FIFO notifies one, broadcast notifies all | `shop_preferences.waitlist_mode` (`'fifo' | 'broadcast'`) branches `notifyWaitlist.ts`: fifo emails only `entries[0]` (lowest `position`); broadcast loops every waiting entry, each wrapped in its own try/catch so one send failure doesn't stop the rest. Both set `status = 'notified'`, `notified_at = now()`, `expires_at = now() + 24h`. | Matches the two real-world policies a shop owner might want: fair sequential queue vs. first-come-first-served scramble. Per-entry try/catch in broadcast mode is required — without it, one bad email address would silently stop everyone behind it in the loop from being notified. |
| `notification_log` widened for waitlist notifications | `booking_id` was `NOT NULL`; a `customer_id` column didn't exist. Migration `20260521000002_notification_log_waitlist.sql` made `booking_id` nullable and added `customer_id uuid → customers`. `notifyWaitlist.ts` logs with `type: 'waitlist'` (an already-allowed CHECK value from the original schema, not a new one) and `customer_id`, omitting `booking_id`. | A waitlist notification email goes out *before* any booking exists — there's nothing to attach `booking_id` to. Reusing the pre-existing `'waitlist'` type value avoided a CHECK constraint migration on top of the nullability one. |
| Legacy `notify-waitlist` function and `waitlist` table left in place, not deleted | An early, pre-Resend (`_shared/brevo.ts`) stub of a `notify-waitlist` HTTP function and its target `waitlist` table both predate Step 8.7's real implementation. Step 8.7 built `notifyWaitlist.ts` as a shared helper called directly from `on-booking-updated` instead of resurrecting the old function. Both legacy artifacts were left deployed/in the DB rather than removed. | Neither is read or written by any current code path, so they're harmless dead weight rather than an active risk — removing them wasn't necessary to ship Step 8.7 and was left for a dedicated cleanup pass rather than folded into this feature's diff. |
| Deployed edge functions can silently drift from local source | `get-available-slots` was found deployed against a version from **2026-04-18** — about a month stale, predating both the split-shift availability refactor (2026-05-04) and the `shop_preferences` buffer_minutes migration (2026-05-09) it depends on. This meant the live function was running pre-refactor logic against a schema it no longer matched, and simply wasn't blocking out fully-booked days. Confirmed via `npx supabase functions list` (`updated_at` timestamps) cross-referenced against `git log` on each function's `index.ts`, then fixed with `npx supabase functions deploy get-available-slots` and verified by calling the live function directly over HTTPS. | There is no CI step or convention in this project that redeploys edge functions automatically on merge — deployment is a manual, easy-to-forget step separate from committing code. `expire-pending` and `notify-waitlist` were also found stale (both deployed 2026-04-10, never redeployed since) during this same audit — flagged for a closer look, not yet fixed. |
| Seed scripts assume fixed UUIDs match the live environment — they don't always | `seed_july22_waitlist_test.sql` was originally written with the `seed.sql` convention's fixed barber/chair UUIDs (`a2000000-...`/`a3000000-...`). The actual live shop's barber and chair were created through real signup/onboarding with different (random) UUIDs, so the seeded bookings were attached to a barber nothing queried against — the fully-booked day silently blocked nothing. Fixed by updating the seed file's `v_barber_id`/`v_chair_id` to the real values and re-running. | Fixed-UUID seed scripts are only safe to reuse verbatim in an environment that was itself bootstrapped by `seed.sql`. A remote/shared project set up via the real app flow will have its own generated IDs, and a seed script written against the wrong ones fails silently (no error — it just inserts valid, unrelated rows) rather than loudly. Worth checking the actual `barbers`/`chairs` row IDs for the target environment before reusing a fixed-UUID seed script written for a different one. |
| "No slots" must remain a selectable date, not a disabled one | `DatePicker.svelte` prefetches each date's availability in the background (`IntersectionObserver`) and previously used `status === 'unavailable'` to both grey out *and* `disable` the date card, and to short-circuit `selectDate()`/`pickFromMonth()`. This made a fully-booked date's "no availability" message — and the waitlist card inside it — permanently unreachable, since the button that would reveal them was disabled the moment the prefetch resolved to zero slots. Fixed so only genuinely out-of-range dates (past, or beyond the booking window) are actually unselectable; a zero-slot date keeps its muted styling but stays clickable. | The waitlist feature (Step 8.7) was fully built and wired end-to-end but invisible until this was found — a good reminder that a UI branch existing in the template isn't the same as it being reachable. Caught by reading the component's selection-guard logic line by line rather than by assuming the props/data layer was the only place to look. |
| The waitlist "webhook missing" theory was wrong — it was misdiagnosed silence | A prior session concluded the `bookings` UPDATE webhook wasn't configured at all, based on no new `notification_log` rows appearing after a direct DB patch. Re-investigated by querying `pg_trigger`/`cron.job` directly (via `supabase db query --linked`, no Docker needed): the trigger existed, was enabled, and pointed at the right function the whole time. The real cause was `on-booking-updated`'s own early-exit (`if (booking.status === oldBooking.status) return { skipped: true }`) — most of the test writes in that session happened to not change `status`, which looked identical to "webhook never fired" from the outside. | A `{"skipped":true}`/silent-success response looks exactly like "nothing happened" unless you check the actual HTTP response body (`net._http_response` on Supabase) rather than inferring from downstream side effects alone. Worth checking the direct evidence (trigger existence, actual response payload) before accepting a "the infrastructure is missing" conclusion from a previous session at face value. |
| `get-available-slots`' fixed-step slot grid could step clean over a real gap | The slot-finding loop advanced the cursor by a constant `slotDuration` (service length + buffer) every iteration regardless of what it found, starting from the shift's opening time. Found live: rejecting a booking freed a real gap, but `get-available-slots` still reported zero slots for that date/service — even for a *different* service than the one just freed. Root cause: real bookings on a given day commonly mix durations (e.g. 45/15/30/30 min back to back), so a grid anchored to a fixed step from shift-start can walk straight past a genuine gap without a candidate ever landing inside it. Fixed by having the loop jump the cursor to the end of the *latest* conflicting booking/block when it hits one, instead of a fixed step — every real gap gets tested regardless of what surrounds it. | This is a pre-existing bug in core booking availability, not something introduced by the waitlist work — any customer trying to book that same freed slot through the normal public flow would have hit "no availability" too. Verified the fix live: confirmed a sparse day's slot grid was unchanged (no regression), then confirmed a specific freed gap on a busy day was newly detected and the waitlist customer got notified end-to-end (email sent, `waitlist_entries.status` → `notified`, `notification_log` row written). |
| Domain rename: `snips.netlify.app` → `jottem.netlify.app` | The hardcoded `SITE_URL` fallback in `_shared/notifyWaitlist.ts` and the `PUBLIC_APP_URL` Supabase secret (used by `on-booking-updated`'s review-invite link and the legacy `notify-waitlist` stub) were both updated to the new Netlify site name. | Site was renamed for testing ahead of the eventual production domain move. `PUBLIC_APP_URL` is a write-only secret via the CLI — its prior value couldn't be read back to confirm before overwriting, only inferred from the fallback literal already pointing at the old name. |
| Waitlist "Book now" button links dynamically per entry, not to a fixed shop | The customer dashboard's waitlist card shows a "Book now" button (only when `status === 'notified'`) linking to `/book/{entry.shopSlug}?date={entry.requestedDateRaw}&service={entry.serviceId}` — all three values read from that specific waitlist entry's own row (via a `shops(slug)` join added to the load query), not any hardcoded shop. Matches the same `?date=&service=` query-string convention `_shared/notifyWaitlist.ts` already builds into its own email link. | Explicitly requested to avoid hardcoding a single test shop's slug, since the dashboard can show entries across different shops. Flagged as a known gap: the public booking page doesn't currently read `?date=`/`?service=` from the URL at all, so today the link correctly lands the customer on the right shop's page but doesn't yet pre-select anything — pre-fill support is a separate, not-yet-built piece of work. |
| Waitlist status lifecycle completed: `notified` → `booked` → (`booked` confirmed, or reverted to `notified`) | Booking confirmation (`(public)/book/[slug]/+page.server.ts`) flips a matching `notified` entry to `booked` right after a successful insert (customer + shop + service + date match), wrapped in try/catch so a waitlist-update failure never blocks the booking itself. `on-booking-updated`'s `accepted` case then confirms it (matches `['notified', 'booked']` so it's correct whether the entry was already `booked` via the dashboard link or still `notified` via some other booking path). Its `rejected` case reverts a `booked` entry back to `notified` (before the existing `notifyWaitlist` re-scan) so the customer keeps their queue position and sees "Slot available!" again rather than silently losing it. | Closes the loop the original Step 8.7 work left open — `booked` was already a valid status value in the schema/type unions from the start, but nothing ever actually set it. Verified against the real signature of `notifyWaitlist` (no `serviceId` param) rather than the pattern initially specified, which would have reintroduced the single-service matching bug fixed earlier in Step 8.7. |
| Admin waitlist management page: tabs + conditional date-range filter, not a flat list | `/admin/waitlist` defaults to an "Upcoming" tab (`requested_date >= today`, no ceiling) with a separate "Past" tab (the original 7-day floor through yesterday), driven by `?tab=`/`?from=`/`?to=` query params re-running the server load — same pattern as the existing bookings page filters, not client-side toggling, since this is shop-wide data that could grow large. A date-range selector (two `<input type="date">` in a plain GET form) only renders when the active tab's grouped results exceed 3 distinct dates, or a custom range is already applied (so it stays reachable to loosen again rather than vanishing once narrowed below the threshold). | Keeps the common case (a handful of upcoming entries) simple with no extra controls, while giving a shop with a lot of waitlist activity a way to narrow it down instead of scrolling an ever-growing single list. |
| `expire-waitlist` cron scheduled via `pg_cron`, not `supabase/config.toml`'s `schedule` key | Checked `cron.job` on the live database before wiring anything up: `send-reminders` and `expire-pending` are both scheduled as `pg_cron` jobs calling `net.http_post` directly, registered via raw SQL — *not* via a `[functions.x] schedule = "..."` entry in `config.toml`, which isn't used anywhere in this project despite being a real Supabase CLI feature. Followed the existing pattern: a migration (`20260726000000_expire_waitlist_cron.sql`) calling `cron.schedule('expire-waitlist', '0 8 * * *', ...)`, applied directly via `supabase db query --linked` (bypassing the same `db push` connection-pooler issue documented elsewhere in this log), then verified the job appeared in `cron.job` alongside the other two. | Adding a `config.toml` `schedule` entry would have silently done nothing — the function would deploy but never actually run on a timer, which would only surface as "why hasn't this ever fired" much later. Checking the *actual* live mechanism before wiring up something that merely looks plausible avoided that. |
| `on-booking-updated` split into per-status handlers to fix a cyclomatic-complexity lint failure (JS-R1005) | The single `Deno.serve` dispatcher had grown to a reported complexity of 32 across its `accepted`/`rejected`/`cancelled`/`completed` cases. Split into `handleAccepted`/`handleRejected`/`handleCancelled`/`handleCompleted` (each taking one `NotificationContext` object bundling `supabase`/`booking`/`fullBooking`/`baseParams`/`emailEnabled`) plus a further `awardLoyaltyPoints` extracted out of the `completed` case, which was itself heavily branched. The dispatcher is now just: parse payload → skip-check → fetch booking/prefs/branding → build context → 4-way switch calling one line per case → return. | Matches this project's own documented fix pattern for this exact rule (see "Linting Rules" in CLAUDE.md). Verified it was a pure structural extraction, not a behaviour change, by diffing the full change (every try/catch/condition moved verbatim) and smoke-testing a real `pending → accepted` transition through the deployed function afterward. |
| Native `<input type="color">` replaced with Pickr (nano theme) | `ColourRow.svelte`'s swatch now attaches a Pickr instance to a container div instead of a native colour input; Pickr is dynamically imported inside `onMount` (not a top-level import) for the same SSR-safety reason Chart.js is dynamically imported in the chart components — it touches the DOM at load time. `pickerValue`/`hexValue` stay the same two `$bindable` props feeding the existing live-preview/contrast-check reactivity, so nothing outside `ColourRow.svelte` needed to change. | Two real bugs were found and fixed by actually driving the component in a browser (a throwaway Playwright script, cleaned up after), not just by reviewing the diff — see the next two rows. |
| Pickr bug #1: a Svelte 5 `$effect` that returned early before reading its dependency never ran again | The effect that keeps Pickr's own swatch in sync with `pickerValue` (for external changes — manual hex entry, or a settings-page reset) originally checked `if (!pickr) return` *before* reading `pickerValue`. On the very first run, `pickr` is still `undefined` (Pickr's `onMount` import hasn't resolved yet), so the effect returned without ever reading `pickerValue` — meaning Svelte's dependency tracker registered *no* tracked dependencies on that run, and the effect silently never re-ran again for the rest of the component's life. Fixed by reading `pickerValue` unconditionally first, and making `pickr` itself `$state` so the effect also re-fires once Pickr becomes available. | A general Svelte 5 gotcha worth remembering: any early return in an `$effect` body that happens before a reactive value is read means that value is never tracked for that run — if the *first* run takes that branch, the effect can end up permanently inert. Caught via a DOM-level check (`--pcr-color` custom property) proving the swatch's colour genuinely wasn't updating, not just by reading the code. |
| Pickr bug #2: 3-digit hex shorthand matched mid-keystroke and hijacked 6-digit typing | The hex text input's regex accepted *either* a complete 6-digit hex *or* a 3-digit shorthand, checked on every keystroke. Typing `ff0000` passes through `ff0` at the 3rd character — itself valid 3-digit shorthand — so it got live-applied and Pickr expanded it to `#ffff00` (each digit doubled), hijacking the rest of the input. Backspacing reproduced the same thing in reverse (landing on `fff` → forced to white). This exact regex predates the Pickr change (the original native-input version had it too), but native `<input type="color">` silently rejects malformed values, so it never surfaced there — Pickr actively parses and expands strings, so it does now. Fixed by only live-applying on a genuinely complete 6-digit value, and deferring 3-digit shorthand acceptance to `onblur` instead of every keystroke. | Found via real per-keystroke typing in a Playwright test (`.pressSequentially()`), after an earlier verification pass using `.fill()` (which sets the whole value in one shot) had missed it entirely — a reminder that `.fill()`-style test helpers don't exercise the intermediate states a real user's typing does. |
| Two edge functions found live in production with a broken column reference, silently ignoring customer email preferences | `send-reminders` and `on-booking-created` were both deployed querying `customer_notification_preferences.email_enabled` — a column that has never existed (the real columns are `email_reminders`/`email_confirmations`, already documented in CLAUDE.md's "What NOT to Do"). The fix for this was committed to git back in May, but neither function had been redeployed since — so in production, the failed query silently returned no data, and both functions' `!== false`/`=== false` checks defaulted to "send anyway" regardless of what the customer had actually chosen. Found by cross-referencing `supabase functions list`'s `updated_at` against `git log -1` on each function's `index.ts`; confirmed the fix was real (not cosmetic) by diffing the specific commit; redeployed both. | The bug itself was already known and documented — what wasn't caught until this audit was that the *documented* fix had never actually shipped. A useful general check: a lint rule or doc note banning a pattern only protects new code: verify already-deployed functions actually reflect the fix, not just that the fix exists in git. |
| Migration ledger drift: three migrations applied via manual workaround, never marked as applied | `supabase migration list --linked` showed three local migrations with no matching remote entry — the waitlist partial-unique-index migration, the notification_log waitlist-columns migration, and the `expire-waitlist` cron migration — even though all three were genuinely already live (applied via `db query --linked`/Dashboard SQL Editor workarounds after `db push` failed on a stale cached DB password). Ran `supabase migration repair --status applied <version> --linked` for all three to sync the ledger without re-running any SQL. | Left unfixed, a future `supabase db push` would have tried to reapply migrations whose changes already exist, risking an error or a confusing duplicate-application attempt. The underlying `db push` connection issue is still unresolved — worth re-running `supabase link` to refresh the cached password so `db push` works normally again, rather than continuing to route around it. |
| No CI deploys edge functions or runs migrations — it's still a fully manual, easy-to-forget step | Confirmed there is no `.github/` directory in this repo at all — Netlify auto-deploys the frontend on push, but nothing automated deploys Supabase edge functions or applies migrations on merge. Every staleness incident logged in this file (this one included) traces back to the same root cause: a fix gets committed, the PR merges, and nobody runs `supabase functions deploy`/`db push` afterward. | Recommended (not yet built): a GitHub Actions workflow that deploys all edge functions on merge to `main` — deploys are cheap and idempotent, so redeploying unchanged functions isn't a real cost, and it removes the "which functions did this PR touch" judgment call entirely. Until that exists, treat "did I redeploy?" as part of closing out any edge-function change, not an optional follow-up. |
| Step 8.9 built in layers across a single day: template → settings UI → edge function wiring | `loyaltyTierReached.ts` (email template) and the admin Notifications settings section (with `shop_preferences.notify_loyalty_tier_reached`) were built first, against a spec that described the intended shape of both. The actual `on-booking-updated` tier-crossing logic (`checkLoyaltyTierReached`, wired into `handleCompleted` after the points award) was built separately afterward, against its own explicit spec. | Building the settings toggle before the logic that reads it meant the toggle briefly did nothing — worth remembering when picking up a partially-built feature across sessions: check whether the "control" half and the "effect" half have both actually shipped, not just one of them. |
| Loyalty tier email discoverability: status pill on the Loyalty Points panel, not a toggle duplicated there | Discussed pros/cons of a status pill vs. a full warning banner vs. doing nothing, on the concern that `notify_loyalty_tier_reached` defaults to `true` and a shop owner could rack up unwanted send volume without realising tier emails were on. Chose a small pill ("Tier emails: On/Off", amber when on) next to the "Loyalty Points" header, linking to `#notifications` — a pure readout of the real toggle's saved state, not a second control. | A banner was considered too heavy — this panel already has one warning banner (the earn-methods-stacking warning) and stacking two would dilute both. A duplicate toggle in the Loyalty panel was rejected outright: two controls writing the same DB value is a sync bug waiting to happen; a link to the single real control has no such risk. |
| `notify_loyalty_tier_reached` and the widened `notification_log.type` CHECK were both missing migrations, discovered only when building against them | The plan doc already documented `shop_preferences.notify_loyalty_tier_reached` and the `loyalty_tier_reached` notification type as if they existed, but neither had ever been migrated — the settings load query would have 500'd, and the tier-reached email's `notification_log` insert would have silently failed the CHECK constraint (caught by its own try/catch, so no crash, just a missing audit row). Both gaps were caught before shipping and fixed with dedicated migrations (`20260727000000_notify_loyalty_tier_reached.sql`, `20260727000001_notification_log_loyalty_tier_reached.sql`), pushed via `supabase db push`. | A planning doc describing a column as if it exists doesn't mean a migration was ever written for it — worth treating the plan doc as a statement of intent, not a guarantee of remote schema state, and checking `supabase migration list --linked` before building against anything it describes. |
| `reviewInvite`'s CTA link was pointing at a route that doesn't exist | `on-booking-updated`'s `handleCompleted` built `reviewUrl` as `${PUBLIC_APP_URL}/review/${booking.id}` — a 404, since the review form only ever existed at `(customer)/booking/[id]/review/` (correctly documented in this file's own route tree). Every "Leave a review" email sent since this was written has linked to a dead page. Fixed to `${PUBLIC_APP_URL}/booking/${booking.id}/review` and redeployed. | Caught by a direct ask ("check this route and advise"), not by testing — a reminder that a route documented correctly in the plan doesn't guarantee the code that builds links to it was ever cross-checked against that documentation. |
| `notification_log.brevo_message_id` renamed to `resend_message_id` and actually wired up | The column was a leftover from before the Resend migration and had always been null — nothing in the codebase ever wrote to it (confirmed by grep before renaming). Migration `20260727000002_notification_log_resend_message_id.sql` renamed it; `sendEmail()` (`_shared/sendEmail.ts`) now returns `{ id: string }` from Resend's response instead of discarding it; every one of the 8 call sites across 4 functions (`on-booking-created`, `on-booking-updated`'s five email sends, `_shared/notifyWaitlist.ts`, `send-reminders`) that logs to `notification_log` now captures and passes that id through. | Chose to rename rather than just start writing Resend's id into the old name — a column called `brevo_message_id` holding Resend ids would have been exactly the kind of stale-naming drift this log elsewhere calls out as a problem, and grepping first confirmed nothing would break from the rename. Owner-alert emails (new booking request, customer cancellation) still aren't logged to `notification_log` at all, so they have no id to capture — unchanged, out of scope for this fix. |
| Admin nav condensed by frequency of use, not by feature area or alphabetically | `Nav.svelte` cut from 12 flat top-level links to 5 (`Dashboard`, `Bookings`, `Waitlist`, `Customers`, `Calendar`) plus two grouped dropdowns — "Insights" (`Analytics`, `Reviews`) and "Manage" (`Discount Codes`, `Services`, `Schedule`, `Blocked Slots`, `Settings`) — via a generalized `groups: { label, links }[]` prop built incrementally (one-off state for the first dropdown, generalized once a second was requested) rather than duplicated per-dropdown state. | The five kept top-level links are checked multiple times a day during normal shop operation; the grouped ones are low-frequency reporting/config pages. Explicitly rejected grouping any of the five further — hiding a daily-use page behind a dropdown trades constant friction for a decluttering benefit that isn't needed at 5 top-level items. |
| Admin nav mobile breakpoint set at a single `1024px`, not a narrower phone-only width | Measured the desktop nav's actual rendered width (brand + 5 links + 2 dropdown triggers ≈ 720px) against `navContainer`'s width formula at common tablet-portrait sizes (768–834px) before picking a breakpoint, rather than defaulting to a typical ~640px "mobile" cutoff. | Tablet-portrait widths only leave ~700–770px of container width — right at the edge of the desktop nav wrapping or overflowing. A single breakpoint covering both phone and tablet-portrait avoids maintaining an untested middle tier between "full desktop nav" and "hamburger." |
| Admin nav mobile menu built as an absolute-positioned overlay, not an inline-growing nav bar | The mobile menu is a `position: absolute` panel anchored to `.nav` (already `position: sticky`), flattening both dropdown groups into one scrollable list with muted group-label rows, reusing the same `groups` data the desktop dropdowns render from. | An earlier draft restructured the existing desktop `.nav`/`.navContainer` CSS (moving padding/margin around) to let the bar grow and push page content down when the mobile menu opened. Reverted once the overlay approach — matching the pattern the desktop dropdown menus already use — turned out to need zero changes to the working desktop layout, eliminating any regression risk to it. |
| Admin settings page split into six panel components (refinement pass, not a build-checklist step) | `/admin/settings`'s single 1540-line `+page.svelte` was broken into `BookingPreferences`, `LoyaltyPoints`, `Waitlist`, `Notifications`, `DisplaySettings`, `Branding` under `$lib/components/admin/settings/`, plus a new shared `Toggle.svelte` UI primitive (in `$lib/components/ui/`) that replaced seven copy-pasted toggle-switch instances. `LoyaltyPoints` was deliberately kept as one large component (earning rules + reward tiers CRUD together) rather than split further. The "Tier emails: On/Off" status pill was decoupled from the Notifications toggle's live state — it now reads the persisted `preferences.notify_loyalty_tier_reached` value directly, so it only updates after the Notifications form is saved and the page revalidates, not instantly as the toggle is flipped. `+page.server.ts` (8 actions, 483 lines) was left as a single file. | Each extracted panel is a genuinely separable UI unit with real duplicated markup/CSS to eliminate (the toggle switch alone was hand-rolled 7 times); `+page.server.ts` wasn't split to match because SvelteKit requires all actions in one `actions` export and none of the eight handlers share logic worth extracting — unlike the UI split, that would only scatter code, not reduce duplication. The live-pill-sync UX was traded for full component decoupling: a save-driven pill is simpler to reason about, and updating it before an actual save risked implying the change had already taken effect. Verified via a throwaway route (outside the auth-guarded route groups) driven with a throwaway Playwright script, same pattern as the Pickr and Admin Nav verifications — see CLAUDE.md "Admin Settings Page — Componentised (Refinement Pass)" for full detail. |
| Platform renamed "Snips" → "Jottem" ahead of the first real client | ~37 files changed: every page `<title>`, `Nav.svelte`'s brand default, the landing page h1, all 8 email templates' header wordmark, `sendEmail.ts`, the legacy `brevo.ts` stub, `CLAUDE.md`'s title, and `README.md` (previously a garbled UTF-16 artifact, replaced with real content). | Deliberately left the demo/seed SQL fixtures (`seed.sql` etc., which name a fake test shop `'Snips Barbershop'`) unchanged — that's fixture data, not platform branding, and touching it has no functional benefit. |
| Production domain `jottem.co.uk` + dedicated Resend sending subdomain `mail.jottem.co.uk` | Domain purchased via ecowebhosting.co.uk with nameservers switched to Netlify DNS (confirmed via `nslookup -type=NS`, resolves to NS1). Resend domain registered as `mail.jottem.co.uk`, not the apex — SPF (`send.mail.jottem.co.uk` TXT), MX (`send.mail.jottem.co.uk` → `feedback-smtp.eu-west-1.amazonses.com`), DKIM (`resend._domainkey.mail.jottem.co.uk` TXT), and DMARC at the organizational root (`_dmarc.jottem.co.uk`, `p=none` monitor-only — correctly *not* duplicated on the subdomain, since DMARC lookups walk up to the org domain per RFC 7489). `sendEmail.ts`'s `from` moved off the Resend sandbox address (`onboarding@resend.dev`) to `bookings@mail.jottem.co.uk`. Verified for real via mail-tester.com (10/10, DKIM pass + aligned) rather than just trusting Resend's own "Verified" badge or the DNS lookups alone. | A dedicated sending subdomain isolates email reputation from the main site domain, and matches this app's actual architecture — every client shop's transactional email goes out under one shared platform identity ("Jottem"), not the individual shop's own name, so all clients' sending volume is pooled onto this one subdomain's reputation. Full detail, including the two (non-issue) mail-tester amber flags, in CLAUDE.md "Production Domain & Email Setup — Go-Live Prep". |
| `PUBLIC_APP_URL`/`SITE_URL` repointed to the real domain | Both Supabase secrets set to `https://jottem.co.uk`. Discovered along the way that `SITE_URL` had never actually been set as a secret at all — `on-booking-updated` and `_shared/notifyWaitlist.ts` had been silently running on their hardcoded `https://jottem.netlify.app` fallback literal the whole time. Updated both fallback literals in code too (for the case the secret is ever unset again) and redeployed. | Secret changes take effect immediately at runtime with no redeploy needed (`Deno.env.get`); only the code-literal change needed one. Worth remembering next time a "why hasn't this env var taken effect" question comes up — check whether it was ever actually set as a secret before assuming the code is wrong. |
| DMARC reporting added at the subdomain, not the root, plus a real reply-to address | `_dmarc.mail.jottem.co.uk` got its own record (`rua=mailto:info@jottem.co.uk`) alongside the pre-existing root `_dmarc.jottem.co.uk` one. `info@jottem.co.uk` mailbox stood up (confirmed via a real MX record on the domain), and `sendEmail.ts` gained `reply_to: "info@jottem.co.uk"`. | Per RFC 7489 a subdomain-specific DMARC record takes precedence over the org-root one for that subdomain's mail, so this is the record that actually governs `mail.jottem.co.uk`'s reporting. The reply-to fix mattered independently of reputation: before it, any customer replying to a confirmation email would have hard-bounced, since no MX record existed on `mail.jottem.co.uk` itself — only on the `send.` sub-path Resend uses for its own feedback loop. |
| Sentry chosen as two separate projects (app vs. edge functions), not one shared project | `jottem-app` (SvelteKit, `@sentry/sveltekit`) and `jottem-edge-functions` (Deno, `npm:@sentry/deno@^8`) are distinct Sentry projects with distinct DSNs (`PUBLIC_SENTRY_DSN` for the app, `SENTRY_DSN` as a Supabase secret for edge functions). | Keeps frontend crashes and backend logic errors in separate triage views rather than mixed together in one issue stream — worth the extra project-creation step given how differently the two categories get investigated. |
| SvelteKit Sentry setup done manually, not via the install wizard, and deliberately skipping the Vite source-map plugin | `hooks.client.ts`/`hooks.server.ts` hand-written with `Sentry.init()` + `Sentry.handleErrorWithSentry()`, composed with the existing Supabase session `handle` hook via `sequence()`. The wizard (`npx @sentry/wizard`) was explicitly *not* run. | The wizard would have tried to rewrite `hooks.server.ts`, which already has custom Supabase logic merged in — real risk of clobbering it. It would also add a Vite plugin for source-map upload; `@sveltejs/adapter-netlify` isn't on Sentry's officially-supported adapter list (only `adapter-node`/`adapter-auto`/Vercel are), and this was built under a 48-hour go-live deadline, so the lower-risk path (skip anything not proven safe for this adapter, verify the build still succeeds) won over the more complete but less-certain wizard path. Verified via `npm run build`/`npm run check` immediately after wiring it in, before considering it done. |
| Edge function Sentry capture added to *every* catch, including ones that deliberately swallow errors by design | All 9 real edge functions got `captureError()` in their outer catch, but `on-booking-updated` (13 capture points) and `expire-waitlist` (5) also got it in their intentionally-non-fatal inner catches — e.g. a failed tier-reached email, a failed waitlist notification, a failed loyalty refund. These try/catches are deliberately isolated so one failure never blocks the rest of the handler (see e.g. "Loyalty Points Refund Policy" and the Step 8.7/8.9 notes above) — that design choice is unchanged; Sentry capture only adds visibility, it doesn't change what's fatal. | This codebase's own incident history (`get-available-slots` running stale for a month, `email_enabled` silently defaulting to "send anyway", the loyalty tier email/DMARC-record gaps) is almost entirely made of exactly this failure shape: something swallowed by a `console.error` that nobody was watching. Sentry on the outer catch alone would have caught none of those — they all happened *inside* an already-caught, already-handled inner try/catch. |
| Sitemap built as a dynamic SvelteKit endpoint, not a static file | `src/routes/sitemap.xml/+server.ts` queries `shops` where `is_active = true` on every request and builds the XML from live data (`/`, `/book/{slug}`, `/reviews/{slug}` per active shop), rather than a hand-maintained static `sitemap.xml` in `static/`. | This is a multi-tenant app — a static sitemap would need manual editing every time a new client's shop goes live via the onboarding process (`onboarding.md`), and would silently go stale exactly the way this project's edge function deploys have historically gone stale. A live query removes that manual step entirely. Found while testing it: the `snips-test` seed/demo shop is still `is_active = true` and shows up in the real sitemap output — flagged, not yet resolved (see build-steps pickup list). |
| Double-booking prevented with a GiST exclusion constraint, not just the pre-existing trigger (2026-08-21) | `bookings_no_overlap` (`exclude using gist (barber_id with =, tstzrange(start_at, end_at, '[)') with &&) where (status in ('pending','accepted'))`, migration `20260821000000_bookings_no_overlap_exclusion.sql`) added after a live concurrency test proved the existing `enforce_booking_no_overlap` trigger alone wasn't race-safe — two simultaneous guest bookings for the identical slot both succeeded. `create_booking()`'s `pg_advisory_xact_lock`, built in the original migration specifically to prevent this, turned out to have never actually been called by the app. The trigger is kept for its friendlier non-racing error message; the constraint is what actually closes the race. | Enforcing at the database level means every insert path — current and future — is protected automatically, rather than depending on each one remembering to acquire a lock first. Pre-flight-checked for existing overlapping bookings across every shop before applying (none found) — done deliberately while only a test shop and one inactive, customer-less real shop exist. See CLAUDE.md "Booking Auto-Accept & Double-Booking Race Fix" for the full test methodology. |
| Three new build-steps sections inserted ahead of multi-barber/payments (2026-08-21) | `barbershop-build-steps.md` gained Section 9 (Onboarding Flow), Section 10 (Automated Testing — Playwright), and Section 11 (Code Tidy-Up & Pre-Launch Polish), inserted after the existing Section 8 and its "Refinement & Tidy-Up" log. The former Section 9 (Multi-Barber Expansion) and Section 10 (Payments/Stripe) were renumbered to 12 and 13 with no content changes. | Requested directly, based on an earlier draft of this plan where several Section 8 sub-items (discount codes, analytics, CSV export, waitlist, colour picker, loyalty tier emails) were still unchecked — all were already `[x]` by the time this was applied, so no checkbox changes were needed there, only the new sections and the renumbering. `11.1` ("split `/admin/settings` into dedicated sub-pages") is a direct reversal of the "Admin settings page — single route" decision logged above (`Sub-routes would have been over-engineering...`) — left in as requested, but flagged for the user to reconsider or explicitly re-confirm before that item is picked up. |
| Manual booking entry: free time entry, not `get-available-slots` reuse (Step 8.11, 2026-08-25) | `/admin/bookings/new` uses plain date/time inputs with no availability-engine call, backed only by a read-only `getDayAgenda` panel for context and the pre-existing `bookings_no_overlap` exclusion constraint as the hard backstop. | Discussed directly with the user: overriding a shop's own hours for a specific customer (a favour for a regular, squeezing in a walk-in) is the actual motivating case for a manual entry, not an edge case — building a second availability engine (or a toggle between "constrained" and "free" modes) would have been solving a problem nobody had. |
| Manual booking entry controls notifications via status/UPDATE choice, not new email code | Staff pick `accepted` (default silent, optional notify checkbox) or `completed` (always follows normal completed-notification behaviour). Silent-accepted inserts directly at `status: 'accepted'`; notify-accepted and completed both insert at `pending` then perform a real follow-up UPDATE, letting the existing `on-booking-updated` webhook fire unchanged. A new `bookings.created_by_staff` flag lets `on-booking-created` no-op for staff rows. | Duplicating `on-booking-updated`'s email/loyalty logic in SvelteKit would have been exactly the kind of drift this project's own incident history warns against (see the Sentry/deployment-hygiene entries above) — reusing the real webhook via a deliberate status transition means there is zero new email-sending code to keep in sync. |
| `createManualBooking`/`getDayAgenda` built as single-item primitives on purpose | Each takes one booking/date in and returns one result out, with no shared state — not because a multi-booking or recurring flow is being built now, but because the user explicitly asked the architecture to support two future directions without a rewrite: several bookings in one submission for the same day, and a recurring series across multiple days (mirroring `blocked_slots`' `recurrence_id` precedent). | Keeping the primitive single-item means a future multi/recurring UI can just loop it, each call independently try/caught (matching `_shared/notifyWaitlist.ts`'s existing broadcast-mode pattern) — no v1 code needs to change to support v2. |
| Customer search built as a plain JSON `+server.ts` endpoint, not a SvelteKit form action | First implementation used a form action fetched with the `x-sveltekit-action` header (the documented pattern for this app), assuming its `data` field was plain JSON. It isn't — confirmed via `curl` against the live dev server that `data` is devalue-encoded (`"[{\"error\":1},\"...\"]"`), which silently broke search (always returned zero results). Converted to `GET /admin/bookings/new/search-customers`, a plain JSON endpoint with no action-response wrapping. | Decoding devalue properly would have meant depending on the `devalue` npm package, which isn't a direct dependency of this app (only pulled in transitively by SvelteKit itself) — a fragile thing to rely on directly. The same `curl` test proved the pre-existing `joinWaitlist` action has this identical latent bug (its real error messages never reach the UI) — flagged for a future fix, out of scope for this feature. |
| Jottem is expanding beyond barbershops to other in-person, appointment-based professionals (decided 2026-08-26) | Physios, nail technicians, dentists mentioned as examples. Only the landing page copy was updated to match ("professionals" instead of "barbershops") — the rest of the codebase (the `barbers`/`barber_id` naming across schema/RLS/edge functions/frontend, doc titles) still assumes a single vertical. | A full rename touches DB columns, RLS policies, edge functions, and a large surface of the frontend — deliberately not done opportunistically alongside an unrelated SEO pass; needs its own scoped plan first. See CLAUDE.md's "Next Session — Pick Up Here" for the tracked pickup item. |
| A dedicated `jottem-staging` Supabase project was provisioned (2026-08-26), separate from the `playwright-test`-shop-inside-prod approach originally sketched | The user's own instinct: testing schema/edge-function changes safely needs isolation from PRD independent of Playwright specifically. All 37 migrations replayed fresh onto it, all 9 edge functions deployed, RLS policy count confirmed to match prod exactly (56 = 56). | Reusing the live project (even with a dedicated test shop) would mean every schema/webhook change still has to be validated against real customer data as the blast radius. A genuinely separate project removes that risk entirely, and the from-scratch migration replay doubled as a real integrity check on the migration ledger (see below). |
| Two real, previously-unknown infrastructure gaps found by replaying migrations from scratch onto staging | (1) `pg_cron`/`pg_net` were enabled on prod by hand years ago, never captured in any migration — closed with a new idempotent migration, pushed to prod as a safe no-op. (2) `on-booking-created`/`on-booking-updated` — the two triggers the entire notification system depends on — were *also* never migration-captured; they use `supabase_functions.http_request`, a platform-managed schema that turned out to be missing entirely on the new project (confirmed via both raw SQL and the dashboard's own webhook UI hitting the same error; a project restart didn't fix it — genuine Supabase-side gap, a support ticket is warranted). | Worked around the second gap with hand-written `pg_net.http_post`-based trigger functions replicating Supabase's exact webhook payload shape, verified end-to-end with a real seeded booking (`net._http_response` 200, real `notification_log` row). Explicitly a temporary substitute — swap back to real Database Webhooks once Supabase resolves the underlying gap. Full detail in CLAUDE.md's "Staging Environment" section. |
| Playwright auth-flow testing uses Supabase's admin `generateLink()` API, not a real inbox service (Mailosaur etc.) | `generateLink({ type, email })` returns a `hashed_token` directly usable as `/auth/confirm`'s `token_hash` param, with no email actually sent — verified working against staging with a throwaway user before committing to the approach. | Free, deterministic, and tests the real `/auth/confirm` code path (the same route all three hardened Auth email flows already share). Doesn't prove Resend/SMTP delivery itself works, but that's a smaller, separate risk than the flow logic this is meant to protect. |
| `setBookingStatus` (admin accept/reject/complete/no-show) fixed to stop returning identical success for "did nothing" and "did the transition" (2026-08-26, found via Playwright test-flakiness investigation) | Previously returned `{ success: true }` whether it actually updated the booking or silently no-op'd because the fresh-fetched status didn't match the expected from-state. Now: already-in-target-state (a harmless double-click) still returns success; genuinely-different-state returns `fail(409, ...)` with a visible message. | Found while root-causing intermittent Playwright test failures on the accept/reject actions — the ambiguity meant neither a human admin nor a test could ever tell "someone/something else already changed this" from "it worked." Fixed on its own correctness merits, independent of what was actually causing the test flakiness (which turned out to be two separate test bugs, not this). |

---

*Plan authored: 2026 — ready to build when you are. Start with Phase 1.*
