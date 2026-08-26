# CLAUDE.md — Jottem Project Conventions

This file instructs AI agents and coding assistants on the conventions, patterns and structure used in this project. Always follow these rules when generating or editing code.

---

## Project Structure

```
snips/
  app/                        ← SvelteKit frontend
    src/
      lib/
        components/
          ui/                 ← Shared UI primitives (Button, Input, Modal, Toast, Badge, ComingSoon, CookieConsent, Toggle)
          booking/            ← Booking flow specific components
          admin/              ← Admin dashboard specific components (ColourRow, settings/ — BookingPreferences, LoyaltyPoints, Waitlist, Notifications, DisplaySettings, Branding)
          charts/             ← Reusable Chart.js chart components (LineChart, BarChart, RingChart)
          landing/            ← Marketing / landing page components (Hero, Nav, Footer, Button)
          layout/             ← App shell components (Nav — shared admin nav)
        server/               ← Server-only Supabase clients (never imported in browser code)
        utils/                ← Shared utility/helper functions
      routes/
        (public)/             ← Unauthenticated pages (landing, login, register, booking flow)
        (customer)/           ← Authenticated customer pages (dashboard, bookings, account)
        (admin)/
          admin/              ← Admin pages live under /admin/* URL prefix
      app.css                 ← Global styles and CSS custom properties only
      app.d.ts                ← Global TypeScript declarations
      hooks.server.ts         ← Server hooks (Supabase session handling)
  supabase/
    migrations/               ← Numbered SQL migration files
    functions/                ← Supabase Edge Functions (Deno/TypeScript)
      _shared/                ← Shared helpers imported by edge functions
```

---

## Framework & Language

- **SvelteKit** with **Svelte 5** — always use Svelte 5 runes syntax
- **TypeScript** throughout — no plain `.js` files
- **Deno** runtime in Edge Functions — use ESM imports from `https://esm.sh/`

---

## Svelte 5 Rules

Always use runes syntax. Never use legacy Svelte 4 syntax.

```svelte
<!-- ✅ Correct — Svelte 5 -->
let { value, children } = $props()
let count = $state(0)
let doubled = $derived(count * 2)
let label = $derived.by(() => (count > 1 ? 'items' : 'item'))
{@render children()}

<!-- ❌ Wrong — Svelte 4 legacy -->
export let value
$: doubled = count * 2
<slot />
```

- Use `$props()` instead of `export let`
- Use `$state()` instead of `let` for reactive variables
- Use `$derived(expr)` for simple derived values; use `$derived.by(() => { ... })` for multi-line or conditional logic
- Use `$effect(() => { ... })` for side effects that must run when reactive state changes (e.g. syncing a derived value to a `$bindable` prop). Keep effects minimal — prefer `$derived` where possible
- Use `{@render children()}` instead of `<slot />`
- Use `onclick` not `on:click` for event handlers
- Use `export type Foo = { ... }` to export TypeScript types from a `.svelte` file — this is fine. The banned pattern is `export let` for props
- **Never destructure `data` at the top of a page component.** Always reference `data.x` directly in the template. Destructuring (`const { booking } = data`) copies the value at mount and breaks reactivity when SvelteKit updates `data` during same-route navigation (e.g. `/admin/bookings/[id]` → another `[id]`).

---

## Component Conventions

### File Naming
- Components are **PascalCase**: `Button.svelte`, `BookingCard.svelte`
- Route files follow SvelteKit convention: `+page.svelte`, `+layout.svelte`, `+page.server.ts`
- Utility files are **camelCase**: `formatDate.ts`, `supabase.ts`

### Component Structure
Always in this order:
1. `<script lang="ts">` block
2. HTML template
3. `<style>` block

```svelte
<script lang="ts">
  // 1. Type definitions / exported types first
  // 2. Props via $props()
  // 3. State via $state()
  // 4. Derived values via $derived() / $derived.by()
  // 5. Effects via $effect()
  // 6. Functions
</script>

<!-- template -->

<style>
  /* scoped styles */
</style>
```

### Props Typing
Always explicitly type props:

```typescript
// ✅ Correct
let {
  label,
  value = $bindable(''),
  disabled = false,
}: {
  label: string
  value?: string
  disabled?: boolean
} = $props()
```

---

## CSS & Styling Conventions

### No Tailwind
This project does **not** use Tailwind CSS. Do not add Tailwind classes or install Tailwind packages.

### CSS Custom Properties
All design tokens live in `src/app.css` as CSS custom properties under `:root`. Always use these variables — never hardcode colours, spacing, or font sizes.

```css
/* ✅ Correct */
color: var(--color-text);
padding: var(--space-4);
border-radius: var(--radius-md);

/* ✅ Nested CSS is fine */
.card {
  background: var(--color-surface);
  
  &:hover {
    background: var(--color-surface-hover);
  }
  
  &__header {
    padding: var(--space-4);
  }
}

/* ❌ Wrong */
color: #18181b;
padding: 16px;
border-radius: 8px;
```

### Available CSS Variables

**Colours**
```
--color-primary, --color-primary-hover, --color-accent
--color-bg, --color-surface, --color-surface-hover, --color-border
--color-text, --color-text-muted, --color-text-subtle
```

**Status colours** (each has `-bg` and `-text` variant)
```
--color-pending-bg / --color-pending-text
--color-accepted-bg / --color-accepted-text
--color-rejected-bg / --color-rejected-text
--color-cancelled-bg / --color-cancelled-text
--color-completed-bg / --color-completed-text
--color-noshow-bg / --color-noshow-text
```

**Spacing:** `--space-1` through `--space-12`

**Border radius:** `--radius-sm`, `--radius-md`, `--radius-lg`, `--radius-xl`, `--radius-full`

**Shadows:** `--shadow-sm`, `--shadow-md`, `--shadow-lg`

**Typography:** `--font-sans`, `--font-size-xs` through `--font-size-3xl`

**Transitions:** `--transition`

### BEM-style Class Naming
Use BEM (Block Element Modifier) naming for component classes:

```css
/* Block */
.card { }

/* Element */
.card__header { }
.card__body { }
.card__footer { }

/* Modifier */
.card--featured { }
.btn--primary { }
.btn--sm { }
```

### Scoped vs Global Styles
- Component-specific styles go in the component's `<style>` block (Svelte scopes these automatically)
- Only truly global styles (resets, typography, CSS variables) go in `app.css`
- Never use `:global()` unless absolutely necessary

---

## Supabase Conventions

### Shared Server Utilities

Reusable server-only helpers live in `$lib/server/`. Use these instead of inlining the same logic across route files:

| File | Purpose |
|---|---|
| `resolveCustomer.ts` | Find-or-create a customer row by `shop_id` + `email`. Patches `user_id` onto an existing row when an auth account is present. Used in the booking creation flow. |
| `resolveChair.ts` | Returns a chair id for a barber/shop: prefers the barber's assigned chair, falls back to any active shop chair. Returns `null` if none found. |
| `getRole.ts` | Fetches the `user_roles` row for the current user — used in admin route guards. |
| `getExpiringRecurrences.ts` | Returns one representative row per recurring blocked-slot series that expires within 30 days. Used by both the admin dashboard and blocked-slots load functions. |
| `createManualBooking.ts` | Creates one staff-entered booking (Step 8.11). Single booking in/out, no shared state — controls notification purely via insert status + an optional follow-up UPDATE, reusing the `on-booking-created`/`on-booking-updated` webhooks unchanged rather than duplicating email logic. |
| `getDayAgenda.ts` | Read-only agenda (existing bookings + blocked slots) for one barber's calendar day — used by the manual-entry date picker for context. Single-date primitive, deliberately reusable per-occurrence for a future recurring-booking flow. |

`$lib/utils/london.ts` (not server-only, since it's pure date/time math) holds `londonOffset`/`londonDateTimeToIso`/`londonDayBounds` — extracted Step 8.11 after a third call site needed the same Europe/London offset-probing logic previously duplicated in `admin/analytics/+page.server.ts` and `admin/bookings/+page.server.ts`.

**Customer lookup — two distinct patterns, do not conflate:**

- **Booking creation** (`resolveCustomer`): scoped by `shop_id` + `email`. A customer can exist at multiple shops with the same email — the shop scope is intentional.
- **Auth-linked page loads** (dashboard, booking detail, account): query by `user_id` first via `locals.supabase`, then fall back to `email` via the admin client, patching `user_id` on the row for future lookups. No `shop_id` constraint — these are finding the logged-in user's own record.

### Client Usage
Always use the correct client for the context:

```typescript
// In +page.svelte or browser code — uses anon key, respects RLS
import { createSupabaseBrowserClient } from '$lib/supabase'
const supabase = createSupabaseBrowserClient()

// In +page.server.ts, +layout.server.ts, form actions — uses anon key + user session
const supabase = event.locals.supabase

// In server code that needs to bypass RLS (use sparingly)
import { createSupabaseAdminClient } from '$lib/server/supabase'
const supabase = createSupabaseAdminClient()
```

### Query Patterns
Always handle errors explicitly:

```typescript
// ✅ Correct
const { data, error } = await supabase.from('bookings').select('*')
if (error) throw error

// ❌ Wrong — ignoring the error
const { data } = await supabase.from('bookings').select('*')
```

### Type Safety
Use Supabase's generated types where available. When querying with `.select()`, type the response explicitly if the generated types aren't sufficient.

---

## Routing Conventions

| Route group | URL prefix | Purpose |
|---|---|---|
| `(public)` | `/` | No auth required |
| `(customer)` | `/dashboard`, `/bookings`, etc. | Requires customer auth |
| `(admin)` | `/admin/*` | Requires owner/staff auth |

- Always use `redirect(303, ...)` for auth redirects in server load functions
- Always use `error(403, ...)` for permission errors
- Never do auth checks in `+page.svelte` — always in `+page.server.ts` or `+layout.server.ts`

---

## SvelteKit Patterns

### Calling form actions via fetch (no `use:enhance`)

When you need to call a form action manually from client-side JS (e.g. debounced saves, programmatic submissions), send the `x-sveltekit-action: true` header. SvelteKit will return a JSON response instead of a redirect:

```typescript
const response = await fetch('?/myAction', {
  method: 'POST',
  body: new FormData(formElement),
  headers: { 'x-sveltekit-action': 'true' },
})

const result = await response.json() as {
  type: 'success' | 'failure' | 'redirect'
  data?: Record<string, unknown>
}

if (result.type === 'success') { /* ... */ }
else { /* result.data contains the fail() payload */ }
```

Without this header, successful actions return a 303 redirect which `fetch` follows silently and you lose the action data.

### Pre-submit validation with `use:enhance`

To intercept a form submission before it reaches the server (e.g. a contrast warning), use the `cancel()` callback inside the enhance function. Call `formEl.requestSubmit()` to re-trigger the submit event once the user confirms:

```typescript
let formEl: HTMLFormElement | null = null
let showWarning = $state(false)
let bypass = $state(false)
```

```svelte
<form bind:this={formEl} method="POST" use:enhance={({ cancel }) => {
  if (!bypass && someConditionFails) {
    cancel()
    showWarning = true
    return
  }
  bypass = false
  // ... return async ({ update }) => { ... }
}}>
```

```svelte
<!-- "Confirm" button in the warning UI -->
<button onclick={() => { bypass = true; formEl?.requestSubmit() }}>Confirm</button>
```

`cancel()` prevents both the HTTP request and the SvelteKit navigation. `requestSubmit()` fires a new `submit` event which `use:enhance` catches again.

### Non-reactive DOM refs in loops

When you need element references inside `{#each}` but don't need reactivity on the refs themselves, use a plain object (not `$state`) with `bind:this`:

```typescript
const formRefs: Record<string, HTMLFormElement | null> = {}
```

```svelte
<form bind:this={formRefs[`${item.id}`]}>...</form>
```

Read the refs inside callbacks (e.g. `setTimeout`, event handlers) — they'll be populated by the time any user-triggered async code runs.

---

## Edge Functions (Supabase)

- Runtime: **Deno** — use `Deno.env.get()` for environment variables
- Imports: ESM from `https://esm.sh/` or relative `../` imports
- Always wrap the handler body in `try/catch` and return a proper error response
- Always return `new Response(JSON.stringify(...), { headers: { 'Content-Type': 'application/json' } })`
- Shared utilities live in `supabase/functions/_shared/` and are imported with `../`

---

## Database Conventions

- Primary keys: `uuid` using `gen_random_uuid()` — never `uuid_generate_v4()`
- Timestamps: always `timestamptz` — never `timestamp`
- Prices/money: stored as **integer pence** (e.g. 1500 = £15.00) — never floats
- Status enums: enforced with `check` constraints on the column
- All tables have RLS enabled — never disable RLS
- Migration files are numbered sequentially and grouped logically

---

## TypeScript Conventions

- Always use `type` imports: `import type { ... }`
- Avoid `any` — use `unknown` and narrow the type, or define a proper interface
- Export types from the file they are defined in
- Use `interface` for object shapes, `type` for unions and aliases

---

## File Organisation Rules

- One component per file
- Keep files under ~150 lines — split into sub-components if longer
- Co-locate a component's types with the component itself
- Do not import server-only modules (`$lib/server/*`) in client-side code or `.svelte` files

---

## Linting Rules

The automated PR checker enforces these. Violations will fail the check.

### Always `return redirect(...)`
Never call `redirect()` bare — the linter cannot see that it throws and flags the function as missing a return value (JS-0045):

```typescript
// ✅ Correct
return redirect(303, '/admin/somewhere')

// ❌ Wrong — triggers JS-0045
redirect(303, '/admin/somewhere')
```

### Use template literals for string interpolation
Never use `+` to concatenate a variable into a string — use template literals (JS-0246):

```typescript
// ✅ Correct
const d = new Date(`${endDate}T23:59:59`)

// ❌ Wrong — triggers JS-0246
const d = new Date(endDate + 'T23:59:59')
```

### Don't mark a function `async` if it has no top-level `await` (JS-0116)
The most common shape is a shorthand action delegate — omit `async` when the wrapper itself has no `await`:

```typescript
// ✅ Correct
createFoo: ({ request, locals }) => runCreateFoo(request, locals, false),

// ❌ Wrong — triggers JS-0116
createFoo: async ({ request, locals }) => runCreateFoo(request, locals, false),
```

**Gotcha:** this also fires when the only `await`s are inside a *nested* function — the outer function still has none of its own. Found in `hooks.server.ts`'s `supabaseHandle`, which was `async` but its only `await` calls lived inside `event.locals.safeGetSession`, a separate async closure defined inside it:

```typescript
// ❌ Wrong — triggers JS-0116, even though the file clearly has awaits in it
const supabaseHandle: Handle = async ({ event, resolve }) => {
  event.locals.safeGetSession = async () => {
    const { data } = await event.locals.supabase.auth.getSession() // await lives here...
    return data
  }
  return resolve(event) // ...not here, so the outer function has none of its own
}

// ✅ Correct — resolve() already returns a Promise, so `return`ing it directly works fine without async/await
const supabaseHandle: Handle = ({ event, resolve }) => {
  event.locals.safeGetSession = async () => {
    const { data } = await event.locals.supabase.auth.getSession()
    return data
  }
  return resolve(event)
}
```

### Use named imports, not `import * as X` (JS-C1003)
Import the specific functions/values actually used instead of a namespace import — applies in Edge Functions too, not just app code:

```typescript
// ✅ Correct
import { init, captureException, flush } from "npm:@sentry/deno@^8";
init({ dsn, ... });

// ❌ Wrong — triggers JS-C1003
import * as Sentry from "npm:@sentry/deno@^8";
Sentry.init({ dsn, ... });
```

**Gotcha:** watch for naming collisions when a local helper wants the same name as an import — alias the import rather than the local one, since the local name is usually more meaningful in context. `_shared/sentry.ts`'s own local `init()` wrapper collided with the SDK's own `init` export; fixed by aliasing the import (`import { init as sentryInit, ... }`) and keeping the local wrapper named `init`.

### Keep cyclomatic complexity low (JS-R1005)
Functions with many branches (> ~15 decision points) are flagged as very-high risk. When an action handler grows complex, split it: one function for auth + validation + lookup, separate helpers for each logical path (e.g. `applySingleUpdate` / `applyFutureUpdate`). The dispatcher stays simple; each helper handles one case.

### No explicit `any` (JS-0323)
Define a proper `interface`/`type` instead of annotating with `any` — this applies in Edge Functions too, not just app code:

```typescript
// ✅ Correct
interface BookingWebhookRecord {
  id: string
  status: string
  customer_id: string
}
function handle(booking: BookingWebhookRecord) { ... }

// ❌ Wrong — triggers JS-0323
function handle(booking: any) { ... }
```

**Gotcha:** `// deno-lint-ignore no-explicit-any` does **not** suppress this. The automated PR checker is a separate linter (DeepSource) from Deno's own — a deno-lint pragma has no effect on it. Found in `on-booking-updated/index.ts`, which had six `any` usages each wrapped in a `deno-lint-ignore` comment that did nothing to stop the PR checker flagging them; fixed by replacing them with real interfaces (`BookingWebhookRecord`, `FullBooking`, `LoyaltyTier`) and a bare `SupabaseClient` (no `<any, any, any>` generic args).

---

## What NOT to Do

- ❌ Do not use Tailwind classes
- ❌ Do not use `export let` for props (Svelte 4 syntax) — use `$props()`. `export type` is fine
- ❌ Do not use `<slot />` (use `{@render children()}`)
- ❌ Do not use `on:click` (use `onclick`)
- ❌ Do not hardcode colours or spacing — use CSS variables
- ❌ Do not use `uuid_generate_v4()` in SQL — use `gen_random_uuid()`
- ❌ Do not store prices as floats — use integer pence
- ❌ Do not skip error handling on Supabase queries
- ❌ Do not do auth checks in `.svelte` files — use server load functions
- ❌ Do not import `$lib/server/*` in browser/component files
- ❌ Do not destructure `data` from `$props()` in page components — reference `data.x` directly so same-route navigations re-render correctly
- ❌ Do not call bare `redirect()` — always `return redirect(...)` (JS-0045)
- ❌ Do not use `+` for string interpolation — always use template literals (JS-0246)
- ❌ Do not mark a function `async` if it has no top-level `await` of its own — including when the only `await`s are inside a nested closure (JS-0116)
- ❌ Do not use `import * as X` — import the specific named exports actually used (JS-C1003)
- ❌ Do not use `any` type annotations — define a proper interface/type instead. A `deno-lint-ignore no-explicit-any` comment does not suppress this in the PR checker (JS-0323)
- ❌ Do not change `?.` accessors to `[0]?.` on Supabase join fields to fix TypeScript errors — this breaks many-to-one joins at runtime. Add `as unknown as T | null` casts instead (see "Supabase TypeScript Join Types" section)
- ❌ Do not use `email_enabled` as a column name on `customer_notification_preferences` — the correct columns are `email_confirmations` and `email_reminders`

---

## Deployment

This project is hosted on **Netlify** — not Vercel. Apply this everywhere hosting choices are relevant.

- SvelteKit adapter: **`@sveltejs/adapter-netlify`** — never `adapter-vercel` or `adapter-auto`
- Config lives in `netlify.toml` at the repo root (publish dir, build command, edge function settings)
- Environment variables are set in the Netlify dashboard (or `netlify.toml` for non-secret values)
- Netlify serves SvelteKit SSR via Netlify Functions (Node) — no edge runtime unless explicitly opted in
- Do not generate or reference any Vercel config (`vercel.json`, `VERCEL_*` env vars, Vercel-specific APIs)

---

## Current Build Status

Steps completed through build checklist:

- [x] 1–5 — Foundation, booking flow, admin core, customer portal
- [x] 6.1 Service CRUD
- [x] 6.2 Availability rules (per barber, per day of week, split shifts)
- [x] 6.3 Blocked slots UI (one-off full day, custom range, recurring breaks, expiry alerts, auto-extend cron)
- [x] 6.4 Shop settings — UI complete (booking preferences form, branding section with contrast checker)
- [x] 7.1 Resend account configured; shared `sendEmail` helper at `supabase/functions/_shared/sendEmail.ts`
- [x] 7.2 All 7 email templates built in `supabase/functions/_templates/`
- [x] 7.3 Templates wired to `on-booking-created` and `on-booking-updated` edge functions
- [x] 7.4 24hr reminder cron (`send-reminders`) with deduplication via `notification_log`
- [x] 7.5 Notification log recording; admin booking detail page shows notification history panel
- [x] 8.1 Reviews display (public page + admin visibility toggle)
- [x] 8.2 Loyalty points tracking — earn on `booking_completed`, admin manual adjust, reward tiers (CRUD in settings), redemption on admin booking detail + customer detail pages, customer dashboard points card with log; amber/green/red colour distinction in log. Refund policy: manual admin-triggered refund on cancellation, automatic refund on rejection (see "Loyalty Points Refund Policy" below)
- [x] 8.3 Discount codes (CRUD + validation at booking)
- [x] 8.4 Analytics dashboard — `/admin/analytics`. Range selector (last 7/30/90 days, all time, custom date range). 10 stat cards (+ 2 loyalty when enabled). 5 Chart.js charts: bookings over time (line), revenue over time (line), popular services (horizontal bar), booking breakdown (ring), customer retention (ring). Chart components extracted to `$lib/components/charts/` (LineChart, BarChart, RingChart). Nav link added.
- [x] 8.5 Weekly calendar view — `/admin/calendar`. Week-at-a-glance grid with prev/next navigation. Bookings positioned by start time using `px/min` scaling; colour-coded by status. Configurable column count (1/3/5/7 days). Shows `earliestStart`/`latestEnd` from availability rules.
- [x] 8.6 CSV export of bookings — GET `/admin/bookings/export`. Accepts `status`, `from`, `to` query params matching current bookings filter state. 18-column CSV with London-timezone date formatting and proper cell escaping. Export CSV button sits at the right end of the bookings page filter bar.
- [x] 8.7 Waitlist feature end-to-end — admin settings toggle + mode, customer join flow on the booking page, customer dashboard view (with "Book now" button), `notifyWaitlist` shared helper wired into `on-booking-updated` on cancel/reject, full `notified`↔`booked` status lifecycle, admin management page (`/admin/waitlist`), and the `expire-waitlist` daily cron. Also fixed a real, separate bug in `get-available-slots`' slot-finding algorithm found while testing this. See "Waitlist (Step 8.7)" below for full details, including the deployment, algorithm, and data gotchas hit along the way.
- [x] 8.8 Mobile-optimised colour picker for branding settings — native `<input type="color">` replaced with Pickr (nano theme) in `ColourRow.svelte`. See "Colour Picker (Pickr)" below.
- [x] 8.9 Loyalty tier–reached email notification & admin notification channel settings panel — `loyaltyTierReached.ts` template, `/admin/settings` "Notifications" section (with SMS/WhatsApp `ComingSoon` placeholders and a status pill on the Loyalty Points panel), and the actual `on-booking-updated` tier-crossing check. Also fixed two bugs found along the way: `reviewInvite`'s dead `/review/{id}` link, and the never-wired `notification_log.brevo_message_id` (renamed to `resend_message_id` and now populated). See "Loyalty Tier–Reached Notification (Step 8.9)" and "Resend Message ID Tracking" below.
- [x] 8.10 Admin nav condensed into grouped dropdowns ("Insights": Analytics/Reviews; "Manage": Discount Codes/Services/Schedule/Blocked Slots/Settings) + responsive mobile hamburger menu at a single `1024px` breakpoint. See "Admin Nav — Grouped Dropdowns & Mobile Menu (Step 8.10)" below.
- [x] 8.11 Manual booking entry — `/admin/bookings/new` lets staff create a booking directly (walk-ins, phone bookings), status Accepted/Completed, optional notification, no availability-engine reuse (free time entry + read-only day agenda), full webhook-reuse design (no new email code). See "Manual Booking Entry (Step 8.11)" below.
- [ ] 9+ — Onboarding flow (approach decision, build, pre-launch security review of that path)
- [ ] 10+ — Automated testing (Playwright) — **in progress**. `jottem-staging` Supabase project provisioned and fully verified (see "Staging Environment" below); Playwright installed and configured (10.1 done); P0 critical-journey tests 6 of 8 green (guest booking, signed-in customer booking, owner dashboard, owner accept, owner reject — remaining: register→confirm→login, magic-link login, forgot-password→reset→correct-role-dashboard); CI/GitHub Actions wiring not yet started. See "Playwright Setup (Section 10.1)" below.
- [ ] 11+ — Code tidy-up & pre-launch polish
- [ ] 12+ — Multi-barber expansion
- [ ] 13+ — Payments (Stripe)

Section 8 is complete (8.1–8.11). Sections 9–11 (Onboarding Flow, Automated Testing, Code Tidy-Up & Pre-Launch Polish) were added 2026-08-21, ahead of the previously-next multi-barber expansion work — see `barbershop-build-steps.md` for full detail. Old Section 9 (Multi-Barber Expansion) and Section 10 (Payments) are renumbered 12 and 13 accordingly. Next up: Section 10 (Playwright test automation) — decided 2026-08-25, motivated directly by how much interlocking webhook/status logic in this app currently has no repeatable test coverage. Section 9.1 (decide onboarding approach) is largely already resolved in practice (standardised on the hardened Supabase Invite flow — see "Auth Flow Hardening, Continued" below) even though the checklist doesn't formally mark it done. A deferred admin "manual add to waitlist" enhancement also remains raised but not scheduled.

**FBE demo seed data (branch `feature/bookingAutoAccept`, 2026-08-21):** `supabase/FBE_Seed.sql` + `FBE_Seed_Reverse.sql` (repo root of `supabase/`, not `supabase/migrations/`) populate a real, already-onboarded live client's shop with 8 fixed-UUID guest customers and ~4 weeks of realistic bookings (7 days back, 21 forward), so the client has something to look at before go-live. Only needs the shop's `id` filled into a placeholder — barber, chair, active services, and working hours are all resolved live from the shop's own data, not hardcoded. Wraps the insert in a transaction with `DISABLE TRIGGER USER`/`ENABLE TRIGGER USER` on `bookings` specifically to stop the real `on-booking-created` webhook from emailing the real owner a "new booking request" alert for every seeded row — found this the hard way by reading what that webhook actually does before running anything. Reverse script deletes by the fixed customer ids only, no input needed. Full rationale in the files' own header comments.

**Auto-accept + double-booking race fix (branch `feature/bookingAutoAccept`, 2026-08-21):** `auto_accept` had a real backend (on-booking-created already checked it) but no admin control — the settings toggle was a hardcoded disabled "coming soon" stub, and `updatePreferences` never wrote the column. Wired up properly (toggle, action, persisted), and fixed a real bug found while doing it: auto-accept shops were sending customers *two* emails seconds apart (the "request received" confirmation, immediately followed by "accepted" from the status-update webhook) — confirmation email/log is now skipped whenever `auto_accept` is on. Separately, and more seriously: a live concurrency test (two simultaneous guest bookings for the identical slot) proved the "no double-booking" guard rail didn't actually hold — `enforce_booking_no_overlap`'s plain `SELECT EXISTS` check isn't race-safe under READ COMMITTED, and the `create_booking()` advisory-lock function built to close that gap was never called by the app. Fixed with a GiST exclusion constraint (`bookings_no_overlap`, migration `20260821000000_bookings_no_overlap_exclusion.sql`) that makes it physically impossible regardless of code path, plus a friendlier 409 in the booking `confirm` action when it fires. Re-ran the identical concurrent test afterward — one booking succeeded, the other got a clean rejection. See "Booking Auto-Accept & Double-Booking Race Fix" below for full detail.

**Refinement pass (branch `feature/refinement-tidy-up`, ongoing):** working through already-built features for UI/UX and maintainability cleanups ahead of the multi-barber expansion phase (now Section 12), rather than new build-checklist steps. First change: `/admin/settings` split from one 1540-line `+page.svelte` into six panel components — see "Admin Settings Page — Componentised (Refinement Pass)" below.

**Go-live prep (same branch, 2026-08-17 → 2026-08-18):** first real client onboarding is imminent (a friend, tolerant of rough edges). Renamed the whole platform "Snips" → "Jottem", stood up the real production domain (`jottem.co.uk`) and a properly verified sending subdomain (`mail.jottem.co.uk`) for Resend, added analytics (Google Analytics + Contentsquare), wired Sentry error monitoring across both the app and every edge function, and replaced the placeholder `robots.txt` with a real one plus a dynamically-generated `sitemap.xml`. See "Production Domain & Email Setup — Go-Live Prep" and "Error Monitoring — Sentry (Go-Live Prep)" below for full detail.

**Password reset hardening (branch `release/password-reset-issues`, 2026-08-19):** the first real customer hit a broken password-reset flow the day after go-live (reset emails pointing at `localhost`) — turned into a full audit and fix of both Supabase Auth email flows. Fixed the Auth dashboard's stale Site URL/Redirect URLs, wired custom SMTP (Resend) so Auth emails stop using Supabase's non-production built-in mailer, restyled the reset-password template to match the brand, and found + fixed a real cross-device PKCE bug that broke reset for any user who requested the email on one device and opened it on another (the most likely real-world case for "forgot password"). Verified end-to-end on a real phone. See "Auth Email Flows — Password Reset Hardening" below for full detail.

**Auth flow hardening, continued (same branch, 2026-08-19):** signup confirmation and Supabase's Invite flow are now hardened the same way, through the same shared `/auth/confirm` route. Also traced and fixed the real root cause of a live onboarding incident (the first onboarded shop owner couldn't reach `/account`): `login`/`reset-password` redirected every user to the customer `/dashboard` regardless of role, with no `user_roles` check at all — a new `postAuthRedirectPath` helper now routes owners/staff to `/admin/dashboard` instead. Fixed a related `/account` bug along the way (missing email-fallback lookup — the same class of bug `/dashboard` already handled correctly). Triggered a decision on `onboarding.md`'s Step 1: standardised on Supabase's native Invite flow (now hardened) rather than the ad-hoc manual-add-plus-reset workaround that caused the incident. See "Auth Email Flows — Password Reset Hardening" below for full detail.

**Multi-shop customer identity fix, plus dead-code/secrets cleanup (same branch, 2026-08-19):** the `/account` investigation surfaced a deeper, platform-wide gap — every customer-area page assumed a person has at most one `customers` row across the whole platform, when the schema (deliberately) allows one row per shop. Fixed across `/dashboard`, `/account`, and both booking-detail pages via a new `resolveCustomerRows` helper. Separately, tracing an unexplained `snips`-named Supabase secret led to a full cleanup of the abandoned pre-Resend Brevo integration: deleted the dead `notify-waitlist` edge function (deployed but never called by anything), its source, its `config.toml` entry, and three secrets (`snips`, `BREVO_TEMPLATE_GUEST_BOOKING_LINK`, `BREVO_API_KEY`). See "Multi-Shop Customer Identity Fix" below for full detail.

**PR review fixes + coming-soon landing page (same branch, 2026-08-19):** two DeepSource findings from the automated PR checker fixed — a JS-0116 (`async` with no `await` of its own) in `login/+page.server.ts`'s `resolveRedirect`, and a JS-R1005 (cyclomatic complexity 38, "very-high" risk) in `dashboard/+page.server.ts`'s `load`, split into five focused helpers per the pattern already documented in "Linting Rules" below. Also replaced the root landing page (`(public)/+page.svelte`, previously a barely-styled placeholder) with a proper dark-themed "coming soon" page — wordmark, tagline, a `mailto:` contact link, a role-aware sign-in link, and a real `Footer.svelte` (previously an empty stub). See "Coming Soon Landing Page" below for full detail, including two broken-but-unused landing components it surfaced.

**SEO review, favicon, and vertical-expansion decision (branch `feature/PlaywrightTesting`, 2026-08-26, same session as the staging/Playwright work below):** ahead of starting Section 10, ran a quick SEO review of the public-facing pages and fixed the highest-value findings — meta descriptions, canonical links, and OG/Twitter tags on `/`, `/book/[slug]`, and `/reviews/[slug]`, plus `<lastmod>` on `sitemap.xml`. Installed a real favicon (replacing a 404'ing reference and an unused `.svg` stub) across the full standard `<link>` set. Also landed a real, scoped decision: Jottem is expanding beyond barbershops to other in-person appointment-based professionals (physios, nail technicians, dentists) — only the landing page copy was updated to match ("professionals" not "barbershops") since the wider `barbers`/`barber_id` rename across schema/RLS/edge functions/frontend is a large, separate piece of work needing its own plan, not an incidental find-and-replace. See "Next Session — Pick Up Here" below for the deferred structured-data/location-title SEO work and the vertical-expansion pickup item.

**Manual booking entry (branch `feature/ManualEntry`, 2026-08-25):** built `/admin/bookings/new` end-to-end — staff-created bookings with a free date/time picker (deliberately not reusing `get-available-slots`), a read-only day agenda for context, existing-customer search or inline new-customer creation, and Accepted/Completed status choice with an optional notification checkbox. Designed around reusing the existing `on-booking-created`/`on-booking-updated` webhooks unchanged rather than duplicating their email/loyalty logic, via a new `bookings.created_by_staff` flag and a deliberate insert-then-conditionally-update pattern. Found and fixed two real bugs via actual testing (a SvelteKit action-response devalue-encoding gotcha that broke customer search, and a CSS grid/flexbox `min-width: auto` overflow on mobile), and — while regression-testing it thoroughly against the live linked Supabase project — found and dropped a second stale artifact from the 2026-08-19 Brevo cleanup (a DB trigger still pointing at the deleted `notify-waitlist` function). Also closed out the long-pending "place one real e2e booking through the production domain" item, confirmed working by the user the same day. Full detail in "Manual Booking Entry (Step 8.11)" below.

### Staging Environment (`jottem-staging`, provisioned 2026-08-26)

Built ahead of Section 10 (Playwright), on the user's own instinct that testing schema/edge-function changes needs isolation from PRD independent of Playwright specifically — not just a `playwright-test` shop inside the live project, a genuinely separate Supabase project.

- **Project:** `jottem-staging`, ref `lezstcuwzbwoklibctim`, same org (`tvuncusfrgcwhdhkaiki`) and region (`eu-west-2`) as prod. Credentials (DB password, service role key) live in `app/.env.test.local` (gitignored) — **the DB password is unrecoverable if lost**, Supabase never shows it again. `app/.env.test` (committed — `.gitignore` already carved out an exception for it, apparently in anticipation of exactly this) holds the public-safe values: `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY`, `PUBLIC_APP_URL=http://localhost:4173`.
- **All 37 migrations applied fresh** via `supabase db push --project-ref lezstcuwzbwoklibctim --password ...` (kept `supabase link` pointed at prod throughout — used `--project-ref`/`--db-url` flags for every staging-targeted command instead of ever re-linking, specifically to avoid an ambiguous command landing on the wrong project).
- **Real gap found by doing this from scratch:** `pg_cron` and `pg_net` are both live on prod but were only ever enabled by hand via the Dashboard Extensions UI — no migration ever captured them. `db push` got 30 migrations in and hard-failed on `20260726000000_expire_waitlist_cron.sql` with `schema "cron" does not exist`. Unblocked staging directly (`create extension if not exists pg_cron;` / `pg_net;`, run as one-off queries, not migrations — `db query` can't run multi-statement SQL, has to be one statement per call), then added `20260826000000_enable_cron_and_net_extensions.sql` to close the gap in the ledger going forward — a safe no-op wherever the extensions already exist. **Pushed to prod** the same day, confirmed no-op there too.
- **Real near-miss caught during this:** `20260726000000_expire_waitlist_cron.sql` hardcodes prod's project URL *and* prod's anon key directly in the migration SQL (that's how it was written — it was only ever run against prod before now). Replaying it verbatim onto staging meant staging's `expire-waitlist` cron job would have fired against **prod's real edge function** on its next scheduled run. Caught before it could fire; the job was unscheduled and recreated pointing at staging's own URL/key.
- **Bigger, previously-unknown gap surfaced by the above:** only `expire-waitlist` has ever had a migration file. `send-reminders` and `expire-pending`'s `cron.job` entries exist on prod but were created entirely out-of-band (dashboard/`db query` workaround, same as other drift documented in "Migration Ledger Drift" above) — **no migration file has ever existed for either**. Recreated both directly on staging (correctly pointed at staging's own URL/key, matching prod's actual schedules: `send-reminders` `0 8 * * *` — note this is 8am UTC, not the 7am this file's "Notification System" section documents; `expire-pending` `0 * * * *`), but deliberately **did not** write portable migration files for them, since the existing hardcoded-URL/key pattern (see above) doesn't safely generalize across projects — writing one now would just reproduce the same near-miss for the next environment. Worth a real decision later: keep cron-job creation as a documented manual per-environment step, or refactor to pull the project URL/key from `vault.decrypted_secrets` so the same migration SQL is safely portable. Not done today — flagged, not fixed.
- **Edge functions:** all 9 real functions deployed to staging (`supabase functions deploy --project-ref lezstcuwzbwoklibctim`). Secrets set: `PUBLIC_APP_URL`/`SITE_URL` → `http://localhost:4173`; `RESEND_API_KEY` → a **dedicated staging key**, same `mail.jottem.co.uk` domain but independently created/revocable from the prod key (deliberate choice over reusing prod's key, discussed in chat — Resend has no built-in test/live key split, so isolation here is a choice, not a platform default). `SUPABASE_URL`/`SUPABASE_ANON_KEY`/`SUPABASE_SERVICE_ROLE_KEY` don't need setting — the platform auto-injects them per-project. Verified live via a real call to `test-resend-connection` targeting `delivered@resend.dev` — `{"success":true}`.
- **`SENTRY_DSN` deliberately left unset on staging** so test-run noise doesn't pollute the real `jottem-edge-functions` Sentry project.
- **The biggest gap of all: `on-booking-created`/`on-booking-updated` — the two triggers this entire notification system depends on — had never gone through a migration either, and unlike the cron jobs, this one couldn't be fixed with a `create extension`.** Both triggers use `supabase_functions.http_request(...)`, Supabase's Database Webhooks convenience function, which only exists as a **platform-managed schema** — not a real Postgres extension, not creatable via any SQL the user can run. It's normally provisioned automatically, but on `jottem-staging` it simply wasn't: both a raw SQL attempt and the dashboard's own "create webhook" UI hit the identical `schema "supabase_functions" does not exist` error, and a project restart didn't fix it. This is a genuine platform-side provisioning gap, not a config mistake — a Supabase support ticket is warranted, but there's no CLI path to file one directly (the `--create-ticket` flag only fires for internal CLI errors, not generic query failures).
  - **Workaround built in the meantime**, since blocking all of Section 10 on a support ticket wasn't worth it: two custom `plpgsql` trigger functions (`public.staging_trigger_on_booking_created`/`_updated`) calling `pg_net.http_post` directly — `pg_net` itself *is* a real, working extension on staging (proven by the cron jobs) — manually replicating the exact payload shape `supabase_functions.http_request` normally builds (`{type, table, schema, record, old_record}`), confirmed against what `on-booking-created`/`on-booking-updated`'s own source actually reads (`payload.record`, `payload.old_record`). **Verified for real**, not just by inspection: seeded a full throwaway shop/barber/chair/service/customer/booking chain (fixed test UUIDs, one throwaway auth user via the Admin API), inserted a `pending` booking, confirmed `net._http_response` showed `200 {"success":true}` and a real `notification_log` `confirmation` row appeared; then updated the booking to `accepted` and confirmed the same for `on-booking-updated` (an `accepted` row, correctly reading `old_record.status` to detect the transition). All test data deleted afterward, staging confirmed back to zero rows across `shops`/`bookings`/`auth.users`.
  - **This is a temporary substitute, not the real thing** — swap back to genuine Database Webhooks (delete these two functions/triggers, create real ones via the dashboard) once Supabase resolves the underlying provisioning gap. Not written as a migration (same hardcoded-URL/key portability problem as the cron jobs above) — purely a manual, staging-only fix.

**Baseline verification pass (same day, before starting Playwright fixtures)** — deliberately checked everything else that could be silently missing, on the theory that if something breaks later, it's better to know it worked *today* than to have to guess when it stopped:
- **Swept every table on prod for `supabase_functions.http_request` triggers**, not just `bookings` — confirmed only the two already found exist anywhere. No other silent webhook gaps.
- **`20260410194651_auth_hooks.sql`'s two triggers** (`on_auth_user_created` → owner role assignment, `on_shop_created` → auto-creates a default barber+chair for `solo` shops) are pure `plpgsql`, no external dependency — replayed cleanly via migration, no fix needed. Incidentally re-confirmed working: the earlier webhook verification test's shop insert silently triggered `on_shop_created` too (an extra auto-generated barber+chair I hadn't accounted for), and cascade-delete cleaned it up correctly when the shop was deleted — verified staging is back to zero rows across `barbers`/`chairs`/`customers`/`services`/`user_roles`, not just the tables checked earlier.
- **RLS policy count matches exactly**: 56 policies on both prod and staging (`pg_policies` where `schemaname = 'public'`).
- **Real, previously-unknown bug found, unrelated to staging parity** (present identically on **both** prod and staging, so not something the migration replay caused): the admin dashboard (`(admin)/admin/dashboard/+page.svelte`) subscribes to Realtime `postgres_changes` on `bookings` to live-refresh when a booking changes — but `bookings` was never added to the `supabase_realtime` publication on either project (`pg_publication_tables` returns zero rows for it on both). No migration ever did this either — like the webhook triggers, it'd need to be a manual dashboard toggle (Database → Replication) or `alter publication supabase_realtime add table bookings;`. Net effect: the subscription code runs, `.subscribe()` succeeds, but no event has ever actually reached it — the dashboard's live-update feature has likely never worked in production. Silent failure, no error anywhere, exactly this project's recurring failure shape. **Flagged, not fixed, decided 2026-08-26: deliberately deferred, not forgotten** — enabling it is a real (if low-risk) prod change, so it wasn't done unilaterally mid-baseline-check. Marked "must fix" for right after the Playwright setup work lands (see "Next Session — Pick Up Here" below) rather than folded into staging provisioning itself, since it's a pre-existing prod bug unrelated to anything staging-specific.
- **`generateLink()` confirmed working end-to-end** on staging, proving out the auth-testing approach agreed for Section 10 (no real inbox needed for magic-link/reset/invite tests): created a throwaway user, called `POST /auth/v1/admin/generate_link` with `type: recovery`, got back a `hashed_token` directly usable as `/auth/confirm`'s `token_hash` param, no email actually sent. Noted in passing: staging's Auth "Site URL" is still the Supabase default (`http://localhost:3000`), never customized the way prod's was (see "Auth Email Flows — Password Reset Hardening") — doesn't block `generateLink()`-based testing since tests extract `hashed_token` and build the `/auth/confirm` URL directly rather than following the generated `action_link`'s embedded redirect, but would need setting properly if a real click-through email test is ever added later. Throwaway user deleted after the check.

### Playwright Setup (Section 10.1, 2026-08-26)

Replaced the untouched `sv create` scaffold (`playwright.config.ts` that just built+previewed on :4173 with no env wiring, a one-line `/demo/playwright` stub page) with a real setup, targeting `jottem-staging` throughout — never the live linked project.

- **`app/e2e/seed/seedTestShop.ts`** — `seedTestShop()` wipes any prior run's fixture first (deletes the two known auth users by email; cascades everything else via `shops.owner_id references auth.users(id) on delete cascade`), then creates: owner user (`playwright-owner@jottem-test.local`) + `user_roles` row, a `solo`-plan shop (`playwright-test` slug — `on_shop_created` auto-creates its barber+chair, no need to insert those directly), 7 days of `availability_rules` (9am–5pm, one shift), one active service, and a signed-in customer (`delivered@resend.dev` — deliberately Resend's real test address, not a made-up domain, since Resend rejects `@example.com`-style addresses synchronously and this fixture needs to safely receive real notification sends across many future tests). Idempotent by design — safe to call at the start of every run regardless of how the previous one ended.
- **Verified for real, all the way down the stack**: seeded fixture confirmed present in the DB (shop/barber/service/customer/7 availability rows all correctly linked), then called the *deployed* `get-available-slots` function directly against the seeded barber/service — got back 16 real open slots. Proves the actual foundation the first P0 test (§1.1 guest booking) needs, not just that rows exist.
- **`app/e2e/auth.setup.ts`** — a Playwright "setup" project (Playwright's own documented pattern) that seeds, then logs in through the *real* `/login` form as owner and customer, saving `storageState` to `e2e/.auth/*.json` (gitignored) for reuse across future tests without re-logging in each time. **Real ordering bug found and fixed**: the three steps (seed → login as owner → login as customer) were originally three flat `setup(...)` calls in one file — `fullyParallel: true` (the config default) ran them across workers with zero ordering guarantee, and the login tests raced ahead of seeding and failed against not-yet-created accounts. Fixed with `setup.describe.serial(...)`, which doesn't depend on file-declaration order or the global `fullyParallel` setting staying what it is today.
- **Real flakiness found and understood, not just papered over**: on a genuinely cold build (`rm -rf .svelte-kit build` first), the owner-login assertion timed out even at a bumped 10s — server logs showed no error, the actual response came back a normal `200`, it just arrived late (cold Vite SSR module resolution on the very first hit, not a network or app problem — confirmed by the same run passing reliably once the `build/` output already existed on disk). Since CI always cold-builds (`reuseExistingServer` is off there), this isn't a local-only quirk. Landed on `expect.timeout: 15_000` plus the `retries: 2` already configured for CI as the realistic mitigation — documented in `playwright.config.ts` itself as "a safety net, not a guarantee," not presented as fully solved.
- **`playwright.config.ts`** — `testDir: './e2e'`, loads `.env.test`/`.env.test.local` explicitly via `dotenv` (Playwright's own config/setup files run in plain Node, never through Vite, so these never auto-load the way SvelteKit's dev/build server loads them), `webServer` runs a real production build (`npm run build -- --mode test && npm run preview -- --mode test` — `--mode test` is what makes Vite actually pick up `.env.test*` over the default `.env`/`.env.production`), `setup`/`chromium` projects with `chromium` declaring `dependencies: ['setup']`.
- **Real, unrelated finding surfaced while debugging the flakiness above, not yet actioned**: Google Analytics and Contentsquare/Hotjar both fire during every Playwright run against the built app — confirmed directly in the response log (real requests to `google-analytics.com`/`contentsquare.net`). Matches what CLAUDE.md's "Analytics & consent" section already flagged as a known gap (both scripts are unconditional `<script>` tags in `app.html`, no environment gating) — this is just live proof it's real, not new. Means every local/CI Playwright run pollutes the real GA/Hotjar accounts with synthetic test traffic. Not fixed — flagged for whenever the analytics-gating work gets picked up.
- **`dotenv` added as an explicit devDependency** (previously only resolvable as an undeclared transitive dependency via Vite's own toolchain — fragile to rely on).
- **First real test, `app/e2e/booking.spec.ts` (P0 §1.1 — guest books an appointment end-to-end)**: runs logged-out against `/book/playwright-test`, walks all four steps (service → date/time → guest details → confirm), then verifies server-side state directly via `adminClient()` (`app/e2e/utils/adminClient.ts`, factored out of `seedTestShop.ts` once a second file needed the same env-reading logic) — a real `bookings` row at `status: 'pending'`, and a real `notification_log` `confirmation` row, not just "the confirmation page rendered." Cleans up its own booking/customer/notification rows at the end (never the shared shop/service/availability fixture). Verified reliably green across repeated runs, and confirmed the teardown actually leaves staging clean (`bookings`/guest `customers`/`notification_log` all back to zero) rather than just trusting the code.
  - **Real selector bug found and fixed**: `getByRole('button', { name: 'Next' })` is a substring match by default, so it also matched the date picker's "Next week"/"Next month" nav buttons — a strict-mode violation. Fixed with `exact: true` on every "Next" step-button locator. Worth remembering as a general pattern for this app specifically, since `DatePicker.svelte` has three different "next" buttons in play at once (week, month, and the step's own).
  - No stable `data-testid`/`aria-label` hooks exist on the booking flow's date cards or time slots (`ServicePicker`/`DatePicker` — see CLAUDE.md sections above) — selected via CSS class instead (`.date-card:not(.date-card--unavailable):not(.date-card--loading)`, `.slot-btn`). Fine for now; worth reconsidering if these components change shape often enough that class-based selectors start breaking on unrelated styling work.
- **`app/e2e/ownerDashboard.spec.ts`** (P0 §5) and **`app/e2e/ownerAcceptBooking.spec.ts`/`ownerRejectBooking.spec.ts`** (P0 §6/§7) also built. Added `app/e2e/utils/createTestBooking.ts` (inserts a `pending` booking directly against the fixture shop for admin-action tests — deliberately bypassing the public booking UI, since these tests are exercising accept/reject, not booking creation) and `app/e2e/utils/authFiles.ts` (the `ownerAuthFile`/`customerAuthFile` path constants, factored out of `auth.setup.ts` once a second file needed them — **Playwright hard-forbids importing one test file from another**, even just for constants: "test file X should not import test file Y").
- **Real seed-data gap found and fixed**: `seedTestShop.ts`'s customer row had no `phone` set. `customerBooking.spec.ts` failed with a real, visible `Missing required booking details.` error from the booking `confirm` action — `parseBookingForm` requires phone non-empty. Added `phone: '07700900000'` to the seeded customer.
- **Real server overload found and mitigated**: once the suite grew past ~2 spec files, `fullyParallel: true`'s default worker count sent multiple `page.goto()` calls at one shared `vite preview` process simultaneously and every single one timed out waiting for `load` — not just one slow test, all of them at once. Confirmed by watching the failure mode change from "one flaky test" to "every test fails at the very first navigation" as soon as a 4th/5th spec file joined the run.
- **`ownerAcceptBooking.spec.ts`/`ownerRejectBooking.spec.ts` flakiness — actually resolved, not just mitigated.** The rate-limiting theory below was the leading suspicion mid-investigation and turned out to be a red herring — the real causes were two genuine test bugs, both now fixed, confirmed via two consecutive full clean 8/8 runs afterward:
  1. **Flawed success assertion.** The original check waited for the "Reject booking"/"Accept booking" button text to disappear — but that same button's accessible name changes to "Rejecting…"/"Accepting…" mid-request regardless of outcome, so the assertion could pass on a transient loading state and move on before the request had actually resolved either way. Fixed by asserting on `.badge--rejected`/`.badge--accepted` actually appearing instead — true only on genuine success.
  2. **That new locator was itself a strict-mode violation once it actually worked** — `.badge--rejected`/`.badge--accepted` matches more than one element on the booking detail page (the header banner's badge plus at least one more, e.g. a status-history entry), so a bare class-based locator threw "resolved to 2 elements" the first time the action genuinely succeeded. Fixed by scoping to `page.getByRole('banner').locator(...)`.
  3. **Separately, a real timing bug also affected the booking-creation tests** (`booking.spec.ts`/`customerBooking.spec.ts`, not accept/reject): checking `notification_log` immediately after the confirmation redirect raced the async `pg_net` dispatch from the DB trigger to the edge function — sometimes the row genuinely hadn't landed yet. Fixed with a small poll-with-timeout helper, `app/e2e/utils/waitForNotification.ts` (500ms interval, 10s ceiling), used by all four booking/notification assertions instead of a one-shot check.
  - **Also fixed on its own merits, independent of the above**: `setBookingStatus` in `(admin)/admin/bookings/[id]/+page.server.ts` used to return the identical `{ success: true }` shape whether it actually performed the transition or silently no-op'd because the fresh-fetched `booking.status !== expectedStatus` — genuinely indistinguishable from the client. Now distinguishes "already in the target state" (harmless double-click, still `{success:true}`) from "in some other state entirely" (a real conflict — someone/something else changed it), which now returns `fail(409, ...)` with a visible message instead of silently claiming success.
  - **Worth remembering**: the Supabase-rate-limiting theory felt very plausible mid-investigation (intermittent, no obvious code-level pattern, a same-day login flake in the same batch of runs) and was *wrong*. Two consecutive clean 8/8 runs after the actual fixes is reasonably strong evidence it never was rate limiting — but that's not a from-first-principles proof, just what the evidence supports so far.

### Next Session — Pick Up Here

**Top of the list — continue Section 10 (Playwright), pick up exactly where 2026-08-26 left off:**

- [ ] **P0 critical journeys — 2 of 8 remaining**: register→confirm→login, magic-link login (guest booking management), forgot-password→reset→correct-role-dashboard. All three should use the `generateLink()` approach already verified working against staging (no real inbox needed — see "Staging Environment" below) rather than real email dispatch. `app/e2e/utils/waitForNotification.ts` and the `.badge--*` scoped-to-banner locator pattern (see "Playwright Setup" below) are both established conventions worth reusing rather than re-discovering.
- [ ] **Then: `bookings` was never added to the `supabase_realtime` publication, on prod or staging (MUST FIX)** — the admin dashboard's live-refresh subscription (`postgres_changes` on `bookings`, `(admin)/admin/dashboard/+page.svelte`) has almost certainly never worked in production. Fix: `alter publication supabase_realtime add table bookings;` on both projects (or the dashboard's Database → Replication toggle). Found 2026-08-26 during the staging baseline pass. Deliberately sequenced after P0 wraps up, not before, so it doesn't sidetrack that work — but don't let it slide indefinitely either.
- [ ] **Then: rest of Section 10** — 10.2 (discount codes, waitlist, auto-accept vs manual-accept, the double-booking race test), 10.3 (route guards, sign-out), 10.4 (complete/no-show, internal notes, manual booking entry, CSV export, calendar), 10.5 (discount/loyalty), then the non-P0 areas from `jottem-playwright-testing-plan.md` (§9 multi-tenancy/security, §10 nav/responsive, §11 everything-else), and only then CI/GitHub Actions wiring — deliberately deferred from 10.1's original scope-down.
- [ ] **Live-test signup confirmation and the Invite flow end-to-end**, on at least one real device each — only password reset has actually been click-tested with a real link so far (one phone, one mail client). Broader device/mail-client coverage across all three flows (reset, signup, invite) is still worth doing before fully trusting them. (Note: the P0 auth tests above use `generateLink()`, which tests the `/auth/confirm` code path directly — useful regression coverage, but not a substitute for a real device/mail-client click-test of actual email delivery.)
- [ ] **Swap the real logo into the coming-soon landing page once it's ready** — currently a deliberate text placeholder (see "Coming Soon Landing Page" below). The favicon blocker below is now resolved; this is the one remaining piece waiting on the logo asset.
- [x] Fixed missing favicon (2026-08-26) — `app.html` previously referenced a nonexistent `%sveltekit.assets%/favicon.png` (404), and the only favicon asset in the repo (`$lib/assets/favicon.svg`) was never copied to `static/` or referenced anywhere. A real favicon.io export (`favicon.ico`, `favicon-16x16.png`, `favicon-32x32.png`, `apple-touch-icon.png`, `android-chrome-192x192.png`, `android-chrome-512x512.png`, `site.webmanifest`) was dropped into `app/static/`, `app.html` got the full standard `<link>` set (ico + both PNG sizes + apple-touch-icon + manifest) plus a `<meta name="theme-color" content="#2d5a27">` (matches `--color-primary`/`--color-brand-primary`), and `site.webmanifest`'s empty `name`/`short_name` were filled in as "Jottem" with `theme_color` updated to match. The old unused `$lib/assets/favicon.svg` stub was deleted (confirmed unreferenced anywhere else first).
- [ ] **`landing/Nav.svelte` is broken and currently unused** — links to `/about`, `/#Pricing`, `/#Testimonials`, none of which exist, and its logo `<img>` has an empty `src` (a leftover commented-out import for an unrelated file, `GMW_Logo.webp`). Found while building the coming-soon page — deliberately not reused there for exactly this reason. Needs a real pass once there's an actual marketing site to build nav links for.
- [ ] **`landing/Hero.svelte` is an empty stub file**, same as `Footer.svelte` was before today — dead weight, not used anywhere.
- [ ] **SEO follow-ups from the 2026-08-26 review** — meta descriptions, canonical links, and OG/Twitter tags were added to `/`, `/book/[slug]`, and `/reviews/[slug]`, and `sitemap.xml` gained `<lastmod>` (from `shops.created_at`, since there's no `updated_at` column on `shops` yet — an approximation, not a true last-modified). Still open: (a) JSON-LD structured data (`LocalBusiness`/`AggregateRating`) on `/reviews/[slug]` — the average rating and review count are already computed server-side, just not emitted as schema; (b) page `<title>`s are generic (`Book an appointment — {shop.name}`) with no location/keyword signal. **Both are blocked on shop address data, which is going to be needed soon anyway** — once `shops` (or a new table) gains a real address + Google Maps location, that same data unlocks proper `LocalBusiness` schema, location-aware titles, *and* addresses on booking/reminder emails (currently absent). Worth designing the address field once, for all three uses, rather than adding it piecemeal per feature.
- [ ] **Vertical expansion beyond barbershops (decided 2026-08-26, not yet scoped)** — Jottem is planned to expand beyond barbershops to other in-person appointment-based professionals (physios, nail technicians, dentists mentioned as examples). Landing page copy ("professionals" instead of "barbershops") was updated as a narrow fix alongside the SEO pass above, but that's copy-only — the rest of the codebase still assumes a single vertical throughout: the `barbers`/`barber_id` naming across the schema and every route/component, `/admin/barbers`, doc titles (`barbershop-booking-app-plan.md`, `barbershop-build-steps.md`, CLAUDE.md's own title), and probably UI copy elsewhere (service examples, admin labels). A full rename (e.g. `barbers` → `staff`/`providers`) touches DB columns, RLS policies, edge functions, and a large surface of the frontend — needs its own scoped plan before starting, not a find-and-replace.
- [ ] **Google Postmaster Tools domain verification is failing** — clicking "Add domain" shows a brief error toast that vanishes before it can be read, for both `jottem.co.uk` and `mail.jottem.co.uk`, reproduced under 2 separate personal Google accounts (one with an existing GA account linked), in incognito (rules out extensions/cookies). Network tab shows no failing request for the add-domain action itself — only unrelated Google page telemetry (a GA4 beacon, and a 403 from `feedback-pa.clients6.google.com`, Google's internal survey-prompt API, itself unrelated and not fixable on our end). No incident listed on the Google Workspace status dashboard, though it doesn't necessarily cover Postmaster Tools specifically. Parked — retry another day, or raise with Google support if it persists. **DMARC reporting itself is not blocked by this** — `rua=mailto:info@jottem.co.uk` is already live on `_dmarc.mail.jottem.co.uk` (see below), so aggregate reports will flow regardless of whether Postmaster Tools ever verifies.

---

## Key Implementation Details

### Availability Rules

- `availability_rules` supports split shifts via `shift_number` column (1 or 2)
- Unique constraint is on `(barber_id, day_of_week, shift_number)`
- `get-available-slots` Edge Function generates one slot block per shift row and merges them
- Schedule page uses debounced auto-save (700ms) for time inputs with per-row spinner and saved/error feedback
- Day on/off toggle warns admin if upcoming bookings exist on that day before proceeding

### Date Picker — Mobile UX (Public Booking Flow)

`$lib/components/booking/DatePicker.svelte`:

- Desktop: pages through the booking window 7 days at a time via prev/next arrows (`stripDates`, `windowStart` state)
- Mobile (≤640px, detected via `matchMedia` in an `$effect`, not CSS alone): arrows are hidden and the strip instead renders every date in the booking window (`allDates`, bounded by `booking_window_days`) as one continuously swipeable row — no paging, just scroll
- Card width and edge padding are computed in JS from the container's measured `clientWidth` (via `ResizeObserver`), not CSS percentages, and exposed as `--mobile-card-w` / `--mobile-peek` custom properties — sized so exactly 4 full date cards are visible with a ~0.25-card-width peek of the next/previous date at each edge
- Deliberately **no** `scroll-snap-type`/`scroll-snap-align` on mobile: snap forces the first card flush against the container edge on load (nothing precedes day one to peek at), which also swallows the trailing peek's padding and roughly doubles it. Free scroll keeps the peek ratio correct at rest, both at the start and end of the list
- The existing `IntersectionObserver`-based lazy availability fetch (`use:observe`) works unchanged inside the scrollable strip — intersection correctly accounts for clipping by scroll ancestors even with a `null` root, so off-screen dates don't fetch until scrolled into view

### Shop Settings Schema

- `auto_accept`, `booking_window_days`, `buffer_minutes` are on `shop_preferences`, NOT `shops` — always join or query that table
- `logo_url` and brand colour are on `client_branding` (as `color_primary`), NOT `shops`
- `shop_preferences` and `shop_display_settings` are 1:1 with shops; a trigger (`trigger_create_shop_defaults`) auto-creates both rows on every new shop INSERT
- `deposit_amount_pence` (nullable integer, pence) is now a column on `services`
- When querying `buffer_minutes` in edge functions, embed via `shop:shops(timezone, shop_preferences(buffer_minutes))` and access as `barber?.shop?.shop_preferences?.buffer_minutes`
- When querying brand colour for the admin dashboard, query `client_branding.color_primary` directly — not `shops.brand_colour`
- `getShopPreferences` pattern: use a direct `.from('shop_preferences').select(...).eq('shop_id', shopId).single()` in server load functions

### client_branding Columns

`client_branding` has four colour columns — all stored as full hex strings with `#` prefix, constrained to `^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$`:

| Column | Purpose |
|---|---|
| `color_primary` | Main brand colour (buttons, nav, booking screen) |
| `color_secondary` | Accent / secondary button colour |
| `color_on_primary` | Text/icon colour rendered on top of `color_primary` |
| `color_on_secondary` | Text/icon colour rendered on top of `color_secondary` |

The `create_shop_defaults()` trigger seeds all four columns. The admin settings page validates and normalises 3-digit shorthand (e.g. `#fff` → `#ffffff`) before writing.

### Shop Settings UI

- Lives at a single `/admin/settings` page (not sub-routes), with six panels: Booking Preferences, Loyalty Points, Waitlist, Notifications, Display Settings (all coming-soon), and Branding. Each panel is its own component under `$lib/components/admin/settings/` — see "Admin Settings Page — Componentised (Refinement Pass)" below for the split and the trade-offs it involved
- Server actions: `?/updatePreferences` (validates `booking_window_days` 1–365 and `buffer_minutes` 0–120) and `?/updateBranding` (validates all four hex colours, normalises 3→6 digit) — plus `?/updateLoyalty`, `?/updateWaitlist`, `?/updateNotifications`, `?/addTier`, `?/toggleTier`, `?/deleteTier`, all still in the one `+page.server.ts` (see below)
- Success redirects to `?saved=1`; page detects the param, sets `showToast`, calls `goto(..., { replaceState: true })` to strip it, and auto-dismisses after 5 s — this is the standard toast pattern for form actions across the admin
- `ColourRow.svelte` (`$lib/components/admin/`) — reusable colour row: colour picker + `#` + hex text input, bidirectionally synced via `$bindable` props (`pickerValue` and `hexValue`)
- `ComingSoon.svelte` (`$lib/components/ui/`) — small pill badge for unbuilt features; renders inline in labels
- CSS custom property override for preview: wrap `<Button>` in `<div style="--color-primary: {picker}; ...">` — the custom property cascades through Svelte's scoped styles so Button picks it up without needing a `style` prop

### WCAG Contrast Utility

`$lib/utils/contrast.ts` — four exports:

- `hexToLinearRgb(hex)` — strips `#`, expands 3-digit shorthand, returns `[r, g, b]` linearised sRGB
- `getLuminance([r, g, b])` — WCAG 2.1 relative luminance
- `getContrastRatio(hex1, hex2)` — `(lighter + 0.05) / (darker + 0.05)`, always ≥ 1
- `getContrastRating(ratio)` — returns `ContrastRating`: `{ level: 'fail' | 'aa-large' | 'aa', label, detail, pass }`. `pass` is `true` only at ≥ 4.5:1 (AA for normal text). Thresholds: < 3 = fail, 3–4.49 = aa-large (large text only), ≥ 4.5 = aa

Used in the branding settings section to show live ratio, badge, and detail text, and to gate save with a soft warning when either colour pair fails.

### Blocked Slots

- `blocked_slots` supports one-off (full day and custom range) and recurring breaks (daily, weekly, fortnightly, monthly)
- Recurring series share a `recurrence_id` uuid across all generated rows
- `generated_until` is stored on the first row of each series only (lowest `start_at`), pointing to the date of the last generated occurrence
- Rows are generated up to 18 months ahead or `recurrence_end_date` (whichever comes first)
- Expiry alerts surface on the admin dashboard and blocked-slots page when a series expires within 30 days
- Auto-extend cron (`extend-recurring-blocks`) runs daily at 3am UTC and tops up series expiring within 14 days as a fallback
- Edit and delete on recurring series ask: this occurrence only, or this and all future
- Creating or editing blocks that overlap upcoming bookings triggers a warning with a count before confirming
- `getExpiringRecurrences.ts` is a shared server helper (`$lib/server/`) used by both the dashboard and blocked-slots load functions

### Notification System (Resend / Step 7)

**Email templates** — 8 files in `supabase/functions/_templates/`, each exporting `getSubject()` and a named HTML function:

| Template | Trigger |
|---|---|
| `bookingConfirmation` | Booking created (always) |
| `bookingAccepted` | Status → `accepted` |
| `bookingRejected` | Status → `rejected` |
| `bookingCancelled` | Status → `cancelled` |
| `bookingReminder` | Daily cron, 24hr before appointment |
| `reviewInvite` | Status → `completed` |
| `waitlistNotification` | Waitlist promotion |
| `loyaltyTierReached` | Points balance crosses an active tier threshold on `booking_completed` (Step 8.9) |

All templates use dark-themed inline HTML with brand colour params. No Tailwind, no external CSS.

**Note:** this table covers booking-related emails only, sent via Resend from edge functions. Supabase Auth's own emails (password reset, signup confirmation) are a completely separate system — different mailer, different template editor, different failure modes. See "Auth Email Flows — Password Reset Hardening" below.

**Edge function pattern** (all notification-sending functions follow this):
1. Check `customer_notification_preferences` — bail if pref is `false`
2. Fetch `client_branding` for brand colours
3. Format date/time using `Intl.DateTimeFormat` with shop timezone
4. Call `sendEmail(...)` from `_shared/sendEmail.ts`
5. Insert a row into `notification_log`

**`customer_notification_preferences` columns:**
- `email_confirmations` — controls confirmation/accepted/rejected/cancelled/review emails
- `email_reminders` — controls the 24hr reminder only
- **NOT** `email_enabled` — that column does not exist

**`notification_log` schema:** `id`, `booking_id` (nullable as of Step 8.7 — see below), `customer_id` (added Step 8.7), `type`, `channel`, `status`, `sent_at`, `resend_message_id` (renamed from the legacy `brevo_message_id` — see "Resend Message ID Tracking" below). Type constraint values: `'confirmation' | 'reminder' | 'accepted' | 'rejected' | 'cancelled' | 'waitlist' | 'review_invite' | 'loyalty_tier_reached'` — these are short names, **not** the camelCase template file names. `type = 'waitlist'` is logged against `customer_id` with `booking_id` left null, since a waitlist notification email goes out before any booking exists.

**`send-reminders` cron:** Runs daily at 7am UTC. Queries bookings starting between 23–25hr from now. Deduplicates by checking `notification_log` for an existing `type = 'bookingReminder'` row for that booking. Respects `email_reminders` preference.

**Admin booking detail:** Shows a "Notification history" panel listing all `notification_log` rows for the booking — type, channel, timestamp, status badge. Sits alongside the "Other bookings" panel on desktop; stacks on mobile.

**Resend Message ID Tracking:** `notification_log.brevo_message_id` was a legacy column from before the Resend migration and had always been null — nothing ever wrote to it. Migration `20260727000002_notification_log_resend_message_id.sql` renamed it to `resend_message_id`. `sendEmail()` (`_shared/sendEmail.ts`) now returns `{ id: string }` from Resend's API response, and every call site that logs to `notification_log` (`on-booking-created`, `on-booking-updated`'s four handlers, `_shared/notifyWaitlist.ts`, `send-reminders`) captures that id and passes it through as `resend_message_id`. Owner-alert emails (new booking request, customer cancellation) are still not logged to `notification_log` at all, so they have no message id to capture — unchanged from before.

### Loyalty Points Refund Policy

Bookings track redemption via `loyalty_points_redeemed` and `loyalty_points_refunded` (added in `20260520000000_booking_loyalty_redemption.sql`). Two distinct paths, both in `src/routes/(admin)/admin/bookings/[id]/+page.server.ts`:

- **Cancellation → manual.** The admin booking detail page shows an amber warning banner ("This booking was cancelled after a loyalty reward was redeemed…") plus a "Refund N points to customer" button whenever `status === 'cancelled'`, `loyalty_points_redeemed > 0`, and not already refunded. The `?/refundLoyaltyPoints` action re-validates all three conditions server-side before logging the refund. Once refunded, the banner and button are replaced by a single green confirmation line. Manual because cancellation can be customer- or shop-initiated and sometimes follows a conversation about responsibility — the admin should decide.
- **Rejection → automatic.** `setBookingStatus` (shared by accept/reject/complete/noshow) now fetches the loyalty redemption fields alongside `status`, and after a successful transition to `rejected` calls `refundLoyaltyPointsOnRejection`, which mirrors the manual refund's insert/update logic (`loyalty_points_log` entry with `reason: 'manual_adjustment'`, note `'Points refunded — booking rejected by shop'`; balance bump; `loyalty_points_refunded = true`). Wrapped in try/catch — a refund failure is logged to console but never fails the rejection response. Automatic because rejection is entirely the shop's call, made before any appointment happened — there's no ambiguity about whether a refund is owed.
- The `on-booking-updated` edge function's `rejected` case only sends the notification email — it has no loyalty logic, so there's no double-refund risk between the edge function and the server action.

### Supabase TypeScript Join Types — Critical Pattern

**Background:** Without generated Supabase types, TypeScript infers all embedded join results as arrays (`T[]`), regardless of the actual FK direction. This causes a mismatch: TypeScript says array, runtime gives a single object (or `null`).

**The FK direction rule:**
- **Many-to-one** (FK is on the *querying* table, e.g. `bookings.customer_id → customers`): runtime returns a **single object or null**. TypeScript (wrongly) infers `T[]`.
- **One-to-many** (FK is on the *related* table, e.g. `shops.id ← client_branding.shop_id`): runtime returns an **array**. TypeScript (correctly) infers `T[]`.

**Correct fix for many-to-one joins — add a cast, keep `?.` accessor:**

```typescript
// TypeScript says customers is an array — but runtime gives a single object.
// ✅ Correct: cast at the use site
customerName: (b.customers as unknown as { first_name: string; last_name: string } | null)
  ?.first_name ?? ''

// Or define a local type and cast the whole row:
type JoinedRow = {
  id: string
  customers: { first_name: string; last_name: string } | null
  services: { name: string } | null
}
const rows = (data ?? []) as unknown as JoinedRow[]
```

**One-to-many joins (genuinely arrays) — use `[0]?.`:**
```typescript
// shops → client_branding and shops → shop_preferences are truly one-to-many
const branding = data?.client_branding?.[0] ?? null
const bookingWindow = shopRaw.shop_preferences?.[0]?.booking_window_days ?? 30
```

**NEVER do this to fix a TypeScript join error:**
```typescript
// ❌ Wrong — satisfies TypeScript but breaks runtime for many-to-one joins
data.customers[0]?.first_name   // runtime: customers IS an object, not an array → undefined
```

The runtime breakdown only shows up visually (fields render as blank/undefined), not as a thrown error, making it easy to miss in testing.

### Analytics Dashboard (Step 8.4)

- Route: `/admin/analytics` — server load uses `parent()` to get `role.shop_id`; no separate auth check needed
- Date range resolved in `resolveRange()` — returns `{ rangeStart, rangeEnd, activeRange }`. Falls back to last-30 when custom params are invalid
- London-timezone helpers: `todayInLondon()` (en-CA format), `londonOffset(dateStr)` (probes `shortOffset` part), `londonDateBound(dateStr, endOfDay)`, `shiftLondonDate(dateStr, days)`
- Four parallel queries via `Promise.all`: bookings (with service/customer joins), prior-period bookings (for retention), shop_preferences (loyalty_enabled flag), loyalty_points_log (conditional)
- JS-side aggregation only — no SQL RPCs. `Map`-based grouping for service popularity and daily buckets. Non-null assertion banned (JS-0339): use get-then-set pattern on Maps
- Returns: `{ range, from, to, summary, revenue, popularServices, bookingsOverTime, retention, loyalty, loyaltyEnabled }`

**Chart components** (`$lib/components/charts/`):

| Component | Chart type | Key props |
|---|---|---|
| `LineChart.svelte` | `line` | `title`, `labels`, `datasets: LineDataset[]`, `yTickPrefix`, `showLegend`, `empty`, `height` |
| `BarChart.svelte` | horizontal `bar` | `title`, `labels`, `values`, `barColor`, `empty`, `height` |
| `RingChart.svelte` | `doughnut` | `title`, `segments: RingSegment[]`, `showTotal`, `empty`, `height` |

- Chart.js is dynamically imported inside `afterNavigate` to avoid SSR errors — never import at the top level
- `resolveColor(color)` helper in each component resolves `'var(--css-prop)'` strings via `getComputedStyle` at chart-init time so CSS variables work inside Canvas
- `chart?.destroy()` is always called before re-initialising to prevent memory leaks on range changes
- `afterNavigate` fires after DOM updates, so canvas refs and reactive props are already current when `initChart()` runs
- The `--chart-h` CSS custom property sets height; mobile breakpoint clamps to `min(220px, var(--chart-h))`

### CSV Export (Step 8.6)

- Route: `GET /admin/bookings/export` — `+server.ts` at `src/routes/(admin)/admin/bookings/export/`
- Auth: `event.locals.safeGetSession()` → `getRole(locals.supabase, user.id)` → 403 if not owner
- Accepts query params: `status` (any valid BookingStatus, or omit for all), `from` (YYYY-MM-DD), `to` (YYYY-MM-DD)
- 18 columns: ID, Date, Start Time, End Time, First Name, Last Name, Email, Phone, Service, Service Price, Barber, Status, Discount Code, Discount Amount, Loyalty Discount, Final Price, Notes, Created At
- All datetimes formatted to Europe/London via `Intl.DateTimeFormat`; prices formatted as `£X.XX`
- CSV escaping: cells containing `,`, `"`, `\n`, or `\r` are wrapped in `"…"`; interior `"` doubled
- Response headers: `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="bookings-YYYY-MM-DD.csv"`
- Export CSV button on bookings page is an `<a download>` in the filter controls bar. `exportHref` is a `$derived.by` that mirrors current filter state — maps `filters.date` to both `from` and `to` for single-day exports

### Waitlist (Step 8.7)

**Schema** (`20260521000000_waitlist.sql`, `20260521000001_waitlist_partial_unique.sql`, `20260521000002_notification_log_waitlist.sql`):
- `shop_preferences.waitlist_enabled` (boolean) + `waitlist_mode` (`'fifo' | 'broadcast'`, default `'fifo'`)
- `waitlist_entries`: `shop_id`, `customer_id`, `service_id`, `requested_date`, `position` (queue order), `status` (`'waiting' | 'notified' | 'booked' | 'expired' | 'closed'`), `notified_at`, `expires_at`, `created_at`
- Uniqueness is a **partial** unique index on `(shop_id, customer_id, service_id, requested_date) WHERE status IN ('waiting', 'notified')`, not a table-wide constraint — a table-wide unique would permanently block a customer from rejoining the waitlist after leaving (`closed`) or expiring (`expired`)
- `notification_log.booking_id` is now nullable and a `customer_id` column was added, since a waitlist notification email fires before any booking exists to attach it to
- An original `waitlist` table (different shape — `preferred_date`, `notified_at`, no `position`/`status`) predates this work and still exists in the DB, unused by any current code — left in place rather than dropped

**Admin settings** (`/admin/settings`, `?/updateWaitlist` action): toggle + FIFO/broadcast segmented control, mirrors the loyalty section's toggle pattern. **Gotcha already hit and fixed:** the mode radios are `disabled` while the toggle is off, and disabled `<input>`s are omitted from `FormData` — so unchecking the toggle used to submit an empty `waitlistMode` and fail validation, silently blocking the save. Fixed by only requiring a valid mode when `waitlistEnabled` is true, defaulting to `'fifo'` otherwise.

**Booking flow join** (`(public)/book/[slug]/`):
- Load fetches `waitlist_enabled` and, for logged-in customers, their active (`waiting`/`notified`) `waitlist_entries` for the shop
- `?/joinWaitlist` action validates auth, `waitlist_enabled`, service/shop match, future date, and duplicate entries (pre-check + `23505` catch), resolving-or-creating the customer via `resolveCustomer`
- `DatePicker.svelte` shows a waitlist card when a selected date has zero slots, branching on: not logged in (sign-in link reusing the existing `handleLoginRedirect` → `/login?redirectTo=...` flow), already on the waitlist, just joined this session, or the join button. Uses the `fetch('?/joinWaitlist', { headers: { 'x-sveltekit-action': 'true' } })` pattern rather than `use:enhance`, since this is a client-only sub-step with no real navigation — updates local `$state` directly instead of `invalidateAll()`
- **Gotcha already hit and fixed:** date cards prefetch availability in the background (`IntersectionObserver`) and previously used `status === 'unavailable'` to both grey out *and* `disable` the card, and to short-circuit `selectDate()`/`pickFromMonth()`. This made a fully-booked date's "no availability" message — and the waitlist card inside it — permanently unreachable, since the button that would reveal them was disabled the instant the prefetch resolved to zero slots. Fixed so only genuinely out-of-range dates (past, or beyond the booking window) are actually unselectable; a zero-slot date keeps its muted styling but stays clickable.

**Customer dashboard** (`(customer)/dashboard/`): "Waitlist" card below the loyalty points card, shown only when active entries exist. Each row shows service/shop, formatted date (`"Mon 26 May 2026"`), and status — `waiting` → "In queue" + position; `notified` → "Slot available!" + "Book by {expires_at}". `?/leaveWaitlist` action sets `status = 'closed'`, `expires_at = now()`, ownership-checked the same way as the existing booking `cancel` action.

**`_shared/notifyWaitlist.ts`** — called from `on-booking-updated` on transition to `cancelled` or `rejected` (wrapped in try/catch so a failure never blocks the status update itself). Takes `{ supabaseAdmin, shopId, cancelledDate }` — no `serviceId` param; matching is cross-service (see below):
1. Bails early if `waitlist_enabled` is false, or no `status = 'waiting'` entries exist for that shop/date (any service)
2. Fetches **every** waiting entry for the shop+date regardless of service, ordered by `position` — a freed slot's duration may suit a shorter service than the one that just cancelled (e.g. a 45min booking rejection can free room for a 15min waitlister even though their `service_id` differs from the cancelled booking's)
3. Per-service availability is checked lazily via a live HTTP call to `get-available-slots` (snake_case `barber_id`/`service_id`/`date` body, service-role key as bearer token), cached in a `Map<serviceId, boolean>` so entries sharing a service don't repeat the call — a shop can have other bookings on the same date, so a single cancellation doesn't guarantee anything actually opened up
4. FIFO: walks the queue in `position` order and notifies the **first entry whose own service actually has an open slot**, then stops — entries ahead of it that don't fit (e.g. two 45min requests when only 30min opened up) are skipped over and stay `waiting` for a later opening. Broadcast: notifies every entry whose service fits, each iteration wrapped in its own try/catch so one bad send doesn't stop the rest
5. Marks notified entries `status = 'notified'`, `expires_at = now() + 24h`, and logs to `notification_log` with `type: 'waitlist'` and `customer_id` (not `booking_id`)
6. Entire function body wrapped in try/catch, logs to console, never throws

**Legacy `notify-waitlist` function — removed 2026-08-19.** Was an early pre-Resend stub (imported `_shared/brevo.ts`, queried the old `waitlist` table) that predated the real implementation; the real logic has always lived in `_shared/notifyWaitlist.ts`, called directly from `on-booking-updated`. Left deployed-but-dead for a while (see "Edge Function & Migration Deployment Hygiene" above), then fully deleted — the function itself (`supabase functions delete notify-waitlist`), its source (`supabase/functions/notify-waitlist/`, `_shared/brevo.ts`), its `[functions.notify-waitlist]` block in `config.toml`, and three secrets traced to the same abandoned Brevo integration: `BREVO_API_KEY` (the only thing still reading it), plus two that had already gone completely unreferenced — `BREVO_TEMPLATE_GUEST_BOOKING_LINK` and a stray secret literally named `snips`. All three were created at the exact same timestamp as the Brevo→Resend migration commit, strongly suggesting `snips` was an accidental stray argument in that original `supabase secrets set` call (the CLI never exposes plaintext values, so this couldn't be confirmed directly — only inferred from the timestamp match and zero code references anywhere in the tree).

**Gap in that cleanup, found and fixed 2026-08-25:** the DB-level `"notify-waitlist"` trigger on `bookings` (AFTER UPDATE, calling the deleted function's URL directly via `supabase_functions.http_request`) was never dropped — only the function, its source, and its secrets were. Every booking status change since 2026-08-19 was silently logging a real `404 "Requested function was not found"` in `net._http_response`, harmless (a separate trigger, `on-booking-updated`, is what actually does the work) but real dead weight. Found while verifying the manual-booking-entry feature's webhook behaviour (a `net._http_response` check showed the 404 sitting right next to the real `on-booking-updated` trigger's `{"success":true}` for the same UPDATE). Fixed with `20260825000001_drop_legacy_notify_waitlist_trigger.sql` (`drop trigger if exists "notify-waitlist" on public.bookings`), confirmed via `pg_trigger` that only `bookings_updated_at`, `enforce_booking_no_overlap`, `on-booking-created`, and `on-booking-updated` remain. Worth remembering for any future dead-function cleanup in this project: deleting the function does not remove a DB trigger that calls it by URL — check `pg_trigger`/`pg_get_triggerdef` on the relevant table too, not just `supabase functions list`.

**Deployment lesson learned this session:** `get-available-slots` was found deployed from **2026-04-18** — about a month stale, predating both the split-shift refactor (2026-05-04) and the `shop_preferences` buffer_minutes migration (2026-05-09) it depends on, so the live function was silently running pre-refactor logic against a schema mismatch and never blocking out fully-booked days. There's no CI step that redeploys edge functions on merge — check `npx supabase functions list` (`updated_at`) against `git log` on the function's `index.ts` if a deployed function's behaviour doesn't match its source. `expire-pending` and `notify-waitlist` were also found stale (deployed 2026-04-10, never redeployed) during the same audit — flagged, not yet addressed.

**Same lesson recurred one session later:** commit `935833c` added the entire `notifyWaitlist` call into `on-booking-updated/index.ts` and created `_shared/notifyWaitlist.ts`, but `on-booking-updated` had last been deployed ~10 minutes *before* that commit landed — so production kept running the pre-waitlist version (reject/cancel emails only, no waitlist logic at all) until it was manually redeployed the next session. Symptom was silent: no error anywhere, `waitlist_entries.status` just never left `'waiting'` and the customer dashboard had nothing new to show. **Always redeploy the specific edge function after any commit that touches its `index.ts` or anything it imports from `_shared/`/`_templates/`** — don't assume a deploy earlier in the session covered code written later in the same session.

**Seed data:** `supabase/seed_july22_waitlist_test.sql` (+ `_undo.sql`) fully books out 22 July 2026 for testing. **Gotcha:** fixed-UUID seed scripts (following `seed.sql`'s convention) only work if the target environment was itself bootstrapped by `seed.sql` — a shop set up through real signup has its own generated barber/chair IDs, and a seed script written against the wrong ones fails silently (valid inserts, just against an unrelated barber) rather than erroring. Check the live `barbers`/`chairs` row IDs before reusing a fixed-UUID seed script in a different environment.

`20260521000002_notification_log_waitlist.sql` (`booking_id` nullable + `customer_id` added) is confirmed applied to the remote DB — run via the Dashboard SQL Editor as a workaround after `supabase db push` failed with a DB-password/connection-pooler error (502) unrelated to this session's changes (a stale/missing cached DB password from `supabase link`, separate from the CLI access token `functions deploy` uses successfully — worth re-linking before the next `db push`).

**End-to-end retest (later session):** the "webhook missing" conclusion above was wrong. Re-checked directly via `supabase db query --linked` (Management API, no Docker needed) against `pg_trigger`/`net._http_response`: the `bookings` UPDATE trigger existed, was enabled, and pointed at the right function the whole time. The actual cause of the earlier silence was `on-booking-updated`'s own early-exit (`if (booking.status === oldBooking.status) return { skipped: true }`) — most of that session's test writes happened to not change `status`, which looked identical to "the webhook never fired" from the outside. Once a genuine `pending → rejected` transition was tested, the webhook fired correctly (`{"success":true}`) — but the waitlist customer still wasn't notified, which led to the real bug below.

**Real bug found in `get-available-slots`, not the waitlist code:** `notifyWaitlist`'s live availability check kept coming back empty even for a freshly-freed slot. Root cause was in `get-available-slots`' slot-grid loop — it advanced the cursor by a fixed `slotDuration` (service length + buffer) from the shift's opening time every iteration, regardless of what it found. Real bookings on a given day commonly mix durations (this shop's data mixes 45/15/30/30-min services back to back), so a grid anchored to a fixed step can walk straight past a genuine gap without ever landing a candidate inside it — even for a completely different service than the one that just freed up. Fixed by having the loop jump the cursor to the end of the *latest* conflicting booking/block when it hits one, instead of a fixed step. This is a pre-existing bug in core booking availability, not something the waitlist work introduced — any customer trying to book that same slot through the normal public flow would have hit "no availability" too. Verified live: a sparse day's slot grid was unchanged (no regression), and a specific freed gap on a busy day was newly detected, with the waitlist customer notified end-to-end (email sent, `waitlist_entries.status` → `notified`, `notification_log` row written).

**Full status lifecycle now wired** (`waiting` → `notified` → `booked` → `booked` confirmed or reverted to `notified`):
- Booking confirmation (`(public)/book/[slug]/+page.server.ts`, `confirm` action) flips a matching `notified` entry to `booked` right after a successful insert — matches on customer + shop + service + the booking's own date (computed in Europe/London), wrapped in try/catch so a waitlist-update failure never blocks the booking itself.
- `on-booking-updated`'s `accepted` case then confirms it, matching `status IN ('notified', 'booked')` so it's correct whether the entry was already `booked` via the flow above or still `notified` via some other booking path.
- Its `rejected` case reverts a `booked` entry back to `notified` (before the existing `notifyWaitlist` re-scan) so the customer keeps their queue position and sees "Slot available!" again, rather than silently losing it.
- The `expire-waitlist` daily cron (below) handles the rest: expiring overdue `notified` entries, trying to advance the FIFO queue behind them, and expiring anything left for a date that's already passed.

**"Book now" button** (customer dashboard, `(customer)/dashboard/`): shown on the waitlist card only when `status === 'notified'`, linking to `/book/{entry.shopSlug}?date={entry.requestedDateRaw}&service={entry.serviceId}` — all three values read from that specific entry's own row (`shops(slug)` joined into the load query), never a hardcoded shop. Matches the same `?date=&service=` query-string convention `_shared/notifyWaitlist.ts` already builds into its email link. **Known gap:** the public booking page doesn't currently read `?date=`/`?service=` from the URL at all, so the link correctly lands the customer on the right shop's page but doesn't pre-select anything yet — pre-fill support is separate, not-yet-built work.

**Admin waitlist management page** (`/admin/waitlist`, nav link added to `$lib/components/layout/Nav.svelte` after "Bookings"):
- Load groups entries by `requested_date` then `service_name` (computed client-side from the flat `entries` array the server returns).
- Two tabs, server-driven via `?tab=upcoming|past` (not client-side toggling, since this is shop-wide data that could grow large) — "Upcoming" (`requested_date >= today`, no ceiling, the default) and "Past" (the original 7-day floor through yesterday).
- A date-range filter (`?from=`/`?to=`, plain GET form) only renders when the active tab's grouped results exceed 3 distinct dates, or a custom range is already applied (kept visible so it stays reachable to loosen again, not just to narrow).
- `?/closeEntry` action validates the entry belongs to the caller's shop before setting `status = 'closed'`, `expires_at = now()`.
- Status badges use local page styling (not the shared `Badge.svelte`, which is typed for booking statuses specifically): `waiting`/`closed` → muted, `notified` → amber (+ "Expires HH:MM DD MMM"), `booked` → green, `expired` → red.

**`expire-waitlist` edge function** (`supabase/functions/expire-waitlist/index.ts`) — daily cron, four steps each independently wrapped in try/catch so one failing never blocks the others:
1. `UPDATE waitlist_entries SET status = 'expired' WHERE status = 'notified' AND expires_at < now()`, returning the affected rows.
2. For each unique `(shop_id, service_id, requested_date)` combination among those rows: skip if the shop isn't in `fifo` mode (broadcast already notified everyone who fit when the slot opened — there's no single "next in line" to advance), skip if the date has already passed, find the next `waiting` entry for that shop/service/date, confirm a slot is actually free via a live `get-available-slots` call (fetching the shop's active barber first), and if all of that holds, call `notifyWaitlist({ supabaseAdmin, shopId, cancelledDate })` — no `serviceId`, matching its real signature (see below) — and count it as advanced.
3. `UPDATE waitlist_entries SET status = 'expired' WHERE status IN ('waiting', 'notified') AND requested_date < CURRENT_DATE`.
4. Returns `{ expired, advanced, pastDatesExpired }`.

Scheduled via `pg_cron` + `pg_net.http_post` (`cron.schedule('expire-waitlist', '0 8 * * *', ...)` in `supabase/migrations/20260726000000_expire_waitlist_cron.sql`), matching how `send-reminders`/`expire-pending` are actually scheduled in this project — **not** via a `schedule` key in `supabase/config.toml`, which isn't wired to anything here despite being a real Supabase CLI feature. Applied directly via `supabase db query --linked` (bypassing the `db push` connection-pooler issue documented elsewhere in this file) rather than only living in the migration file — see "Migration Ledger Drift" below for why that matters.

**Domain rename:** `snips.netlify.app` → `jottem.netlify.app` for testing ahead of the eventual production domain. Updated the hardcoded `SITE_URL` fallback in `_shared/notifyWaitlist.ts` and the `PUBLIC_APP_URL` Supabase secret (used by `on-booking-updated`'s review-invite link and the legacy `notify-waitlist` stub's booking link). `PUBLIC_APP_URL` is write-only via the CLI — its prior value couldn't be read back to confirm before overwriting.

---

### Colour Picker (Pickr)

`ColourRow.svelte` (`$lib/components/admin/`) replaced its native `<input type="color">` swatch with [Pickr](https://github.com/simonwep/pickr) (nano theme). The `pickerValue`/`hexValue` `$bindable` props and their consumers (contrast checker, live preview, form submission in `settings/+page.svelte`) are unchanged — only the swatch's own markup/wiring inside `ColourRow.svelte` changed.

- **Dynamically imported inside `onMount`**, not a top-level import — same reason Chart.js is dynamically imported in the chart components (see "Analytics Dashboard" below): Pickr touches the DOM at load time and would break SvelteKit's SSR pass otherwise.
- `defaultRepresentation: 'HEXA'` and `components.interaction: { hex: true, rgba: false, hsla: false, hsva: false, cmyk: false, ... }` keep it hex-only, matching this app's hex-only colour storage. (Pickr's actual option is `defaultRepresentation`, not `format` — and only accepts `'HEXA'`, not `'HEX'` — worth double-checking the installed package's own `.d.ts` rather than trusting a half-remembered API shape.)
- `pickr.setColor(str, silent)` only updates the popup's *internal* state — `pickr.applyColor(silent)` is the separate call that actually repaints the visible trigger button (same as clicking Save). Both are called together whenever `pickerValue` changes from outside the picker itself (manual hex entry, or an external reset).
- **Gotcha #1 — a Svelte 5 `$effect` that returns early before reading its dependency never re-runs.** The sync effect above originally checked `if (!pickr) return` *before* reading `pickerValue`. On the very first run `pickr` is still `undefined` (the dynamic import hasn't resolved), so the effect returned without ever reading `pickerValue` — Svelte's dependency tracker registered *no* dependencies for that run, and the effect silently never fired again for the rest of the component's life. Fixed by reading `pickerValue` unconditionally first, and making `pickr` itself `$state` so the effect also re-fires once Pickr becomes available. **General rule:** any early return in an `$effect` body before a reactive read means that value isn't tracked for that run — if the *first* run takes that branch, the effect can end up permanently inert.
- **Gotcha #2 — 3-digit hex shorthand matched mid-keystroke and hijacked 6-digit typing.** The hex text input's regex accepted *either* a complete 6-digit hex *or* a 3-digit shorthand, checked on every keystroke (this predates Pickr — the original native-input version had the identical regex, it just never surfaced because native `<input type="color">` silently rejects malformed values). Typing `ff0000` passes through `ff0` at the 3rd character — itself valid 3-digit shorthand — so it got live-applied and Pickr expanded it to `#ffff00` (each digit doubled), hijacking the rest of the input; backspacing reproduced the same thing in reverse. Fixed: `handleHexInput` (on `oninput`) only live-applies a complete 6-digit value; a new `handleHexBlur` (on `onblur`) accepts a deliberately-finished 3-digit shorthand once the user stops typing, instead of mid-keystroke.
- Both bugs were found by actually driving the component in a browser via a throwaway Playwright script (cleaned up afterward) — not by review alone. The first verification pass used `page.fill()` (sets the whole value in one shot) and missed gotcha #2 entirely; switching to `page.locator(...).pressSequentially()` to simulate real keystrokes reproduced it immediately.
- `:global(.pcr-button)`/`:global(.pcr-app)` overrides are necessary (not just convenient) since Pickr portals its popup to `<body>`, outside this component's own DOM — Svelte's scoped styles can't reach it. Overrides use this app's own CSS variables (`--color-surface`, `--color-border`, etc.), not hardcoded colours — this app is actually **light**-themed by default (`--color-bg: #fafafa` in `app.css`), so a hardcoded dark override would have looked visibly wrong.

---

### Loyalty Tier–Reached Notification (Step 8.9)

Built in three separate passes in the same session: the email template, the admin settings UI, then the actual edge-function logic that triggers it. All three needed their own migrations/fixes along the way — see "Notes & Decisions Log" in the plan doc for the full narrative.

**`loyaltyTierReached.ts`** (`supabase/functions/_templates/`) — follows the same dark-theme structure as every other template (`#0f0f0f` body, `#1a1a1a` card, same font stack), but its param shape diverges from the booking-based templates: `shopName`, `customerName`, `tierName`, `rewardDescription`, `currentPoints`, `colorPrimary`, `colorOnPrimary`, `bookingUrl` — no `serviceName`/`appointmentDate`, since a tier crossing has no associated appointment. `getSubject({ tierName })` also diverges from the `{ shopName }` shape every other template's `getSubject` uses. The reward card uses `colorPrimary` at 10% opacity as its background and full `colorPrimary` as its border — done via a small local `hexToRgba(hex, alpha)` helper (expands 3-digit shorthand, parses to `rgba(r,g,b,a)`) rather than CSS `color-mix()`, since email client support for `color-mix()` is unreliable.

**Admin settings — Notifications section** (`/admin/settings`): a new section between Waitlist and Display Settings, structured as the future home for SMS/WhatsApp toggles from the start (both rendered as muted headings + `ComingSoon` badges, no inputs) so it won't need restructuring when those channels are built. `?/updateNotifications` action follows the exact same checkbox-parsing pattern as `?/updateWaitlist` (`formData.get('notifyLoyaltyTierReached') === 'on'`), writing to the new `shop_preferences.notify_loyalty_tier_reached` column.

- **The toggle stays visible when loyalty is off, just disabled/muted** — not hidden, which was the first version. Uses the same `setting-row--muted` (opacity + `pointer-events: none`) pattern already used for the loyalty points-per-booking/pence inputs, with the toggle `<button>` itself also getting a real `disabled` attribute. The label's description swaps to "Enable the loyalty scheme to configure loyalty notifications." in that state.
- **Status pill on the Loyalty Points panel:** since `notify_loyalty_tier_reached` defaults to `true`, a shop owner enabling loyalty for the first time gets tier emails on by default without necessarily noticing. Discussed three options (status pill / warning banner / nothing) before building — see the plan doc's Notes & Decisions Log for the full pros/cons. Landed on a small pill next to the "Loyalty Points" header reading "Tier emails: On" (amber, `--color-pending-bg`/`-text`) or "Tier emails: Off" (muted grey), wrapped in `<a href="#notifications">` to jump straight to the real control. It's a pure readout of the same `notifyLoyaltyTierReached` state already driving the Notifications toggle — no second control, so nothing can fall out of sync. Only rendered when the loyalty scheme itself is enabled (a tier-email status is meaningless with loyalty off).

**`on-booking-updated` wiring** (`handleCompleted` → `awardLoyaltyPoints` → `checkLoyaltyTierReached`):

1. `awardLoyaltyPoints` now returns `{ pointsAwarded, oldBalance, newBalance } | null` instead of `void`, so the balances either side of the award are available to the tier check. Returns `null` whenever no points were actually awarded (loyalty disabled, or the computed points came out ≤ 0) — the caller skips the tier check entirely in that case.
2. `checkLoyaltyTierReached(ctx, award)` — early-returns if `pointsAwarded === 0`, if the customer has opted out via `email_confirmations` (`ctx.emailEnabled` — not in the original spec for this step, but added since every other email in this file already respects it), or if `shop_preferences.notify_loyalty_tier_reached` is off. Otherwise fetches all active `loyalty_reward_tiers` for the shop ordered by `points_required ASC`, filters to `tier.points_required > oldBalance && tier.points_required <= newBalance` (tiers newly crossed by *this* award specifically), and — if any — fetches the shop's `slug` to build `bookingUrl = ${SITE_URL}/book/${slug}` (same `SITE_URL` env fallback pattern as `_shared/notifyWaitlist.ts`).
3. One email + one `notification_log` row (`type: 'loyalty_tier_reached'`) per newly-crossed tier, each send wrapped in its own try/catch (one tier's failure doesn't block the others), the whole function wrapped in an outer try/catch (never affects the points award, which has already committed by the time this runs).
4. **Dedup is implicit, not `notification_log`-based** — because the crossed-tier filter compares this specific award's `oldBalance`/`newBalance`, a tier already passed on an earlier booking can never re-fire on a later one (its `points_required` is no longer `> oldBalance`). No extra lookup query needed, unlike what the plan doc originally sketched.
5. `notification_log.type`'s CHECK constraint didn't include `'loyalty_tier_reached'` — it's not one of the original allowed values. Migration `20260727000001_notification_log_loyalty_tier_reached.sql` widened it (drop + recreate `notification_log_type_check`).
6. `shop_preferences.notify_loyalty_tier_reached` itself needed its own migration too (`20260727000000_notify_loyalty_tier_reached.sql`) — the plan doc already described the column as if it existed, but no migration had ever actually added it. Caught before the settings page shipped (the load query would have 500'd), not after.

**Bugs found and fixed while working in this area (not part of the original 8.9 spec, but caught along the way):**

- **`reviewInvite`'s CTA linked to a dead route.** `handleCompleted` built `reviewUrl` as `${PUBLIC_APP_URL}/review/${booking.id}` — there has never been a route at `/review/[id]`; the real review form lives at `(customer)/booking/[id]/review/` (correctly documented in the plan doc's own route tree the whole time). Every "Leave a review" email sent before this fix linked to a 404. Fixed to `${PUBLIC_APP_URL}/booking/${booking.id}/review` and redeployed.
- **`notification_log.brevo_message_id` renamed to `resend_message_id` and actually wired up.** The column predates the Resend migration and had always been null — confirmed via grep that nothing in the codebase read or wrote it before touching it. Migration `20260727000002_notification_log_resend_message_id.sql` renamed it (safe: nothing reads the column, so no call sites break). `sendEmail()` (`_shared/sendEmail.ts`) now returns `{ id: string }` from Resend's API response instead of discarding it (`Promise<unknown>` → `Promise<{ id: string }>`). Every call site that logs to `notification_log` now captures that id — `on-booking-created` (confirmation), `on-booking-updated` (accepted/rejected/cancelled/review-invite/loyalty-tier-reached — 5 sites), `_shared/notifyWaitlist.ts`, `send-reminders`. Owner-alert emails (new booking request, customer cancellation alert) were never logged to `notification_log` in the first place, so there's nothing to capture there — unchanged.
- Redeployed after each fix: `on-booking-updated` (tier logic, review link fix), then `on-booking-created`/`send-reminders`/`expire-waitlist` for the message-id rename — `expire-waitlist` needed redeploying too even though its own `index.ts` wasn't touched, because it imports `_shared/notifyWaitlist.ts`, which was.

---

### Admin Nav — Grouped Dropdowns & Mobile Menu (Step 8.10)

`Nav.svelte` (`$lib/components/layout/`) — the shared admin nav — had grown to 12 flat top-level links (`Dashboard`, `Bookings`, `Waitlist`, `Customers`, `Discount Codes`, `Calendar`, `Analytics`, `Reviews`, `Services`, `Schedule`, `Blocked Slots`, `Settings`) and had no mobile layout at all. Condensed to 5 top-level links + two grouped dropdowns, plus a responsive mobile menu.

**Grouping choice — frequency of use, not alphabetical or by feature area:**
- Kept top-level: `Dashboard`, `Bookings`, `Waitlist`, `Customers`, `Calendar` — all checked multiple times a day during normal shop operation.
- Grouped under **Insights**: `Analytics`, `Reviews` — reporting/read-only pages.
- Grouped under **Manage**: `Discount Codes`, `Services`, `Schedule`, `Blocked Slots`, `Settings` — low-frequency setup/configuration pages.
- Deliberately did **not** try to group any of the five kept top-level items further — they're all daily-use operational pages; hiding any of them behind a dropdown would trade constant friction for a decluttering benefit that isn't needed at 5 items.

**Generalized `groups` prop, built incrementally:** the first dropdown (`Manage`) shipped with one-off `manageOpen`/`manageEl`/`manageLinks` state. When a second dropdown (`Insights`) was requested, generalized to a single `groups: { label: string; links: NavLink[] }[]` prop with one `openGroup: string | null` state value, rather than duplicating the open/close state a second time. `isGroupActive(group)` highlights a dropdown trigger whenever the current route matches any of its child links, independent of whether the dropdown is currently open.

**Outside-click-to-close simplified to a single nav-scoped check:** initially each dropdown tracked its own `<li>` ref in a `Record<string, HTMLLIElement | null>` (matching the "non-reactive DOM refs in loops" pattern used elsewhere — e.g. `formRefs` in other admin pages) to detect clicks outside *that specific* dropdown. Once generalized, replaced with a single `bind:this` on the outer `<nav>` itself (`navEl`) — since a dropdown's own trigger button already decides whether to open/close/switch via its own `onclick` (which runs before the window-level click handler in the bubble order), the window handler only needs to ask "was this click inside the nav at all." Trade-off: clicking blank nav chrome (e.g. the brand text) no longer closes an open dropdown — only a genuinely outside click or a route change does. Accepted as reasonable UX and confirmed live; switching directly between `Insights` and `Manage` (no intermediate outside click) also verified to work correctly, since each trigger's own `onclick` sets `openGroup` before the window handler ever inspects it.

**Mobile hamburger menu — single `1024px` breakpoint, not a narrower "phone-only" width:** measured the actual desktop nav's rendered width (brand + 5 links + 2 dropdown triggers ≈ 720px at default sizing) against `navContainer`'s width formula (`calc(100% - 4rem)`, capped at `--max-width-container`). At common tablet-portrait sizes (768–834px, e.g. iPad portrait), that only leaves ~700–770px — right at or below the edge of wrapping/overflowing. Landscape tablets (1024px+) have comfortable headroom. Chose a single `max-width: 1024px` breakpoint rather than maintaining a separate, likely-untested "tablet" tier between full desktop nav and hamburger.

**Mobile menu implementation:**
- Flattens both groups into one scrollable list: the 5 top-level links first, then each group's label rendered as a muted, uppercase, non-interactive row (`INSIGHTS`, `MANAGE`) with its links indented underneath — reuses the exact same `groups` data the desktop dropdowns render from, so there's one source of truth for nav structure, not a second hand-maintained mobile link list.
- Rendered as a `position: absolute` overlay panel anchored to `.nav` (already `position: sticky`, which is a valid containing block for absolutely-positioned descendants) rather than letting the nav bar grow to fit the open menu inline. This meant **zero changes** to the pre-existing desktop `.nav`/`.navContainer`/`.admin-nav__links` CSS — an earlier draft restructured that CSS (moving padding/margin from `.nav` to `.navContainer`) to make room for the mobile menu inline, and was reverted once the overlay approach (matching the pattern the desktop dropdown menus already use) turned out to need no changes to working desktop layout at all.
- Same `$effect`/`handleWindowClick` mechanism used for the desktop dropdowns also closes the mobile menu (on route change or an outside click).

**Verification:** admin routes are auth-guarded (`(admin)/+layout.server.ts`), so rather than fabricate login credentials, `Nav.svelte` was mounted standalone on a throwaway route created outside the `(admin)`/`(customer)`/`(public)` route groups (bypassing the auth guard entirely), driven with a throwaway Playwright script, and both deleted afterward — same pattern as the Pickr bug hunt (see "Colour Picker (Pickr)" above). Confirmed via screenshots at 1280/1024/834/768/390px: the 1024px boundary behaves as intended, correct items and group labels render at every size, and outside-click-close works once there's real page content below the nav to click (the throwaway preview page's first test run gave a false negative here purely because it had no content below the nav to click into — not a real bug, confirmed by re-running with a taller viewport).

---

### Admin Settings Page — Componentised (Refinement Pass)

`/admin/settings`'s single `+page.svelte` had grown to 1540 lines across six panels (Booking Preferences, Loyalty Points, Waitlist, Notifications, Display Settings, Branding), well past the ~150-line file guideline. Split into one component per panel under `$lib/components/admin/settings/` (`BookingPreferences.svelte`, `LoyaltyPoints.svelte`, `Waitlist.svelte`, `Notifications.svelte`, `DisplaySettings.svelte`, `Branding.svelte`), with `+page.svelte` reduced to the page header, the `?saved=1` toast effect, and six component tags wired to `data`/`form`.

- **`Toggle.svelte` extracted to `$lib/components/ui/`** — the toggle-switch button (markup + ARIA + CSS) had been hand-rolled seven separate times across the one file (auto-accept, deposit, shop page, loyalty, waitlist, notifications, info panel). Pulled out as a shared primitive (`checked`, `disabled`, `label`, `onclick` props) alongside `Button`/`Input`/`Badge`, since — unlike the panel split itself — this eliminated real duplication rather than just relocating it.
- **`LoyaltyPoints.svelte` deliberately kept as one large component**, not split further into a separate reward-tiers component, even though it's still the biggest of the six (earning-rules form + tier list + add-tier form). Decided together: fine to revisit later if it needs it, but not worth a seventh component pre-emptively.
- **The "Tier emails: On/Off" status pill lost its live update, on purpose.** Before the split, the pill (on the Loyalty panel) and the toggle that drives it (on the Notifications panel) shared one page-level `$state` value, so flipping the toggle updated the pill instantly, before saving. Once the panels became independent components, each was given its own local state seeded from `data.preferences` instead of threading a `$bindable` between two sibling components through the parent. The pill now reads `preferences.notify_loyalty_tier_reached` directly and only changes after the Notifications form is actually saved and the page revalidates. Explicitly chosen over preserving the live sync — updating it before the save risked implying the change had already taken effect.
- **`+page.server.ts` (8 actions, 483 lines) was deliberately left as one file, not split to match.** Discussed and rejected: SvelteKit requires every action for a route to live in that route's single `actions` export regardless, and none of the eight handlers share logic worth extracting — unlike the UI panels, there was no real duplication to eliminate, so splitting would only scatter the same code across more files. Documented trigger for revisiting: if a specific action starts branching heavily (the way `on-booking-updated` did before its JS-R1005 fix — see "Linting Rules"), extract *that* action into a helper function with a thin delegate left behind (matching the JS-0116 delegate pattern already documented), rather than splitting all eight pre-emptively.
- **Verified via a throwaway route + Playwright**, same pattern as the Pickr and Admin Nav bug hunts: since `/admin/settings` is auth-guarded, the six components were mounted with mock data on a route outside the `(admin)`/`(customer)`/`(public)` groups, screenshotted in both default and toggled-off states, checked for console errors, then the route and script were deleted. `svelte-check` was also run before and after — the five components taking a `form` prop initially failed to typecheck because `ActionData` includes `null` (before any action has run) and each component's local form type didn't; fixed by widening each to `FormType | null`.

---

### Edge Function & Migration Deployment Hygiene

This project has **no CI** for Supabase — confirmed no `.github/` directory exists at all. Netlify auto-deploys the frontend on every push, but edge function deploys (`supabase functions deploy <name>`) and migration pushes (`supabase db push`) are both manual steps, easy to forget after a merge. Every staleness incident found across sessions traces back to this: fix committed → PR merges → nobody runs the deploy/push command.

**Cron jobs are `pg_cron`, not `config.toml`.** `send-reminders`, `expire-pending`, and `expire-waitlist` are all scheduled as `pg_cron` jobs calling `net.http_post` directly (visible via `select * from cron.job;`), registered through a migration's raw SQL — **not** via a `[functions.x] schedule = "..."` entry in `supabase/config.toml`. That field is a real Supabase CLI feature but isn't wired to anything in this project; adding one for a new cron function would silently do nothing. Follow the existing `cron.schedule(...)` migration pattern instead (see `20260726000000_expire_waitlist_cron.sql`).

**How to check for a stale deploy:** compare `npx supabase functions list` (`updated_at`, epoch ms) against `git log -1 --format=%ad -- supabase/functions/<name>/index.ts` (and anything it imports from `_shared/`/`_templates/`) — if the last commit postdates the last deploy, the live function doesn't match current source. Found this way, twice now: `get-available-slots` (a month stale, predating a schema migration it depended on) and, in a later session, `send-reminders`/`on-booking-created` — both deployed with a query against `customer_notification_preferences.email_enabled`, a column that has never existed (see "What NOT to Do"). The real columns (`email_reminders`/`email_confirmations`) were fixed in git back in May, but neither function had been redeployed since — so in production, the failed query silently returned no data, and both functions defaulted to "send anyway," ignoring customers' actual opt-out preference the whole time. Confirmed `email_enabled` doesn't appear anywhere in current source, then redeployed both.

**Migration ledger can drift from reality.** `supabase migration list --linked` showed three local migrations with no matching remote entry (the waitlist partial-unique-index migration, the notification_log waitlist-columns migration, and the `expire-waitlist` cron migration) even though all three were genuinely already live — each had been applied via a `db query --linked`/Dashboard SQL Editor workaround after `db push` failed on a stale cached DB password, which never updates the migration tracking table the way `db push` itself would. Fixed via `supabase migration repair --status applied <version> --linked` for all three, without re-running any SQL. Left unfixed, a future `db push` would try to reapply migrations whose changes already exist. The underlying cause (stale cached DB password from `supabase link`) is still unresolved — re-running `supabase link` should refresh it so `db push` works normally again, rather than continuing to route around it with manual application + ledger repair.

**Recommended fix, not yet built:** a GitHub Actions workflow that redeploys all edge functions on merge to `main`. Deploys are cheap and idempotent, so redeploying unchanged functions isn't a real cost, and it removes the "which functions did this PR touch" judgment call entirely.

---

### Production Domain & Email Setup — Go-Live Prep (2026-08-17)

First real client onboarding (a friend, tolerant of rough edges) triggered a same-day platform rename plus the actual go-live domain/email setup — done step by step, live, against the real DNS/Resend/Supabase infrastructure rather than planned in the abstract.

**Rename — "Snips" → "Jottem":** ~37 files changed — every page `<title>`, `Nav.svelte`'s `brand` default, the landing page h1, all 8 email templates' header wordmark (`_templates/*.ts`), `sendEmail.ts`, the legacy `_shared/brevo.ts` stub, `send-guest-booking-link`, `test-resend-connection`'s test subject, plus `CLAUDE.md`'s own title and `README.md` (previously a garbled UTF-16 artifact from an early `echo`-to-file command — replaced with real content). Deliberately left the demo/dev seed SQL files alone (`seed.sql`, `seed_june_demo*.sql`, `seed_july22_waitlist_test.sql`, etc.) — they name a *fake test shop* `'Snips Barbershop'` / slug `snips-test`, which is fixture data, not platform branding, and renaming it would have no functional benefit. Also fixed an unrelated `supabase/config.toml` deprecation warning while in there: `[inbucket]` → `[local_smtp]` (Supabase CLI renamed the section; same `enabled`/`port` keys).

**Domain:** `jottem.co.uk` purchased through ecowebhosting.co.uk, then **nameservers switched to Netlify DNS** — confirmed via `nslookup -type=NS jottem.co.uk`, which resolves to `dns{1-4}.p05.nsone.net` (NS1, Netlify's DNS provider). This means ecowebhosting now only holds the registration; every actual DNS record — including all the email ones below — lives in the Netlify dashboard, not at the registrar. Netlify custom domain wired up and confirmed serving the landing page at the apex before touching email.

**Email — dedicated sending subdomain, not the apex domain:** Resend domain registered as `mail.jottem.co.uk`, deliberately not the bare `jottem.co.uk`. Two reasons: it isolates sending reputation (a future spam-complaint spike or blocklisting on the mail subdomain can't touch anything else on the domain), and it matches this app's actual architecture — every client shop's transactional email currently goes out under one shared platform sending identity ("Jottem"), not the individual shop's own name (`shopName` only ever appears in the email body, never the envelope `From`) — so all clients' sending volume is pooled onto this one subdomain's reputation by design.

DNS records, all independently confirmed via `nslookup` rather than just trusting Resend's own "Verified" badge (which only proves the records exist, not that a real inbox provider accepts them):

| Record | Host | Value |
|---|---|---|
| SPF | `send.mail.jottem.co.uk` (TXT) | `v=spf1 include:amazonses.com ~all` |
| MX | `send.mail.jottem.co.uk` | `feedback-smtp.eu-west-1.amazonses.com`, priority 10 |
| DKIM | `resend._domainkey.mail.jottem.co.uk` (TXT) | RSA public key, selector `resend` |
| DMARC | `_dmarc.jottem.co.uk` (TXT — **at the organizational root**, not the subdomain) | `v=DMARC1; p=none;` |

DMARC deliberately sits once at the org root rather than being duplicated on the subdomain — DMARC lookups walk up to the organizational domain per RFC 7489 when a subdomain has no override of its own, so this one record already covers `mail.jottem.co.uk`. Started at `p=none` (monitor-only) rather than an enforcing policy, to watch for problems before tightening later.

`sendEmail.ts`'s `from` changed from the Resend sandbox address (`onboarding@resend.dev` — a domain shared across every Resend trial account, fine for dev, unsuitable for anything real) to `"Jottem <bookings@mail.jottem.co.uk>"`.

**Verified for real via mail-tester.com**, not just DNS lookups: **10/10**, with two amber flags on the report — both non-issues, worth remembering so they aren't re-investigated as bugs later:

- *"Could not verify DMARC record"* — mail-tester's own checker admits it can't confidently validate a DMARC record applied via the parent domain (a limitation of their tool, not a real gap — see the RFC 7489 note above). The report's own "Verification details" actually confirm it's working: `dmarc=none (p=none dis=none) header.from=mail.jottem.co.uk` (DMARC was evaluated and the policy read correctly — `dmarc=none` here means "policy is `p=none`", not "no record found") plus `dkim=pass` **aligned** (`header.d=mail.jottem.co.uk` matches `header.from`). Aligned DKIM alone is sufficient for DMARC to pass, so this would already pass cleanly under an enforcing policy today.
- *Missing `List-Unsubscribe` header* — only a real requirement for bulk/marketing email under CAN-SPAM-style rules. Every email this app sends (confirmation, accepted/rejected/cancelled, reminder, review invite, waitlist, loyalty tier) is transactional, triggered by a specific booking/customer action, and already has its real equivalent: `customer_notification_preferences` (`email_confirmations`/`email_reminders`), checked before every send. Would only become a genuine requirement if real marketing sends are ever added.

**`PUBLIC_APP_URL` / `SITE_URL` repointed to the real domain:** both Supabase secrets set to `https://jottem.co.uk`. Along the way, discovered `SITE_URL` had never actually been set as a secret at all — `on-booking-updated` and `_shared/notifyWaitlist.ts` had been silently running on their hardcoded `https://jottem.netlify.app` fallback literal this whole time (from an earlier session's domain-rename-for-testing pass). Updated both fallback literals in code too, for hygiene, in case the secret is ever unset again. Worth remembering: secret changes take effect immediately at runtime (`Deno.env.get`, no redeploy needed) — only the code-literal change actually required one.

**Redeployed twice** across this work (once for the rename, once for the from-address change) — every function importing `_shared/sendEmail.ts` or `_templates/*.ts`, per the deployment hygiene rule above: `on-booking-created`, `on-booking-updated`, `send-reminders`, `expire-waitlist`, `send-guest-booking-link`, `test-resend-connection`.

**DMARC reporting + reply-to fix (2026-08-18):** the `p=none` DMARC record above had no `rua=` reporting address — zero visibility into pass/fail rates. Fixed by adding a **subdomain-specific** record at `_dmarc.mail.jottem.co.uk` (`v=DMARC1; p=none; rua=mailto:info@jottem.co.uk;`), which per RFC 7489 takes precedence over the org-root record for `mail.jottem.co.uk`'s own mail. Required standing up a real `info@jottem.co.uk` mailbox first (confirmed live via a real MX record on the domain, `mx.enmail.co`). While in there, also fixed a real bug: `sendEmail.ts` had no `reply_to` set, so it defaulted to the `from` address (`bookings@mail.jottem.co.uk`) — which has **no MX record at all** (only the `send.` sub-path Resend uses for its own feedback loop does), meaning any customer reply would have hard-bounced straight back to them. Added `reply_to: "info@jottem.co.uk"` and redeployed the same 6 functions as above.

**Analytics scripts:** Google Analytics (`gtag.js`, measurement ID `G-F73WHTVP8S`) and Contentsquare (Hotjar, `hjid: 6764177`) both added to `app/src/app.html`'s `<head>` — gtag as the very first item per Google's own install instructions, Contentsquare directly after. Both are static `<script>` tags with no environment gating, so they'll also fire on local dev and Netlify deploy previews, not just real production traffic.

**Still open — see "Next Session — Pick Up Here" above.**

---

### Error Monitoring — Sentry (Go-Live Prep, 2026-08-18)

Added after a deliberate "is now a good time?" discussion — concluded yes, given real user traffic was about to start and this project's own incident history (documented throughout this file) is almost entirely made of *silent* failures: stale deploys, wrong column names, swallowed errors nobody was watching. Scoped as two separate integrations from the start, not one.

**Two separate Sentry projects, not one shared project** — `jottem-app` (SvelteKit) and `jottem-edge-functions` (Deno), each with its own DSN, so frontend crashes and backend logic errors don't get mixed into one triage view.

**SvelteKit app side — manual setup, not the install wizard:**
- `@sentry/sveltekit` installed. `hooks.client.ts` calls `Sentry.init({ dsn: env.PUBLIC_SENTRY_DSN, tracesSampleRate: 0 })` (via `$env/dynamic/public`, deliberately not `$env/static/public` — static public env imports fail to resolve at all if the referenced var isn't present in the environment, which would have broken the build before the DSN was ever configured; dynamic never throws, just resolves to `undefined`). `hooks.server.ts` does the same server-side `Sentry.init()`, and composes `Sentry.sentryHandle()` with the existing Supabase-session `handle` hook via `sequence()` rather than replacing it. Both hooks export `handleError = Sentry.handleErrorWithSentry()`.
- **The install wizard (`npx @sentry/wizard`) was deliberately not run.** It would have tried to rewrite `hooks.server.ts`, which already has custom Supabase session logic merged in — real risk of clobbering it. It would also add a Vite plugin for source-map upload, and `@sveltejs/adapter-netlify` is explicitly **not** on Sentry's list of officially-supported adapters (only `adapter-node`/`adapter-auto`/Vercel are, per their own docs). Given this was built under a 48-hour go-live deadline, the lower-risk manual path won: skip anything not proven safe for this specific adapter, and actually verify (`npm run build` + `npm run check`) immediately after wiring it in rather than assume it's fine. Both passed clean — the only 2 pre-existing type errors are unrelated Chart.js typing issues in `RingChart.svelte`. Source maps (nicer stack traces) are a possible future addition once this is proven stable in production, not a blocker today.
- `PUBLIC_SENTRY_DSN` set in both Netlify (Site configuration → Environment variables, requires a redeploy to take effect) and the local `app/.env` (which, it turned out mid-session, already existed with real credentials in it — an earlier check in this same session incorrectly reported no local `.env` existed, caused by a working-directory mix-up, not an actual missing file).

**Edge functions (Deno) side — a shared helper, not a copy-pasted SDK call per function:**
- `supabase/functions/_shared/sentry.ts` — imports `npm:@sentry/deno@^8` (the exact import path and config confirmed against Supabase's own official docs example, not guessed). `Sentry.init()` sets `defaultIntegrations: false`, per Supabase's explicit guidance: the Deno SDK doesn't instrument `Deno.serve`, so a warm/reused isolate has no per-request scope isolation — leaving default integrations on risks one request's error context leaking into another's event. Context is passed directly to each `captureError(err, context)` call instead. `tracesSampleRate: 0` (pure error tracking, no performance tracing, to start). `captureError()` always `await`s `Sentry.flush(2000)` before returning, since an edge function's isolate can be torn down immediately after the response is sent — a fire-and-forget capture call could easily lose the event.
- Wired into **all 9 real edge functions** (`notify-waitlist` skipped — confirmed dead/superseded legacy code, see "Legacy `notify-waitlist` function" above). Every function's outer catch (the one that returns the 500) captures. Additionally, `on-booking-updated` (13 capture points total) and `expire-waitlist` (5) also got it wired into their **intentionally-swallowed inner catches** — a failed tier-reached email, a failed waitlist notification, a failed loyalty refund, etc. Those try/catches stay exactly as isolated and non-fatal as they were designed to be (see "Loyalty Points Refund Policy", Step 8.7/8.9 notes above) — Sentry only adds visibility, it doesn't change what's fatal. This was a deliberate scope decision, not default behaviour: this codebase's own incident history (`get-available-slots` running a month stale, `email_enabled` silently defaulting to "send anyway", the loyalty tier email/notification_log CHECK-constraint gaps) is almost entirely made of exactly this failure shape — something caught by an inner try/catch and only ever `console.error`'d. An outer-catch-only integration would have caught none of those historical bugs, since they never reached the outer catch in the first place.
- `SENTRY_DSN` set as a Supabase secret — takes effect immediately at runtime, no redeploy needed for the secret itself, though all 9 functions were redeployed anyway since the code (the new import + capture calls) had changed.

**Verified with real triggered errors on both sides, not just config review:**
- Edge functions: sent deliberately malformed JSON to `test-resend-connection` (a safe target — no real data touched), confirmed the resulting `SyntaxError` appeared in the `jottem-edge-functions` Sentry project.
- App side: hit a real debugging trail before landing on a working verification method. A plain `throw new Error(...)` typed into the browser console appeared to go nowhere at first — ruled out extensions and stale tab state (incognito + a different browser still showed nothing), which pointed at the test *method* rather than the integration. Temporarily added `debug: true` to `Sentry.init()` (verbose SDK logging) and a `window.__sentryTest()` helper that calls `Sentry.captureException()` directly, bypassing `window.onerror` propagation entirely. That returned a real Sentry event ID immediately — searching Sentry's UI for that **exact event ID** (rather than browsing Issues by title/filter/date range) found it right away. Conclusion: the integration had been working the whole time: the actual problem was a findability/filtering issue in the Sentry UI, not a delivery problem. Both the `debug: true` flag and the `__sentryTest()` helper were removed again once confirmed — leaving debug logging on would have spammed every real user's console.

---

### Sitemap & robots.txt (Go-Live Prep, 2026-08-18)

- **`src/routes/sitemap.xml/+server.ts`** — generates `sitemap.xml` dynamically from a live query against `shops` (`is_active = true`) on every request, rather than a hand-maintained static file. Includes `/`, plus `/book/{slug}` and `/reviews/{slug}` for every active shop. Deliberately dynamic because this is a multi-tenant app — a static sitemap would need manual editing every time a new client's shop goes live via `onboarding.md`, and would silently go stale the same way this project's edge function deploys have historically gone stale (see "Edge Function & Migration Deployment Hygiene" above). Uses `locals.supabase` (anon-key, RLS-respecting client), same as the public booking page's own query pattern — no admin client needed since this is fully public data.
- **`static/robots.txt`** — was previously a placeholder (`Disallow:` with nothing after it, i.e. allow everything). Replaced with real rules: disallows `/admin/`, `/dashboard`, `/account`, `/booking/` (the customer-specific booking detail pages — distinct from the public `/book/` flow, which stays crawlable), `/bookings`, `/demo` (a leftover default SvelteKit-scaffold route from `npx sv create`, never deleted, harmless but not real content), `/auth/` (the OAuth/magic-link callback endpoint), and `/api/`. Adds a `Sitemap:` directive pointing at the new endpoint.
- **`snips-test` decision (resolved 2026-08-19):** the seed/demo shop from `supabase/seed.sql` is being kept `is_active = true` deliberately — it's now doubling as a personal admin+customer testing sandbox (see "Multi-Shop Customer Identity Fix" below). Being active still makes `/book/snips-test` and `/reviews/snips-test` technically reachable and crawlable (`robots.txt` only blocks admin/account/auth-type paths, not `/book/`), so `sitemap.xml`'s query gained a `.neq('slug', 'snips-test')` filter alongside `is_active` — it's simply never listed for indexing, without needing to touch `robots.txt` or hand-maintain a growing exclusion list for future test shops.

---

### Auth Email Flows — Password Reset Hardening (2026-08-19)

First real customer hit "the password reset email tries to log me into localhost" the day after go-live — turned into a full audit of both Supabase Auth email flows (password reset, signup confirmation). Three separate real bugs found and fixed for password reset; signup confirmation has the identical underlying issue, deliberately deferred (see "Next Session — Pick Up Here" above). Branch `release/password-reset-issues`.

**Root cause #1 — the Auth dashboard's Site URL was still `http://localhost:5173`.** `resetPasswordForEmail`'s own `redirectTo` was already dynamic in code (`${url.origin}/reset-password`, not hardcoded), but Supabase validates `redirectTo` against a separate **Redirect URLs allow-list** in the dashboard — if it's not on the list, Supabase silently ignores it and falls back to Site URL instead. Fixed: Site URL → `https://jottem.co.uk`, added `https://jottem.co.uk/**` to Redirect URLs (kept `http://localhost:5173/**` too, for local dev). **This dashboard setting is entirely separate from the `PUBLIC_APP_URL`/`SITE_URL` Supabase *secrets*** used by edge functions (see "Production Domain & Email Setup" above) — fixing one does not touch the other.

**Root cause #2 — Supabase Auth emails were never actually going through Resend.** `_shared/sendEmail.ts` only covers booking-related emails sent from edge functions (see the note on the Notification System table above); Auth's own emails (confirm signup, reset password) go through Supabase's separate built-in mailer unless custom SMTP is explicitly configured — which it wasn't. The built-in mailer is not meant for production use (very low rate limit, shared/generic sending domain, easily spam-flagged). Fixed by wiring Supabase's custom SMTP settings to Resend, reusing the already-verified `mail.jottem.co.uk` sending domain rather than standing up a second one.

**Reset-password email template restyled** to match the booking emails' dark theme (`#0f0f0f`/`#1a1a1a` card, Jottem wordmark, same font stack). This template lives in the Supabase dashboard's own Email Templates editor (plain HTML + Go template variables like `{{.EMAIL}}`), **not** `_templates/*.ts` — it isn't part of the Resend/edge-function pipeline at all. CTA colour is a fixed `#2d5a27` (`app.css`'s `--color-primary`) rather than a dynamic per-shop colour, since this is a platform-level email with no shop/booking context to pull one from. Signup confirmation's template is still the unstyled Supabase default — deferred along with its flow fix below.

**Root cause #3 — PKCE cross-device redemption failure (the real bug, only found via live testing on a phone).** Supabase's default reset link (`{{ .ConfirmationURL }}`) drives a PKCE code exchange, which requires a `code_verifier` secret stored only in the browser that originally called `resetPasswordForEmail` — i.e. it only works if the same browser/device that requested the reset also clicks the email link. Password reset is exactly the flow most likely to be requested on one device (desktop) and opened on another (phone), so this reliably broke for a real user. Confirmed by elimination, not assumption: mail-app link prescanning was ruled out by manually copy-pasting the link into an incognito window on the phone, which still failed with `"Auth session missing!"` — the signature of the client-side auto-exchange silently failing with no verifier available, not a scanner consuming the token first.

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

`verifyOtp` establishes the session **server-side**, directly on the response that redirects to `next` — no locally-stored secret required, so it works from any device. The email template's button now links to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password` instead of `{{ .ConfirmationURL }}`. On failure, `/forgot-password` now shows a plain "that link had expired or already been used" notice (`?expired=1`, via a new `load` function) instead of surfacing the raw Supabase SDK error string.

**Gotcha hit while wiring this up — `{{ .SiteURL }}` is a literal string substitution, not a smart join.** Site URL was still set to `https://jottem.co.uk/auth/callback` at this point (a leftover from before `/auth/confirm` existed — see below), so `{{ .SiteURL }}/auth/confirm?...` produced the nested `https://jottem.co.uk/auth/callback/auth/confirm?...` — a 404. Fixed by changing Site URL back to the bare origin (`https://jottem.co.uk`), and making the one thing that actually depended on Site URL carrying a path — the signup-confirmation email's implicit redirect target — explicit in code instead of implicit in dashboard config: `register/+page.server.ts`'s `signUp()` call now passes `options.emailRedirectTo: ${url.origin}/auth/callback` directly, so it no longer depends on what Site URL happens to be set to.

**Gotcha hit right after that — a successful `verifyOtp` still got the user bounced straight past the reset form into `/dashboard`.** `(public)/+layout.server.ts`'s blanket auth-route guard —
```ts
const authRoutes = ['/login', '/register', '/forgot-password', '/reset-password']
if (user && authRoutes.includes(url.pathname)) redirect(303, '/dashboard')
```
— included `/reset-password` in its blocklist. Since `verifyOtp` genuinely signs the user in (that's how a recovery token works), the guard saw "authenticated user visiting an auth route" and redirected away before the "set new password" form ever rendered — indistinguishable, from the guard's point of view, from an already-logged-in user circling back to `/login`. Fixed by removing `/reset-password` from that blocklist — being authenticated is the correct, required state on that page (whether via a fresh recovery token or an already-logged-in user choosing to change their password), unlike `/login`/`/register`/`/forgot-password`, which genuinely make no sense once signed in.

**Verified end-to-end on a real phone** after all three fixes: fresh reset email → tapped on mobile → landed on "Set new password" → submitted → redirected to dashboard, logged in with the new password. `npm run check` confirmed clean afterward (the only 2 errors are the pre-existing, unrelated `RingChart.svelte` Chart.js typing issue — see "Error Monitoring — Sentry" above).

**Signup confirmation fixed the same way, same session.** `(public)/auth/callback/+server.ts` had the identical weakness — raw PKCE `exchangeCodeForSession(code)`, unconditional `redirect(303, '/dashboard')` regardless of whether the exchange actually succeeded — and worse than reset-password's original bug: completely silent (no hash-fragment error even, just a bare bounce to `/login` via the downstream customer-area guard), with no "resend confirmation" option anywhere for a new user to recover from it. Fixed by repointing the "Confirm signup" template at `/auth/confirm?token_hash={{ .TokenHash }}&type=signup&next=/dashboard`, and making `/auth/confirm`'s failure redirect branch on `type` (`signup` → `/register?expired=1`, `recovery` → `/forgot-password?expired=1`, `invite` → `/login?expired=1` — see below) instead of assuming recovery-specific messaging. `register/+page.server.ts`'s `load` gained the same `?expired=1` handling as `/forgot-password`.

### Auth Flow Hardening, Continued — Role-Aware Redirects & the Invite Flow (2026-08-19)

The password-reset fixes above didn't fully explain the next real incident: the first onboarded shop owner (set up per `onboarding.md`, with `user_roles` role `'owner'` and `shops.owner_id` correctly linked) reported being unable to reach `/account` from `/dashboard` after resetting their password. Sentry showed Safari/iOS — a red herring. The link itself is a completely plain `<a href="/account">`, nothing platform-specific about it.

**The real bug: `login` and `reset-password` redirected every user to the customer `/dashboard`, with no role check at all.** An owner should never land on `(customer)/dashboard`/`/account` in the first place — those routes are customer-only, and this owner correctly has no `customers` row (owners don't need one). But `reset-password/+page.server.ts`'s post-update redirect was hardcoded to `/dashboard`, and `login/+page.server.ts`'s default (no explicit `redirectTo`) fell back to the same. So the owner reset their password, got dropped onto the customer dashboard instead of `/admin/dashboard`, and from there clicked into `/account` — which is where the harder failure actually surfaced (see below). Fixed with a new shared helper, `$lib/server/postAuthRedirect.ts`:

```ts
export const postAuthRedirectPath = async (supabase: SupabaseClient, userId: string): Promise<string> => {
  const role = await getRole(supabase, userId)
  return role ? '/admin/dashboard' : '/dashboard'
}
```

Wired into both `login/+page.server.ts` (load-time redirect for an already-logged-in user, and the post-login action) and `reset-password/+page.server.ts`'s post-update redirect. An explicit `redirectTo` query param (e.g. a customer bounced here from a guarded page) is still honoured as-is; only the *default* landing page is now role-aware, via the existing `getRole` helper (already used for admin route guards — see "Shared Server Utilities" above).

**Secondary, independent bug found in the same investigation: `(customer)/account/+page.server.ts` only looked up the customer by `user_id`, with no fallback to `email`.** Every other auth-linked page load in this app (`/dashboard`, per its own documented pattern — see "Shared Server Utilities" above) queries by `user_id` first, then falls back to `email` via the admin client and patches `user_id` onto the row for next time. `/account` never did this — if the fallback hadn't already run (e.g. patched by the time `/dashboard` loaded), or for a customer who booked as a guest and never visited `/dashboard` first, `/account` would find nothing and silently redirect back to `/dashboard` with zero explanation. Fixed to match the `/dashboard` pattern exactly, and changed `.single()` (throws on zero rows) to `.maybeSingle()` (returns `null` cleanly) so a genuine "no row" case isn't conflated with a real query error.

**Decision point this raised: how the first owner was actually onboarded didn't match `onboarding.md`.** Step 1 documents using Supabase's built-in **Invite user** flow. What was actually done for the first client was a workaround — manually add the user via Authentication → Users, then send a password-reset email to replace the default password — because at the time, only password-reset had been hardened. Discussed and decided: **standardise on the real Invite flow going forward**, matching the doc as originally written, rather than keeping the manual-add workaround as the documented process. This meant the Invite email needed the identical hardening pass:

- `/auth/confirm` already handles any `token_hash`/`type` pair generically — added `type === 'invite'` to its failure-redirect branch, sending to `/login?expired=1` (an invited owner can't self-serve a new invite the way `/register` or `/forgot-password` let a customer retry — only re-sending it from the Supabase Users screen works, per `onboarding.md`'s own note).
- `login/+page.server.ts`'s `load` now accepts `?expired=1` the same way `/forgot-password` and `/register` do; `/login` shows "That invite link has expired or already been used. Please contact us for a new one."
- The "Invite user" email template restyled to match the brand (same dark theme as the other two), with its button pointed at `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/reset-password` — landing an invited owner on the same "set your password" form the recovery flow uses, after which the new role-aware redirect correctly lands them on `/admin/dashboard`.

All three Supabase Auth email flows (password reset, signup confirmation, invite) now share the one hardened `/auth/confirm` route and are immune to the cross-device PKCE issue that started this whole investigation. Only password reset has actually been click-tested on a real device so far — see "Next Session — Pick Up Here" above.

---

### Multi-Shop Customer Identity Fix (2026-08-19)

Sanity-checking the `/account` fix above raised a direct question: since the newly-onboarded owner has no `customers` row (correct — owners don't need one), would he need a *second account* to also use Jottem as a customer somewhere else? The honest answer exposed a real, platform-wide gap: **no second login is ever needed** (`auth.users` is global, not per-shop), but **every customer-area page assumed a person has at most one `customers` row across the entire platform** — when `customers` is deliberately scoped by `shop_id` + `email` (see "Shared Server Utilities" above), meaning a person who's booked at two different Jottem shops legitimately has two rows sharing one `user_id`. Every `.eq('user_id', user.id).single()`/`.maybeSingle()` lookup in the customer area breaks the moment that happens — not "no data," an actual query error, since `.single()`/`.maybeSingle()` are built on "at most one row" and don't handle two gracefully.

Dormant today (only one shop exists), but not hypothetical — it's exactly what happens the moment a second shop shares even one customer with the first, which is the platform's entire growth model.

**Fix: a new shared helper, `$lib/server/resolveCustomerIds.ts`:**

```ts
export const resolveCustomerRows = async (
  admin: SupabaseClient,
  userId: string,
  email: string | null | undefined
): Promise<CustomerRow[]> => {
  const { data: byUserId } = await admin.from('customers').select('id, shop_id, loyalty_points').eq('user_id', userId)
  const rows: CustomerRow[] = byUserId ?? []
  if (email) {
    const { data: byEmail } = await admin.from('customers').select('id, shop_id, loyalty_points').eq('email', email).is('user_id', null)
    for (const row of byEmail ?? []) {
      await admin.from('customers').update({ user_id: userId, is_guest: false }).eq('id', row.id)
      rows.push(row)
    }
  }
  return rows
}
```

Returns every `customers` row belonging to a person (one per shop they've used), resolving by `user_id` first and claiming any row only matched by `email` — with `.is('user_id', null)` added as a genuine correctness improvement over the pattern it replaced, so it only ever claims genuinely-unlinked rows rather than any row matching that email regardless of who it's already linked to.

**Wired in everywhere the old single-row pattern existed:**

- **`/dashboard`** — fans out bookings/waitlist/loyalty queries across every shop the person has a `customers` row at, merges and sorts the results into one list. Loyalty renders as one card **per shop** (points don't sum meaningfully across different shops' programmes — `loyaltyByShop: ShopLoyalty[]` replaced the old single `loyaltyEnabled`/`loyaltyPoints`/`loyaltyLog` fields), and booking cards show the shop name once `hasMultipleShops` is true. With one shop, this renders identically to before — the loops just have one iteration.
- **`/account`** — loads the profile from whichever row is found; **saving propagates to every shop's row** (name/phone are the same person regardless of shop, so they're kept in sync on every save — deliberately simpler than building per-shop-editable profile fields, which nothing has asked for yet). Notification preferences upsert across all rows the same way. No UI changes needed at all — same form, safe underneath.
- **`/booking/[id]`** and **`/booking/[id]/review`** — ownership checks (`load` and their actions) now check membership across all the person's customer rows (`customerRows.some(row => row.id === booking.customer_id)`) instead of comparing against one resolved id.

**Not live-tested against real multi-shop data** — there's only one shop in production, so the aggregation path has no real second-shop customer to exercise yet. The single-shop path is unchanged in behaviour and typechecks clean; the actual fan-out/merge logic is verified by code review only until a second shop exists.

**Same investigation surfaced unrelated dead infrastructure, cleaned up in the same pass:** tracing an unexplained `snips`-named Supabase secret (`supabase secrets list`, predating this session) led back to the abandoned pre-Resend Brevo integration. `snips` and `BREVO_TEMPLATE_GUEST_BOOKING_LINK` were both created at the *exact same timestamp* as the Brevo→Resend migration commit — strong circumstantial evidence `snips` was an accidental stray argument in that original `supabase secrets set` call (Supabase's CLI never exposes plaintext values, so this couldn't be confirmed directly, only inferred). Neither secret, nor `BREVO_API_KEY`, is read by any live logic path — `BREVO_API_KEY` was the one exception still technically wired up, via `_shared/brevo.ts`, imported only by the `notify-waitlist` edge function, which was still deployed (`status: ACTIVE`) but genuinely orphaned — no cron, webhook, or trigger anywhere called it; the real logic has lived in `_shared/notifyWaitlist.ts` since Step 8.7. Full cleanup: deleted the deployed function (`supabase functions delete notify-waitlist`), its source (`supabase/functions/notify-waitlist/`, `_shared/brevo.ts`), its `[functions.notify-waitlist]` block in `config.toml`, and all three secrets.

---

### Coming Soon Landing Page (2026-08-19)

The root landing page (`(public)/+page.svelte`) had never been properly built — it was a barely-styled stub (`<h1>Welcome to Jottem!</h1>` plus one line of copy) importing `landing/Nav.svelte`. Replaced with a real dark-themed "coming soon" page ahead of the eventual full marketing site.

**Structure:** a minimal top bar (Jottem wordmark + a "Sign in" link to `/login`), a centered hero (a "Coming soon" pill badge, the wordmark itself standing in for a not-yet-ready logo, a tagline, and a `mailto:info@jottem.co.uk` "Contact us" button), and a real footer.

**Used the existing `--color-brand-*` design tokens** already defined in `app.css` (`--color-brand-background: #121412`, `--color-brand-primary: #2d5a27`, `--color-brand-secondary: #8e4432`, `--color-brand-text`, `--color-brand-subtext`) — a separate, deliberately dark palette from the light-themed app UI (`--color-bg: #fafafa` etc.) and from per-shop `client_branding`, used specifically for the platform's own marketing surface. These same tokens already backed `landing/Button.svelte` and the (broken) `landing/Nav.svelte`, so this page stays consistent with them rather than introducing new ones.

**`landing/Footer.svelte` was an empty stub file until today** — built out for real (brand name, copyright, contact email) as a proper reusable component rather than inlining footer markup directly in the page, matching the "one component per file" convention. `landing/Hero.svelte` is still an empty stub, untouched — not needed for this page's simpler layout.

**Deliberately did not reuse `landing/Nav.svelte`.** It's a fuller pre-built nav scaffold (Home/About/Pricing/Testimonials/Contact links, a hamburger menu, a logo `<img>`) that predates this work, but it's broken: every link past Home points at a page or anchor that doesn't exist (`/about`, `/#Pricing`, `/#Testimonials`), and its logo `<img>` renders with an empty `src` (a commented-out import references an unrelated leftover file, `GMW_Logo.webp`) — a broken-image icon on load. Using it on a page whose entire point is "we're not fully live yet, here's how to reach us" would have undercut that message immediately. Left as-is and flagged for a proper pass once there's an actual multi-page marketing site to build real nav links for — see "Next Session — Pick Up Here" above.

**Verified with a real dev-server screenshot** (Playwright, both 1280px desktop and 390px mobile viewports) rather than code review alone — confirmed the dark theme renders correctly (no broken/literal CSS variable text), contrast is readable, the footer stacks cleanly on mobile, and all expected elements are present. Throwaway screenshot scripts and the dev server process were cleaned up afterward, matching the pattern used for every other browser-verified UI change in this file (Pickr, Admin Nav, Admin Settings componentisation).

**Deliberately deferred, not forgotten:** the logo is still a text placeholder (per explicit instruction — a real logo is "in the works"), and the favicon 404 (already tracked above) waits on the same asset. Both are one-line swaps once the logo exists.

---

### Booking Auto-Accept & Double-Booking Race Fix (2026-08-21)

**Auto-accept wired up.** `shop_preferences.auto_accept` already had working backend logic — `on-booking-created` checked it and auto-updated a new booking straight to `accepted`, skipping the owner-alert email — but no admin-facing control: `BookingPreferences.svelte` rendered it as a hardcoded `<Toggle checked={false} disabled>` with a `ComingSoon` badge, and `updatePreferences` never read or wrote the column. Fixed the normal way: a live `Toggle` bound to local `$state` (seeded from `preferences.auto_accept`, re-synced via `$effect` on same-route nav, matching the Waitlist/Notifications pattern), a hidden `auto_accept` input rendered only when on, and `updatePreferences` now reads `formData.get('auto_accept') === 'on'` and includes it in the `shop_preferences` update alongside `booking_window_days`/`buffer_minutes`.

**Bug found while wiring it up: auto-accept shops were double-emailing every customer.** `on-booking-created` always sent the "we've received your request" confirmation email first, *unconditionally* — then, for auto-accept shops, immediately updated the booking to `accepted`. That UPDATE fires `on-booking-updated`'s webhook, whose `handleAccepted` sends its own "your booking is accepted" email. Customers on auto-accept shops were getting both emails seconds apart for what's effectively one event. Fixed by wrapping the confirmation email + its `notification_log` insert in `if (!isAutoAccept)` — auto-accept shops' customers now get exactly one email, the acceptance one, sent by the already-working `handleAccepted` path. Non-auto-accept shops are unchanged.

**Separate, more serious bug found by directly testing the concurrency guarantee.** Before trusting auto-accept with real simultaneous demand, ran an actual concurrency test: two guest booking requests fired at the identical open slot on `snips-test` within ~20ms of each other via two parallel `curl` calls against a local dev instance. **Both succeeded** — two real, fully overlapping `pending` bookings for the same barber, confirmed by querying `bookings` directly.

Root cause: `bookings` has two separate overlap protections from `20260414174423_booking_overlap_protection.sql`, and only one of them was ever actually reachable —
- `enforce_booking_no_overlap`, a `BEFORE INSERT` trigger running a plain `SELECT EXISTS(...)` check — genuinely active, but **not race-safe** under Postgres's default READ COMMITTED isolation. The SELECT takes no lock; two concurrent transactions can both pass the check before either commits, exactly as observed.
- `create_booking()`, a Postgres function using `pg_advisory_xact_lock(hashtext(barber_id || start_at))` specifically to close that gap by serialising concurrent requests for the same slot — **never called anywhere in the app.** `(public)/book/[slug]/+page.server.ts`'s `confirm` action does a plain `admin.from('bookings').insert(...)`, not `supabase.rpc('create_booking', ...)`. The lock had been dead code since it was written.

**Fix: a database-level GiST exclusion constraint**, not an app-code fix, so protection doesn't depend on every insert path (current or future — admin manual-add, imports, etc.) remembering to take a lock first:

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

Migration: `20260821000000_bookings_no_overlap_exclusion.sql`. Before applying, ran a pre-flight query across every shop's bookings for existing overlaps — found none, so the `ALTER TABLE` was guaranteed to succeed against real data (only `snips-test` and one inactive, customer-less real shop exist at this point, which is exactly why this was done now rather than later). `db push` applied cleanly this session with no connection-pooler workaround needed, unlike some earlier migrations documented elsewhere in this file.

`enforce_booking_no_overlap` was deliberately **left in place**, not removed — it still gives an immediate, friendlier `'BOOKING_OVERLAP'`-message error in the common non-racing case (e.g. booking against stale client-side slot data). The exclusion constraint is what actually closes the race; the trigger is just a nicer first line of defence when there's no race to begin with. On a genuine race, the constraint is what fires, surfacing as Postgres error code `23P01`. The `confirm` action's error handling now checks for either (`bookingErr?.code === '23P01' || bookingErr?.message?.includes('BOOKING_OVERLAP')`) and returns `fail(409, { error: 'Sorry, that time slot was just booked by someone else. Please choose another time.' })` instead of the generic 500 it fell back to before.

**Re-verified after the fix, same method:** identical concurrent-request test against a fresh open slot — one request succeeded (`303` redirect to the confirmation page, booking landed as `accepted` via auto-accept), the other got the clean `409`. Confirmed via direct query that only one booking row exists for that slot. All test bookings/customers from both the before and after runs were deleted afterward.

**How the test was actually run, for reproducing this pattern later:** no local Postgres/Docker needed — pointed a second local `vite dev` instance (a spare port, since a dev server was already running) at the real linked Supabase project using `app/.env`'s existing credentials, fetched a genuine open slot from the deployed `get-available-slots` function, then fired two `curl -X POST .../book/<slug>?/confirm` requests in the background (`&` + `wait`) with the `x-sveltekit-action: true` header for a clean JSON response instead of a redirect, identical `service_id`/`start_at`, different guest customer details. Windows `curl` needed `--ssl-revoke-best-effort` against Supabase's endpoints — plain `curl` failed with a `schannel`/CRYPT_E_NO_REVOCATION_CHECK error trying to check certificate revocation, unrelated to the app itself.

---

### Manual Booking Entry (Step 8.11, branch `feature/ManualEntry`, 2026-08-25)

Lets shop staff create a booking directly from `/admin/bookings/new` — walk-ins, phone bookings — rather than only through the public `/book/[slug]` flow. Scoping was discussed up front rather than assumed; final decisions:

- **Availability is free-entry, not `get-available-slots`-driven.** Staff pick any date/time via plain inputs — deliberately bypassing the slot-availability engine, since overriding a shop's own hours for a regular is the whole point of a manual entry. A read-only **day agenda** (`$lib/server/getDayAgenda.ts`) renders alongside — that barber's existing bookings + blocked slots for the selected date — so staff aren't picking blind, without needing to build a second availability engine. The `bookings_no_overlap` exclusion constraint (see above) remains the only hard backstop against a genuine double-booking.
- **Customer**: search existing customers (name/email/phone, `GET /admin/bookings/new/search-customers`) with inline new-customer fields as a fallback, resolved via the existing `resolveCustomer` helper — same as the public flow.
- **Status**: staff pick `accepted` or `completed` directly (never `pending` — there's no one else to review it).
- **Notifications**: an "send confirmation email" checkbox, unchecked by default, shown only when status = Accepted. A Completed entry always gets the normal completed-notification treatment (loyalty award, tier check, review invite) with no override, matching how completing any other booking works.
- **Discounts/loyalty redemption**: explicitly out of scope for v1.
- **Time input**: split into two `<select>` dropdowns (hour, 24hr; minute, 5-min steps) rather than a native `<input type="time">`, combined into an `HH:MM` string via a hidden field — requested after the native time input proved awkward on mobile in testing.

**Core design problem: `on-booking-created`/`on-booking-updated` fire unconditionally on every INSERT/UPDATE, regardless of code path.** Rather than duplicate their email/loyalty logic in SvelteKit, the manual-entry helper (`$lib/server/createManualBooking.ts`) controls behaviour purely via **which status the new row lands in, and whether a follow-up UPDATE happens**, reusing the existing webhooks unchanged:

| Target | Notify? | Mechanism |
|---|---|---|
| `accepted` | No (default) | Single INSERT direct to `status: 'accepted'`. No UPDATE ever fires → `on-booking-updated` never runs → no email. |
| `accepted` | Yes | INSERT at `pending` → immediate UPDATE to `accepted`. The UPDATE fires the real `handleAccepted` — normal `bookingAccepted` email, exactly as any other acceptance. |
| `completed` | n/a (always fires, same as marking any booking completed) | INSERT at `pending` → UPDATE straight to `completed`, **skipping `accepted` as an intermediate step** so no spurious "your booking is accepted" email fires for something that already happened. Fires `handleCompleted` — loyalty award, tier check, review invite. |

A new `bookings.created_by_staff boolean not null default false` column (migration `20260825000000_bookings_created_by_staff.sql`) lets `on-booking-created` no-op entirely for staff-created rows — a single early-return guard reading `payload.record.created_by_staff` directly off the webhook payload, no query needed. `on-booking-updated` needed **no changes at all**, since its real behaviour is exactly what's wanted whenever the helper deliberately performs the follow-up UPDATE. Net effect: zero new email-sending code anywhere.

`createManualBooking` and `getDayAgenda` are both deliberately single-item primitives (one booking in/out, one date in/out, no shared state) — not because v2 is being built now, but because the user specifically asked for the architecture to leave room for two future directions without a rewrite: (a) multiple bookings in one submission for the same day (e.g. parent + 2 children back-to-back), and (b) a recurring series across multiple days (e.g. every 2 weeks, mirroring `blocked_slots`' `recurrence_id`/`recurrence_pattern` precedent). Either would just loop the existing primitive, each call independently try/caught (same pattern as `_shared/notifyWaitlist.ts`'s broadcast mode) — no v1 code needs to change to support it.

**Incidental cleanup bundled in:** `londonOffset`-style day-boundary construction was already duplicated in `admin/analytics/+page.server.ts` and `admin/bookings/+page.server.ts` — this feature needed a third copy, past the three-strikes threshold, so it's now `$lib/utils/london.ts` (`londonOffset`, `londonDateTimeToIso`, `londonDayBounds`), with both existing call sites refactored to import it.

**Two real bugs found after the initial build, both via actual testing, not review:**

- **Customer search silently returned "no matches" for everything.** First fix attempt assumed (by analogy with `DatePicker.svelte`'s `joinWaitlist` fetch) that a SvelteKit action-fetch response's `data` field was already a plain object needing no parsing. Wrong — confirmed via a direct `curl` against the live dev server that `data` is a **devalue-encoded string** (`"[{\"error\":1},\"Not authenticated\"]"`), not JSON. The same `curl` test proved the pre-existing `joinWaitlist` action has this identical latent bug (its real error messages never actually reach the UI) — flagged, not fixed, out of scope for this feature. Rather than pull in `devalue` as an undeclared transitive dependency to decode it properly, search was converted from a form action into a plain `GET /admin/bookings/new/search-customers` JSON endpoint (`+server.ts`, same auth-guard pattern as the CSV export endpoint) — no action-response wrapping to fight at all.
- **The date/hour/minute row could overflow its container on mobile.** A classic CSS grid/flexbox `min-width: auto` propagation issue: the hour+minute pair is wrapped in a `.time-group` div with `flex-shrink: 0` (so the two always wrap together rather than splitting apart independently), and that unshrinkable minimum width propagated all the way up to `.booking-form` — a CSS Grid item, which defaults to `min-width: auto` — forcing the whole card wider than its grid track instead of letting `.datetime-row`'s `flex-wrap` do its job. Fixed with `min-width: 0` on `.booking-form`. Worth remembering generally: an unshrinkable flex child several levels down can force a distant grid/flex-item ancestor to overflow its track, and the fix is `min-width: 0` at that ancestor, not more wrapping rules on the row itself.

**Regression-tested thoroughly before considering this done**, given how much of the existing webhook chain this touches:
- Real HTTP calls against the running dev server's public `/book/[slug]?/confirm` action (not a simulation) for both `auto_accept: true` and `auto_accept: false` on the `snips-test` sandbox shop, confirming normal (non-staff) bookings are completely unaffected by the new `created_by_staff` guard — correct emails, correct owner alerts, correct auto-accept flip, no `{"skipped":true}` false-positive.
- Direct DB-level status transitions replicating the admin `accept`/`reject`/`complete`/`no_show` actions exactly, including a genuine reject → waitlist-notify chain (a real waiting `waitlist_entries` row, confirmed flipped to `notified` with a real email sent) — direct proof that dropping the stale `"notify-waitlist"` DB trigger (see below) didn't touch the real notification mechanism.
- Used Resend's real testing address (`delivered@resend.dev`) rather than `@example.com` for anything that needed to exercise an actual send — Resend rejects `@example.com` recipients synchronously (422), which silently sabotaged an earlier test pass and looked like a code bug before being traced to the recipient domain.
- All test data (bookings, customers, waitlist entries, loyalty log rows) deleted afterward; `shop_preferences.auto_accept` restored to its original value.
- **Real production confirmation, same day:** the user placed a real booking through the live `jottem.co.uk` domain and received the confirmation email — closing out the long-pending "place one real e2e booking through the production domain" item.

Also see "Legacy `notify-waitlist` function — removed 2026-08-19" above for the stale DB trigger found and dropped during this session's regression pass (`20260825000001_drop_legacy_notify_waitlist_trigger.sql`) — a gap in that earlier cleanup, unrelated to manual entry itself but found while verifying it.

---

## Reference Docs

These files contain the full project plan and build checklist — read them when you need broader context on architecture, the DB schema, the booking state machine, or what phase of the build we're in:

- [`barbershop-booking-app-plan.md`](./barbershop-booking-app-plan.md) — full technical plan (architecture, DB schema, routes, edge functions, RLS strategy, feature list)
- [`barbershop-build-steps.md`](./barbershop-build-steps.md) — phased build checklist (companion to the plan above)
- [`onboarding.md`](./onboarding.md) — manual runbook for standing up a new client shop (Supabase Auth invite, shop/role creation, branding, go-live checks). Read before onboarding any new client, or before touching the Invite/signup/reset auth email flows — see "Auth Flow Hardening, Continued" above for why they're now linked.
