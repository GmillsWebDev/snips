# Jottem — Project Log

This file holds the narrative history behind the build: session write-ups, implementation gotchas, bugs found and fixed, and the reasoning behind non-obvious decisions. It is **not** auto-loaded every session — read it on demand (search for a topic heading, or a step number) when you need the "why" behind something, or when picking up a feature area you haven't touched recently.

- For **rules you must always follow when writing code**, see `CLAUDE.md`.
- For **current architecture** (schema, routes, edge functions, RLS), see `barbershop-booking-app-plan.md`.
- For **what's done and what's next**, see `barbershop-build-steps.md`.

This file was split out of CLAUDE.md and the plan doc's "Notes & Decisions Log" on 2026-08-29, once those files had grown past ~1200 and ~700 lines respectively and were being fully re-read every session for no benefit — most of the content below used to live inline in one of those two files. Nothing was deleted in the split; near-duplicate entries (the same event described once in CLAUDE.md prose and again as a decisions-log table row) were merged into a single entry.

---

## Session Narratives

### FBE demo seed data (branch `feature/bookingAutoAccept`, 2026-08-21)

`supabase/FBE_Seed.sql` + `FBE_Seed_Reverse.sql` (repo root of `supabase/`, not `supabase/migrations/`) populate a real, already-onboarded live client's shop with 8 fixed-UUID guest customers and ~4 weeks of realistic bookings (7 days back, 21 forward), so the client has something to look at before go-live. Only needs the shop's `id` filled into a placeholder — barber, chair, active services, and working hours are all resolved live from the shop's own data, not hardcoded. Wraps the insert in a transaction with `DISABLE TRIGGER USER`/`ENABLE TRIGGER USER` on `bookings` specifically to stop the real `on-booking-created` webhook from emailing the real owner a "new booking request" alert for every seeded row — found this the hard way by reading what that webhook actually does before running anything. Reverse script deletes by the fixed customer ids only, no input needed. Full rationale in the files' own header comments.

### PR review fixes + coming-soon landing page (branch `feature/refinement-tidy-up`, 2026-08-19)

Two DeepSource findings from the automated PR checker fixed — a JS-0116 (`async` with no `await` of its own) in `login/+page.server.ts`'s `resolveRedirect`, and a JS-R1005 (cyclomatic complexity 38, "very-high" risk) in `dashboard/+page.server.ts`'s `load`, split into five focused helpers per the pattern documented in CLAUDE.md's "Linting Rules". Also replaced the root landing page (`(public)/+page.svelte`, previously a barely-styled placeholder) with a proper dark-themed "coming soon" page — see "Coming Soon Landing Page" below for the full build detail, including two broken-but-unused landing components it surfaced.

### SEO review, favicon, and vertical-expansion decision (branch `feature/PlaywrightTesting`, 2026-08-26)

Ahead of starting Section 10, ran a quick SEO review of the public-facing pages and fixed the highest-value findings — meta descriptions, canonical links, and OG/Twitter tags on `/`, `/book/[slug]`, and `/reviews/[slug]`, plus `<lastmod>` on `sitemap.xml` (from `shops.created_at`, since there's no `updated_at` column on `shops` yet — an approximation, not a true last-modified).

Still open, blocked on shop address data which is going to be needed soon anyway: (a) JSON-LD structured data (`LocalBusiness`/`AggregateRating`) on `/reviews/[slug]` — the average rating and review count are already computed server-side, just not emitted as schema; (b) page `<title>`s are generic (`Book an appointment — {shop.name}`) with no location/keyword signal. Once `shops` (or a new table) gains a real address + Google Maps location, that same data unlocks proper `LocalBusiness` schema, location-aware titles, *and* addresses on booking/reminder emails (currently absent) — worth designing the address field once, for all three uses, rather than piecemeal.

**Favicon fixed the same session:** `app.html` previously referenced a nonexistent `%sveltekit.assets%/favicon.png` (404), and the only favicon asset in the repo (`$lib/assets/favicon.svg`) was never copied to `static/` or referenced anywhere. A real favicon.io export (`favicon.ico`, `favicon-16x16.png`, `favicon-32x32.png`, `apple-touch-icon.png`, `android-chrome-192x192.png`, `android-chrome-512x512.png`, `site.webmanifest`) was dropped into `app/static/`, `app.html` got the full standard `<link>` set plus `<meta name="theme-color" content="#2d5a27">`, and `site.webmanifest`'s empty `name`/`short_name` were filled in as "Jottem". The old unused `$lib/assets/favicon.svg` stub was deleted (confirmed unreferenced anywhere else first).

**Vertical-expansion decision, same session:** Jottem is expanding beyond barbershops to other in-person appointment-based professionals (physios, nail technicians, dentists mentioned as examples). Only the landing page copy was updated to match ("professionals" not "barbershops") — the wider `barbers`/`barber_id` rename across schema/RLS/edge functions/frontend is a large, separate piece of work needing its own scoped plan, not an incidental find-and-replace. See `barbershop-build-steps.md`'s pickup list.

**Google Postmaster Tools domain verification is failing** — clicking "Add domain" shows a brief error toast that vanishes before it can be read, for both `jottem.co.uk` and `mail.jottem.co.uk`, reproduced under 2 separate personal Google accounts (one with an existing GA account linked), in incognito (rules out extensions/cookies). Network tab shows no failing request for the add-domain action itself — only unrelated Google page telemetry. No incident listed on the Google Workspace status dashboard, though it doesn't necessarily cover Postmaster Tools specifically. Parked — retry another day, or raise with Google support if it persists. **DMARC reporting itself is not blocked by this** — `rua=mailto:info@jottem.co.uk` is already live on `_dmarc.mail.jottem.co.uk`, so aggregate reports flow regardless of whether Postmaster Tools ever verifies.

### Staging Environment (`jottem-staging`, provisioned 2026-08-26)

Built ahead of Section 10 (Playwright), on the instinct that testing schema/edge-function changes needs isolation from PRD independent of Playwright specifically — not just a `playwright-test` shop inside the live project, a genuinely separate Supabase project.

- **Project:** `jottem-staging`, ref `lezstcuwzbwoklibctim`, same org (`tvuncusfrgcwhdhkaiki`) and region (`eu-west-2`) as prod. Credentials (DB password, service role key) live in `app/.env.test.local` (gitignored) — **the DB password is unrecoverable if lost**, Supabase never shows it again. `app/.env.test` (committed) holds the public-safe values: `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY`, `PUBLIC_APP_URL=http://localhost:4173`.
- **All 37 migrations applied fresh** via `supabase db push --project-ref lezstcuwzbwoklibctim --password ...` (kept `supabase link` pointed at prod throughout — used `--project-ref`/`--db-url` flags for every staging-targeted command instead of ever re-linking, specifically to avoid an ambiguous command landing on the wrong project).
- **Real gap found by doing this from scratch:** `pg_cron` and `pg_net` are both live on prod but were only ever enabled by hand via the Dashboard Extensions UI — no migration ever captured them. `db push` got 30 migrations in and hard-failed on `20260726000000_expire_waitlist_cron.sql` with `schema "cron" does not exist`. Unblocked staging directly (`create extension if not exists pg_cron;` / `pg_net;`, run as one-off queries, not migrations — `db query` can't run multi-statement SQL, has to be one statement per call), then added `20260826000000_enable_cron_and_net_extensions.sql` to close the gap in the ledger going forward — a safe no-op wherever the extensions already exist. **Pushed to prod** the same day, confirmed no-op there too.
- **Real near-miss caught during this:** `20260726000000_expire_waitlist_cron.sql` hardcodes prod's project URL *and* prod's anon key directly in the migration SQL (that's how it was written — it was only ever run against prod before now). Replaying it verbatim onto staging meant staging's `expire-waitlist` cron job would have fired against **prod's real edge function** on its next scheduled run. Caught before it could fire; the job was unscheduled and recreated pointing at staging's own URL/key.
- **Bigger, previously-unknown gap surfaced by the above:** only `expire-waitlist` has ever had a migration file. `send-reminders` and `expire-pending`'s `cron.job` entries exist on prod but were created entirely out-of-band (dashboard/`db query` workaround) — **no migration file has ever existed for either**. Recreated both directly on staging (correctly pointed at staging's own URL/key, matching prod's actual schedules: `send-reminders` `0 8 * * *` — note this is 8am UTC, not the 7am CLAUDE.md's Notification System reference documents; `expire-pending` `0 * * * *`), but deliberately **did not** write portable migration files for them, since the existing hardcoded-URL/key pattern doesn't safely generalize across projects. Worth a real decision later: keep cron-job creation as a documented manual per-environment step, or refactor to pull the project URL/key from `vault.decrypted_secrets` so the same migration SQL is safely portable. Not done today — flagged, not fixed.
- **Edge functions:** all 9 real functions deployed to staging (`supabase functions deploy --project-ref lezstcuwzbwoklibctim`). Secrets set: `PUBLIC_APP_URL`/`SITE_URL` → `http://localhost:4173`; `RESEND_API_KEY` → a **dedicated staging key**, same `mail.jottem.co.uk` domain but independently created/revocable from the prod key. `SUPABASE_URL`/`SUPABASE_ANON_KEY`/`SUPABASE_SERVICE_ROLE_KEY` don't need setting — the platform auto-injects them per-project. Verified live via a real call to `test-resend-connection` targeting `delivered@resend.dev` — `{"success":true}`.
- **`SENTRY_DSN` deliberately left unset on staging** so test-run noise doesn't pollute the real `jottem-edge-functions` Sentry project.
- **The biggest gap of all: `on-booking-created`/`on-booking-updated` — the two triggers this entire notification system depends on — had never gone through a migration either, and unlike the cron jobs, this one couldn't be fixed with a `create extension`.** Both triggers use `supabase_functions.http_request(...)`, Supabase's Database Webhooks convenience function, which only exists as a **platform-managed schema** — not a real Postgres extension, not creatable via any SQL the user can run. It's normally provisioned automatically, but on `jottem-staging` it simply wasn't: both a raw SQL attempt and the dashboard's own "create webhook" UI hit the identical `schema "supabase_functions" does not exist` error, and a project restart didn't fix it. This is a genuine platform-side provisioning gap, not a config mistake — a Supabase support ticket is warranted, but there's no CLI path to file one directly (the `--create-ticket` flag only fires for internal CLI errors, not generic query failures).
  - **Workaround built in the meantime**, since blocking all of Section 10 on a support ticket wasn't worth it: two custom `plpgsql` trigger functions (`public.staging_trigger_on_booking_created`/`_updated`) calling `pg_net.http_post` directly — `pg_net` itself *is* a real, working extension on staging (proven by the cron jobs) — manually replicating the exact payload shape `supabase_functions.http_request` normally builds (`{type, table, schema, record, old_record}`), confirmed against what `on-booking-created`/`on-booking-updated`'s own source actually reads (`payload.record`, `payload.old_record`). **Verified for real**, not just by inspection: seeded a full throwaway shop/barber/chair/service/customer/booking chain (fixed test UUIDs, one throwaway auth user via the Admin API), inserted a `pending` booking, confirmed `net._http_response` showed `200 {"success":true}` and a real `notification_log` `confirmation` row appeared; then updated the booking to `accepted` and confirmed the same for `on-booking-updated` (an `accepted` row, correctly reading `old_record.status` to detect the transition). All test data deleted afterward, staging confirmed back to zero rows across `shops`/`bookings`/`auth.users`.
  - **This is a temporary substitute, not the real thing** — swap back to genuine Database Webhooks (delete these two functions/triggers, create real ones via the dashboard) once Supabase resolves the underlying provisioning gap. Not written as a migration (same hardcoded-URL/key portability problem as the cron jobs above) — purely a manual, staging-only fix.

**Baseline verification pass (same day, before starting Playwright fixtures)** — deliberately checked everything else that could be silently missing, on the theory that if something breaks later, it's better to know it worked *today* than to have to guess when it stopped:
- **Swept every table on prod for `supabase_functions.http_request` triggers**, not just `bookings` — confirmed only the two already found exist anywhere. No other silent webhook gaps.
- **`20260410194651_auth_hooks.sql`'s two triggers** (`on_auth_user_created` → owner role assignment, `on_shop_created` → auto-creates a default barber+chair for `solo` shops) are pure `plpgsql`, no external dependency — replayed cleanly via migration, no fix needed. Incidentally re-confirmed working: the earlier webhook verification test's shop insert silently triggered `on_shop_created` too (an extra auto-generated barber+chair not accounted for), and cascade-delete cleaned it up correctly when the shop was deleted.
- **RLS policy count matches exactly**: 56 policies on both prod and staging (`pg_policies` where `schemaname = 'public'`).
- **Real, previously-unknown bug found, unrelated to staging parity** (present identically on **both** prod and staging, so not something the migration replay caused): the admin dashboard (`(admin)/admin/dashboard/+page.svelte`) subscribes to Realtime `postgres_changes` on `bookings` to live-refresh when a booking changes — but `bookings` was never added to the `supabase_realtime` publication on either project (`pg_publication_tables` returns zero rows for it on both). No migration ever did this either — it'd need to be a manual dashboard toggle (Database → Replication) or `alter publication supabase_realtime add table bookings;`. Net effect: the subscription code runs, `.subscribe()` succeeds, but no event has ever actually reached it — the dashboard's live-update feature has likely never worked in production. **Flagged, not fixed, deliberately deferred** — enabling it is a real (if low-risk) prod change, so it wasn't done unilaterally mid-baseline-check. Marked "must fix" — see `barbershop-build-steps.md`'s pickup list.
- **`generateLink()` confirmed working end-to-end** on staging, proving out the auth-testing approach agreed for Section 10 (no real inbox needed for magic-link/reset/invite tests): created a throwaway user, called `POST /auth/v1/admin/generate_link` with `type: recovery`, got back a `hashed_token` directly usable as `/auth/confirm`'s `token_hash` param, no email actually sent. Noted in passing: staging's Auth "Site URL" is still the Supabase default (`http://localhost:3000`), never customized the way prod's was — doesn't block `generateLink()`-based testing since tests extract `hashed_token` and build the `/auth/confirm` URL directly rather than following the generated `action_link`'s embedded redirect, but would need setting properly if a real click-through email test is ever added later. Throwaway user deleted after the check.

### Playwright Setup (Section 10.1, 2026-08-26)

Replaced the untouched `sv create` scaffold (`playwright.config.ts` that just built+previewed on :4173 with no env wiring, a one-line `/demo/playwright` stub page) with a real setup, targeting `jottem-staging` throughout — never the live linked project.

- **`app/e2e/seed/seedTestShop.ts`** — `seedTestShop()` wipes any prior run's fixture first (deletes the two known auth users by email; cascades everything else via `shops.owner_id references auth.users(id) on delete cascade`), then creates: owner user (`playwright-owner@jottem-test.local`) + `user_roles` row, a `solo`-plan shop (`playwright-test` slug — `on_shop_created` auto-creates its barber+chair, no need to insert those directly), 7 days of `availability_rules` (9am–5pm, one shift), one active service, and a signed-in customer (`delivered@resend.dev` — deliberately Resend's real test address, not a made-up domain, since Resend rejects `@example.com`-style addresses synchronously and this fixture needs to safely receive real notification sends across many future tests). Idempotent by design — safe to call at the start of every run regardless of how the previous one ended.
- **Verified for real, all the way down the stack**: seeded fixture confirmed present in the DB, then called the *deployed* `get-available-slots` function directly against the seeded barber/service — got back 16 real open slots. Proves the actual foundation the first P0 test (§1.1 guest booking) needs, not just that rows exist.
- **`app/e2e/auth.setup.ts`** — a Playwright "setup" project that seeds, then logs in through the *real* `/login` form as owner and customer, saving `storageState` to `e2e/.auth/*.json` (gitignored) for reuse across future tests. **Real ordering bug found and fixed**: the three steps (seed → login as owner → login as customer) were originally three flat `setup(...)` calls in one file — `fullyParallel: true` (the config default) ran them across workers with zero ordering guarantee, and the login tests raced ahead of seeding and failed against not-yet-created accounts. Fixed with `setup.describe.serial(...)`.
- **Real flakiness found and understood, not just papered over**: on a genuinely cold build (`rm -rf .svelte-kit build` first), the owner-login assertion timed out even at a bumped 10s — server logs showed no error, the actual response came back a normal `200`, it just arrived late (cold Vite SSR module resolution on the very first hit, not a network or app problem — confirmed by the same run passing reliably once the `build/` output already existed on disk). Since CI always cold-builds, this isn't a local-only quirk. Landed on `expect.timeout: 15_000` plus the `retries: 2` already configured for CI as the realistic mitigation — documented in `playwright.config.ts` itself as "a safety net, not a guarantee."
- **`playwright.config.ts`** — `testDir: './e2e'`, loads `.env.test`/`.env.test.local` explicitly via `dotenv` (Playwright's own config/setup files run in plain Node, never through Vite, so these never auto-load), `webServer` runs a real production build (`npm run build -- --mode test && npm run preview -- --mode test` — `--mode test` is what makes Vite actually pick up `.env.test*`), `setup`/`chromium` projects with `chromium` declaring `dependencies: ['setup']`.
- **Real, unrelated finding surfaced while debugging the flakiness above, not yet actioned**: Google Analytics and Contentsquare/Hotjar both fire during every Playwright run against the built app — confirmed directly in the response log. This is just live proof of a known gap (both scripts are unconditional `<script>` tags in `app.html`, no environment gating) — every local/CI Playwright run pollutes the real GA/Hotjar accounts with synthetic test traffic. Not fixed — flagged for whenever analytics-gating gets picked up.
- **`dotenv` added as an explicit devDependency** (previously only resolvable as an undeclared transitive dependency via Vite's own toolchain).
- **First real test, `app/e2e/booking.spec.ts` (P0 §1.1 — guest books an appointment end-to-end)**: runs logged-out against `/book/playwright-test`, walks all four steps, then verifies server-side state directly via `adminClient()` (`app/e2e/utils/adminClient.ts`, factored out of `seedTestShop.ts` once a second file needed the same env-reading logic) — a real `bookings` row at `status: 'pending'`, and a real `notification_log` `confirmation` row. Cleans up its own booking/customer/notification rows at the end (never the shared fixture).
  - **Real selector bug found and fixed**: `getByRole('button', { name: 'Next' })` is a substring match by default, so it also matched the date picker's "Next week"/"Next month" nav buttons — a strict-mode violation. Fixed with `exact: true` on every "Next" step-button locator. `DatePicker.svelte` has three different "next" buttons in play at once (week, month, and the step's own) — worth remembering for any future selector work here.
  - No stable `data-testid`/`aria-label` hooks exist on the booking flow's date cards or time slots — selected via CSS class instead (`.date-card:not(.date-card--unavailable):not(.date-card--loading)`, `.slot-btn`). Fine for now; worth reconsidering if these components change shape often enough that class-based selectors start breaking on unrelated styling work.
- **`app/e2e/ownerDashboard.spec.ts`** (P0 §5) and **`app/e2e/ownerAcceptBooking.spec.ts`/`ownerRejectBooking.spec.ts`** (P0 §6/§7) also built. Added `app/e2e/utils/createTestBooking.ts` (inserts a `pending` booking directly against the fixture shop, bypassing the public booking UI since these tests exercise accept/reject, not booking creation) and `app/e2e/utils/authFiles.ts` (the `ownerAuthFile`/`customerAuthFile` path constants — **Playwright hard-forbids importing one test file from another**, even just for constants).
- **Real seed-data gap found and fixed**: `seedTestShop.ts`'s customer row had no `phone` set. `customerBooking.spec.ts` failed with a real, visible `Missing required booking details.` error — `parseBookingForm` requires phone non-empty. Added `phone: '07700900000'` to the seeded customer.
- **Real server overload found and mitigated**: once the suite grew past ~2 spec files, `fullyParallel: true`'s default worker count sent multiple `page.goto()` calls at one shared `vite preview` process simultaneously and every single one timed out waiting for `load`. Confirmed by watching the failure mode change from "one flaky test" to "every test fails at the very first navigation" as soon as a 4th/5th spec file joined the run.
- **`ownerAcceptBooking.spec.ts`/`ownerRejectBooking.spec.ts` flakiness — actually resolved, not just mitigated.** A rate-limiting theory was the leading suspicion mid-investigation and turned out to be a red herring — the real causes were two genuine test bugs, both fixed, confirmed via two consecutive full clean 8/8 runs afterward:
  1. **Flawed success assertion.** The original check waited for the "Reject booking"/"Accept booking" button text to disappear — but that same button's accessible name changes to "Rejecting…"/"Accepting…" mid-request regardless of outcome, so the assertion could pass on a transient loading state and move on before the request had actually resolved either way. Fixed by asserting on `.badge--rejected`/`.badge--accepted` actually appearing instead.
  2. **That new locator was itself a strict-mode violation once it actually worked** — `.badge--rejected`/`.badge--accepted` matches more than one element on the booking detail page. Fixed by scoping to `page.getByRole('banner').locator(...)`.
  3. **Separately, a real timing bug also affected the booking-creation tests**: checking `notification_log` immediately after the confirmation redirect raced the async `pg_net` dispatch from the DB trigger to the edge function. Fixed with a small poll-with-timeout helper, `app/e2e/utils/waitForNotification.ts` (500ms interval, 10s ceiling).
  - **Also fixed on its own merits**: `setBookingStatus` in `(admin)/admin/bookings/[id]/+page.server.ts` used to return the identical `{ success: true }` shape whether it actually performed the transition or silently no-op'd because the fresh-fetched `booking.status !== expectedStatus`. Now distinguishes "already in the target state" (harmless double-click, still `{success:true}`) from "in some other state entirely" (a real conflict), which now returns `fail(409, ...)` with a visible message.
  - **Worth remembering**: the rate-limiting theory felt very plausible mid-investigation (intermittent, no obvious code-level pattern) and was *wrong*. Two consecutive clean 8/8 runs after the actual fixes is reasonably strong evidence — but that's not a from-first-principles proof, just what the evidence supports so far.

### P0 Auth Journeys Completed (2026-08-29)

The three remaining P0 items — register→confirm→login, guest magic-link login, forgot-password→reset→correct-role-dashboard — all built and verified reliably green (full 11-test suite passing across repeated runs), closing out P0 at 8/8.

**Real staging gap found and fixed before any of this could be verified: Auth was still on Supabase's default built-in mailer.** Confirmed directly — a real `resetPasswordForEmail()` call through the actual `/forgot-password` form came back with "email rate limit exceeded" on screen. This is the exact problem already solved for prod (see "Auth Email Flows — Password Reset Hardening" above), just never carried over to staging when it was provisioned. Fixed by wiring staging's Auth SMTP to Resend via the dashboard, using the same relay prod uses (`smtp.resend.com:465`, user `resend`) but the dedicated staging `RESEND_API_KEY` already set as a secret. Also lowered "Minimum interval between emails per user" from the 60s default to 5s at the same time — this only ended up mattering for `forgotPasswordReset.spec.ts`'s *original* design (reusing the fixed `OWNER_EMAIL` fixture, so a second run within 60s would have hit a per-address cooldown even with SMTP fixed); that spec was later rewritten to use its own throwaway email per run anyway (see below), making the interval moot for the final design, but a low value is a reasonable standing setting for a staging project where every address is synthetic, not a real person to protect from spam.

**`registerConfirmLogin.spec.ts`** — real signUp() through the actual `/register` form (the one call in the whole suite subject to the mailer limit), then `generateLink({ type: 'signup' })` + `/auth/confirm` instead of clicking a real link, then a fresh `context.clearCookies()` before testing `/login` for real too (confirming signs the browser in directly on the response, so skipping the clear would make the login step a no-op check riding the confirm step's session).

- **Domain gotcha found while building this**: `@jottem-test.local`-style addresses (the pattern the seeded owner/customer fixtures already use, created via `admin.createUser()`) are rejected as "invalid" by the *public* `signUp()` endpoint — the admin API doesn't validate email format the same way the public one does. Switched this spec's dynamically-generated address to `@jottem-test.dev`, which passes.
- **Selector gotcha found and fixed**: required-field labels render with a trailing `" *"` (e.g. `"Password *"`), so a plain `getByLabel('Password')` substring-matches both that field and `"Confirm password *"` — a strict-mode violation. `{ exact: true }` doesn't help either, since the label literally isn't the exact string `"Password"` once the asterisk is appended. Fixed by anchoring on the start of the label instead: `getByLabel(/^Password/)`, which matches `"Password *"` but not `"Confirm password *"` (that one starts with `"Confirm"`). Same pattern hit and fixed in `forgotPasswordReset.spec.ts`'s `"New password"` / `"Confirm new password"` fields.

**`guestMagicLink.spec.ts`** — seeds its own throwaway guest `customers` row (`is_guest: true`, no `user_id`) and booking directly, rather than driving the real public booking flow (already covered by `booking.spec.ts`/`customerBooking.spec.ts`). Doesn't call the real `send-guest-booking-link` edge function — that would only prove Resend accepted the send, not that the auth mechanism works, and needs a deliverable recipient. Instead drives `generateLink({ type: 'magiclink' })` + `/auth/confirm` directly. `/book/[slug]/confirm` itself has no auth guard (keyed only on booking id + shop slug), so landing there proves nothing about the session — the real assertion is that `/dashboard` (which does guard on auth) loads without bouncing to `/login` and shows the booking, proving both the magic-link auth *and* `resolveCustomerRows`' email-fallback patch onto the pre-existing guest customer row worked end-to-end.

- **Real, non-obvious bug found**: requesting `generateLink({ type: 'magiclink' })` for an email with no prior auth user (the normal case for a first-time guest) returns `properties.verification_type: 'signup'`, not `'magiclink'` — confirmed by inspecting the actual API response, not assumed. Passing the literally-requested `'magiclink'` type straight through to `verifyOtp` fails with `"Email link is invalid or has expired"`; it has to use whatever `verification_type` Supabase actually assigned. This isn't a test-only quirk — the real production `action_link` `send-guest-booking-link` emails also embeds `type=signup` in this exact case (checked directly), so this is genuine platform behaviour, not a testing artifact. Fixed by reading `linkData.properties.verification_type` off the response instead of hardcoding the requested type.

**`forgotPasswordReset.spec.ts`** — deliberately run against an **owner** role, not a customer, since that's specifically where the regression this test guards against actually shipped (see "Auth Flow Hardening, Continued" above) — a customer landing on `/dashboard` would pass even with the bug back.

- **Real, consequential bug found the hard way: this test originally reused the shared seeded `OWNER_EMAIL` fixture, and resetting its password broke three unrelated, previously-green tests.** `ownerDashboard.spec.ts`/`ownerAcceptBooking.spec.ts`/`ownerRejectBooking.spec.ts` all reuse `e2e/.auth/owner.json`'s already-established session via `storageState`. Supabase revokes a user's other active sessions on a password change, so once this spec ran (in the same full-suite invocation) and called `updateUser({ password })` on `OWNER_EMAIL`, the *other* specs' saved cookies silently went stale — all three started bouncing to `/login` on their very first `page.goto()`, with no error anywhere pointing at the actual cause. First fix attempt just restored the original password in a `finally` block, which didn't help — the damage (session revocation) had already happened the moment the reset succeeded, restoring the password afterward doesn't restore the *session*. Real fix: give this spec its own throwaway owner + shop (mirroring the pattern `guestMagicLink.spec.ts`/`registerConfirmLogin.spec.ts` already use), so it can never touch a session anything else depends on. Confirmed by running the full suite twice consecutively afterward — all 11 tests green both times.
- **Worth remembering as a general pattern**: any test that changes a shared fixture user's *credentials* (not just its data) is a session-invalidation risk for every other test reusing that user's `storageState` in the same run — resetting the value afterward doesn't undo the side effect. Give that class of test its own throwaway identity instead of trying to restore shared state cleanly.

### Admin Dashboard Realtime — Two Bugs Stacked, Not One (2026-08-29)

Next item on the pickup list after P0 wrapped up: `bookings` was never added to the `supabase_realtime` publication on either project (found 2026-08-26 during the staging baseline pass, deliberately deferred until P0 landed). Fixed with `20260829000001_bookings_realtime_publication.sql` (`alter publication supabase_realtime add table public.bookings;`), applied to staging then prod, both verified directly via `pg_publication_tables`.

**That alone did not fix the feature.** Writing a real regression test (`app/e2e/ownerDashboardRealtime.spec.ts` — insert a booking via the admin client while the dashboard is already open, assert the pending-count stat updates with no `page.reload()`) exposed a second, deeper bug immediately: the test still failed after the publication fix. Diagnosed properly rather than guessed — attached Playwright's `page.on('websocket', ...)` listeners to capture the actual WebSocket frames between the browser and Supabase Realtime:

- The channel's `phx_join` frame succeeded and the server replied `"Subscribed to PostgreSQL"` — so the *subscription* itself was never the problem.
- No `postgres_changes` event frame ever arrived for the insert.
- Reloading the page picked the new booking up immediately, proving the DB write and the load query were both correct — isolating the problem to the realtime *push* specifically.
- Re-inspecting the captured `phx_join` payload showed the difference: no `access_token` field. The connection was authenticating as `anon` (via the URL's `apikey` query param alone), and `anon` has no matching RLS policy on `bookings` — so Postgres/Realtime was correctly refusing to forward the event, just silently, with no error surfaced anywhere on either side. RLS gates event *delivery*, not just whether a channel is allowed to subscribe.

**Fixed in `(admin)/admin/dashboard/+page.svelte`** by explicitly awaiting `supabase.auth.getSession()` and calling `supabase.realtime.setAuth(session.access_token)` *before* calling `.channel(...).subscribe()`, rather than assuming supabase-js's automatic auth-state → realtime sync would happen in time (it may well be timing-dependent with `@supabase/ssr`'s `createBrowserClient`, which wasn't investigated further once the explicit fix confirmed working — not worth the extra research once a reliable fix was in hand). Re-ran the exact same WebSocket-capturing test afterward: `phx_join` now includes a real `access_token`, and a genuine `postgres_changes` `INSERT` event frame arrives — confirmed by reading the raw frame contents, not just the test going green.

**Worth remembering as a general pattern for this app**: a Supabase Realtime channel reporting a successful subscribe (`"Subscribed to PostgreSQL"`, `status: "ok"`) proves the *channel* is registered — it proves nothing about whether events will actually be *delivered*, since that's a separate, silent RLS check performed per-event. Don't treat "subscribed successfully" as "the feature works" without actually triggering a real event and watching for it to arrive.

---

## Implementation Deep-Dives

### Date Picker — Mobile UX (Public Booking Flow)

`$lib/components/booking/DatePicker.svelte`:

- Desktop: pages through the booking window 7 days at a time via prev/next arrows (`stripDates`, `windowStart` state)
- Mobile (≤640px, detected via `matchMedia` in an `$effect`, not CSS alone): arrows are hidden and the strip instead renders every date in the booking window (`allDates`, bounded by `booking_window_days`) as one continuously swipeable row — no paging, just scroll
- Card width and edge padding are computed in JS from the container's measured `clientWidth` (via `ResizeObserver`), not CSS percentages, and exposed as `--mobile-card-w` / `--mobile-peek` custom properties — sized so exactly 4 full date cards are visible with a ~0.25-card-width peek of the next/previous date at each edge
- Deliberately **no** `scroll-snap-type`/`scroll-snap-align` on mobile: snap forces the first card flush against the container edge on load (nothing precedes day one to peek at), which also swallows the trailing peek's padding and roughly doubles it. Free scroll keeps the peek ratio correct at rest, both at the start and end of the list
- The existing `IntersectionObserver`-based lazy availability fetch (`use:observe`) works unchanged inside the scrollable strip — intersection correctly accounts for clipping by scroll ancestors even with a `null` root, so off-screen dates don't fetch until scrolled into view
- Percentage-based sizing was tried first and couldn't hit an exact peek ratio because the container's own peek-padding shrinks the box percentages resolve against — pixel math from a live measurement sidesteps that.

### Waitlist (Step 8.7) — Full Build History

See CLAUDE.md's "Quick Reference" section for the current schema/behavior summary. This entry covers how it got there.

**Uniqueness — partial index, not table-wide.** `waitlist_entries` was originally created (`20260521000000_waitlist.sql`) with a table-wide `UNIQUE (shop_id, customer_id, service_id, requested_date)`. A follow-up migration (`20260521000001_waitlist_partial_unique.sql`) dropped it and replaced it with a **partial** unique index scoped to `WHERE status IN ('waiting', 'notified')` — the table-wide version silently blocked a customer from ever rejoining the waitlist for the same shop/service/date once a row existed in *any* status, including `closed` (left voluntarily) or `expired` (missed their 24hr window).

**Admin settings gotcha:** the mode radios are `disabled` while the toggle is off, and disabled `<input>`s are omitted from `FormData` — unchecking the toggle used to submit an empty `waitlistMode` and fail validation, silently blocking the save. Fixed by only requiring a valid mode when `waitlistEnabled` is true, defaulting to `'fifo'` otherwise.

**Booking flow gotcha:** date cards prefetch availability in the background and previously used `status === 'unavailable'` to both grey out *and* `disable` the card, and to short-circuit `selectDate()`/`pickFromMonth()`. This made a fully-booked date's "no availability" message — and the waitlist card inside it — permanently unreachable, since the button that would reveal them was disabled the instant the prefetch resolved to zero slots. Fixed so only genuinely out-of-range dates (past, or beyond the booking window) are actually unselectable; a zero-slot date keeps its muted styling but stays clickable. This was found by reading the component's selection-guard logic line by line, not by assuming the props/data layer was the only place to look — the waitlist feature was fully built and wired end-to-end but invisible until this was found.

**Availability re-confirmation, not blind trust:** `notifyWaitlist.ts` doesn't assume a cancelled/rejected booking means a slot is free — it makes a live HTTP call to `get-available-slots` with the freed date/service and bails out if `slots` comes back empty. A shop can have multiple bookings on the same date; cancelling one doesn't guarantee the day (or that specific time) is actually bookable again.

**Legacy `notify-waitlist` function — removed 2026-08-19.** Was an early pre-Resend stub (imported `_shared/brevo.ts`, queried the old `waitlist` table) that predated the real implementation. Left deployed-but-dead for a while, then fully deleted — the function itself, its source, its `[functions.notify-waitlist]` block in `config.toml`, and three secrets traced to the same abandoned Brevo integration: `BREVO_API_KEY` (the only thing still reading it), plus `BREVO_TEMPLATE_GUEST_BOOKING_LINK` and a stray secret literally named `snips`. All three were created at the exact same timestamp as the Brevo→Resend migration commit, strongly suggesting `snips` was an accidental stray argument in that original `supabase secrets set` call (unconfirmable — the CLI never exposes plaintext values).

**Gap in that cleanup, found and fixed 2026-08-25:** the DB-level `"notify-waitlist"` trigger on `bookings` (AFTER UPDATE, calling the deleted function's URL directly) was never dropped — only the function, its source, and its secrets were. Every booking status change since 2026-08-19 was silently logging a real `404` in `net._http_response` — harmless (a separate trigger, `on-booking-updated`, is what actually does the work) but real dead weight. Found while verifying the manual-booking-entry feature's webhook behaviour. Fixed with `20260825000001_drop_legacy_notify_waitlist_trigger.sql`. Worth remembering for any future dead-function cleanup in this project: deleting the function does not remove a DB trigger that calls it by URL — check `pg_trigger`/`pg_get_triggerdef` on the relevant table too, not just `supabase functions list`.

**Deployment lesson learned this session:** `get-available-slots` was found deployed from **2026-04-18** — about a month stale, predating both the split-shift refactor (2026-05-04) and the `shop_preferences` buffer_minutes migration (2026-05-09) it depends on, so the live function was silently running pre-refactor logic against a schema mismatch and never blocking out fully-booked days. There's no CI step that redeploys edge functions on merge — check `npx supabase functions list` (`updated_at`) against `git log` on the function's `index.ts` if a deployed function's behaviour doesn't match its source. `expire-pending` and `notify-waitlist` were also found stale (deployed 2026-04-10, never redeployed) during the same audit.

**Same lesson recurred one session later:** commit `935833c` added the entire `notifyWaitlist` call into `on-booking-updated/index.ts` and created `_shared/notifyWaitlist.ts`, but `on-booking-updated` had last been deployed ~10 minutes *before* that commit landed — so production kept running the pre-waitlist version until it was manually redeployed the next session. Symptom was silent: no error anywhere, `waitlist_entries.status` just never left `'waiting'`. **Always redeploy the specific edge function after any commit that touches its `index.ts` or anything it imports from `_shared/`/`_templates/`** — don't assume a deploy earlier in the session covered code written later in the same session.

**Seed data gotcha:** `supabase/seed_july22_waitlist_test.sql` (+ `_undo.sql`) fully books out 22 July 2026 for testing. Fixed-UUID seed scripts (following `seed.sql`'s convention) only work if the target environment was itself bootstrapped by `seed.sql` — a shop set up through real signup has its own generated barber/chair IDs, and a seed script written against the wrong ones fails silently (valid inserts, just against an unrelated barber) rather than erroring. Check the live `barbers`/`chairs` row IDs before reusing a fixed-UUID seed script in a different environment.

**The waitlist "webhook missing" theory was wrong — it was misdiagnosed silence.** A prior session concluded the `bookings` UPDATE webhook wasn't configured at all, based on no new `notification_log` rows appearing after a direct DB patch. Re-investigated via `pg_trigger`/`net._http_response` directly: the trigger existed, was enabled, and pointed at the right function the whole time. The real cause was `on-booking-updated`'s own early-exit (`if (booking.status === oldBooking.status) return { skipped: true }`) — most of that session's test writes happened to not change `status`, which looked identical to "the webhook never fired" from the outside. A `{"skipped":true}`/silent-success response looks exactly like "nothing happened" unless you check the actual HTTP response body rather than inferring from downstream side effects alone.

**Real bug found in `get-available-slots`, not the waitlist code:** `notifyWaitlist`'s live availability check kept coming back empty even for a freshly-freed slot. Root cause was in `get-available-slots`' slot-grid loop — it advanced the cursor by a fixed `slotDuration` from the shift's opening time every iteration, regardless of what it found. Real bookings on a given day commonly mix durations, so a grid anchored to a fixed step can walk straight past a genuine gap without ever landing a candidate inside it. Fixed by having the loop jump the cursor to the end of the *latest* conflicting booking/block when it hits one, instead of a fixed step. This is a pre-existing bug in core booking availability, not something the waitlist work introduced. Verified live: a sparse day's slot grid was unchanged (no regression), and a specific freed gap on a busy day was newly detected, with the waitlist customer notified end-to-end.

**Domain rename:** `snips.netlify.app` → `jottem.netlify.app` for testing ahead of the eventual production domain. Updated the hardcoded `SITE_URL` fallback in `_shared/notifyWaitlist.ts` and the `PUBLIC_APP_URL` Supabase secret. `PUBLIC_APP_URL` is write-only via the CLI — its prior value couldn't be read back to confirm before overwriting.

**FIFO notifies one, broadcast notifies all** (`shop_preferences.waitlist_mode`): fifo emails only `entries[0]` (lowest `position`); broadcast loops every waiting entry, each wrapped in its own try/catch so one send failure doesn't stop the rest — without that, one bad email address would silently stop everyone behind it in the loop.

### Colour Picker (Pickr)

`ColourRow.svelte` (`$lib/components/admin/`) replaced its native `<input type="color">` swatch with [Pickr](https://github.com/simonwep/pickr) (nano theme). Dynamically imported inside `onMount`, not a top-level import — same reason Chart.js is dynamically imported in the chart components: Pickr touches the DOM at load time and would break SvelteKit's SSR pass otherwise.

- `defaultRepresentation: 'HEXA'` and `components.interaction: { hex: true, rgba: false, ... }` keep it hex-only. (Pickr's actual option is `defaultRepresentation`, not `format` — and only accepts `'HEXA'`, not `'HEX'`.)
- `pickr.setColor(str, silent)` only updates the popup's *internal* state — `pickr.applyColor(silent)` is the separate call that actually repaints the visible trigger button.
- **Gotcha #1 — a Svelte 5 `$effect` that returns early before reading its dependency never re-runs.** The sync effect originally checked `if (!pickr) return` *before* reading `pickerValue`. On the very first run `pickr` is still `undefined` (the dynamic import hasn't resolved), so the effect returned without ever reading `pickerValue` — Svelte's dependency tracker registered *no* dependencies for that run, and the effect silently never fired again for the rest of the component's life. Fixed by reading `pickerValue` unconditionally first, and making `pickr` itself `$state` so the effect also re-fires once Pickr becomes available. **General rule:** any early return in an `$effect` body before a reactive read means that value isn't tracked for that run — if the *first* run takes that branch, the effect can end up permanently inert.
- **Gotcha #2 — 3-digit hex shorthand matched mid-keystroke and hijacked 6-digit typing.** The hex text input's regex accepted *either* a complete 6-digit hex *or* a 3-digit shorthand, checked on every keystroke. Typing `ff0000` passes through `ff0` at the 3rd character — itself valid 3-digit shorthand — so it got live-applied and Pickr expanded it to `#ffff00` (each digit doubled), hijacking the rest of the input; backspacing reproduced the same thing in reverse. This regex predates Pickr (the native-input version had it too, just silently rejected malformed values instead of surfacing it). Fixed: `handleHexInput` (on `oninput`) only live-applies a complete 6-digit value; a new `handleHexBlur` (on `onblur`) accepts a deliberately-finished 3-digit shorthand once the user stops typing.
- Both bugs were found by actually driving the component in a browser via a throwaway Playwright script (cleaned up afterward) — not by review alone. The first verification pass used `page.fill()` and missed gotcha #2 entirely; switching to `page.locator(...).pressSequentially()` to simulate real keystrokes reproduced it immediately.
- `:global(.pcr-button)`/`:global(.pcr-app)` overrides are necessary (not just convenient) since Pickr portals its popup to `<body>`, outside this component's own DOM. Overrides use this app's own CSS variables — this app is actually **light**-themed by default (`--color-bg: #fafafa`), so a hardcoded dark override would have looked visibly wrong.

### Loyalty Tier–Reached Notification (Step 8.9) — Build History

Built in three separate passes in the same session: the email template, the admin settings UI, then the actual edge-function logic that triggers it.

- **The toggle stays visible when loyalty is off, just disabled/muted** — not hidden, which was the first version. Uses the same `setting-row--muted` pattern already used for the loyalty points-per-booking/pence inputs.
- **Status pill on the Loyalty Points panel:** since `notify_loyalty_tier_reached` defaults to `true`, a shop owner enabling loyalty for the first time gets tier emails on by default without necessarily noticing. Discussed three options (status pill / warning banner / nothing). Landed on a small pill next to the "Loyalty Points" header reading "Tier emails: On" (amber) or "Tier emails: Off" (muted grey), wrapped in `<a href="#notifications">`. It's a pure readout of the same state already driving the Notifications toggle — no second control, so nothing can fall out of sync. A banner was rejected as too heavy (this panel already has one warning banner). A duplicate toggle was rejected outright: two controls writing the same DB value is a sync bug waiting to happen.
- **Dedup is implicit, not `notification_log`-based** — the crossed-tier filter compares this specific award's `oldBalance`/`newBalance`, so a tier already passed on an earlier booking can never re-fire on a later one. No extra lookup query needed.

**Bugs found and fixed while working in this area (not part of the original 8.9 spec):**

- **`reviewInvite`'s CTA linked to a dead route.** `handleCompleted` built `reviewUrl` as `${PUBLIC_APP_URL}/review/${booking.id}` — there has never been a route at `/review/[id]`; the real review form lives at `(customer)/booking/[id]/review/`. Every "Leave a review" email sent before this fix linked to a 404. Fixed to `${PUBLIC_APP_URL}/booking/${booking.id}/review` and redeployed.
- **`notification_log.brevo_message_id` renamed to `resend_message_id` and actually wired up.** The column predates the Resend migration and had always been null. `sendEmail()` now returns `{ id: string }` from Resend's API response instead of discarding it. Every call site that logs to `notification_log` now captures that id — `on-booking-created`, `on-booking-updated` (5 sites), `_shared/notifyWaitlist.ts`, `send-reminders`. Owner-alert emails were never logged to `notification_log` in the first place, so there's nothing to capture there.
- `shop_preferences.notify_loyalty_tier_reached` and the widened `notification_log.type` CHECK constraint were both missing migrations — the plan doc already described them as if they existed, but no migration had ever actually added either. Caught before shipping, not after. **Worth remembering generally: a planning doc describing a column as if it exists doesn't guarantee a migration was ever written for it — check `supabase migration list --linked` before building against anything a doc describes.**
- Redeployed after each fix: `on-booking-updated` (tier logic, review link fix), then `on-booking-created`/`send-reminders`/`expire-waitlist` for the message-id rename — `expire-waitlist` needed redeploying too even though its own `index.ts` wasn't touched, because it imports `_shared/notifyWaitlist.ts`, which was.

### Admin Nav — Grouped Dropdowns & Mobile Menu (Step 8.10)

`Nav.svelte` had grown to 12 flat top-level links and had no mobile layout at all. Condensed to 5 top-level links + two grouped dropdowns, plus a responsive mobile menu.

**Grouping choice — frequency of use, not alphabetical or by feature area:** kept top-level `Dashboard`, `Bookings`, `Waitlist`, `Customers`, `Calendar` (all checked multiple times a day). Grouped under **Insights**: `Analytics`, `Reviews`. Grouped under **Manage**: `Discount Codes`, `Services`, `Schedule`, `Blocked Slots`, `Settings`. Deliberately did **not** group any of the five kept top-level items further — hiding a daily-use page behind a dropdown trades constant friction for a decluttering benefit not needed at 5 items.

**Generalized `groups` prop, built incrementally:** the first dropdown (`Manage`) shipped with one-off state. When a second dropdown (`Insights`) was requested, generalized to a single `groups: { label: string; links: NavLink[] }[]` prop with one `openGroup: string | null` state value, rather than duplicating state a second time.

**Outside-click-to-close simplified to a single nav-scoped check:** initially each dropdown tracked its own `<li>` ref. Once generalized, replaced with a single `bind:this` on the outer `<nav>` — since a dropdown's own trigger button already decides open/close/switch via its own `onclick` (which runs before the window-level click handler in the bubble order), the window handler only needs to ask "was this click inside the nav at all." Trade-off: clicking blank nav chrome no longer closes an open dropdown — accepted as reasonable UX and confirmed live.

**Mobile hamburger menu — single `1024px` breakpoint:** measured the actual desktop nav's rendered width (≈720px) against the container's width formula at common tablet-portrait sizes (768–834px, e.g. iPad portrait) — at that width, only ~700–770px is left, right at the edge of wrapping/overflowing. Landscape tablets (1024px+) have comfortable headroom. Chose a single breakpoint rather than maintaining an untested "tablet" tier.

**Mobile menu implementation:** flattens both groups into one scrollable list, reusing the exact same `groups` data the desktop dropdowns render from. Rendered as a `position: absolute` overlay panel anchored to `.nav` (already `position: sticky`) rather than letting the nav bar grow to fit the open menu inline — an earlier draft restructured the desktop CSS to make room inline, and was reverted once the overlay approach turned out to need zero changes to working desktop layout.

**Verification:** admin routes are auth-guarded, so `Nav.svelte` was mounted standalone on a throwaway route outside the route groups (bypassing the auth guard entirely), driven with a throwaway Playwright script, and both deleted afterward. Confirmed via screenshots at 1280/1024/834/768/390px.

### Admin Settings Page — Componentised (Refinement Pass)

`/admin/settings`'s single `+page.svelte` had grown to 1540 lines across six panels. Split into one component per panel under `$lib/components/admin/settings/`, with `+page.svelte` reduced to the page header, the `?saved=1` toast effect, and six component tags.

- **`Toggle.svelte` extracted to `$lib/components/ui/`** — the toggle-switch button had been hand-rolled seven separate times. Pulled out as a shared primitive since this eliminated real duplication rather than just relocating it.
- **`LoyaltyPoints.svelte` deliberately kept as one large component**, not split further, even though it's still the biggest of the six — fine to revisit later if it needs it, but not worth a seventh component pre-emptively.
- **The "Tier emails: On/Off" status pill lost its live update, on purpose.** Before the split, the pill and the toggle driving it shared one page-level `$state` value, so flipping the toggle updated the pill instantly, before saving. Once the panels became independent components, each was given its own local state seeded from `data.preferences` instead of threading a `$bindable` between sibling components through the parent. The pill now only changes after the Notifications form is actually saved and the page revalidates — chosen over preserving the live sync, since updating it before the save risked implying the change had already taken effect.
- **`+page.server.ts` (8 actions, 483 lines) was deliberately left as one file** — SvelteKit requires every action for a route to live in that route's single `actions` export regardless, and none of the eight handlers share logic worth extracting. Documented trigger for revisiting: if a specific action starts branching heavily, extract *that* action into a helper function with a thin delegate left behind.
- **Verified via a throwaway route + Playwright**, same pattern as the Pickr and Admin Nav bug hunts. `svelte-check` was also run before and after — the five components taking a `form` prop initially failed to typecheck because `ActionData` includes `null` and each component's local form type didn't; fixed by widening each to `FormType | null`.

### Edge Function & Migration Deployment Hygiene — Incident History

This project has **no CI** for Supabase — confirmed no `.github/` directory exists at all. Netlify auto-deploys the frontend on every push, but edge function deploys and migration pushes are both manual steps, easy to forget after a merge. Every staleness incident found across sessions traces back to this: fix committed → PR merges → nobody runs the deploy/push command.

**Real incidents found:** `get-available-slots` was found deployed against a version from 2026-04-18 — about a month stale, predating both the split-shift refactor and the `shop_preferences` buffer_minutes migration it depends on. In a later session, `send-reminders`/`on-booking-created` were both found deployed with a query against `customer_notification_preferences.email_enabled` — a column that has never existed. The real columns (`email_reminders`/`email_confirmations`) were fixed in git back in May, but neither function had been redeployed since — so in production, the failed query silently returned no data, and both functions defaulted to "send anyway," ignoring customers' actual opt-out preference the whole time.

**Migration ledger drift, found and repaired:** `supabase migration list --linked` showed three local migrations with no matching remote entry (the waitlist partial-unique-index migration, the notification_log waitlist-columns migration, the `expire-waitlist` cron migration) even though all three were genuinely already live — each had been applied via a `db query --linked`/Dashboard SQL Editor workaround after `db push` failed on a stale cached DB password, which never updates the migration tracking table the way `db push` itself would. Fixed via `supabase migration repair --status applied <version> --linked` for all three, without re-running any SQL. The underlying cause (stale cached DB password from `supabase link`) is still unresolved — re-running `supabase link` should refresh it so `db push` works normally again.

**Recommended fix, not yet built:** a GitHub Actions workflow that redeploys all edge functions on merge to `main`.

### Production Domain & Email Setup — Go-Live Prep (2026-08-17)

First real client onboarding (a friend, tolerant of rough edges) triggered a same-day platform rename plus the actual go-live domain/email setup.

**Rename — "Snips" → "Jottem":** ~37 files changed — every page `<title>`, `Nav.svelte`'s `brand` default, the landing page h1, all 8 email templates' header wordmark, `sendEmail.ts`, the legacy `_shared/brevo.ts` stub, `send-guest-booking-link`, `test-resend-connection`'s test subject, plus `CLAUDE.md`'s own title and `README.md`. Deliberately left the demo/dev seed SQL files alone — they name a *fake test shop* (`'Snips Barbershop'` / slug `snips-test`), which is fixture data, not platform branding.

**Domain:** `jottem.co.uk` purchased through ecowebhosting.co.uk, then **nameservers switched to Netlify DNS** — confirmed via `nslookup -type=NS jottem.co.uk`, resolving to `dns{1-4}.p05.nsone.net` (NS1, Netlify's DNS provider).

**Email — dedicated sending subdomain, not the apex domain:** Resend domain registered as `mail.jottem.co.uk`. Two reasons: isolates sending reputation (a future spam-complaint spike can't touch anything else on the domain), and matches this app's architecture — every client shop's transactional email goes out under one shared platform sending identity ("Jottem"), not the individual shop's own name.

| Record | Host | Value |
|---|---|---|
| SPF | `send.mail.jottem.co.uk` (TXT) | `v=spf1 include:amazonses.com ~all` |
| MX | `send.mail.jottem.co.uk` | `feedback-smtp.eu-west-1.amazonses.com`, priority 10 |
| DKIM | `resend._domainkey.mail.jottem.co.uk` (TXT) | RSA public key, selector `resend` |
| DMARC | `_dmarc.jottem.co.uk` (TXT — org root) | `v=DMARC1; p=none;` |

DMARC sits once at the org root rather than being duplicated on the subdomain — DMARC lookups walk up to the organizational domain per RFC 7489 when a subdomain has no override.

`sendEmail.ts`'s `from` changed from the Resend sandbox address to `"Jottem <bookings@mail.jottem.co.uk>"`.

**Verified via mail-tester.com: 10/10**, with two amber flags that are non-issues: (1) "Could not verify DMARC record" — mail-tester's checker can't confidently validate a DMARC record applied via the parent domain; the report's own verification details actually confirm it passed (`dmarc=none (p=none dis=none)` + aligned `dkim=pass`). (2) Missing `List-Unsubscribe` header — only a real requirement for bulk/marketing email; every email this app sends is transactional and already respects `customer_notification_preferences`.

**`PUBLIC_APP_URL` / `SITE_URL` repointed to the real domain:** both Supabase secrets set to `https://jottem.co.uk`. Discovered `SITE_URL` had never actually been set as a secret at all — `on-booking-updated` and `_shared/notifyWaitlist.ts` had been silently running on their hardcoded `https://jottem.netlify.app` fallback the whole time. Secret changes take effect immediately at runtime (no redeploy needed); only the code-literal fallback change required one.

**Redeployed twice** across this work — every function importing `_shared/sendEmail.ts` or `_templates/*.ts`: `on-booking-created`, `on-booking-updated`, `send-reminders`, `expire-waitlist`, `send-guest-booking-link`, `test-resend-connection`.

**DMARC reporting + reply-to fix (2026-08-18):** added a subdomain-specific record at `_dmarc.mail.jottem.co.uk` (`rua=mailto:info@jottem.co.uk`), which per RFC 7489 takes precedence over the org-root record. Required standing up a real `info@jottem.co.uk` mailbox first. Also fixed a real bug: `sendEmail.ts` had no `reply_to` set, defaulting to `bookings@mail.jottem.co.uk` — which has **no MX record at all**, meaning any customer reply would have hard-bounced. Added `reply_to: "info@jottem.co.uk"` and redeployed the same 6 functions.

**Analytics scripts:** Google Analytics (`gtag.js`, `G-F73WHTVP8S`) and Contentsquare (Hotjar, `hjid: 6764177`) added to `app/src/app.html`'s `<head>`, both as static `<script>` tags with no environment gating — they also fire on local dev and Netlify deploy previews.

### Error Monitoring — Sentry (Go-Live Prep, 2026-08-18)

Added after a deliberate "is now a good time?" discussion — concluded yes, given real user traffic was about to start and this project's incident history is almost entirely made of *silent* failures.

**Two separate Sentry projects** — `jottem-app` (SvelteKit) and `jottem-edge-functions` (Deno), each with its own DSN.

**SvelteKit app side — manual setup, not the install wizard:** `@sentry/sveltekit` installed. `hooks.client.ts`/`hooks.server.ts` call `Sentry.init()` (via `$env/dynamic/public`, deliberately not `$env/static/public` — static public env imports fail to resolve at all if the var isn't present, which would break the build before the DSN was configured). Composed with the existing Supabase-session `handle` hook via `sequence()`. **The install wizard was deliberately not run** — it would have tried to rewrite `hooks.server.ts` (real risk of clobbering custom logic), and would add a Vite source-map plugin, but `@sveltejs/adapter-netlify` isn't officially supported by Sentry (only `adapter-node`/`adapter-auto`/Vercel are). Verified via `npm run build`/`npm run check` immediately after wiring it in.

**Edge functions (Deno) side — a shared helper:** `supabase/functions/_shared/sentry.ts` imports `npm:@sentry/deno@^8`. `Sentry.init()` sets `defaultIntegrations: false` per Supabase's own guidance — the Deno SDK doesn't instrument `Deno.serve`, so a warm/reused isolate has no per-request scope isolation, and leaving default integrations on risks one request's error context leaking into another's event. `captureError()` always `await`s `Sentry.flush(2000)` before returning, since an edge function's isolate can be torn down immediately after the response is sent.

Wired into **all 9 real edge functions**. Additionally, `on-booking-updated` (13 capture points) and `expire-waitlist` (5) also got it wired into their **intentionally-swallowed inner catches** — a failed tier-reached email, a failed waitlist notification, a failed loyalty refund. Those try/catches stay exactly as isolated and non-fatal as designed; Sentry only adds visibility. This codebase's own incident history is almost entirely made of exactly this failure shape — an outer-catch-only integration would have caught none of it.

**Verified with real triggered errors on both sides:** edge functions — malformed JSON to `test-resend-connection`, confirmed the resulting error appeared in Sentry. App side — a plain `throw` in the console appeared to go nowhere at first (ruled out extensions/stale tab state); a temporary `debug: true` + a `window.__sentryTest()` helper calling `Sentry.captureException()` directly returned a real event ID immediately, found by searching for that exact event ID rather than browsing Issues by filter. Conclusion: the integration had been working the whole time — the problem was Sentry UI findability, not delivery.

### Sitemap & robots.txt (Go-Live Prep, 2026-08-18)

**`src/routes/sitemap.xml/+server.ts`** generates `sitemap.xml` dynamically from a live query against `shops` (`is_active = true`) on every request, rather than a hand-maintained static file — a static sitemap would need manual editing every time a new client's shop goes live, and would silently go stale the same way this project's edge function deploys have historically gone stale.

**`static/robots.txt`** was previously a placeholder allowing everything. Replaced with real rules: disallows `/admin/`, `/dashboard`, `/account`, `/booking/`, `/bookings`, `/demo`, `/auth/`, `/api/`. Adds a `Sitemap:` directive.

**`snips-test` decision (resolved 2026-08-19):** the seed/demo shop is kept `is_active = true` deliberately — it now doubles as a personal admin+customer testing sandbox. `sitemap.xml`'s query gained a `.neq('slug', 'snips-test')` filter so it's simply never listed for indexing.

### Auth Email Flows — Password Reset Hardening (2026-08-19)

First real customer hit "the password reset email tries to log me into localhost" the day after go-live — turned into a full audit of both Supabase Auth email flows. Three separate real bugs found and fixed for password reset.

**Root cause #1 — the Auth dashboard's Site URL was still `http://localhost:5173`.** `resetPasswordForEmail`'s own `redirectTo` was already dynamic in code, but Supabase validates `redirectTo` against a separate **Redirect URLs allow-list** in the dashboard — if it's not on the list, Supabase silently ignores it and falls back to Site URL instead. Fixed: Site URL → `https://jottem.co.uk`, added `https://jottem.co.uk/**` to Redirect URLs. **This dashboard setting is entirely separate from the `PUBLIC_APP_URL`/`SITE_URL` Supabase *secrets*** used by edge functions.

**Root cause #2 — Supabase Auth emails were never actually going through Resend.** Auth's own emails go through Supabase's separate built-in mailer unless custom SMTP is explicitly configured, which it wasn't. Fixed by wiring Supabase's custom SMTP settings to Resend, reusing the already-verified `mail.jottem.co.uk` sending domain.

**Reset-password email template restyled** to match the booking emails' dark theme. This template lives in the Supabase dashboard's own Email Templates editor, **not** `_templates/*.ts` — it isn't part of the Resend/edge-function pipeline at all.

**Root cause #3 — PKCE cross-device redemption failure (the real bug, only found via live testing on a phone).** Supabase's default reset link drives a PKCE code exchange, which requires a `code_verifier` secret stored only in the browser that originally called `resetPasswordForEmail` — i.e. it only works if the same browser/device that requested the reset also clicks the email link. Password reset is exactly the flow most likely to be requested on one device and opened on another. Confirmed by elimination: manually copy-pasting the link into an incognito window on the phone still failed with `"Auth session missing!"` — the signature of the client-side auto-exchange silently failing with no verifier available.

Fixed by switching to Supabase's `{{ .TokenHash }}` plus a new device-agnostic route, `(public)/auth/confirm/+server.ts`:

```ts
const token_hash = url.searchParams.get('token_hash')
const type = url.searchParams.get('type') as EmailOtpType | null
const next = url.searchParams.get('next') ?? '/dashboard'

if (token_hash && type) {
  const { error } = await locals.supabase.auth.verifyOtp({ type, token_hash })
  if (!error) return redirect(303, next)
}

return redirect(303, '/forgot-password?expired=1')
```

`verifyOtp` establishes the session **server-side**, directly on the response that redirects to `next` — no locally-stored secret required, so it works from any device. The email template's button now links to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password`.

**Gotcha — `{{ .SiteURL }}` is a literal string substitution, not a smart join.** Site URL was still `https://jottem.co.uk/auth/callback` at this point (a leftover from before `/auth/confirm` existed), so `{{ .SiteURL }}/auth/confirm?...` produced a nested 404. Fixed by changing Site URL back to the bare origin, and making the one thing that actually depended on Site URL carrying a path — signup-confirmation's implicit redirect — explicit in code instead: `register/+page.server.ts`'s `signUp()` call now passes `options.emailRedirectTo: ${url.origin}/auth/callback` directly.

**Gotcha — a successful `verifyOtp` still got the user bounced straight past the reset form into `/dashboard`.** `(public)/+layout.server.ts`'s blanket auth-route guard included `/reset-password` in its blocklist for already-authenticated users. Since `verifyOtp` genuinely signs the user in, the guard redirected away before the "set new password" form ever rendered. Fixed by removing `/reset-password` from that blocklist — being authenticated is the correct, required state on that page.

**Verified end-to-end on a real phone.**

**Signup confirmation fixed the same way, same session.** `(public)/auth/callback/+server.ts` had the identical weakness — raw PKCE `exchangeCodeForSession(code)`, unconditional redirect regardless of success — and worse: completely silent, with no "resend confirmation" option. Fixed by repointing the "Confirm signup" template at `/auth/confirm?token_hash={{ .TokenHash }}&type=signup&next=/dashboard`, with `/auth/confirm`'s failure redirect branching on `type` (`signup` → `/register?expired=1`, `recovery` → `/forgot-password?expired=1`, `invite` → `/login?expired=1`).

### Auth Flow Hardening, Continued — Role-Aware Redirects & the Invite Flow (2026-08-19)

The first onboarded shop owner reported being unable to reach `/account` from `/dashboard` after resetting their password. Sentry showed Safari/iOS — a red herring; the link is a plain `<a href="/account">`.

**The real bug: `login` and `reset-password` redirected every user to the customer `/dashboard`, with no role check at all.** An owner correctly has no `customers` row, but got dropped onto the customer dashboard instead of `/admin/dashboard`, and from there clicked into `/account` — where the harder failure surfaced (see below). Fixed with a new shared helper, `$lib/server/postAuthRedirect.ts`:

```ts
export const postAuthRedirectPath = async (supabase: SupabaseClient, userId: string): Promise<string> => {
  const role = await getRole(supabase, userId)
  return role ? '/admin/dashboard' : '/dashboard'
}
```

Wired into both `login/+page.server.ts` and `reset-password/+page.server.ts`'s post-update redirect. An explicit `redirectTo` query param is still honoured as-is; only the *default* landing page is now role-aware.

**Secondary bug: `(customer)/account/+page.server.ts` only looked up the customer by `user_id`, with no fallback to `email`.** Every other auth-linked page load in this app queries by `user_id` first, then falls back to `email` via the admin client and patches `user_id` onto the row. `/account` never did this. Fixed to match, and changed `.single()` (throws on zero rows) to `.maybeSingle()`.

**Decision point this raised: how the first owner was actually onboarded didn't match `onboarding.md`.** What was actually done was a workaround — manually add the user, then send a password-reset email — because at the time only password-reset had been hardened. Decided: **standardise on the real Invite flow going forward.** This meant the Invite email needed the identical hardening pass — `/auth/confirm` gained `type === 'invite'` handling (failure → `/login?expired=1`), `login/+page.server.ts`'s `load` gained `?expired=1` handling, and the "Invite user" email template was restyled with its button pointed at `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/reset-password`.

All three Supabase Auth email flows (password reset, signup confirmation, invite) now share the one hardened `/auth/confirm` route.

### Multi-Shop Customer Identity Fix (2026-08-19)

Sanity-checking the `/account` fix above raised a direct question: would the newly-onboarded owner need a *second account* to also use Jottem as a customer somewhere else? The honest answer exposed a real, platform-wide gap: **no second login is ever needed** (`auth.users` is global, not per-shop), but **every customer-area page assumed a person has at most one `customers` row across the entire platform** — when `customers` is deliberately scoped by `shop_id` + `email`, meaning a person who's booked at two different Jottem shops legitimately has two rows sharing one `user_id`. Every `.eq('user_id', user.id).single()`/`.maybeSingle()` lookup in the customer area breaks the moment that happens.

Dormant today (only one shop exists), but not hypothetical — it's exactly what happens the moment a second shop shares even one customer with the first, which is the platform's entire growth model.

**Fix: a new shared helper, `$lib/server/resolveCustomerIds.ts`** (exports `resolveCustomerRows`) — returns every `customers` row belonging to a person, resolving by `user_id` first and claiming any row only matched by `email`, with `.is('user_id', null)` so it only ever claims genuinely-unlinked rows.

**Wired in everywhere the old single-row pattern existed:** `/dashboard` (fans out bookings/waitlist/loyalty across every shop, one loyalty card per shop since points don't sum across shops), `/account` (loads from whichever row is found, saves propagate to every shop's row), `/booking/[id]` and `/booking/[id]/review` (ownership checks against all rows).

**Not live-tested against real multi-shop data** — there's only one shop in production, so the aggregation path has no real second-shop customer to exercise yet. Verified by code review only.

**Same investigation surfaced unrelated dead infrastructure, cleaned up in the same pass:** tracing an unexplained `snips`-named Supabase secret led back to the abandoned pre-Resend Brevo integration — see "Legacy `notify-waitlist` function — removed 2026-08-19" above for the fuller cleanup story.

### Coming Soon Landing Page (2026-08-19)

The root landing page had never been properly built — a barely-styled stub. Replaced with a real dark-themed "coming soon" page: a minimal top bar, a centered hero, a real footer.

**Used the existing `--color-brand-*` design tokens** already defined in `app.css` — a separate, deliberately dark palette from the light-themed app UI and from per-shop `client_branding`, used specifically for the platform's own marketing surface.

**`landing/Footer.svelte` was an empty stub file until today** — built out for real. `landing/Hero.svelte` is still an empty stub, untouched.

**Deliberately did not reuse `landing/Nav.svelte`.** It's a fuller pre-built nav scaffold that predates this work, but it's broken: every link past Home points at a page or anchor that doesn't exist (`/about`, `/#Pricing`, `/#Testimonials`), and its logo `<img>` renders with an empty `src`. Using it on a page whose entire point is "we're not fully live yet, here's how to reach us" would have undercut that message immediately. Flagged for a proper pass once there's an actual multi-page marketing site.

**Verified with a real dev-server screenshot** at 1280px and 390px, not code review alone.

**Deliberately deferred, not forgotten:** the logo is still a text placeholder (a real logo is "in the works").

### Booking Auto-Accept & Double-Booking Race Fix (2026-08-21)

**Auto-accept wired up.** `shop_preferences.auto_accept` already had working backend logic — `on-booking-created` checked it and auto-updated a new booking straight to `accepted` — but no admin-facing control. Fixed the normal way: a live `Toggle`, a hidden `auto_accept` input, `updatePreferences` reads and writes it.

**Bug found while wiring it up: auto-accept shops were double-emailing every customer.** `on-booking-created` always sent the "we've received your request" confirmation email first, unconditionally, then for auto-accept shops immediately updated the booking to `accepted` — which fires `on-booking-updated`'s own "your booking is accepted" email. Fixed by wrapping the confirmation email + its log insert in `if (!isAutoAccept)`.

**Separate, more serious bug found by directly testing the concurrency guarantee.** Ran an actual concurrency test: two guest booking requests fired at the identical open slot within ~20ms of each other via two parallel `curl` calls. **Both succeeded** — two real, fully overlapping `pending` bookings for the same barber.

Root cause: `bookings` has two separate overlap protections, and only one was ever actually reachable — `enforce_booking_no_overlap` (a `BEFORE INSERT` trigger running a plain `SELECT EXISTS(...)` check) is genuinely active but **not race-safe** under READ COMMITTED — the SELECT takes no lock, so two concurrent transactions can both pass the check before either commits. `create_booking()` (a function using `pg_advisory_xact_lock` specifically to close that gap) was **never called anywhere in the app** — the booking `confirm` action does a plain `.insert(...)`, not `.rpc('create_booking', ...)`. The lock had been dead code since it was written.

**Fix: a database-level GiST exclusion constraint**, not an app-code fix, so protection doesn't depend on every insert path remembering to take a lock first:

```sql
create extension if not exists btree_gist;

alter table public.bookings
  add constraint bookings_no_overlap
  exclude using gist (
    barber_id with =,
    tstzrange(start_at, end_at, '[)') with &&
  )
  where (status in ('pending', 'accepted'));
```

Migration: `20260821000000_bookings_no_overlap_exclusion.sql`. Pre-flight-checked for existing overlaps across every shop's bookings before applying (none found).

`enforce_booking_no_overlap` was deliberately **left in place** — it still gives an immediate, friendlier `'BOOKING_OVERLAP'`-message error in the common non-racing case. The exclusion constraint is what actually closes the race, surfacing as Postgres error code `23P01`. The `confirm` action's error handling now checks for either and returns `fail(409, ...)` instead of a generic 500.

**Re-verified after the fix, same method:** one request succeeded, the other got a clean `409`. Confirmed via direct query that only one booking row exists for that slot.

**How the test was actually run, for reproducing this pattern later:** pointed a second local `vite dev` instance at the real linked Supabase project, fetched a genuine open slot from the deployed `get-available-slots` function, then fired two `curl -X POST .../book/<slug>?/confirm` requests in the background (`&` + `wait`) with the `x-sveltekit-action: true` header, identical `service_id`/`start_at`, different guest customer details. Windows `curl` needed `--ssl-revoke-best-effort` against Supabase's endpoints.

### Manual Booking Entry (Step 8.11, branch `feature/ManualEntry`, 2026-08-25)

Lets shop staff create a booking directly from `/admin/bookings/new`. Scoping decided up front:

- **Availability is free-entry, not `get-available-slots`-driven.** Overriding a shop's own hours for a regular is the whole point of a manual entry. A read-only **day agenda** (`$lib/server/getDayAgenda.ts`) renders alongside so staff aren't picking blind. The `bookings_no_overlap` exclusion constraint remains the only hard backstop.
- **Customer**: search existing customers or inline new-customer fields, resolved via the existing `resolveCustomer` helper.
- **Status**: staff pick `accepted` or `completed` directly (never `pending`).
- **Notifications**: an "send confirmation email" checkbox, unchecked by default, shown only when status = Accepted. Completed always gets normal completed-notification treatment.
- **Time input**: split into two `<select>` dropdowns (hour, minute in 5-min steps) rather than a native `<input type="time">`, after the native input proved awkward on mobile.

**Core design problem: `on-booking-created`/`on-booking-updated` fire unconditionally on every INSERT/UPDATE, regardless of code path.** Rather than duplicate their email/loyalty logic, `$lib/server/createManualBooking.ts` controls behaviour purely via **which status the new row lands in, and whether a follow-up UPDATE happens**:

| Target | Notify? | Mechanism |
|---|---|---|
| `accepted` | No (default) | Single INSERT direct to `status: 'accepted'`. No UPDATE ever fires → `on-booking-updated` never runs → no email. |
| `accepted` | Yes | INSERT at `pending` → immediate UPDATE to `accepted`. Fires the real `handleAccepted`. |
| `completed` | n/a (always fires) | INSERT at `pending` → UPDATE straight to `completed`, skipping `accepted` as an intermediate step so no spurious acceptance email fires. |

A new `bookings.created_by_staff` column lets `on-booking-created` no-op entirely for staff-created rows. `on-booking-updated` needed **no changes at all**. Net effect: zero new email-sending code anywhere.

`createManualBooking`/`getDayAgenda` are deliberately single-item primitives — not because v2 is being built now, but to leave room for two future directions without a rewrite: multiple bookings in one submission for the same day, and a recurring series across multiple days (mirroring `blocked_slots`' `recurrence_id` precedent). Either would just loop the existing primitive.

**Two real bugs found after the initial build, both via actual testing, not review:**

- **Customer search silently returned "no matches" for everything.** Assumed (by analogy with `joinWaitlist`) that a SvelteKit action-fetch response's `data` field was already plain JSON. Wrong — confirmed via `curl` that `data` is a **devalue-encoded string**, not JSON. The same test proved the pre-existing `joinWaitlist` action has this identical latent bug (its real error messages never reach the UI) — flagged, not fixed, out of scope. Rather than pull in `devalue` as an undeclared dependency, search was converted from a form action into a plain `GET /admin/bookings/new/search-customers` JSON endpoint.
- **The date/hour/minute row could overflow its container on mobile.** A classic CSS grid/flexbox `min-width: auto` propagation issue — an unshrinkable `flex-shrink: 0` child several levels down forced a distant CSS Grid item ancestor to overflow its track. Fixed with `min-width: 0` on `.booking-form`.

**Regression-tested thoroughly**: real HTTP calls against the running dev server's public `/book/[slug]?/confirm` action for both `auto_accept: true`/`false` on the `snips-test` sandbox shop, confirming normal (non-staff) bookings are completely unaffected by the new `created_by_staff` guard. Direct DB-level status transitions replicating accept/reject/complete/no_show, including a genuine reject → waitlist-notify chain. Used Resend's real testing address (`delivered@resend.dev`) rather than `@example.com` — Resend rejects `@example.com` recipients synchronously, which silently sabotaged an earlier test pass. All test data deleted afterward.

Also see "Legacy `notify-waitlist` function — removed 2026-08-19" above for the stale DB trigger found and dropped during this session's regression pass.

---

## Additional Decisions (not covered above)

**Loyalty points scoped per shop.** `loyalty_points_log` has a `shop_id` column; the customer detail page only shows log entries for the current admin's shop. Shops are independent businesses — one customer's balance at Shop A should not bleed into Shop B's loyalty programme.

**Loyalty redemption is admin-only.** Triggered from the admin booking detail page or the admin customer detail page, not by the customer. Redemption is a face-to-face conversation (the customer claims a reward at the chair) — a customer self-service redemption button introduces fraud risk and UX complexity without clear benefit for a solo/small-shop context.

**Loyalty log colour scheme.** `booking_completed`/`manual_adjustment` positive → green. `manual_adjustment` negative → red. `redeemed` → amber. Redeemed entries are intentionally positive events (the customer got a reward) — rendering them red alongside negative adjustments would be misleading.

**Admin settings page — single route, not sub-routes (early decision, later partially reconsidered).** Implemented as one `/admin/settings` page with sectioned panels rather than sub-routes, on the grounds that sub-routes would be over-engineering for the feature set. `barbershop-build-steps.md`'s 11.1 ("split `/admin/settings` into dedicated sub-pages") is a direct reversal of this — left in as requested but flagged for the user to reconsider or explicitly re-confirm before it's picked up.
