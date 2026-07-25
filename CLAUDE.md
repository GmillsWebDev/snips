# CLAUDE.md — Snips Project Conventions

This file instructs AI agents and coding assistants on the conventions, patterns and structure used in this project. Always follow these rules when generating or editing code.

---

## Project Structure

```
snips/
  app/                        ← SvelteKit frontend
    src/
      lib/
        components/
          ui/                 ← Shared UI primitives (Button, Input, Modal, Toast, Badge, ComingSoon, CookieConsent)
          booking/            ← Booking flow specific components
          admin/              ← Admin dashboard specific components (ColourRow)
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

### Don't mark shorthand action delegates as `async`
When a form action just delegates to another async function, omit `async` — the wrapper itself has no `await` and triggers JS-0116:

```typescript
// ✅ Correct
createFoo: ({ request, locals }) => runCreateFoo(request, locals, false),

// ❌ Wrong — triggers JS-0116
createFoo: async ({ request, locals }) => runCreateFoo(request, locals, false),
```

### Keep cyclomatic complexity low (JS-R1005)
Functions with many branches (> ~15 decision points) are flagged as very-high risk. When an action handler grows complex, split it: one function for auth + validation + lookup, separate helpers for each logical path (e.g. `applySingleUpdate` / `applyFutureUpdate`). The dispatcher stays simple; each helper handles one case.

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
- ❌ Do not mark shorthand action delegates `async` if the wrapper has no `await` (JS-0116)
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
- [x] 8.7 Waitlist feature end-to-end — admin settings toggle + mode, customer join flow on the booking page, customer dashboard view, `notifyWaitlist` shared helper wired into `on-booking-updated` on cancel/reject. See "Waitlist (Step 8.7)" below for full details, including the deployment and data gotchas hit along the way.
- [ ] 8.8 Mobile-optimised colour picker for branding settings
- [ ] 8.9 Loyalty tier–reached email notification & admin notification channel settings panel
- [ ] 9+ — Multi-barber expansion
- [ ] 10+ — Payments (Stripe)

Section 8 is in progress. Steps 8.1–8.7 are complete, plus the loyalty refund-on-rejection addition and a mobile date-picker UX pass (see "Key Implementation Details" below). Next up: 8.8 (mobile colour picker) or 8.9 (loyalty tier email + notification settings panel) — picking back up later this week.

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

- Lives at a single `/admin/settings` page (not sub-routes), with three sections: Booking Preferences, Display Settings (all coming-soon), and Branding
- Server actions: `?/updatePreferences` (validates `booking_window_days` 1–365 and `buffer_minutes` 0–120) and `?/updateBranding` (validates all four hex colours, normalises 3→6 digit)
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

**Email templates** — 7 files in `supabase/functions/_templates/`, each exporting `getSubject()` and a named HTML function:

| Template | Trigger |
|---|---|
| `bookingConfirmation` | Booking created (always) |
| `bookingAccepted` | Status → `accepted` |
| `bookingRejected` | Status → `rejected` |
| `bookingCancelled` | Status → `cancelled` |
| `bookingReminder` | Daily cron, 24hr before appointment |
| `reviewInvite` | Status → `completed` |
| `waitlistNotification` | Waitlist promotion |

All templates use dark-themed inline HTML with brand colour params. No Tailwind, no external CSS.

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

**`notification_log` schema:** `id`, `booking_id` (nullable as of Step 8.7 — see below), `customer_id` (added Step 8.7), `type`, `channel`, `status`, `sent_at`, `brevo_message_id` (legacy column, unused since Resend migration). Type constraint values: `'confirmation' | 'reminder' | 'accepted' | 'rejected' | 'cancelled' | 'waitlist' | 'review_invite'` — these are short names, **not** the camelCase template file names. `type = 'waitlist'` is logged against `customer_id` with `booking_id` left null, since a waitlist notification email goes out before any booking exists.

**`send-reminders` cron:** Runs daily at 7am UTC. Queries bookings starting between 23–25hr from now. Deduplicates by checking `notification_log` for an existing `type = 'bookingReminder'` row for that booking. Respects `email_reminders` preference.

**Admin booking detail:** Shows a "Notification history" panel listing all `notification_log` rows for the booking — type, channel, timestamp, status badge. Sits alongside the "Other bookings" panel on desktop; stacks on mobile.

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

**Legacy `notify-waitlist` function**: an early pre-Resend stub (imports `_shared/brevo.ts`, queries the old `waitlist` table) that predates the real implementation. Left deployed as-is rather than resurrected or deleted — the real logic lives in `_shared/notifyWaitlist.ts` and is called directly from `on-booking-updated`, so this function is dead code, not a live risk.

**Deployment lesson learned this session:** `get-available-slots` was found deployed from **2026-04-18** — about a month stale, predating both the split-shift refactor (2026-05-04) and the `shop_preferences` buffer_minutes migration (2026-05-09) it depends on, so the live function was silently running pre-refactor logic against a schema mismatch and never blocking out fully-booked days. There's no CI step that redeploys edge functions on merge — check `npx supabase functions list` (`updated_at`) against `git log` on the function's `index.ts` if a deployed function's behaviour doesn't match its source. `expire-pending` and `notify-waitlist` were also found stale (deployed 2026-04-10, never redeployed) during the same audit — flagged, not yet addressed.

**Same lesson recurred one session later:** commit `935833c` added the entire `notifyWaitlist` call into `on-booking-updated/index.ts` and created `_shared/notifyWaitlist.ts`, but `on-booking-updated` had last been deployed ~10 minutes *before* that commit landed — so production kept running the pre-waitlist version (reject/cancel emails only, no waitlist logic at all) until it was manually redeployed the next session. Symptom was silent: no error anywhere, `waitlist_entries.status` just never left `'waiting'` and the customer dashboard had nothing new to show. **Always redeploy the specific edge function after any commit that touches its `index.ts` or anything it imports from `_shared/`/`_templates/`** — don't assume a deploy earlier in the session covered code written later in the same session.

**Seed data:** `supabase/seed_july22_waitlist_test.sql` (+ `_undo.sql`) fully books out 22 July 2026 for testing. **Gotcha:** fixed-UUID seed scripts (following `seed.sql`'s convention) only work if the target environment was itself bootstrapped by `seed.sql` — a shop set up through real signup has its own generated barber/chair IDs, and a seed script written against the wrong ones fails silently (valid inserts, just against an unrelated barber) rather than erroring. Check the live `barbers`/`chairs` row IDs before reusing a fixed-UUID seed script in a different environment.

`20260521000002_notification_log_waitlist.sql` (`booking_id` nullable + `customer_id` added) is confirmed applied to the remote DB — run via the Dashboard SQL Editor as a workaround after `supabase db push` failed with a DB-password/connection-pooler error (502) unrelated to this session's changes (a stale/missing cached DB password from `supabase link`, separate from the CLI access token `functions deploy` uses successfully — worth re-linking before the next `db push`).

**⚠️ Open item for next session:** end-to-end testing of the whole waitlist flow hasn't happened yet — join → cancel/reject a booking on that date → confirm the FIFO/broadcast email actually sends and the dashboard/admin views update correctly.

---

## Reference Docs

These files contain the full project plan and build checklist — read them when you need broader context on architecture, the DB schema, the booking state machine, or what phase of the build we're in:

- [`barbershop-booking-app-plan.md`](./barbershop-booking-app-plan.md) — full technical plan (architecture, DB schema, routes, edge functions, RLS strategy, feature list)
- [`barbershop-build-steps.md`](./barbershop-build-steps.md) — phased build checklist (companion to the plan above)
