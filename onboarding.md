# Client Onboarding — Manual Process (v1)

> **Status:** Fully manual. This is the runbook to follow until a self-service
> signup flow exists (see [Future: Automating This Process](#future-automating-this-process)).
> Written for the **first real client onboarding** — expect to refine this
> doc after running through it once.
>
> **Scope today:** solo-plan shops only (single barber, single chair). If you
> start onboarding multi-chair shops, this doc needs a second path for
> barber/chair setup — see the note in [Step 2](#step-2--create-the-shop).
>
> **Revised 2026-08-19, after running through it once for real.** The first
> real onboarding used a manual-add-plus-password-reset workaround for
> Step 1 instead of the Invite flow described below, because at the time
> only password reset had been hardened against a real cross-device bug
> (PKCE code exchange breaking when a user requests an email link on one
> device and opens it on another — very common for "set your password").
> That workaround also exposed a second, unrelated bug: login and password
> reset redirected everyone to the customer dashboard regardless of role,
> so the newly-onboarded owner landed on customer-only pages instead of
> `/admin`. Both are now fixed — Invite, signup confirmation, and password
> reset all share one hardened flow, and login/reset now route owners/staff
> to `/admin/dashboard` automatically. **Step 1 below (the real Invite
> flow) is safe to use as written now** — see `CLAUDE.md`'s "Auth Flow
> Hardening, Continued" section for the full technical detail.

---

## Contents

1. [Overview](#overview)
2. [Access You'll Need](#access-youll-need)
3. [Before You Start — Intake Checklist](#before-you-start--intake-checklist)
4. [Step 1 — Invite the Client's Login](#step-1--invite-the-clients-login)
5. [Step 2 — Create the Shop](#step-2--create-the-shop)
6. [Step 3 — Link the Owner Role](#step-3--link-the-owner-role)
7. [Step 4 — Branding](#step-4--branding)
8. [Step 5 — Services](#step-5--services)
9. [Step 6 — Working Hours](#step-6--working-hours)
10. [Step 7 — Go-Live Checks](#step-7--go-live-checks)
11. [Step 8 — Handoff to the Client](#step-8--handoff-to-the-client)
12. [First Week — Post-Launch Checklist](#first-week--post-launch-checklist)
13. [Commercial Steps](#commercial-steps)
14. [Appendix — Full SQL Reference](#appendix--full-sql-reference)
15. [Future: Automating This Process](#future-automating-this-process)

---

## Overview

There is currently no self-service signup for shop owners — `/register` only
creates a customer login, not a shop. Standing up a new client's shop is a
manual sequence of one Supabase Auth invite plus a handful of SQL statements
run in the Supabase SQL editor.

The good news: several tables auto-populate once a `shops` row exists (a DB
trigger creates `shop_preferences`, `shop_display_settings`, `client_branding`
with defaults, and — for solo-plan shops — one `barbers` row and one `chairs`
row). What's genuinely manual every time is: inviting the client's login,
creating the `shops` row itself, linking the owner role, setting real
branding, and adding services + working hours (or leaving those two for the
client to fill in themselves once they're logged in).

---

## Access You'll Need

- Supabase Dashboard access to the project (Authentication + SQL Editor)
- Resend dashboard access, to double-check email delivery during go-live checks
- Your current live site URL — bookings live at `<SITE_URL>/book/<slug>`.
  Production domain is `jottem.co.uk` (DNS managed via Netlify DNS,
  registered through ecowebhosting.co.uk). Transactional email sends from
  the dedicated subdomain `mail.jottem.co.uk` (SPF/DKIM/DMARC verified with
  Resend) — never the apex domain, to keep sending reputation isolated from
  the main site.

---

## Before You Start — Intake Checklist

Collect this from the client before touching Supabase. Everything marked
**required** blocks setup; **optional** items can be filled in later by the
client themselves once they're logged in.

| Info | Required? | Notes |
|---|---|---|
| Business name | Required | Used as `shops.name` and shown in emails/booking page header |
| Preferred URL slug | Required | Lowercase, hyphenated (e.g. `cuts-by-dave`). Forms their public booking URL. Check it isn't already taken (`select 1 from shops where slug = '...'`) |
| Owner's full name | Required | Used for their `barbers` row and login |
| Owner's email address | Required | This becomes their login — the Supabase invite goes here |
| Owner's phone number | Optional | Stored on `barbers.phone` |
| Services offered | Required (or leave for client) | Name, short description, duration (minutes), price. They can add these themselves via `/admin/services` once logged in |
| Weekly working hours | Required (or leave for client) | Which days they're open, start/end time. Split shifts (e.g. morning + afternoon) are supported but likely overkill to set up manually — client can add these via `/admin/schedule` |
| Brand colours (hex) | Optional | Primary/secondary + text-on-colour. If they don't have exact hex codes yet, leave the auto-created defaults and let them set real colours later via Settings → Branding, which has a live contrast checker |
| Logo | Optional | Must be uploaded somewhere with a public URL (e.g. Supabase Storage) — there's no logo upload UI in the admin yet, only in this manual step |
| Timezone | Fixed | UK only for now — always `Europe/London` |

---

## Step 1 — Invite the Client's Login

Supabase Auth's built-in invite flow creates the login and emails the client
a link to set their own password — no passwords change hands over email or
phone.

1. Supabase Dashboard → **Authentication → Users → Invite user**.
2. Enter the client's email address.
3. Supabase sends them an email with a link to set a password and log in.
4. Copy the generated **User UID** from the Users table — you'll need it for
   every step below. Call it `<owner-user-id>`.

> The invite link expires after a few days. If the client hasn't set their
> password by then, re-send it from the same Users screen. If they click an
> expired or already-used link, they'll land on `/login` with a plain
> "that invite link has expired" message rather than a broken page — this
> is expected, just re-send.

The invite email itself is a branded template (Authentication → Email
Templates → Invite user) that routes through the app's own `/auth/confirm`
handler rather than Supabase's raw default link — see `CLAUDE.md`'s "Auth
Flow Hardening, Continued" section if it ever needs updating. Clicking it
takes the client straight to a "set your password" screen, and once
they've set one, they land directly on `/admin/dashboard` (not the
customer-facing dashboard) automatically, based on the `user_roles` row
from Step 3 below.

---

## Step 2 — Create the Shop

Run in the Supabase SQL editor:

```sql
insert into shops (owner_id, name, slug, plan_type, timezone, is_active)
values ('<owner-user-id>', 'Client Business Name', 'client-slug', 'solo', 'Europe/London', false)
returning id;
```

Save the returned `id` — call it `<shop-id>`.

**`is_active` is deliberately `false` here.** It's not just a formality: the
public booking page (`/book/<slug>`) queries `shops` with
`.eq('is_active', true)` and 404s otherwise, so this keeps the shop
completely invisible to the public while you finish setup. You'll flip it on
in [Step 7](#step-7--go-live-checks).

This insert automatically creates (via DB trigger):

- `shop_preferences` — defaults (`booking_window_days = 30`, `buffer_minutes = 0`, etc.)
- `shop_display_settings` — defaults
- `client_branding` — placeholder colours (you'll overwrite these in [Step 4](#step-4--branding))
- Because `plan_type = 'solo'`: one `barbers` row (name `'Owner'`, `user_id = <owner-user-id>`) and one `chairs` row (label `'Chair 1'`)

Confirm the auto-created barber/chair exist, and grab the barber's id for
[Step 6](#step-6--working-hours):

```sql
select id, name from barbers where shop_id = '<shop-id>';
select id, label from chairs where shop_id = '<shop-id>';
```

Optionally rename the auto-created barber from the generic `'Owner'` to the
client's real name:

```sql
update barbers
set name = 'Real Name', email = 'owner@email.com', phone = '01234 567890'
where shop_id = '<shop-id>';
```

> **If this ever becomes a multi-chair shop:** none of the above
> barber/chair auto-creation happens for `plan_type = 'multi'` — every
> barber and chair needs its own manual insert, plus its own
> `availability_rules`. Not covered further here since it's out of scope
> today.

---

## Step 3 — Link the Owner Role

This is the step that's easiest to forget, and the client will be silently
locked out of `/admin/*` (a 403, even though they can log in fine) without
it. It's a separate mechanism from `shops.owner_id` set in Step 2 — both
need to be correct.

```sql
insert into user_roles (user_id, shop_id, role)
values ('<owner-user-id>', '<shop-id>', 'owner');
```

---

## Step 4 — Branding

If the client gave you exact brand colours, set them now:

```sql
update client_branding
set color_primary      = '#______',
    color_secondary    = '#______',
    color_on_primary   = '#______',
    color_on_secondary = '#______',
    logo_url            = 'https://.../logo.png'  -- optional, see below
where shop_id = '<shop-id>';
```

- Colours are full 6-digit hex with `#`. If you're not confident the pairs
  pass WCAG AA contrast, it's fine to leave this step for the client — the
  live branding settings page (`/admin/settings`) has a contrast checker
  built in and will warn them before saving a failing pair.
- `logo_url` needs a publicly reachable URL — upload the file to Supabase
  Storage (or wherever) first, then paste its public URL here. There's no
  logo upload control in the admin UI yet.
- **If you don't have exact colours yet, skip this step entirely** — the
  trigger-created defaults are a reasonable placeholder, and the client can
  set their real colours themselves once logged in.

---

## Step 5 — Services

One row per service:

```sql
insert into services (shop_id, name, description, duration_minutes, price_pence, is_active, display_order)
values
  ('<shop-id>', 'Skin Fade', 'Classic skin fade', 30, 2000, true, 1),
  ('<shop-id>', 'Beard Trim', null, 15, 1000, true, 2);
```

`price_pence` is always integer pence — `2000` = £20.00, never a float.

**You don't have to do this step yourself.** `/admin/services` already has
full CRUD, so once the client is logged in and Step 3 is done, they can add
their own services. Doing it for them here just means there's something to
look at during the [go-live checks](#step-7--go-live-checks) before you hand
over.

---

## Step 6 — Working Hours

Using the barber id from [Step 2](#step-2--create-the-shop):

```sql
insert into availability_rules (barber_id, day_of_week, shift_number, start_time, end_time, is_working)
values
  ('<barber-id>', 1, 1, '09:00', '17:00', true),  -- Monday
  ('<barber-id>', 2, 1, '09:00', '17:00', true),  -- Tuesday
  ('<barber-id>', 3, 1, '09:00', '17:00', true),  -- Wednesday
  ('<barber-id>', 4, 1, '09:00', '17:00', true),  -- Thursday
  ('<barber-id>', 5, 1, '09:00', '17:00', true),  -- Friday
  ('<barber-id>', 6, 1, '09:00', '15:00', true);  -- Saturday
```

`day_of_week`: `0` = Sunday … `6` = Saturday. `shift_number` is `1` unless
they want a split shift (e.g. closed for lunch), in which case add a second
row per day with `shift_number = 2` and the afternoon's start/end time.

Same note as Services: this can be left for the client to do themselves via
`/admin/schedule`, which already supports split shifts with debounced
auto-save.

---

## Step 7 — Go-Live Checks

Do these **before** flipping the shop live:

1. Log in as the client (or have them log in) and confirm they land
   **directly on `/admin/dashboard`**, not the customer dashboard
   (`/dashboard`) — and that it loads without a 403. Landing on `/admin`
   automatically (rather than needing to navigate there manually) proves
   Steps 1–3 are all correctly linked; landing on `/dashboard` instead
   means the `user_roles` row from Step 3 is missing or wrong.
2. Visit `/book/<slug>` — it should still 404 (`is_active = false`).

Flip it live:

```sql
update shops set is_active = true where id = '<shop-id>';
```

3. Revisit `/book/<slug>` — confirm the page loads, shows the right
   name/logo/branding colours, and lists the services you (or the client)
   added.
4. Place one real test booking through the public flow, then confirm:
   - It appears in `/admin/bookings`.
   - The confirmation email arrives (check Resend's own dashboard, not just
     that `notification_log` says `'sent'` — that only reflects the API
     accepting the send, not that it landed in an inbox).
   - Accepting it in `/admin/bookings/[id]` sends the "accepted" email.
5. Clean up the test booking afterward (cancel it — there's no hard-delete
   in the admin UI) so it doesn't sit in the client's real data.

---

## Step 8 — Handoff to the Client

Send the client:

- Their public booking URL: `<SITE_URL>/book/<slug>` — this is what goes in
  their Instagram bio, Google listing, etc.
- A short walkthrough of `/admin` — dashboard, accepting/rejecting bookings,
  editing services and schedule, settings. Live call or a short recording,
  whichever's easier; not prescribed here.
- A heads-up on what's not live yet: anything visibly marked **"Coming
  soon"** in `/admin/settings` (auto-accept, deposits, shop page, info
  panel, SMS/WhatsApp notifications) isn't functional. Set this expectation
  up front so it doesn't read as broken.
- A reminder to check their email (including spam) for the Supabase invite
  if they haven't set their password yet.

---

## First Week — Post-Launch Checklist

- Check `/admin/bookings` and `notification_log` a couple of times in the
  first week for anything obviously wrong.
- Spot-check Resend's dashboard directly for delivery/bounce issues —
  `notification_log` only tells you the send was accepted by the API, not
  that it was delivered.
- Ask the client for feedback on copy/branding now that they've seen it
  live with real data, while it's still fresh.

---

## Commercial Steps

Not part of the technical setup, but worth a placeholder since there's no
billing integration yet (Stripe is future work — see the build plan):

- [ ] Contract / terms agreed
- [ ] Payment terms and invoicing cadence agreed
- [ ] First invoice sent

Edit this section to match your actual business process.

---

## Appendix — Full SQL Reference

Every statement from the steps above, in order, for quick copy-paste.
Replace every `<placeholder>`.

```sql
-- Step 2: Create the shop
insert into shops (owner_id, name, slug, plan_type, timezone, is_active)
values ('<owner-user-id>', 'Client Business Name', 'client-slug', 'solo', 'Europe/London', false)
returning id;

-- Confirm auto-created barber/chair
select id, name from barbers where shop_id = '<shop-id>';
select id, label from chairs where shop_id = '<shop-id>';

-- Optional: rename the auto-created barber
update barbers
set name = 'Real Name', email = 'owner@email.com', phone = '01234 567890'
where shop_id = '<shop-id>';

-- Step 3: Link the owner role
insert into user_roles (user_id, shop_id, role)
values ('<owner-user-id>', '<shop-id>', 'owner');

-- Step 4: Branding (optional — skip if colours aren't confirmed yet)
update client_branding
set color_primary      = '#______',
    color_secondary    = '#______',
    color_on_primary   = '#______',
    color_on_secondary = '#______',
    logo_url            = 'https://.../logo.png'
where shop_id = '<shop-id>';

-- Step 5: Services (optional — client can add these themselves)
insert into services (shop_id, name, description, duration_minutes, price_pence, is_active, display_order)
values
  ('<shop-id>', 'Service name', 'Description', 30, 2000, true, 1);

-- Step 6: Working hours (optional — client can add these themselves)
insert into availability_rules (barber_id, day_of_week, shift_number, start_time, end_time, is_working)
values
  ('<barber-id>', 1, 1, '09:00', '17:00', true);

-- Step 7: Go live
update shops set is_active = true where id = '<shop-id>';
```

---

## Future: Automating This Process

Things a self-service (or semi-automated) signup flow would need, to retire
this doc — or at least shrink it down to the Commercial section:

- A signup flow (e.g. `/admin/onboard` or a public `/signup`) that creates
  the auth user, inserts the `shops` row server-side with `owner_id` set
  correctly, and inserts the matching `user_roles` row in the **same**
  request — removing the two-parallel-mechanism risk (`shops.owner_id` for
  RLS vs. `user_roles` for the admin gate) of forgetting one.
- Slug availability checking + collision handling at signup time, instead
  of a manual `select` beforehand.
- A first-run wizard reusing the existing `/admin/services` and
  `/admin/schedule` CRUD screens, so services and working hours are entered
  through the UI instead of SQL — most of the underlying functionality
  already exists, it just needs sequencing as an onboarding flow.
- A logo upload control on Settings → Branding (Supabase Storage + a file
  input) — `client_branding.logo_url` already exists and is already
  rendered on the booking page, it just has no admin UI to set it yet.
- Once any of the above exists, update this doc's steps to point at the new
  flow instead of raw SQL, rather than maintaining both in parallel.
