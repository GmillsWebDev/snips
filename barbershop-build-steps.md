# Barbershop Booking App — High Level Build Steps

---

## Pickup List — Where To Resume

Moved here from CLAUDE.md on 2026-08-29 (that file now holds rules only — see `PROJECT-LOG.md` for full narrative backstory on any item below).

**Top of the list — pick up here first, before Playwright:**

- [x] **R2 media storage (logos + promo images), branch `feature/cloudeflare` — code complete and fully verified 2026-09-10, ready to merge.** Shop logos and up to 10 admin-managed promo/showcase images per shop (`/admin/promo-images`), stored on Cloudflare R2 instead of Supabase Storage for R2's $0 egress pricing. All app code written and working: `shop_promo_images` migration applied to both `jottem-staging` and prod, `$lib/server/r2.ts` (presigned upload URLs), `POST /admin/media/upload-url`, logo upload wired into the Branding settings panel (with a replace-confirmation warning and 1MB size cap), full `/admin/promo-images` CRUD (reorder/toggle/delete/10-cap, 5MB size cap). Both Cloudflare Workers deployed and live (`https://jottembranding.gmillswebdev.workers.dev`, `https://jottembrandingstaging.gmillswebdev.workers.dev`), CORS set on both buckets via `wrangler r2 bucket cors set`. `R2_ACCOUNT_ID`/`R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY`/`PUBLIC_R2_PUBLIC_URL` filled into `.env`/`.env.test`/`.env.test.local`, and now Netlify's prod env vars too. Logo upload verified end-to-end in a real browser against the live bucket — found and fixed a real bug along the way (a Svelte 5 state/DOM-timing race that made the form submit before the upload URL was set; see PROJECT-LOG.md's 2026-09-01 R2 entry). **2026-09-10: promo images manually verified end-to-end** (add/reorder/deactivate/10-cap/delete, correct bucket, correct DB rows), and the public booking page's promo gallery got its planned real design pass — moved from a horizontal top strip to a CSS-columns masonry layout below the booking form, matching the card's 640px width. Full Playwright suite re-run and green (30/30) — surfaced and fixed one unrelated regression, see the Turnstile pickup item below. Only remaining step is merging `feature/cloudeflare` into `main`, which the user is doing directly. See CLAUDE.md's "Media Storage (Cloudflare R2)" Quick Reference entry and PROJECT-LOG.md for full design rationale and bug-fix detail.
- [x] **Cloudflare Turnstile bot protection (branch `feature/cloudeflare`) — unblocked 2026-08-31, Netlify prod env vars added 2026-09-10.** The "login cannot be completed at all while the widget is present" blocker was a mistyped `TURNSTILE_SECRET_KEY` in local `.env` (32 chars, missing 3 zeros vs. Cloudflare's real 35-char "always passes" test secret), not a code bug — every `siteverify` call was returning `invalid-input-secret`, so `verifyTurnstile()` failed closed on every attempt regardless of client-side widget behaviour. Fixed locally, and the same (correct) test keypair added to `jottem-staging` (`PUBLIC_TURNSTILE_SITE_KEY` in `.env.test`, `TURNSTILE_SECRET_KEY` in `.env.test.local`) since it hadn't been set there at all yet. Verified two ways: a real headless-browser run against local dev proved login now reaches actual Supabase auth (`"Invalid email or password"` for bad creds, not `"Verification failed"`), and `npx playwright test --project=setup` against the real staging build passed all 3 tests (seed, owner login, customer login) end-to-end with the real widget in the loop. See PROJECT-LOG.md's "Cloudflare Turnstile Bot Protection" entry for the full diagnostic trail. **2026-09-10: real (non-test) prod Turnstile keys added to Netlify** by the user; a genuine e2e regression was also found and fixed this session — `autoAcceptVsManual.spec.ts`/`discountCodes.spec.ts`/`doubleBookingRace.spec.ts` submit bookings via raw `request.post()`, bypassing the browser widget entirely, so once Turnstile was wired into the booking-confirm action they started failing closed with no token. Fixed with a test-only bypass in `verifyTurnstile.ts`, gated on Cloudflare's own published test secret so it can't activate in production. Full suite now green (30/30). **Section 10 (Playwright) can resume now** — see the Resend-quota item below, which is the next actual blocker for that.

**Then continue Section 10 (Playwright), pick up exactly where 2026-08-26 left off:**

- [x] **P0 critical journeys — all 8 of 8 green (2026-08-29).** register→confirm→login (`registerConfirmLogin.spec.ts`), guest magic-link login (`guestMagicLink.spec.ts`), forgot-password→reset→correct-role-dashboard (`forgotPasswordReset.spec.ts`) all built and passing reliably, full suite (11 tests) green across repeated runs. Required fixing a real staging gap along the way (Auth was still on the default built-in mailer's low rate limit — wired to Resend SMTP, matching prod) and found three real bugs: a required-field-label substring collision breaking `Password`/`Confirm password` selectors, `generateLink({ type: 'magiclink' })` returning `verification_type: 'signup'` (not `'magiclink'`) for a brand-new email — using the literal requested type fails `verifyOtp`, and — the most consequential — `forgotPasswordReset.spec.ts` originally reset the *shared* seeded owner's password, which invalidated the other already-logged-in session other owner specs depend on (`ownerDashboard`/`ownerAcceptBooking`/`ownerRejectBooking` all started failing when run in the same suite); fixed by giving that test its own throwaway owner+shop instead of touching the shared fixture. See `PROJECT-LOG.md`'s "Playwright Setup" entry for full detail.
- [x] **`bookings` never added to the `supabase_realtime` publication, on prod or staging — fixed 2026-08-29.** `20260829000001_bookings_realtime_publication.sql` (`alter publication supabase_realtime add table public.bookings;`), applied to staging then prod, both verified via `pg_publication_tables`. **Turned out to be two bugs stacked, not one** — even with the publication fixed, the dashboard's realtime channel joined and reported "Subscribed to PostgreSQL" successfully but delivered zero events, confirmed by capturing the raw WebSocket frames: the connection was authenticating as `anon` (no `access_token` in the join payload), so RLS silently dropped every event at delivery time even though the subscription itself succeeded. Fixed in `(admin)/admin/dashboard/+page.svelte` by explicitly calling `supabase.realtime.setAuth(session.access_token)` before subscribing. New regression test `app/e2e/ownerDashboardRealtime.spec.ts` proves the live push end-to-end (inserts a booking via the admin client, asserts the already-open dashboard's pending count updates with no `page.reload()`) — verified green across repeated full-suite runs. See PROJECT-LOG.md "Admin Dashboard Realtime — Two Bugs Stacked, Not One" for the full diagnostic trail.
- [x] **10.2 and 10.3 done (2026-08-29)** — see the Section 10 checklist below for detail and PROJECT-LOG.md for the full bug list (a live auth-redirect bug fixed, a missing sign-out nav link flagged but not fixed, plus SvelteKit CSRF and async-polling gotchas hit while building the new tests).
- [x] **`/admin/settings`'s 7 panels converted to collapsible accordion sections (2026-08-29)**, all closed by default — the page had grown busy enough on mobile (long scroll to reach Branding) to raise on its own. New shared `SettingsSection.svelte` (`$lib/components/admin/settings/`) wraps each panel's content in a native `<details>`/`<summary>` (free keyboard support, and browsers auto-expand a closed `<details>` when an in-page anchor targets an element inside it — kept the Loyalty panel's "Tier emails" status pill â†’ `#notifications` deep link working with zero extra JS, by anchoring the id to the Notifications panel's `<form>` rather than its outer `<details>`, since only a genuine descendant of a closed `<details>` triggers that auto-expand behaviour). Each panel computes its own `open` state from whether it has live form errors (or, for Branding, an active contrast warning) so a failed save always re-opens the right section instead of hiding the error. Verified via a throwaway preview route + Playwright screenshots (project's established pattern for auth-guarded UI) at desktop and 390px mobile — confirmed all 7 sections closed by default, individually toggle open/closed, the status-pill deep link still auto-opens Notifications, and `npm run check` shows zero new warnings/errors (only the same 2 pre-existing unrelated `RingChart.svelte` errors). Makes 11.1 below ("split into dedicated sub-pages") largely redundant for the original mobile-scroll-length motivation — worth re-deciding whether 11.1 is still needed before picking it up.
- [x] **Follow-up (2026-08-29, same day): green/red status dot on the 4 panels with a single master toggle** (Cancellation Policy, Loyalty Points, Waitlist, Notifications), plus a 600-character cap + live counter on `cancellation_policy_wording` (was unbounded — checked it wasn't an XSS risk first, since every render site uses plain Svelte interpolation, then capped purely for layout/consistency). Full detail in PROJECT-LOG.md's "Admin Settings Panel — Collapsible Accordion + Status Indicators" entry.
- [ ] **staging Resend key hit its daily send quota mid-session (2026-08-29), confirmed via `net._http_response` — every email-dependent test (booking/customer booking, owner accept/reject, auto-accept, waitlist, register, forgot-password) will fail until it resets.** Not a code bug — all of these passed individually before the quota hit. **First thing next session:** re-run the full suite once the quota has reset (daily, typically UTC midnight) to confirm nothing actually regressed, before trusting any red result from today as real.
- [ ] **Then: rest of Section 10** — 10.4 (complete/no-show, internal notes, manual booking entry, CSV export, calendar), 10.5 (discount/loyalty), then the non-P0 areas from `jottem-playwright-testing-plan.md` (§9 multi-tenancy/security, §10 nav/responsive, §11 everything-else), and only then CI/GitHub Actions wiring — deliberately deferred from 10.1's original scope-down.
- [ ] **`/signout` is never linked from anywhere in the app (found 2026-08-29)** — the route/action itself works correctly (verified by a real test, `signOut.spec.ts`), but no nav button in either the customer or admin area points to it, and a dead client-side `signOut()` helper in `$lib/utils/auth.ts` is never imported anywhere. Today there is no way for a real user to sign out through the UI. Small fix (wire a real sign-out link into the nav components) — flagged during the auth-flow testing pass, deliberately not fixed there since it's a feature gap, not a test.
- [ ] **Live-test signup confirmation and the Invite flow end-to-end**, on at least one real device each — only password reset has actually been click-tested with a real link so far (one phone, one mail client). Broader device/mail-client coverage across all three flows (reset, signup, invite) is still worth doing before fully trusting them. (Note: the P0 auth tests above use `generateLink()`, which tests the `/auth/confirm` code path directly — useful regression coverage, but not a substitute for a real device/mail-client click-test of actual email delivery.)
- [ ] **Swap the real logo into the coming-soon landing page once it's ready** — currently a deliberate text placeholder (see `PROJECT-LOG.md`'s "Coming Soon Landing Page" entry). The favicon blocker is resolved; this is the one remaining piece waiting on the logo asset.
- [ ] **`landing/Nav.svelte` is broken and currently unused** — links to `/about`, `/#Pricing`, `/#Testimonials`, none of which exist, and its logo `<img>` has an empty `src` (a leftover commented-out import for an unrelated file, `GMW_Logo.webp`). Found while building the coming-soon page — deliberately not reused there for exactly this reason. Needs a real pass once there's an actual marketing site to build nav links for.
- [ ] **`landing/Hero.svelte` is an empty stub file**, same as `Footer.svelte` was before it was built out — dead weight, not used anywhere.
- [ ] **SEO follow-ups from the 2026-08-26 review** — meta descriptions, canonical links, and OG/Twitter tags were added to `/`, `/book/[slug]`, and `/reviews/[slug]`, and `sitemap.xml` gained `<lastmod>`. Still open: (a) JSON-LD structured data (`LocalBusiness`/`AggregateRating`) on `/reviews/[slug]`; (b) page `<title>`s are generic with no location/keyword signal. **Both are blocked on shop address data, which is going to be needed soon anyway** — once `shops` (or a new table) gains a real address + Google Maps location, that same data unlocks proper `LocalBusiness` schema, location-aware titles, *and* addresses on booking/reminder emails (currently absent). Worth designing the address field once, for all three uses, rather than piecemeal.
- [ ] **Vertical expansion beyond barbershops (decided 2026-08-26, not yet scoped)** — see `project_vertical_expansion.md` memory and `PROJECT-LOG.md`. Landing page copy only was updated so far; the `barbers`/`barber_id` rename across schema/RLS/edge functions/frontend needs its own scoped plan before starting.
- [ ] **Google Postmaster Tools domain verification is failing** — reproduced under 2 Google accounts, incognito, no obvious cause on our end. Parked — retry another day, or raise with Google support if it persists. DMARC reporting itself is not blocked by this.

---

## 1 — Supabase Setup
- [x] 1.1 Create project & configure environment variables
- [x] 1.2 Write and run all schema migrations (tables, indexes, constraints)
- [x] 1.3 Configure Row Level Security policies for all tables
- [x] 1.4 Set up Supabase Auth (email/password + magic link)
- [x] 1.5 Write Edge Functions — built: `on-booking-created`, `on-booking-updated`, `send-reminders` (daily cron), `extend-recurring-blocks` (daily cron), `get-available-slots` (HTTP), `send-guest-booking-link`, `expire-pending` (hourly cron), `expire-waitlist` (daily cron, added this session). `notify-waitlist` exists but is superseded legacy dead code (see Step 8.7 notes) — the real waitlist notification logic is the `_shared/notifyWaitlist.ts` helper called from `on-booking-updated`
- [x] 1.6 Configure DB webhooks to trigger Edge Functions — confirmed working via `pg_net`/`pg_cron`: `bookings` INSERT/UPDATE triggers call `on-booking-created`/`on-booking-updated` directly; `send-reminders`, `expire-pending`, and `expire-waitlist` are scheduled as `pg_cron` jobs calling `net.http_post`, not via any `config.toml` setting

---

## 2 — SvelteKit Scaffold
- [x] 2.1 Initialise project, folder structure, and route groups
- [x] 2.2 Install and configure Supabase JS client
- [x] 2.3 Set up auth session handling (hooks, layout load functions)
- [x] 2.4 Build shared UI component library (buttons, modals, form inputs, toasts)
- [x] 2.5 Configure route guards (public vs customer vs admin)

---

## 3 — Public Booking Flow
- [x] 3.1 Shop landing page (`/book/[slug]`) — page file created, seed data ready for testing
- [x] 3.2 Service selection step
- [x] 3.3 Date & time picker (calls `get-available-slots` Edge Function). Mobile (≤640px): prev/next arrows hidden in favour of one continuous swipeable strip covering the full booking window, sized via JS/`ResizeObserver` so 4 full date cards show with a ~0.25-card peek of the next/previous date at each edge. Desktop keeps the paged 7-day/arrow view unchanged.
- [x] 3.4 Customer details step (guest or login)
- [x] 3.5 Booking confirmation page
- [x] 3.6 Guest magic link email via Resend (`send-guest-booking-link` edge function)

---

## 4 — Admin Core
- [x] 4.1 Admin dashboard (today's bookings, quick stats, needs-attention alerts)
- [x] 4.2 Bookings list page (filterable by status, date, barber; contact reveal toggle; current-booking highlight; view button)
- [x] 4.3 Single booking detail page (customer, appointment, service, notes, other bookings panel)
- [x] 4.4 Accept / reject actions with status update
- [x] 4.5 Mark as completed / no-show
- [x] 4.6 Internal notes on bookings (collapsible, hidden by default)

---

## 5 — Customer Portal
- [x] 5.1 Login & register pages
- [x] 5.2 Customer dashboard (upcoming bookings)
- [x] 5.3 Booking detail page (view, cancel, reschedule)
- [x] 5.4 Booking history & review submission
- [x] 5.5 Account settings (profile, notification preferences)

---

## 6 — Services & Schedule Management
- [x] 6.1 Service CRUD (name, price, duration, display order, soft-delete with confirmation modal)
- [x] 6.2 Availability rules (per barber, per day of week, split shifts, debounced auto-save with inline feedback)
- [x] 6.3 Blocked slots UI (one-off full day, custom range, recurring breaks with recurrence patterns, expiry alerts, auto-extend cron)
- [x] 6.4 Shop settings — complete. Single `/admin/settings` page with three sections: Booking Preferences (`booking_window_days`, `buffer_minutes` with server-side validation), Display Settings (coming soon toggles), and Branding (four colour pickers with hex inputs, live WCAG AA contrast checker, soft save warning with bypass). Server actions: `?/updatePreferences` and `?/updateBranding`. New components: `ColourRow.svelte` (admin), `ComingSoon.svelte` (ui). New utility: `$lib/utils/contrast.ts`. Migration `20260512000000_client_branding_on_colours.sql` added `color_on_primary` and `color_on_secondary` to `client_branding`.

---

## 7 — Resend Notifications
- [x] 7.1 Configure Resend account, API key, sender domain. Shared `sendEmail` helper at `supabase/functions/_shared/sendEmail.ts`. Test function: `test-resend-connection`.
- [x] 7.2 Build all email templates — 7 templates in `supabase/functions/_templates/`: `bookingConfirmation`, `bookingAccepted`, `bookingRejected`, `bookingCancelled`, `bookingReminder`, `reviewInvite`, `waitlistNotification`. Each exports `getSubject()` and the HTML function. Consistent dark-themed inline HTML, brand colour params, no Tailwind.
- [x] 7.3 Wire templates to Edge Function triggers — `on-booking-created` fires confirmation + owner alert (if not auto-accept); `on-booking-updated` fires accepted / rejected / cancelled / review-invite based on new status.
- [x] 7.4 24hr reminder cron job — `send-reminders` runs daily at 7am UTC; deduplicates via `notification_log`; respects `email_reminders` preference.
- [x] 7.5 Notification log recording & admin history view — all sends logged to `notification_log` with `type`, `channel`, `status: 'sent'`, `sent_at`. Admin booking detail page shows a "Notification history" panel listing all logged notifications with type, channel, timestamp, and status badge. Panel sits side-by-side with "Other bookings" on desktop, stacks on mobile, and expands full-width if the customer has no other bookings.

---

## 8 — Polish & V1 Features
- [x] 8.1 Reviews display (public page + admin visibility toggle)
- [x] 8.2 Loyalty points tracking (earn on completed bookings, admin manual adjust, reward tiers with redemption on admin booking and customer detail pages, customer dashboard points card with log). Refund policy: cancelling a booking that redeemed points shows an amber warning banner + manual "Refund N points" button on the admin booking detail page; rejecting a booking now auto-refunds redeemed points (wrapped in try/catch so a refund failure never blocks the rejection).
- [x] 8.3 Discount codes (CRUD + validation at booking)
- [x] 8.4 Analytics dashboard — `/admin/analytics`. Range selector (7d/30d/90d/all/custom). Stat cards, bookings-over-time line chart, revenue line chart, popular services bar chart, booking breakdown ring chart, customer retention ring chart. Conditional loyalty stats. Chart.js components in `$lib/components/charts/` (LineChart, BarChart, RingChart). Nav link added.
- [x] 8.5 Weekly calendar view — `/admin/calendar`. Week grid with prev/next navigation, bookings positioned by time (px/min scaling), colour-coded by status, configurable column count (1/3/5/7 days).
- [x] 8.6 CSV export — GET `/admin/bookings/export`. 18 columns, London-timezone formatting, status/date range filters. Export CSV button on bookings list page.
- [x] 8.7 Waitlist feature end-to-end. `waitlist_entries` table + `shop_preferences.waitlist_enabled`/`waitlist_mode` (fifo/broadcast). Admin settings "Waitlist" section. Customer-facing "Join waitlist" card on the booking flow when a date has zero slots (signed-in only). Customer dashboard "Waitlist" card with position/status, "Book now" button (shown when `notified`, links to that entry's own shop/service/date — no hardcoded shop), and "Leave waitlist". `_shared/notifyWaitlist.ts` fires from `on-booking-updated` on cancellation/rejection, re-checks live availability before notifying, and sends FIFO (front of queue) or broadcast (everyone) emails with a 24hr booking window. Full status lifecycle now wired: booking confirmation and `on-booking-updated`'s `accepted` case both flip a matching `notified` entry to `booked`; `rejected` reverts `booked` back to `notified` so the customer can retry. New admin management page `/admin/waitlist` (Upcoming/Past tabs, grouped by date then service, date-range filter beyond 3 visible dates, close action). New `expire-waitlist` daily cron expires stale `notified` entries, advances the FIFO queue behind them, and expires anything for a past date. Also fixed a real, separate bug found while testing this: `get-available-slots`' slot-grid algorithm stepped in fixed increments from shift-start and could step clean over a real gap when adjacent bookings had mixed durations — it now jumps the cursor to the end of the latest conflicting booking/block instead. See PROJECT-LOG.md "Waitlist (Step 8.7)" for full details and all the deployment/schema/algorithm gotchas hit along the way.
- [x] 8.8 Mobile-optimised colour picker for branding settings — replaced the native `<input type="color">` in `ColourRow.svelte` with Pickr (nano theme), dynamically imported (matches the Chart.js SSR-safety pattern) to avoid breaking SSR. Two real bugs found and fixed via actual browser testing (not just review): a Svelte 5 `$effect` that returned early before reading its reactive dependency never re-ran again after the first check; and the hex text input's regex accepted 3-digit shorthand on every keystroke, so typing toward a 6-digit value passed through a coincidentally-valid 3-digit prefix and got hijacked/expanded mid-type. See PROJECT-LOG.md "Colour Picker (Pickr)" for details.
- [x] 8.9 Loyalty tier–reached email notification & admin notification channel settings panel. `loyaltyTierReached.ts` template (dark-theme, matches the other templates' structure; reward card uses `colorPrimary` at 10% opacity via a local hex-to-rgba helper). `/admin/settings` gained a "Notifications" section (Email/SMS/WhatsApp sub-sections, SMS and WhatsApp as `ComingSoon` placeholders so the layout doesn't need restructuring when they're built) with a `?/updateNotifications` action bound to the new `shop_preferences.notify_loyalty_tier_reached` column; the toggle stays visible but disabled/muted (not hidden) when the loyalty scheme itself is off, and the Loyalty Points panel shows a small "Tier emails: On/Off" status pill linking to the Notifications section. `on-booking-updated`'s `handleCompleted` now calls a new `checkLoyaltyTierReached` helper after the points award — compares old/new balance against active tiers, sends one email per newly-crossed tier, logs each to `notification_log` (`type = 'loyalty_tier_reached'`, a value the CHECK constraint had to be widened to allow). Also fixed two pre-existing bugs found while working in this area: the `reviewInvite` email linked to a nonexistent `/review/{id}` route instead of the real `/booking/{id}/review`; and `notification_log.brevo_message_id` — a legacy always-null column from before the Resend migration — was renamed to `resend_message_id` and wired up across all 4 functions that log notifications, since `sendEmail()` now returns Resend's message id instead of discarding it. See PROJECT-LOG.md "Loyalty Tier–Reached Notification (Step 8.9)" and "Resend Message ID Tracking" for full details.
- [x] 8.10 Admin nav condensed + made responsive. `Nav.svelte` cut from 12 flat top-level links to 5 (`Dashboard`, `Bookings`, `Waitlist`, `Customers`, `Calendar`) plus two grouped dropdowns — "Insights" (`Analytics`, `Reviews`) and "Manage" (`Discount Codes`, `Services`, `Schedule`, `Blocked Slots`, `Settings`) — grouped by frequency of use via a generalized `groups` prop, not one-off state per dropdown. Added a mobile hamburger menu at a single `1024px` breakpoint (chosen by measuring actual nav width against tablet-portrait container widths, not an arbitrary "phone-only" size), rendered as an overlay panel that required zero changes to the existing desktop nav CSS. See PROJECT-LOG.md "Admin Nav — Grouped Dropdowns & Mobile Menu (Step 8.10)" for full details.
- [x] 8.11 Manual booking entry — `/admin/bookings/new` (branch `feature/ManualEntry`). Staff create a booking directly (walk-ins, phone bookings): free date/time entry (two hour/minute dropdowns, not the native time input) plus a read-only day agenda for context, existing-customer search or inline new-customer creation, Accepted/Completed status with an optional notification checkbox. Reuses the existing `on-booking-created`/`on-booking-updated` webhooks unchanged via a new `bookings.created_by_staff` flag and an insert-then-conditionally-update pattern — no new email-sending code. Two real bugs found and fixed via testing (a SvelteKit devalue-encoding gotcha that broke customer search; a CSS grid/flexbox `min-width: auto` overflow on mobile). Thoroughly regression-tested against the live linked Supabase project (public flow + admin status transitions, zero regressions), which also surfaced and fixed a second stale artifact from the 2026-08-19 Brevo cleanup (a leftover DB trigger pointing at the deleted `notify-waitlist` function). See PROJECT-LOG.md "Manual Booking Entry (Step 8.11)" for full detail.

---

## Refinement & Tidy-Up (ongoing, branch `feature/refinement-tidy-up`)

UI/UX and maintainability passes over already-built features, run alongside — not instead of — the numbered build steps below.

- [x] Admin settings page (`/admin/settings`) split from one 1540-line `+page.svelte` into six panel components (`BookingPreferences`, `LoyaltyPoints`, `Waitlist`, `Notifications`, `DisplaySettings`, `Branding`) under `$lib/components/admin/settings/`, plus a new shared `Toggle.svelte` primitive that replaced seven duplicated toggle-switch instances. `+page.server.ts` intentionally left as one file. See PROJECT-LOG.md "Admin Settings Page — Componentised (Refinement Pass)" for full detail.
- [x] Platform renamed "Snips" → "Jottem" (~37 files: page titles, admin nav brand, landing copy, all 8 email template headers, `PROJECT-LOG.md`/`README.md`), and go-live domain/email setup for the first real client: `jottem.co.uk` purchased and DNS delegated to Netlify, dedicated Resend sending subdomain `mail.jottem.co.uk` with verified SPF/DKIM/DMARC (10/10 mail-tester score), `PUBLIC_APP_URL`/`SITE_URL` repointed from the old Netlify test domain to the real domain. See PROJECT-LOG.md "Production Domain & Email Setup — Go-Live Prep" for full detail.
- [x] DMARC aggregate reporting added (`_dmarc.mail.jottem.co.uk`, `rua=mailto:info@jottem.co.uk`) and `info@jottem.co.uk` mailbox stood up. `sendEmail.ts` gained `reply_to: "info@jottem.co.uk"` — previously a customer reply would have hard-bounced, since no MX existed on the bare sending subdomain. `RESEND_API_Key` casing typo in `app/.env.example` also fixed (→ `RESEND_API_KEY`) while in that file.
- [x] Google Analytics (`gtag.js`) and Contentsquare (Hotjar) added to `app/src/app.html`'s `<head>`. **2026-09-10:** GA given an explicit `cookie_domain` on the real prod host only (quiets a benign Firefox console error from GA's default domain-detection probing; still `'auto'` everywhere else). Contentsquare is now skipped entirely on `localhost` — it has no equivalent config knob to quiet the same probing noise from its own `_cs_root-domain` cookie, and more importantly its session recordings have a quota, which local dev clicking and every Playwright run were burning into for zero benefit. GA still fires everywhere (no comparable quota concern).
- [x] Sentry error monitoring wired end-to-end, both sides of the stack, verified with real triggered errors (not just config review) — SvelteKit app (`@sentry/sveltekit`, manual hooks setup, deliberately skipping the Vite source-map plugin since `adapter-netlify` isn't officially supported) and all 9 real Supabase edge functions (`_shared/sentry.ts`, `npm:@sentry/deno@^8`, 38 total capture points including the historically bug-prone swallowed inner catches in `on-booking-updated`/`expire-waitlist`). See PROJECT-LOG.md "Error Monitoring — Sentry (Go-Live Prep)" for full detail, including the DSN-findability debugging story.
- [x] Dynamic `sitemap.xml` (`src/routes/sitemap.xml/+server.ts`, generated live from the `shops` table — no manual maintenance as new clients onboard) and a real `robots.txt` (was previously a blanket allow-everything placeholder; now disallows admin/customer/auth/api/scaffold routes, allows public content, points at the sitemap).
- [x] **`snips-test` demo shop `is_active` decision** — resolved 2026-08-19: kept `is_active = true` deliberately, now doubling as a personal admin+customer testing sandbox; `sitemap.xml`'s query excludes it by slug so it isn't publicly indexed. See PROJECT-LOG.md "Sitemap & robots.txt" / "Multi-Shop Customer Identity Fix".
- [x] Place one real end-to-end booking through `jottem.co.uk/book/<slug>` — done 2026-08-25, confirmation email confirmed received from the real domain.
- [x] Fixed missing favicon (2026-08-26) — real favicon.io asset set added to `app/static/`, `app.html` wired up with the full `<link>` set + `site.webmanifest`. See PROJECT-LOG.md "Next Session — Pick Up Here" for full detail.
- [x] Investigate the unexplained `snips`-named secret in `supabase secrets list` — resolved 2026-08-19: traced to the abandoned pre-Resend Brevo integration and deleted along with `BREVO_API_KEY`/`BREVO_TEMPLATE_GUEST_BOOKING_LINK`. See PROJECT-LOG.md "Multi-Shop Customer Identity Fix".
- [ ] Google Postmaster Tools domain verification is blocked (fails identically on both `jottem.co.uk`/`mail.jottem.co.uk`, 2 Google accounts, incognito — see PROJECT-LOG.md for the full diagnostic trail). Parked, not blocking anything else — DMARC reporting works independently of this.

---

## 9 — Onboarding Flow
- [ ] 9.1 Decide onboarding approach (manual vs self-serve vs hybrid)
- [ ] 9.2 Build agreed onboarding flow
- [ ] 9.3 Pre-launch security review (RLS audit, edge function cross-shop safety, admin route scoping)

---

## 10 — Automated Testing (Playwright)

Built against a dedicated `jottem-staging` Supabase project (provisioned 2026-08-26 specifically for this — see PROJECT-LOG.md "Staging Environment"), never the live linked project.

- [x] 10.1 Playwright setup — scoped down as planned to "installed + one real test passing" rather than full CI in the same pass. Real config (`app/playwright.config.ts`), fixture seeding (`app/e2e/seed/seedTestShop.ts`), and a `setup` project that logs in as both roles via the real `/login` form (`app/e2e/auth.setup.ts`). First real test green: guest booking end-to-end (`app/e2e/booking.spec.ts`), verified server-side (real `bookings`/`notification_log` rows checked directly, not just UI state), self-cleaning, reliably repeatable across consecutive runs. CI/GitHub Actions wiring **not yet done** — deliberately deferred per the original scope-down. See PROJECT-LOG.md "Playwright Setup (Section 10.1)" for the two real bugs found and fixed while building this (a test-ordering race, and genuine cold-build flakiness).
- [x] 10.2 Public booking flow tests — discount codes (`discountCodes.spec.ts`: valid/invalid/expired via the real `/api/validate-discount` endpoint, plus one full booking proving a validated code actually applies), auto-accept vs manual-accept (`autoAcceptVsManual.spec.ts`), waitlist join-and-notify (`waitlist.spec.ts`), and the double-booking race (`doubleBookingRace.spec.ts`, API-level per the testing plan's own recommendation) all done 2026-08-29, alongside guest/signed-in customer journeys from 10.1. Remaining §2 items (landing page, mobile/desktop date picker, confirmation page content) still open. See PROJECT-LOG.md "Section 10.2 — Discount Codes, Auto-Accept, Waitlist, Double-Booking Race" for the SvelteKit CSRF gotcha and async-status-polling bugs found while building these.
- [x] 10.3 Auth flow tests — P0's three items (`registerConfirmLogin.spec.ts`, `guestMagicLink.spec.ts`, `forgotPasswordReset.spec.ts`) plus redirect logic (`authRedirectLogic.spec.ts`), the Invite flow (`inviteFlow.spec.ts`), and sign-out (`signOut.spec.ts`) all done 2026-08-29. **Found and fixed a real, live bug while building `authRedirectLogic.spec.ts`**: `(public)/+layout.server.ts`'s own auth-route guard hardcoded `redirect(303, '/dashboard')` for any already-logged-in user hitting `/login`/`/register`/`/forgot-password`, bypassing `postAuthRedirectPath` entirely — an already-logged-in owner navigating to `/login` was dropped onto the customer dashboard, not `/admin/dashboard`. Also found, flagged but **not fixed** (out of scope for a testing pass): `/signout` works correctly when reached directly, but is never linked from anywhere in the app — no nav button in either the customer or admin area — so today there's no way for a real user to sign out through the UI. See PROJECT-LOG.md "Section 10.3 — Auth Redirect Logic, Invite Flow, Sign-Out" for both.
- [ ] 10.4 Admin booking action tests — accept (`ownerAcceptBooking.spec.ts`) and reject (`ownerRejectBooking.spec.ts`) done, plus owner-dashboard-loads (`ownerDashboard.spec.ts`); complete/no-show, internal notes, and the rest of §5 in the testing plan still to come. Real, now-fixed flakiness hunt along the way — see PROJECT-LOG.md "Playwright Setup" for the full story (two genuine test bugs, plus a real `{success:true}`-ambiguity fix in `setBookingStatus` made along the way).
- [ ] 10.5 Discount and loyalty validation tests

**P0 (testing plan §1) progress: 8 of 8 done (2026-08-29).** All eight green: guest booking (§1.1), signed-in customer booking (§2), register→confirm→login (§3), guest magic-link login (§4), owner dashboard loads (§5), owner accepts → email fires (§6), owner rejects → email fires (§7), forgot-password→reset→correct-role-dashboard (§8). Full suite (11 tests incl. setup) verified green across repeated runs.

---

## New Client-Requested Features (built alongside the numbered plan)

- [x] **Two-tier cancellation policy (2026-08-29)** — client-requested, built as a break from the Playwright work while the Resend quota reset. `shop_preferences` gained `cancellation_policy_enabled`/`cancellation_charge_hours`/`cancellation_block_hours`/`cancellation_policy_wording` (`20260829000002_cancellation_policy.sql`, staging then prod). Admin settings gained a new "Cancellation Policy" panel (`CancellationPolicy.svelte`). Customers see the shop's own policy wording on the booking summary before confirming, and self-service cancellation is genuinely blocked (server-side, not just a hidden button) inside the block-hours window, with a confirm-before-cancel warning inside the charge-hours window. No structured charge percentage is stored anywhere — there's no payment processing yet, so the app enforces timing only, never money. Verified end-to-end via a throwaway Playwright script against staging (deleted after). See PROJECT-LOG.md "Two-Tier Cancellation Policy" for the full design discussion and the gotchas found while building it.

---

## 11 — Code Tidy-Up & Pre-Launch Polish
- [ ] 11.1 Split `/admin/settings` into dedicated sub-pages (Branding, Schedule, Services, Blocked Slots, Booking Preferences, Loyalty, Waitlist, Notifications) — largely superseded by the 2026-08-29 accordion conversion (see Pickup List above), which addressed the same mobile-scroll-length complaint without a route split. Re-decide whether this is still worth doing before picking it up.
- [ ] 11.2 Full mobile responsiveness audit across all pages
- [ ] 11.3 Dead code removal (unused components, console.logs, redundant helpers — including the `DatePicker.svelte` console.log added during 8.7 debugging)
- [ ] 11.4 Hardcoded URL sweep (replace any remaining `jottem.netlify.app`/`snips.netlify.app` references with the `SITE_URL` env var)
- [ ] 11.5 Accessibility pass (focus states, aria labels, WCAG colour contrast across all pages)
- [ ] 11.6 RLS and edge function security review

---

## 12 — Multi-Barber Expansion
- [ ] 12.1 Shop settings toggle (`solo` → `multi`)
- [ ] 12.2 Barber management CRUD
- [ ] 12.3 Chair management & barber assignment
- [ ] 12.4 Barber selection step in booking flow (conditional on plan_type)
- [ ] 12.5 Per-barber schedule & availability management
- [ ] 12.6 Staff login roles (owner vs barber vs receptionist)

---

## 13 — Payments (Stripe)
- [ ] 13.1 Stripe account setup & webhook config
- [ ] 13.2 Deposit amount setting per service
- [ ] 13.3 Payment step in booking flow
- [ ] 13.4 Refund handling on cancellation
- [ ] 13.5 Revenue reporting in analytics

---

*Build steps companion to: `barbershop-booking-app-plan.md`*
