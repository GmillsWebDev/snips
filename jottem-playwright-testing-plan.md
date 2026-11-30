# Jottem — Playwright Testing Plan (Section 10)

Companion to `barbershop-build-steps.md` Section 10 and `CLAUDE.md`. Organised by user journey / functional area, plus a separate section on the non-functional stuff (SEO, dead links, headers, a11y, perf) that doesn't fit neatly into "test this button."

Deliberately kept as a live, tickable checklist alongside `barbershop-build-steps.md`'s own progress tracking — some duplication between the two is accepted on purpose, since this doc's per-journey granularity is more useful to check off against while actually writing tests. For the story behind anything checked off below (bugs found, gotchas, design decisions), see `PROJECT-LOG.md`.

---

## 0. Strategy & Environment (settle before writing tests)

- [x] **Test tenancy.** Don't run CI against the real linked Supabase project unguarded — either a dedicated `playwright-test` shop (seeded + reset per run) or a proper Supabase branch. `snips-test` is currently doubling as your personal manual sandbox; reusing it for CI risks collisions and defeats its current purpose. *(Went further than either option sketched here: a fully separate `jottem-staging` Supabase project, not just a dedicated shop inside prod — see PROJECT-LOG.md "Staging Environment".)*
- [x] **Email verification without a real inbox.** For most flows, assert against `notification_log` (type/status/recipient) via a test-only Supabase client rather than opening a mailbox. Reserve real send-and-click testing (Mailosaur or similar) for the handful of flows where the email link *is* the thing under test: guest magic link, password reset, invite. *(Update: ended up using `generateLink()` + `/auth/confirm` directly for magic link/reset/signup too, instead of Mailosaur — free, deterministic, and exercises the real `/auth/confirm` code path. See PROJECT-LOG.md "Playwright Setup" and "P0 Auth Journeys Completed".)*
- [x] **Cleanup.** Every test that creates bookings/customers/discount codes tears itself down — same discipline you already used for the manual concurrency test and the throwaway-route Playwright scripts.
- [x] **Auth.** Seed reusable owner/staff/customer accounts per test shop; use Playwright `storageState` so most tests don't re-run login. *(One real exception found: a test that changes a shared fixture user's credentials — not just its data — invalidates every other `storageState` session for that user. See PROJECT-LOG.md "P0 Auth Journeys Completed" for the `forgotPasswordReset.spec.ts` incident.)*
- [x] **Email budget (added 2026-11-30).** Resend is on the free tier and shared with live customers, so tests are capped at 20 real sends/day unless explicitly authorised. Every test that sends real email is tagged `@email` (`test('…', { tag: '@email' }, …)`); `npm run test:e2e:safe` runs everything else and sends nothing. Any new test that creates a booking by *any* route (UI, form POST, or a raw `admin.from('bookings').insert` — the DB webhook fires regardless), or registers/invites/resets a user, must be tagged. See CLAUDE.md's "Email send cap for testing".
- [x] **10.1 scope check.** Given "Playwright installed + one real test passing" is the deliberately narrow first milestone — make that first test the guest booking end-to-end journey (§1.1). It touches the availability engine, a DB write, and a logged notification in one pass, so it's the highest-value single smoke test to get green before building out the rest.

---

## 1. Critical (P0) journeys — must always pass

**All 8 done (2026-08-29) — full suite verified reliably green across repeated runs.** See PROJECT-LOG.md "Playwright Setup" and "P0 Auth Journeys Completed" for the bugs found and fixed while building these.

1. [x] Guest books an appointment end-to-end (browse → service → date/time → guest details → confirm → confirmation page → booking row correct → confirmation logged) — `app/e2e/booking.spec.ts`
2. [x] Signed-in customer books an appointment — `app/e2e/customerBooking.spec.ts`
3. [x] Register → confirm → login — `app/e2e/registerConfirmLogin.spec.ts`
4. [x] Login via magic link (guest) — `app/e2e/guestMagicLink.spec.ts`
5. [x] Owner logs in → dashboard loads — `app/e2e/ownerDashboard.spec.ts`
6. [x] Owner accepts a pending booking → correct email fires — `app/e2e/ownerAcceptBooking.spec.ts`
7. [x] Owner rejects a booking → correct email fires, points refunded if redeemed — `app/e2e/ownerRejectBooking.spec.ts` *(email fire confirmed; the points-refund-if-redeemed case specifically isn't exercised yet — no test seeds a booking with redeemed loyalty points before rejecting it)*
8. [x] Forgot password → reset → lands on the *correct role's* dashboard — `app/e2e/forgotPasswordReset.spec.ts`

---

## 2. Public site & booking flow

- [ ] Landing page renders, CTAs work
- [ ] `/book/[slug]` for an active shop; sensible handling for an inactive/nonexistent slug *(active-shop case exercised incidentally by booking.spec.ts/customerBooking.spec.ts, but not independently asserted; inactive/nonexistent slug handling not covered at all)*
- [ ] Service selection *(exercised incidentally as a step within booking.spec.ts/customerBooking.spec.ts, not independently asserted)*
- [ ] Date & time picker — **both** the custom mobile swipeable strip (≤640px) and the desktop paged view; this was hand-built and is a strong regression candidate
- [ ] Fully booked date → "Join waitlist" card, signed-in only
- [x] Customer details step, guest and logged-in paths — guest path in `booking.spec.ts`, logged-in path in `customerBooking.spec.ts`
- [x] Discount code entry: valid, invalid, expired — `app/e2e/discountCodes.spec.ts`, plus a fourth test proving a validated code actually applies to a real booking (`discount_amount_pence`, `times_used`, `discount_code_uses`)
- [ ] Confirmation page content *(booking.spec.ts/customerBooking.spec.ts verify the resulting DB rows, not the confirmation page's own rendered content)*
- [x] Guest magic-link email → click → correct landing — `app/e2e/guestMagicLink.spec.ts` (via `generateLink()`, not a real click — see §0)
- [x] Auto-accept vs manual-accept shops produce the correct status and email in each case — `app/e2e/autoAcceptVsManual.spec.ts`. Real bug found in the *test* while building it (not the app): checking `bookings.status` immediately after the confirm redirect raced the async status flip inside `on-booking-created` — needed a poll helper (`waitForBookingStatus.ts`), same class of gap `waitForNotification.ts` already existed for.
- [x] Double-booking race condition — `app/e2e/doubleBookingRace.spec.ts`, API-level via `Promise.all` against `confirm`, per the recommendation below. Two real gotchas found: SvelteKit's CSRF check rejects Playwright's standalone `request` fixture without an explicit `Origin` header, and a success response is `type: 'redirect'` (the action always redirects), not `type: 'success'` as CLAUDE.md's generic fetch-action pattern would suggest.

## 3. Auth flows

- [x] Register → confirm → login — `app/e2e/registerConfirmLogin.spec.ts`
- [x] Redirect logic: unauthenticated → stays on `/login`; logged-in owner hitting `/login` → `/admin/dashboard`; logged-in customer → `/dashboard` — `app/e2e/authRedirectLogic.spec.ts`. **Found and fixed a real, live bug**: `(public)/+layout.server.ts` had its own separate, never-updated auth-route guard hardcoding `redirect(303, '/dashboard')`, which fired *before* login/register's own already-correct role-aware redirect ever got a chance to run — an already-logged-in owner hitting `/login` was dropped onto the customer dashboard. See PROJECT-LOG.md "Section 10.3" for the full story.
- [x] Forgot → reset → correct role dashboard (this exact bug shipped once — good regression test) — `app/e2e/forgotPasswordReset.spec.ts`, run against the owner role specifically since that's where the regression happened
- [x] Invite flow → set password → `/admin/dashboard` — `app/e2e/inviteFlow.spec.ts`
- [x] Route guards: customer blocked from `/admin/*` (real `403` + real `+error.svelte`, not a redirect), unauthenticated redirected with `redirectTo` honoured — covered by `authRedirectLogic.spec.ts`
- [x] Sign out clears session correctly — `app/e2e/signOut.spec.ts`. **Found a real, separate UX gap while writing this**: `/signout` works correctly, but nothing in the app actually links to it — no sign-out button anywhere in the customer or admin nav. Flagged, not fixed (feature gap, out of scope for a testing pass) — see `barbershop-build-steps.md`'s Pickup List.

## 4. Customer portal

- [ ] Dashboard: upcoming/past tabs
- [ ] Booking detail: view, cancel — and confirm cancellation correctly triggers the waitlist notify path
- [ ] Review submission: allowed only on completed bookings
- [ ] Account settings: profile + notification prefs persist
- [ ] Waitlist card: join, status/position, "Book now" routes to the right shop/service/date, leave waitlist
- [ ] Loyalty card: balance/log, redemption, and the cancellation-with-redeemed-points refund banner + button

## 5. Admin core & booking management

- [x] Dashboard: live-refresh via Realtime — `ownerDashboardRealtime.spec.ts`. Regression test for a real two-bugs-stacked issue (missing `supabase_realtime` publication membership, then a missing realtime auth-token sync silently dropping every event even once the publication was fixed) — see PROJECT-LOG.md "Admin Dashboard Realtime — Two Bugs Stacked, Not One". *(`ownerDashboard.spec.ts` separately covers dashboard-loads-with-content as P0 §5; today's-bookings/stats/alerts filters specifically still open.)*
- [ ] Bookings list: status/date/barber filters, contact reveal toggle
- [x] Booking detail: accept/reject transitions and their emails — `ownerAcceptBooking.spec.ts`/`ownerRejectBooking.spec.ts` (P0 §6/§7); complete/no-show still open
- [ ] Internal notes: add, persist, collapsed by default
- [ ] Notification history panel accuracy
- [ ] Manual booking entry (`/admin/bookings/new`): customer search (regression test — this broke once on a devalue-encoding gotcha), inline new-customer creation, Accepted/Completed status, optional notification checkbox, and confirm `created_by_staff` bookings don't double-fire the normal webhook emails
- [ ] CSV export: columns, filters, timezone formatting
- [ ] Weekly calendar: navigation, time positioning, status colour, column-count toggle

## 6. Services & schedule management

- [ ] Service CRUD incl. soft delete + confirmation modal
- [ ] Availability rules: split shifts, and actually reload after the debounced auto-save to confirm it persisted (not just that the toast appeared)
- [ ] Blocked slots: one-off, range, recurring with expiry alerts
- [ ] `get-available-slots` correctness against rules + blocks + bookings, including the mixed-duration slot-grid-jump fix — this was a real shipped bug, worth a dedicated regression test with adjacent bookings of different durations

## 7. Shop settings

- [ ] Booking preferences: window days, buffer minutes, auto-accept — persist correctly
- [ ] Branding: colour pickers (regression test for the Pickr hex-regex hijack bug specifically — type toward a 6-digit hex and confirm it doesn't get hijacked mid-type), live contrast checker, soft-save bypass
- [ ] Notifications: loyalty-tier toggle persists; stays visible-but-disabled (not hidden) when loyalty is off
- [ ] Waitlist: toggle + FIFO/broadcast — regression test the "disabled radio omitted from FormData" bug specifically (toggle off, save, confirm no validation error)
- [ ] Display settings: confirm the coming-soon items render disabled, not clickable

## 8. Reviews, loyalty, discounts, analytics

- [ ] Public reviews page shows only shop-visible reviews
- [ ] Admin visibility toggle
- [ ] Loyalty: earn on completion, manual adjust, redemption (admin + customer), tier-crossing email fires exactly once per newly-crossed tier
- [ ] Discount codes: CRUD, expiry, usage limits, correct amount applied
- [ ] Analytics: range selector, stat cards, all 5 charts render with seeded data, loyalty stats conditional on loyalty being enabled

## 9. Multi-tenancy & security (easy to under-test, high value)

- [ ] RLS isolation: shop A's admin cannot read shop B's bookings/customers/settings via UI or direct API calls
- [ ] Cross-shop customer identity isolation — you've already hit and fixed a bug in this area, strong regression candidate
- [ ] Admin routes genuinely blocked for customers/guests, not just hidden in the UI
- [ ] Edge functions reject unauthenticated/unauthorised calls where they should

## 10. Nav & responsive regression set

- [ ] Admin nav dropdowns: open/close, active-state highlighting, outside-click-to-close, mobile hamburger overlay at the 1024px boundary
- [ ] Standard viewport matrix, reused across all responsive assertions rather than picked fresh per test: **1280 / 1024 / 834 / 768 / 390px** — the same set you already used for manual verification

---

## 11. Everything else worth considering

### Dead links, 404s, broken `<a>` tags
- [ ] A link-crawler test: from the sitemap + nav, follow every internal `<a href>` (once per role — public, customer, admin) and assert every response is `<400`
- [x] Confirm a real, styled `+error.svelte` exists for unmatched routes — confirmed 2026-08-29 as a side effect of `authRedirectLogic.spec.ts` (a real 403/404/500-aware error page exists at `src/routes/+error.svelte`). Not yet tested for the unmatched-route (404) case specifically, only 403.
- [x] The known missing `favicon.png` — fixed 2026-08-26 (real favicon.io asset set, full `<link>` set in `app.html` — see PROJECT-LOG.md "SEO review, favicon, and vertical-expansion decision"). Still worth a regression test to catch it 404ing again.
- [ ] `snips-test`'s public pages are deliberately excluded from the sitemap but should still return 200, not 404 — test that distinction, don't accidentally assert it's unreachable

### SEO
- [ ] Every public page has a unique `<title>` and meta description *(meta descriptions/canonical/OG/Twitter tags added 2026-08-26 to `/`, `/book/[slug]`, `/reviews/[slug]` — see PROJECT-LOG.md — but not yet covered by a test)*
- [ ] `sitemap.xml`: valid XML, only active shops, excludes `snips-test`, includes `/`, `/book/{slug}`, `/reviews/{slug}` *(`<lastmod>` also added 2026-08-26; still no test)*
- [ ] `robots.txt`: test the deployed file directly, not just the code that generates it
- [ ] Consider `<meta name="robots" content="noindex">` (or an `X-Robots-Tag`) on customer/admin/auth pages as defense-in-depth — `robots.txt` stops crawling, not indexing of a page linked from elsewhere (e.g. an emailed link that ends up somewhere public)
- [ ] Open Graph / Twitter card tags on shop booking pages — magic links, waitlist "book now" links and review links all get shared, and currently likely render as a bare URL with no preview
- [ ] Structured data (`LocalBusiness`/`Service` schema) on public shop pages isn't built yet but would genuinely help local search for barbershops/salons — worth a backlog item, not a test. Blocked on shop address data (see `barbershop-build-steps.md`'s Pickup List).

### Headers
- [ ] No security headers (CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Strict-Transport-Security`) are mentioned anywhere in CLAUDE.md — check what Netlify sets by default, add a `netlify.toml`/`_headers` file if needed, then assert them
- [ ] Cache-control on static assets vs dynamic pages

### Analytics & consent
- [ ] `CookieConsent.svelte` exists as a component, but per the go-live notes, GA and Contentsquare are static `<script>` tags in `app.html` with **no consent or environment gating** — they fire on local dev and previews too. Worth testing whether the consent banner actually blocks them, and worth resolving independently of testing if GDPR compliance matters for your client sites — right now it looks like tracking fires regardless of what the banner shows. *(Confirmed still firing during every local Playwright run too — see PROJECT-LOG.md "Playwright Setup".)*

### Accessibility
- [ ] `@axe-core/playwright` pass across public, customer, and admin pages
- [ ] The branding page's own WCAG contrast checker is worth testing in both directions — warns on bad contrast, silent on good contrast, bypass control works
- [ ] Keyboard navigation / focus states — Section 11.5 already has this as a manual pass; Playwright can automate a meaningful chunk of it *(Partly started 2026-11-30: `nativeDialogs.spec.ts` covers Esc-to-close and focus return for `Modal` and the booking month calendar; `formsAndA11y.spec.ts` covers the admin table scroll regions being keyboard-focusable, `Toggle`'s switch role, and `Input`'s `aria-invalid` lifecycle. Nav, focus-ring visibility and full tab order still untested.)*

### Performance
- [ ] Lighthouse CI (or Playwright tracing) on the landing page and public booking flow specifically — these are the pages a prospective customer hits with zero investment in your product yet
- [ ] The unconditional GA/Hotjar load is adding weight on every environment, not just prod, worth factoring into any perf baseline

### Cross-browser
- [ ] Playwright projects for Chromium, Firefox, WebKit at minimum, given real customers will book from whatever device they have

### Visual regression (optional, later)
- [ ] Screenshot diffing for branding output, dark-themed email rendering, and nav at each breakpoint — Playwright's `toHaveScreenshot()` is enough to start; Percy/Chromatic only if you want stronger coverage than that

### Doesn't fit in Playwright at all
- [ ] Cron-driven functions (`send-reminders`, `expire-pending`, `expire-waitlist`, `extend-recurring-blocks`) need a separate small test suite that invokes each function directly against test data — a browser can't trigger a cron
- [ ] The double-booking concurrency test (§2) is really an API test wearing a UI-test disguise — script it as two concurrent HTTP calls, not two browser tabs *(already proved manually once — see PROJECT-LOG.md "Booking Auto-Accept & Double-Booking Race Fix" — just not automated as a repeatable test yet)*
