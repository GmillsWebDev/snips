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
id             uuid PK
owner_id       uuid → auth.users
name           text
slug           text UNIQUE        -- e.g. "cuts-by-dave" for public booking URL
plan_type      text               -- 'solo' | 'multi'
client_type_id uuid NOT NULL → client_types  DEFAULT '001' (Male hair)
timezone       text DEFAULT 'Europe/London'
is_active      boolean DEFAULT true
created_at     timestamptz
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
cancellation_policy_enabled   boolean NOT NULL DEFAULT false
cancellation_charge_hours     integer NOT NULL DEFAULT 24   -- tier 1: self-cancel still allowed, shows a warning
cancellation_block_hours      integer NOT NULL DEFAULT 0    -- tier 2: 0 = no hard-block tier; self-cancel disabled entirely within this window
cancellation_policy_wording   text NULL                     -- admin's own words; no structured charge % (no payment integration to enforce one)
created_at          timestamptz
updated_at          timestamptz           -- auto-updated via handle_updated_at() trigger
```

> Two-tier cancellation policy (added `20260829000002_cancellation_policy.sql`): `cancellation_charge_hours` gates a confirm-before-cancel warning (self-service still works), `cancellation_block_hours` gates a hard block (self-service disabled entirely, enforced server-side in the customer `cancel` action, not just hidden in the UI). No charge percentage is stored anywhere — there's no payment processing yet, so the "charge" is only ever described in `cancellation_policy_wording` and collected by the shop directly. See CLAUDE.md's "Quick Reference" for the full behaviour and PROJECT-LOG.md for the design discussion.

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

### `platform_feature_flags`
```sql
id          uuid PK
key         text UNIQUE NOT NULL
enabled     boolean NOT NULL DEFAULT true
description text
updated_at  timestamptz
```

> Added `20260829000003_platform_feature_flags.sql`, on branch `feature/cloudeflare` — code-complete and verified, ready to merge to `main` as of 2026-09-10. Platform-wide (not shop-scoped), no RLS policies at all — read only via the service-role admin client, since this is an ops-level kill switch (e.g. "disable Turnstile without a redeploy if Cloudflare itself is degraded"), not a shop-owner setting like `shop_preferences`. Currently one row: `turnstile_enabled`. See CLAUDE.md's "Bot Protection" Quick Reference entry and PROJECT-LOG.md for the full design and current (blocked) status.

### `shop_promo_images`
```sql
id             uuid PK
shop_id        uuid → shops
image_url      text NOT NULL   -- Cloudflare R2 object URL, served via a Worker — see CLAUDE.md
display_order  integer NOT NULL DEFAULT 0
is_active      boolean NOT NULL DEFAULT true
created_at     timestamptz
```

> Added `20260831000000_shop_promo_images.sql`, on branch `feature/cloudeflare` — code-complete and verified, ready to merge to `main` as of 2026-09-10. Admin-managed at `/admin/promo-images` (up to 10 active images per shop, app-enforced cap — not a DB constraint), rendered on the public booking page. RLS follows the `discount_codes` public-read + owner-all shape (`spi_public_read`/`spi_admin_all`), not `loyalty_reward_tiers`' customer-gated one, since these are meant for anonymous booking-page visitors. Images are hosted on Cloudflare R2, not Supabase Storage — see CLAUDE.md's "Media Storage (Cloudflare R2)" Quick Reference entry and `R2-MEDIA-UPLOAD-PLAN.md` for the full design and current status. `client_branding.logo_url` (below) uses the same R2 storage/upload pipeline.

### `client_types`
```sql
id         uuid PK
code       text UNIQUE   -- '001', '002', ... display/reference number, not the FK target
name       text          -- 'Male hair', 'Female hair', 'Unisex hair'
created_at timestamptz
```

> Global reference list, not shop-scoped — one shared list every shop's `client_type_id` points into (added `20260829000000_client_types.sql`). Public-read RLS, no write policy: managed by migration only (add new rows, e.g. a future nail/physio/dental type, with a follow-up migration), not an admin UI. `shops.client_type_id` is `NOT NULL DEFAULT '001'` (Male hair) — every shop must have one.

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
│   ├── auth/callback/             Supabase OAuth / signup PKCE callback handler
│   ├── auth/confirm/              Shared token_hash-based confirm route for password reset, signup, and invite (device-agnostic — see CLAUDE.md "Routing Conventions")
│   └── cookie-policy/             GDPR cookie policy — placeholder copy, not legally reviewed (see CLAUDE.md "Cookie Consent")
│
├── (customer)/                    Authed customers
│   ├── dashboard/                 Upcoming + past bookings (tabbed), account settings link
│   ├── booking/[id]/              Booking detail + cancel action
│   ├── booking/[id]/review/       Review submission form (completed bookings only)
│   └── account/                   Profile (name, phone), notification prefs (email), cookie settings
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
│   ├── promo-images/               CRUD promo/showcase images (+ /new) — R2-backed, 10 active per shop cap
│   ├── barbers/                   CRUD barbers — multi plan only (not yet built)
│   ├── schedule/                  Availability rules (per barber, per day, split shifts)
│   ├── blocked-slots/             One-off + recurring blocked slots, expiry management
│   ├── analytics/                 Charts: bookings, revenue, popular services, retention
│   ├── reviews/                   Reviews list + visibility toggle
│   ├── discount-codes/            CRUD discount codes
│   ├── waitlist/                  Waitlist management — Upcoming/Past tabs, grouped by date then service, date-range filter, close entry
│   ├── settings/                  Single page: booking prefs + loyalty + waitlist + notifications + display settings + branding
│   │   └── billing/               Plan management (future Stripe — not yet built)
│   └── account/                   Admin self-service: password change, cookie settings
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

Full decision rationale and implementation gotchas have moved to [`PROJECT-LOG.md`](./PROJECT-LOG.md) — this table used to duplicate most of that file's "Implementation Deep-Dives" and "Session Narratives" sections almost row-for-row, so rather than maintain both, only the handful of facts not covered elsewhere stayed here (folded into the schema/route sections above and `PROJECT-LOG.md`'s "Additional Decisions"). A few foundational, still-load-bearing choices are kept below since they explain *why the schema looks the way it does*, not just what happened in a given session.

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
| Tier deletion guard | Before hard-deleting a `loyalty_reward_tiers` row, the `?/deleteTier` action counts `loyalty_points_log` rows where `note = tier.name`. If count > 0, the action returns `fail(400, { deleteError, deletedTierId })` and the tier list shows an inline error for that row only. | Deleting a tier that appears in historical log entries would make those entries uninterpretable. The guard preserves auditability without requiring a soft-delete pattern on tiers. |

*Everything else that was in this log — the waitlist build story, the Pickr/admin-nav/settings-componentisation work, the go-live domain/Sentry/sitemap setup, the auth-flow hardening, the double-booking race fix, manual booking entry, the staging environment and Playwright setup — has moved to `PROJECT-LOG.md`, organized under "Implementation Deep-Dives" and "Session Narratives" by the same topic names used here.*

---

*Plan authored: 2026 — ready to build when you are. Start with Phase 1.*
