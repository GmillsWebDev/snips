# CLAUDE.md — Jottem Project Conventions

This file instructs AI agents and coding assistants on the conventions, patterns and structure used in this project. Always follow these rules when generating or editing code.

This file holds **rules and quick-reference facts only**. For narrative history — session write-ups, bugs found and fixed, gotchas, and the reasoning behind non-obvious decisions — see `PROJECT-LOG.md`. For current architecture (schema, routes, edge functions, RLS), see `barbershop-booking-app-plan.md`. For what's done and what's next, see `barbershop-build-steps.md`.

---

## Project Structure

```
snips/
  app/                        ← SvelteKit frontend
    src/
      lib/
        components/
          ui/                 ← Shared UI primitives (Button, Input, Modal, Toast, Badge, ComingSoon, CookieConsent + CookieConsentBanner, Toggle, TableScroll)
          booking/            ← Booking flow specific components
          admin/              ← Admin dashboard specific components (ColourRow, settings/ — SettingsSection (shared collapsible-panel wrapper), BookingPreferences, CancellationPolicy, LoyaltyPoints, Waitlist, Notifications, DisplaySettings, Branding)
          charts/             ← Reusable Chart.js chart components (LineChart, BarChart, RingChart)
          landing/            ← Marketing / landing page components (Hero, Nav, Footer, Button)
          layout/             ← App shell components (Nav — shared admin nav; Footer — public/customer pages; AdminFooter — admin pages)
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
- **A Svelte 5 `$effect` that returns early before reading its reactive dependency never re-runs.** If the effect body checks a guard condition and `return`s *before* reading the reactive value it's meant to track, and the guard is true on the very first run, Svelte's dependency tracker registers zero dependencies for that run and the effect never fires again. Read every reactive dependency unconditionally at the top of the effect body before any early return. (Found in `ColourRow.svelte`'s Pickr sync effect — see `PROJECT-LOG.md`.)
- **An `$effect` that reads and then writes the same reactive property within one run will loop forever (`effect_update_depth_exceeded`).** If a helper function called from inside an effect checks a piece of `$state` (a read) and then writes to that same piece of state later in the same synchronous call — even indirectly, e.g. via a shared function the effect calls — the write re-triggers the effect, which reads the now-changed value again and writes again, forever. Found in `DatePicker.svelte`: an effect did `delete availability[staleDate]` then called the existing `fetchAvailability()` helper, whose own cache guard immediately read `availability[dateStr]` again before writing `'loading'` to it — all inside the same effect execution. Fixed by adding a `force` parameter that skips the guard read entirely for that call path, so the effect only ever writes the property, never reads it. If an effect must unconditionally overwrite a piece of state it doesn't need to branch on, make sure nothing it calls reads that same state back out first.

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

Note: `app.css`'s app-wide palette is light-themed (`--color-bg: #fafafa`). The platform's own marketing pages (landing) use a separate, deliberately dark set of tokens — `--color-brand-background`, `--color-brand-primary`, `--color-brand-secondary`, `--color-brand-text`, `--color-brand-subtext` — do not mix the two systems.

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
- Never use `:global()` unless absolutely necessary — the one recurring legitimate case in this codebase is overriding a third-party library that portals its own markup outside the component's DOM (e.g. Pickr's popup, which renders on `<body>`)

### Native HTML Patterns (from the `modern-web-guidance` skill, adopted 2026-11-30)
- **Overlays are native `<dialog>` opened with `showModal()`** — never a `<div role="dialog" aria-modal>`. The browser provides focus containment, an inert page, Esc/back-gesture close and focus return to the opener; don't hand-roll any of them. Use `closedby="any"` for click-outside plus `use:dialogLightDismiss` (`$lib/utils/dialogLightDismiss.ts`) as the Safari fallback. See `Modal.svelte` (parent-owned `open` with veto via the `cancel` event) and `DatePicker.svelte`'s month panel. **Gotcha:** `app.css`'s global `* { margin: 0 }` reset kills the UA's `margin: auto` centring — every `<dialog>` needs `margin: auto` re-asserted or it pins to the top-left corner.
- **Every user-facing `<Input>` gets an `autocomplete` token** (`given-name`, `family-name`, `username`/`email`, `tel`, `bday`, `address-line1`/`address-line2`, `address-level2`, `postal-code`, `current-password` on login, `new-password` on register/reset/change). Staff-entered fields for *someone else's* details (e.g. `CustomerPicker`) use `autocomplete="off"` so the admin's own details never get autofilled into a customer record.
- **Wide tables go inside `<TableScroll label="...">`** (focusable, named `role="region"` scroller) — don't reintroduce bare `overflow-x: auto` wrappers, which keyboard users can't scroll.
- **`Input` handles validation state natively** — `:user-invalid` for the red border (only after interaction) with `aria-invalid` kept in sync; don't add per-form "touched" CSS for native constraints.
- **`Toggle` is an ARIA switch** (`role="switch"` + `aria-checked`) on a `<button>`. Native `<input type="checkbox" switch>` was deliberately not adopted — Safari-only, would need a polyfill dependency in Chrome/Firefox.
- No explicit browser-support policy is defined yet; guides' default (Baseline Widely available, follow the guide's fallbacks otherwise) applies.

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
| `postAuthRedirect.ts` | `postAuthRedirectPath(supabase, userId)` — returns `/admin/dashboard` if the user has a `user_roles` row, otherwise `/dashboard`. Used by `login` and `reset-password`'s default (no explicit `redirectTo`) post-auth redirect so owners never land on customer routes. |
| `resolveCustomerIds.ts` | `resolveCustomerRows(admin, userId, email)` — returns every `customers` row belonging to a person across all shops (a customer can have one row per shop they've used), claiming any row only matched by email via `.is('user_id', null)`. Used by `/dashboard`, `/account`, and booking-detail ownership checks — never assume a person has at most one `customers` row. |

`$lib/utils/london.ts` (not server-only, since it's pure date/time math) holds `londonOffset`/`londonDateTimeToIso`/`londonDayBounds` — the shared Europe/London offset-probing logic, previously duplicated across `admin/analytics/+page.server.ts`, `admin/bookings/+page.server.ts`, and manual booking entry.

**Customer lookup — two distinct patterns, do not conflate:**

- **Booking creation** (`resolveCustomer`): scoped by `shop_id` + `email`. A customer can exist at multiple shops with the same email — the shop scope is intentional.
- **Auth-linked page loads** (dashboard, booking detail, account): use `resolveCustomerRows` — query by `user_id` first, then fall back to `email`, patching `user_id` on the row for future lookups. No `shop_id` constraint, and never assume a single row — see `resolveCustomerIds.ts` above.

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
- All three Supabase Auth email flows (password reset, signup confirmation, invite) share one hardened route, `(public)/auth/confirm/+server.ts`, which calls `locals.supabase.auth.verifyOtp({ type, token_hash })` server-side and redirects to a `next` param on success, or a flow-specific `?expired=1` page on failure (`type=signup` → `/register?expired=1`, `type=recovery` → `/forgot-password?expired=1`, `type=invite` → `/login?expired=1`). This exists because Supabase's default PKCE `ConfirmationURL` link only works if the same browser that requested the flow also clicks the email link — `token_hash`-based `verifyOtp` is device-agnostic. Full incident history in `PROJECT-LOG.md`.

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

**Gotcha: the `data` field on that JSON response is devalue-encoded, not plain JSON.** Confirmed via direct `curl` against a live dev server — `data` comes back as a devalue-encoded string (e.g. `"[{\"error\":1},\"Not authenticated\"]"`), not a plain object. Parsing it as JSON silently fails to extract anything useful. Decoding it properly means depending on the `devalue` npm package, which isn't a direct dependency of this app (only pulled in transitively by SvelteKit). For anything beyond a simple success/failure check, prefer converting the endpoint to a plain `GET`/`POST` `+server.ts` JSON endpoint instead of fighting this. (`joinWaitlist` in the booking flow has this latent bug today — its real error messages never reach the UI — flagged, not yet fixed.)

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
- Error monitoring: `_shared/sentry.ts` (`npm:@sentry/deno@^8`, `defaultIntegrations: false` per Supabase's own guidance since the SDK doesn't instrument `Deno.serve`). Call `captureError(err, context)` in every outer catch — and, in functions with intentionally-swallowed inner catches (non-fatal by design, e.g. a failed waitlist notification), call it there too. Capturing doesn't change what's fatal, it only adds visibility to failures that were already being silently handled.

---

## Database Conventions

- Primary keys: `uuid` using `gen_random_uuid()` — never `uuid_generate_v4()`
- Timestamps: always `timestamptz` — never `timestamp`
- Prices/money: stored as **integer pence** (e.g. 1500 = £15.00) — never floats
- Status enums: enforced with `check` constraints on the column
- All tables have RLS enabled — never disable RLS
- Migration files are numbered sequentially and grouped logically
- A planning doc describing a column/table as if it exists does not guarantee a migration was ever written for it — check `supabase migration list --linked` before building against anything a doc describes.
- Cron jobs in this project are `pg_cron` + `pg_net.http_post`, scheduled via a migration's raw SQL (`cron.schedule(...)`) — **not** `supabase/config.toml`'s `[functions.x] schedule` key, which is a real Supabase CLI feature but isn't wired to anything here. Adding a `config.toml` schedule entry for a new cron function will silently do nothing.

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

### No non-null assertions (JS-0339)
Never use `x!` to silence a "possibly null/undefined" error — narrow with a real guard instead. An `expect(x).toBeTruthy()` in a test does **not** narrow the type for TypeScript's purposes; the very next line still sees the original nullable type:

```typescript
// ✅ Correct — the guard clause narrows the type for every line after it
const bookingId = new URL(page.url()).searchParams.get('id')
if (!bookingId) throw new Error('No booking id in confirmation URL')
await waitForNotification(admin, bookingId, 'confirmation') // bookingId: string

// ❌ Wrong — triggers JS-0339, and expect() doesn't narrow the type anyway
const bookingId = new URL(page.url()).searchParams.get('id')
expect(bookingId).toBeTruthy()
await waitForNotification(admin, bookingId!, 'confirmation')
```

This shows up constantly in Playwright specs narrowing a Supabase `.single()`/`.maybeSingle()` result or a `URLSearchParams` lookup — `if (!row) throw new Error(...)` immediately after the query is the standard shape used throughout `app/e2e/`.

### Remove variables that are assigned but never read (JS-0356)
If a value is only needed to build something else (e.g. an insert payload) and never read again afterward, don't keep it around "just in case" — delete the variable declaration and the assignment:

```typescript
// ✅ Correct
const { data: shop } = await admin.from('shops').insert({ ... }).select('id').single()
await admin.from('user_roles').insert({ shop_id: shop.id, ... })

// ❌ Wrong — triggers JS-0356 if shopId is never read after this
let shopId: string | undefined
const { data: shop } = await admin.from('shops').insert({ ... }).select('id').single()
shopId = shop.id
await admin.from('user_roles').insert({ shop_id: shop.id, ... })
```

Don't confuse this with a variable that genuinely is read later (e.g. in a `finally` cleanup block) — those are fine and common in this project's teardown code.

### Use `Boolean(x)`, not `!!x` (JS-0066)
```typescript
// ✅ Correct
forbidOnly: Boolean(process.env.CI),

// ❌ Wrong — triggers JS-0066
forbidOnly: !!process.env.CI,
```

**Gotcha — none of these three rules are caught by `npm run check` locally.** `tsconfig.json` extends SvelteKit's generated config, which only covers `src/**` — `app/e2e/**` isn't type-checked by `svelte-check`/`tsc` at all. The automated PR checker (DeepSource) scans the whole repo including `e2e/`, so a Playwright spec can pass `npm run check` clean and still fail the PR check on exactly these rules. Worth a deliberate second look at non-null assertions, unused variables, and `!!` when writing or reviewing e2e test code specifically, since local tooling won't flag them.

### Wrap internal links/navigation in `resolve()` (svelte/no-navigation-without-resolve)
`eslint-plugin-svelte`'s recommended ruleset (which this project uses as-is, see `eslint.config.js`) flags every internal `<a href>`/`goto()` that isn't wrapped in SvelteKit's `resolve()` (from `$app/paths`, available since SvelteKit 2.26) — it type-checks the path/route-ID at compile time, catching a typo'd or renamed route before it ships instead of at click-time. **Fully adopted across the codebase as of 2026-09-10** — `npx eslint .` reports 0 remaining instances.

```svelte
<!-- ✅ Correct — static path (a literal, real URL — never includes the route-group folder name) -->
<script>
  import { resolve } from '$app/paths'
</script>
<a href={resolve('/login')}>Sign in</a>

<!-- ✅ Correct — dynamic route: the route ID (not the URL) as the first arg, params as the second.
     Route IDs DO include the route-group prefix — check .svelte-kit/non-ambient.d.ts's RouteId
     union if unsure, don't guess. This one is really "/(public)/book/[slug]", not "/book/[slug]". -->
<a href={resolve('/(public)/book/[slug]', { slug: shop.slug })}>Book now</a>

<!-- ✅ Correct — path + query string in one resolve() call (PathnameWithSearchOrHash supports
     `${Pathname}?${string}` natively) — don't manually concatenate a query string outside resolve() -->
<a href={resolve(`/admin/bookings?status=${status}`)}>Filtered bookings</a>
```

```svelte
<!-- ❌ Wrong — triggers svelte/no-navigation-without-resolve -->
<a href="/login">Sign in</a>
<a href="/book/{shop.slug}">Book now</a>

<!-- ❌ Also wrong — resolve() must appear directly in the attribute/goto() call; hiding it behind
     a variable, or putting it in only one branch of a ternary, doesn't satisfy the rule -->
<script>
  const href = resolve('/login') // then used as <a href={href}> — still flagged
</script>
```

Same applies to programmatic navigation: `goto(resolve('/dashboard'))`, not `goto('/dashboard')`. For a `goto()` with a dynamic query string, put the whole thing (route + query) inside one `resolve()` call, same as the third example above — wrapping only the static prefix and concatenating the query outside satisfies neither ESLint nor the type checker.

**One real exception:** `landing/Nav.svelte` is already-documented dead/unused code (see `barbershop-build-steps.md` — broken logo import, links to routes like `/about`/`/#Pricing` that don't exist) with no `lang="ts"`. Given it a `@ts-nocheck` rather than real route resolution — not worth wiring up type-checked navigation for code that was never live.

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
- ❌ Do not use non-null assertions (`x!`) — use a real guard clause instead (`if (!x) throw new Error(...)`), which actually narrows the type too, unlike `expect(x).toBeTruthy()` (JS-0339)
- ❌ Do not leave a variable assigned but never read afterward — delete it if nothing downstream ever uses it (JS-0356)
- ❌ Do not use `!!x` — use `Boolean(x)` (JS-0066)
- ❌ Do not write an internal `href`/`goto()` as a plain string — wrap it in `resolve()` from `$app/paths` (`svelte/no-navigation-without-resolve`). Fully adopted codebase-wide 2026-09-10 (see "Wrap internal links/navigation in resolve()" above for the route-ID-prefix and query-string gotchas)
- ❌ Do not assume `npm run check` covers `app/e2e/` — it doesn't (`tsconfig.json` only covers `src/**`), so non-null assertions, unused variables, and `!!` in Playwright specs pass local typechecking clean but still fail the DeepSource PR check
- ❌ Do not change `?.` accessors to `[0]?.` on Supabase join fields to fix TypeScript errors — this breaks many-to-one joins at runtime. Add `as unknown as T | null` casts instead (see "Supabase TypeScript Join Types" above)
- ❌ Do not use `email_enabled` as a column name on `customer_notification_preferences` — the correct columns are `email_confirmations` and `email_reminders`
- ❌ Do not assume a customer has at most one `customers` row across the platform — a person can have one row per shop they've used (same `user_id`, different `shop_id`). Use `resolveCustomerRows` (see Shared Server Utilities above) for any auth-linked customer-area page load
- ❌ Do not add a `[functions.x] schedule` entry to `supabase/config.toml` expecting it to schedule a cron job — this project's cron jobs are all `pg_cron` migrations; the config.toml key isn't wired to anything here
- ❌ Do not run the full Playwright suite, or exceed 20 real email sends in a day from tests/scripts, without explicit permission — Resend is on the free tier, shared with real customer email (see "Email send cap for testing" under Notification System)
- ❌ Do not assume an edge function's deployed behaviour matches its current source — there is no CI redeploy step. Check `npx supabase functions list` (`updated_at`) against `git log -1 -- supabase/functions/<name>/index.ts` (and anything it imports from `_shared/`/`_templates/`) if behaviour looks stale, and always redeploy after any commit touching a function's own code or its shared imports
- ❌ Do not run `supabase config push` without first running `supabase config diff --project-ref <ref>` and reading every line. `config.toml` has drifted significantly from both live projects' real settings (confirmed 2026-09-12 — 21 differences on a routine check, including local-dev template defaults like `site_url: 127.0.0.1` and, critically, `auth.email.enable_confirmations`/`auth.mfa.totp.*` all `false` locally but `true` on staging). `config push` pushes the *entire* declared file, not just what you meant to change — a push intended to add one setting would have silently disabled required email confirmations and MFA. The CLI's own `--help` text warns about this and says not to trust its confirmation prompt (it defaults to proceeding on any non-interactive run); treat that warning as load-bearing, not boilerplate.
- ❌ Do not assume a raw SQL insert into `bookings` bypasses the app's business logic — `bookings` has a live Database Webhook (`on-booking-created`/`on-booking-updated`, both AFTER INSERT/UPDATE) firing the real deployed edge functions on **every** insert/update regardless of origin, including a hand-run seed script. `on-booking-created` unconditionally sets `status = 'accepted'` whenever the shop's `auto_accept` is true, with no check for what status the row actually arrived with — it assumes every booking always starts as `pending` (the real app flow) and will silently overwrite an intentionally-seeded `cancelled`/other status back to `accepted` moments after the insert commits. Two known-good ways to seed bookings directly without this biting you (see `supabase/FBE_Seed.sql` and PROJECT-LOG.md's "FBE demo seed data" / "Fade by Eydmann migration rehearsal" entries for both in practice): wrap the load in `alter table bookings disable trigger user;` / `... enable trigger user;` so the webhooks (and the overlap-protection trigger) don't fire at all during the seed, **or** leave triggers live but set every seeded customer's `customer_notification_preferences` to fully opted-out *before* inserting bookings (so no real email sends even though the webhook still runs) and run a follow-up `update` afterward to correct any row the auto-accept logic overwrote. Either way, verify afterward with a `status` group-by count and a `notification_log` row count — don't trust the values in your own insert statement.

---

## Deployment

This project is hosted on **Netlify** — not Vercel. Apply this everywhere hosting choices are relevant.

- SvelteKit adapter: **`@sveltejs/adapter-netlify`** — never `adapter-vercel` or `adapter-auto`
- Config lives in `netlify.toml` at the repo root (publish dir, build command, edge function settings)
- Environment variables are set in the Netlify dashboard (or `netlify.toml` for non-secret values)
- Netlify serves SvelteKit SSR via Netlify Functions (Node) — no edge runtime unless explicitly opted in
- Do not generate or reference any Vercel config (`vercel.json`, `VERCEL_*` env vars, Vercel-specific APIs)
- **`admin/CICD_Branch`, not `main`, is the real production branch — for both Netlify and Supabase.** No `.github/` directory exists in this repo, but a Supabase-side CI pipeline is wired to `admin/CICD_Branch`: merging into it auto-runs `supabase db push` and bulk-redeploys most edge functions (confirmed 2026-09-12 — see PROJECT-LOG.md's "Supabase CICD_Branch mystery" resolution). `main` is a separate, currently much-further-behind branch that periodically gets caught up via its own PR — don't assume it reflects what's actually live. Two things the pipeline does **not** do, so still treat them as manual steps to close out after any change: it doesn't reliably redeploy *every* edge function (it missed `send-guest-booking-link`/`test-resend-connection` on its most recent run — always confirm via `npx supabase functions list`'s `updated_at` after merging, don't assume the bulk redeploy caught your function), and it never touches Supabase secrets (`supabase secrets set` is always a separate manual step). Full incident history (multiple real production staleness bugs from getting this wrong) in `PROJECT-LOG.md`.

---

## Quick Reference

Compact, current-state facts worth having on hand every session. Full backstory for anything below is in `PROJECT-LOG.md`.

### Shop Settings Schema
- `auto_accept`, `booking_window_days`, `buffer_minutes` are on `shop_preferences`, NOT `shops` — always join or query that table
- `logo_url` and brand colour are on `client_branding` (as `color_primary`), NOT `shops`
- `shop_preferences` and `shop_display_settings` are 1:1 with shops; a trigger (`trigger_create_shop_defaults`) auto-creates both rows on every new shop INSERT
- `deposit_amount_pence` (nullable integer, pence) is a column on `services`
- When querying `buffer_minutes` in edge functions, embed via `shop:shops(timezone, shop_preferences(buffer_minutes))` and access as `barber?.shop?.shop_preferences?.buffer_minutes`
- When querying brand colour for the admin dashboard, query `client_branding.color_primary` directly — not `shops.brand_colour`

### client_branding Columns
Four colour columns, all full hex strings with `#` prefix, constrained to `^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$`: `color_primary` (main brand colour), `color_secondary` (accent), `color_on_primary` (text/icon on `color_primary`), `color_on_secondary` (text/icon on `color_secondary`). `create_shop_defaults()` seeds all four. The admin settings page validates and normalises 3-digit shorthand before writing.

### WCAG Contrast Utility
`$lib/utils/contrast.ts` — `hexToLinearRgb`, `getLuminance`, `getContrastRatio`, `getContrastRating` (returns `{ level: 'fail' | 'aa-large' | 'aa', label, detail, pass }`, `pass` true only at ≥ 4.5:1). Thresholds: < 3 = fail, 3–4.49 = aa-large, ≥ 4.5 = aa. Used in branding settings for live ratio/badge and a soft save-warning (with bypass) when either colour pair fails.

### Notification System (Resend)

| Template | Trigger |
|---|---|
| `bookingConfirmation` | Booking created (always) |
| `bookingAccepted` | Status → `accepted` |
| `bookingRejected` | Status → `rejected` |
| `bookingCancelled` | Status → `cancelled` |
| `bookingReminder` | Daily cron, 24hr before appointment |
| `reviewInvite` | Status → `completed` |
| `waitlistNotification` | Waitlist promotion |
| `loyaltyTierReached` | Points balance crosses an active tier threshold on `booking_completed` |

All templates live in `supabase/functions/_templates/`, dark-themed inline HTML, brand colour params, no Tailwind, no external CSS.

**Edge function pattern** (all notification-sending functions): check `customer_notification_preferences` (bail if opted out) → fetch `client_branding` → format date/time via `Intl.DateTimeFormat` with shop timezone → `sendEmail(...)` → insert a `notification_log` row.

**`customer_notification_preferences` columns:** `email_confirmations` (confirmation/accepted/rejected/cancelled/review), `email_reminders` (24hr reminder only). **NOT** `email_enabled` — that column does not exist.

**`notification_log` schema:** `id`, `booking_id` (nullable — waitlist notifications have no booking yet), `customer_id`, `type`, `channel`, `status`, `sent_at`, `resend_message_id`. `type` values: `'confirmation' | 'reminder' | 'accepted' | 'rejected' | 'cancelled' | 'waitlist' | 'review_invite' | 'loyalty_tier_reached'` — short names, not the camelCase template file names.

**Email send cap for testing — max 20 real sends per day unless explicitly authorised.** Resend is on the free tier and the quota is shared with real customer email in production, so tests must never be what exhausts it. Applies to anything Claude runs that can trigger a real send: Playwright specs, manual bookings/registrations through a running app, direct edge-function invocations (incl. `test-resend-connection`), and seed scripts run with booking webhooks live.
- **Email-sending tests are tagged `@email`** (`test('…', { tag: '@email' }, …)`). `npm run test:e2e:safe` (`--grep-invert @email`) sends zero email and can be run freely; `npm run test:e2e:email` / bare `npx playwright test` / `npm run test:e2e` include them. Currently 14 tagged tests across 13 specs (`booking`, `customerBooking`, `autoAcceptVsManual` ×2, `discountCodes` (only the apply-on-confirm test), `doubleBookingRace`, `waitlist`, `ownerAcceptBooking`, `ownerRejectBooking`, `ownerDashboardRealtime`, `guestMagicLink`, `registerConfirmLogin`, `forgotPasswordReset`, `inviteFlow`). **Any new test that creates a booking (UI, form-action POST *or* a raw `admin.from('bookings').insert(...)` — the DB webhook fires either way), registers/invites/resets a user, or calls an email edge function must get the `@email` tag.** `ownerDashboardRealtime` is the cautionary example: it only does a raw insert to test a realtime counter, yet still sends a confirmation + owner alert.
- **A full `npx playwright test` run is ~20–30 send attempts on its own**, so it always needs explicit permission. By default, verify changes with `npm run test:e2e:safe` plus only the specific `@email` tests the change actually touches (e.g. `npx playwright test booking.spec.ts`).
- Before running any email-sending spec, state the estimated sends and the running total for the day, and ask if it would go over 20. If today's total is unknown (e.g. earlier runs in another session — `notification_log` can't tell you, since each run's seed wipes it, and auth emails are never logged there), assume the cap may already be reached and ask.
- Permission is per-occasion: "go ahead" covers that run, not the rest of the day or the next session.

**`send-reminders` cron:** daily at 7am UTC (documented) / actually 8am UTC in the live `pg_cron` schedule — see `PROJECT-LOG.md`'s Staging Environment entry. Queries bookings starting 23–25hr out, dedupes via `notification_log`, respects `email_reminders`.

Owner-alert emails (new booking request, customer cancellation) are plain HTML strings inlined in the edge function, not template files, and are never logged to `notification_log`.

### Loyalty Points Refund Policy
Bookings track redemption via `loyalty_points_redeemed`/`loyalty_points_refunded`. Two distinct paths in `(admin)/admin/bookings/[id]/+page.server.ts`:
- **Cancellation → manual.** Admin booking detail shows a warning banner + "Refund N points" button whenever cancelled with redeemed, unrefunded points. Cancellation can be customer- or shop-initiated, so the admin decides.
- **Rejection → automatic.** `setBookingStatus` auto-refunds on a successful transition to `rejected` (wrapped in try/catch — a refund failure never blocks the rejection). Rejection is entirely the shop's call, made before any appointment happened, so there's no ambiguity.
- Redemption itself is admin-only (face-to-face reward claim at the chair), never customer self-service.

### Analytics Dashboard
Route: `/admin/analytics`. Range resolved via `resolveRange()` (`{ rangeStart, rangeEnd, activeRange }`, falls back to last-30 on invalid custom params). London-timezone helpers live alongside it. JS-side aggregation only, no SQL RPCs — `Map`-based grouping, get-then-set pattern (non-null assertion is banned, JS-0339).

Chart components in `$lib/components/charts/` (`LineChart`, `BarChart`, `RingChart`) — Chart.js is dynamically imported inside `afterNavigate` (never at top level, to avoid SSR errors); `resolveColor()` resolves `var(--css-prop)` strings via `getComputedStyle` at chart-init time; `chart?.destroy()` always called before re-init.

**Chart.js generic inference doesn't reliably narrow `TType` from a plain `new Chart(canvas, { type: 'doughnut', ... })` call** — TypeScript can fall back to inferring the broadest `keyof ChartTypeRegistry` union instead of the literal chart type, especially once a custom plugin object with its own loosely-typed callback signature is also passed in the same config, which was the actual root cause of `RingChart.svelte`'s two long-standing "pre-existing, unrelated" type errors (`cutout` not existing on the inferred options type, and the plugins array type mismatch) — fixed 2026-09-20 by (1) giving the constructor call explicit generics, `new Chart<'doughnut', number[], string>(canvas, {...})`, and (2) typing the custom plugin object against Chart.js's own exported `Plugin<'doughnut'>` type (`import type { Plugin } from 'chart.js'`) instead of a hand-rolled inline parameter shape for its `beforeDraw` callback. Verified the fix didn't change runtime behaviour by seeding a real booking and confirming the doughnut still rendered with zero console errors, not just that the types passed.

### CSV Export
`GET /admin/bookings/export` — owner-only (403 otherwise). Accepts `status`/`from`/`to` query params. 18 columns, London-timezone datetimes, `£X.XX` prices, standard CSV escaping (`,`/`"`/newlines quoted, interior `"` doubled). `Content-Disposition: attachment; filename="bookings-YYYY-MM-DD.csv"`.

### Waitlist
`shop_preferences.waitlist_enabled` + `waitlist_mode` (`'fifo' | 'broadcast'`). `waitlist_entries`: `shop_id`, `customer_id`, `service_id`, `requested_date`, `position`, `status` (`'waiting' | 'notified' | 'booked' | 'expired' | 'closed'`), `notified_at`, `expires_at`. Uniqueness is a **partial** index scoped to `WHERE status IN ('waiting', 'notified')` — not table-wide, so a customer can rejoin after leaving/expiring.

Full lifecycle: `waiting` → `notified` (`_shared/notifyWaitlist.ts`, called from `on-booking-updated` on cancel/reject, cross-service matching, re-confirms live availability before notifying) → `booked` (booking confirmation, or `on-booking-updated`'s `accepted` case) → stays `booked`, or reverts to `notified` if the shop then rejects. `expire-waitlist` (daily cron `0 8 * * *`) expires overdue `notified` entries, advances the FIFO queue behind them, and expires anything left for a past date.

Admin management: `/admin/waitlist` — Upcoming/Past tabs, grouped by date then service, date-range filter beyond 3 visible dates, close action. Customer dashboard: "Waitlist" card, "Book now" button when `notified` (links to `/book/{slug}?date=&service=` from that entry's own row — nothing hardcoded).

### Auth Flows
Password reset, signup confirmation, and invite all share `(public)/auth/confirm/+server.ts` — see "Routing Conventions" above. Post-login/reset default redirect is role-aware via `postAuthRedirectPath` (owners → `/admin/dashboard`, everyone else → `/dashboard`) — an explicit `redirectTo` query param always overrides this.

### Customer Registration — Profiles, Minimum Age & Phone Pre-fill
`customer_profiles` (migration `20260920000000_customer_profiles.sql` + `20260920000001_customer_profiles_add_phone.sql`) is one row per **person** (`user_id` PK → `auth.users`, `on delete cascade`) — not per-shop like `customers`. Holds `date_of_birth`, `phone`, and an optional UK-shaped address (`address_line1`, `address_line2`, `town_city`, `postcode`, all nullable since `20261201000000_customer_profiles_nullable_address.sql`). DOB + phone are collected at `/register`; the address is **not** (see below). RLS-scoped to the owning user (`user_id = auth.uid()`).

- **Minimum registration age is 16**, enforced server-side in `(public)/register/+page.server.ts` (`calculateAge()` against `MINIMUM_REGISTRATION_AGE`) — a business choice, not a strict UK legal minimum (the actual UK GDPR/DPA 2018 consent-age floor is 13; 16 was chosen as a more conservative default). The date input's `max` attribute is a client-side hint only, trivially bypassed by a forged POST — the server check is the real gate.
- **New registrations only** — existing accounts created before 2026-09-20 have no `customer_profiles` row and there's no backfill/nudge prompting them to add one. Always treat a missing row as expected (`.maybeSingle()` / optional chaining), never assume every logged-in user has one.
- The `customer_profiles.phone` value pre-fills the per-shop `customers.phone` field wherever a logged-in customer is booking at a shop for the first time — `book/[slug]/+page.server.ts`'s `load()` exposes it as `customerProfilePhone`, consumed by `CustomerDetails.svelte`'s `prefill` prop (alongside first/last name and email, already pre-filled from `user_metadata`/session before this). The `joinWaitlist` action was previously hardcoding `phone: ''` for a first-time waitlist join — fixed to read from `customer_profiles` too.
- Insert into `customer_profiles` happens via the **admin client**, not `locals.supabase` — `auth.signUp()` doesn't establish a session until the email is confirmed, so an RLS-scoped insert (`user_id = auth.uid()`) would silently fail with no active JWT yet.
- **Home address is not collected at `/register` (decided 2026-12-01).** Nothing reads it yet and its only intended purpose, proximity search, isn't built, so requiring it failed UK GDPR data minimisation / purpose limitation. It's an optional self-service field on `/account` only, with a `removeAddress` action that clears it (keeping the row, which also holds DOB/phone). **Don't re-add it to registration speculatively.** When proximity search is built, collect an optional **postcode** (or its outward code) alongside that feature — that's all distance needs.
- Address is deliberately unstructured beyond the plain UK fields for now — no geocoding/lat-lng. That gets added when the "shops within range of home" proximity-search feature is actually built, not speculatively now.
- Editable from `(customer)/account`'s "Home address" card, via the `updateAddress` action — an `upsert()` (`onConflict: 'user_id'`), always shown regardless of whether a `customer_profiles` row already exists. `date_of_birth` and `phone` are nullable specifically so this form can create a row for a legacy (pre-2026-09-20) account with just an address — they stay `null` for that row unless collected some other way later. `/register` creates the row with DOB + phone and no address.
- **Address fields are one shared component, `$lib/components/ui/AddressFields.svelte`** (currently only on `/account`) — change address UI there, not per page. Postcodes are normalised + format-checked with `$lib/utils/postcode.ts` (shared client/server), then checked for existence against the free `postcodes.io` API via `$lib/server/postcodeLookup.ts` (server actions) and the same-origin `GET /api/postcode-check` (on-blur in the browser — never call postcodes.io from the browser directly, the CSP's `connect-src` is first-party). Existence checks **fail open**: only a definite "not found" blocks a save, never an outage. postcodes.io has no street addresses; full address autofill (getAddress.io) is deferred on cost — see the Pickup List. **E2E specs that save an address need a real postcode** (e.g. `SW1A 1AA`) — a plausible-looking fake like `AB1 2CD` is now rejected.
- **`/register`'s profile write: never trust `signUp()` returning a user.** With email confirmations on, signing up with an already-registered email returns no error and a user whose `identities` array is empty (anti-enumeration) — the action skips the profile write in that case, otherwise anyone could attach a DOB/phone to a legacy account by registering with its email. Re-registering an *unconfirmed* email (the `/register?expired=1` path) returns the same user id, so the write is an `upsert` on `user_id`, not an insert. The write is non-fatal (Sentry `captureException`, then continue to `/register/confirm`) since the auth account already exists. All three verified live against `jottem-staging` 2026-12-01.
- `Input`'s `block` prop stacks the label above a full-width input and drops the field's own margin — the parent must supply spacing (a flex/grid `gap`). Used across `/register`; the rest of the app still uses the default inline layout.

### Cancellation Policy
`shop_preferences.cancellation_policy_enabled` + `cancellation_charge_hours` (tier 1 — self-cancel still works, shows a confirm-before-cancel warning) + `cancellation_block_hours` (tier 2 — `0` means no hard-block tier; when set, self-service cancellation is disabled entirely within this window) + `cancellation_policy_wording` (free text, capped at 600 chars both server-side in `updateCancellationPolicy` and via the textarea's `maxlength`, with a live character counter — no structured charge %, since there's no payment integration, so the app can only enforce timing, never actually charge anyone). The two hour thresholds and the wording field are **never** given the native `disabled` attribute in the admin settings panel (only visually muted) specifically so toggling the policy off and saving doesn't silently reset previously-configured values — see `CancellationPolicy.svelte`.

Enforcement lives in `(customer)/booking/[id]/+page.server.ts`'s shared `getCancellationStatus()` helper, called independently by both `load` (to drive the UI) and the `cancel` action (the actual block — never trust what `load` computed, it's a separate request). A charge-window cancellation writes a more specific `cancellation_reason` than the plain default, reusing the existing field (no new column) so the shop owner has a way to know which cancellations to actually chase up for a charge. Admin-initiated cancellation (`/admin/bookings/[id]`) is exempt — these restrictions are about the customer's own self-service action only. Public booking flow shows the wording on `BookingSummary.svelte` before the customer confirms.

### Domain & Email Infrastructure
Production domain `jottem.co.uk` (Netlify DNS). Transactional email sends from a dedicated subdomain, `mail.jottem.co.uk` (not the apex — isolates sending reputation), via Resend, `sendEmail.ts`'s `from: "Jottem <bookings@mail.jottem.co.uk>"`, `reply_to: "info@jottem.co.uk"`. DMARC reporting (`rua=mailto:info@jottem.co.uk`) lives at `_dmarc.mail.jottem.co.uk` (subdomain-specific, takes precedence over the org-root `_dmarc.jottem.co.uk` per RFC 7489). `PUBLIC_APP_URL`/`SITE_URL` Supabase secrets are set to `https://jottem.co.uk` — always prefer these over any hardcoded fallback literal in code. Auth emails (reset/confirm/invite) go through Supabase's custom SMTP config (wired to the same Resend domain), a completely separate system from the edge-function `sendEmail.ts` pipeline.

### Bot Protection (Cloudflare Turnstile) — wired up, verified working
`platform_feature_flags` (`key`/`enabled`/`description`, migration `20260829000003_platform_feature_flags.sql`, applied to both staging and prod) is a genuine platform-wide table, not per-shop like `shop_preferences` — it's an ops-level kill switch (e.g. disable Turnstile if Cloudflare itself is degraded, with no redeploy needed), not a shop-owner setting. `$lib/server/featureFlags.ts`'s `isFeatureEnabled(key)` fails open (returns `true`) if the lookup errors. Wired into login, register, and the booking-confirm step via `$lib/server/verifyTurnstile.ts` and `$lib/components/ui/Turnstile.svelte`; the flag gates both server verification and client-side widget rendering (fetched once in `(public)/+layout.server.ts`), not just one or the other — see PROJECT-LOG.md for why. **Never add `localhost` to the real Turnstile widget's domain allowlist in the Cloudflare dashboard** — the site key is effectively public (ships in page HTML), so doing so would let anyone holding it solve the challenge on their own machine and pass verification against the real secret key. Local dev and `jottem-staging` both use Cloudflare's fixed always-pass test keypair instead — site key `1x00000000000000000000AA` (24 chars), secret key `1x0000000000000000000000000000000AA` (**35 chars** — easy to mistype short by a few zeros, which silently fails every `siteverify` call with `invalid-input-secret`; see PROJECT-LOG.md's "Cloudflare Turnstile Bot Protection" entry for the real incident this caused). Real, non-test prod keys were added to Netlify 2026-09-10; `feature/cloudeflare` has since merged to `main` (via `release/August-release`).

**Gotcha: an e2e spec that submits a form action via raw `request.post()` (bypassing the browser widget) never sends a token, and `verifyTurnstile()` fails closed on a missing one.** Hit this in `autoAcceptVsManual.spec.ts`/`discountCodes.spec.ts`/`doubleBookingRace.spec.ts` once Turnstile was wired into the booking-confirm action — all three started failing with `"Verification failed. Please try again."`. Fixed with a test-only bypass token in `verifyTurnstile.ts`, gated so it only activates when the configured secret is literally Cloudflare's published test secret (`1x0000000000000000000000000000000AA`) — structurally impossible in production, where the real secret is configured. Any new e2e spec that posts a form action containing Turnstile directly (not through the real widget) needs to add `'cf-turnstile-response': 'playwright-test-bypass'` to its form payload.

### Cookie Consent (GDPR/ePrivacy)
`$lib/components/ui/CookieConsent.svelte` (state + injection logic) + `CookieConsentBanner.svelte` (presentational), mounted in the root `src/routes/+layout.svelte` — applies site-wide, `/admin/*` included, not just public/customer routes. Two categories, both off by default: `analytics` (Google Analytics) and `recording` (Contentsquare, labelled "Product diagnostics" in the UI — "session recording" reads as more invasive than it needs to). Neither script loads unconditionally from `app.html` any more — both are only injected (`injectAnalytics()`/`injectRecording()`) after the visitor explicitly opts in, via "Accept all," "Reject all," or per-category checkboxes + "Save preferences." Decision stored in `localStorage` (`cookieConsent` key, ~6-month expiry, re-prompts after) — no DB table, no per-customer/admin consent record; a small business tool, not enterprise audit-trail territory.

**No always-visible floating button** — that was the first pass, but it nags on every page load, admin dashboards included (someone in there daily). Instead, three footer variants each carry a plain "Cookie settings" text link: `landing/Footer.svelte` (marketing root only), `$lib/components/layout/Footer.svelte` (every other public/customer page — wired into `(customer)/+layout.svelte` plus each individual `(public)` page, since that group has no shared layout of its own), and `$lib/components/layout/AdminFooter.svelte` (deliberately slimmer/muted, mounted in `(admin)/+layout.svelte`). All three call `openCookieSettings()` from `$lib/utils/cookieSettings.ts` — a tiny plain-function registration (not reactive state) that lets any footer, in any route group, reopen the single `CookieConsent` instance mounted once at the root, without prop-drilling or a store.

**Also surfaced under Account Settings for logged-in users** (`/admin/account` — new page, and the existing `(customer)/account`), each with a "Cookie settings" card calling the same `openCookieSettings()` trigger — a genuinely more discoverable location than a footer for something a signed-in user needs to find on purpose, not just skim past. `/admin/account` is also the first real admin self-service page in this codebase (previously admins had no way to change their own password through the UI at all); it reuses the exact `locals.supabase.auth.updateUser({ password })` pattern `reset-password` already uses. **The footer links stay too, everywhere, as a deliberate redundant path** — this is the actual GDPR/ePrivacy-standard pattern (a persistent footer cookie link is close to universal across compliant sites) and it's simpler to build than making `Footer`/`AdminFooter` auth-conditional. The consent banner itself is login-aware (`CookieConsent`'s `isLoggedIn` prop, threaded from the root layout's `data.user`): logged-in visitors are told "update this under Account Settings," anonymous ones are pointed at the footer link instead, since they have no account to point to.

Contentsquare is additionally skipped entirely on `localhost` regardless of consent — local dev clicking and every Playwright run hit localhost, and would otherwise burn Contentsquare's session-recording quota on non-real traffic. GA gets an explicit `cookie_domain` only on the real `jottem.co.uk` host (quiets a benign Firefox console warning from GA's default `'auto'` domain-detection probing — see PROJECT-LOG.md), falling back to `'auto'` everywhere else.

**This replaced an existing but never-wired-up `CookieConsent.svelte`** (present since 2026-05-16, zero imports anywhere in `src`, pointing at stale/different GA + Contentsquare IDs than the ones actually live in `app.html`) rather than being new scaffolding — found and reconciled in the same pass that built this.

`/cookie-policy` (new `(public)` route) is **placeholder copy, not legally reviewed** — replace before relying on it for real compliance.

`/privacy-policy` (added 2026-12-01) is the same: placeholder copy with `[TO CONFIRM]` gaps (entity, ICO number, hosting regions, retention). **Keep it in sync with reality.** Adding a third-party provider, a new category of personal data, or anything that shows customer data to shops or the public means updating its "What we collect" / "Who we share it with" sections in the same change.

**Scope decision, not purely technical:** admin pages are in scope for real consent, not exempted via a "it's in the merchant agreement" carve-out — ePrivacy's cookie-consent requirement is separate from whatever GDPR legal basis underlies the data itself, doesn't carve out business users of a SaaS product, and session-replay tools specifically are treated by regulators (CNIL, ICO) as needing consent, not "strictly necessary." Bundling consent into "must accept to use the product" is also disfavoured under GDPR Article 7(4)'s "freely given" requirement. This was reasoned through in-session, not confirmed by actual legal counsel — worth a real legal check before treating as settled, especially if the admin-side consent UX ever needs to change based on that answer.

### Error Monitoring
Two separate Sentry projects: `jottem-app` (SvelteKit, `PUBLIC_SENTRY_DSN`) and `jottem-edge-functions` (Deno, `SENTRY_DSN` Supabase secret). See "Edge Functions" above for the edge-function capture pattern.

### Media Storage (Cloudflare R2) — in progress, started 2026-08-31, Cloudflare setup done 2026-09-01
Shop logos (`client_branding.logo_url`) and promo/showcase images (`shop_promo_images`, up to 10 active per shop, admin-managed at `/admin/promo-images`) are hosted on Cloudflare R2, not Supabase Storage — chosen specifically for R2's $0 egress pricing vs. Supabase's $0.09/GB (uncached) charged against a project-wide pooled quota, which matters for public, repeatedly-viewed assets like these. Full design rationale, decision log, and the step-by-step Cloudflare setup checklist live in the gitignored root file `R2-MEDIA-UPLOAD-PLAN.md` (not committed — mirrors the approved plan, kept as a living checklist; see PROJECT-LOG.md for the narrative version).

Two buckets, matching the existing Supabase environment split: **`jottembranding`** (shared by local dev + prod, since those already share one Supabase project) and **`jottembrandingstaging`** (`jottem-staging`/Playwright only). A custom domain (`cdn.jottem.co.uk`) would need either migrating `jottem.co.uk`'s DNS fully to Cloudflare or a Business/Enterprise plan (~$250/mo) — both rejected as disproportionate. Instead, two small Cloudflare Workers (`cloudflare/media-worker/`, one `wrangler.toml` with an `[env.staging]` block) on the free `*.workers.dev` subdomain proxy GET reads from each bucket — **deployed and live**: `https://jottembranding.gmillswebdev.workers.dev` and `https://jottembrandingstaging.gmillswebdev.workers.dev`. CORS on both buckets was set via `wrangler r2 bucket cors set` (not the dashboard — the R2 API's CORS JSON needs a `rules[].allowed.{origins,methods,headers}` shape, not the flat S3-style one; configs kept at `cloudflare/media-worker/cors-*.json`). **Uploads never go through the Worker or the SvelteKit server** — the browser PUTs directly to R2 via a pre-signed URL from `POST /admin/media/upload-url` (`$lib/server/r2.ts`, `$env/static/private` convention), so file bytes never touch a Netlify Function.

`shop_promo_images` (migration `20260831000000_shop_promo_images.sql`, applied to both staging and prod) follows the `discount_codes` public-read + owner-all RLS shape (not `loyalty_reward_tiers`' customer-gated one), since these are meant for anonymous booking-page visitors. The 10-active-image cap is app-enforced in the `create` action (counted, not a DB constraint) — no precedent for DB-level count caps in this codebase.

**Upload size caps**, split by kind since a logo needs far fewer bytes than real photography: **1MB for logos, 5MB for promo images**, both enforced client-side (instant rejection, `$lib/utils/media.ts`'s `MAX_UPLOAD_SIZE_BYTES`) and mirrored server-side in `/admin/media/upload-url` (a soft check against a client-declared `size` field — not a hard security boundary, since R2 presigned `PUT` doesn't support a signed byte-range the way presigned `POST` policies do; acceptable since this is a trusted authenticated-admin action). Both upload forms show "PNG, JPEG or WEBP — up to X.XMB" hint text sourced from the same constant.

**Logo replace confirmation.** `client_branding.logo_url` only ever holds one URL — a new upload deletes the previous R2 object server-side. `Branding.svelte` shows a custom inline warning (matching the panel's existing warning-box pattern, not a browser `confirm()`) before replacing an *existing* logo (skipped on the very first upload, since there's nothing to lose). Static hint text under the logo section also explains the single-logo behaviour and recommends a transparent background (suggesting `remove.bg` as a free way to produce one).

**Gotcha: Svelte 5's batched `$state`→DOM updates and auto-submitting forms.** `Branding.svelte`'s logo upload calls `logoFormEl?.requestSubmit()` right after setting the hidden `logo_url` input's bound state — without `await tick()` in between, the DOM hadn't picked up the new value yet, so the form submitted `logo_url=""` and the server rejected it. Any auto-submit-after-state-update pattern in this codebase needs the same `await tick()` before `requestSubmit()`.

**Cloudflare gotcha: a `workers.dev` subdomain must be registered account-wide before `wrangler deploy` will publish anything.** No CLI command for it — it's an account-level dashboard setting, and the obvious places to look (the "Domains" tab, an individual Worker's "Domains & Routes" tab) only offer custom-domain/DNS-migration flows. It actually lives on the account-level **Workers & Pages → Overview** page.

**Done as of 2026-09-10:** Netlify prod env vars for the R2 keys are set, and promo images (upload/reorder/deactivate/10-cap/delete) are verified end-to-end in a browser, matching logo upload. The public booking page's promo-image layout also got its real design pass — see "Booking Page Promo Gallery" below. `feature/cloudeflare` has since merged to `main` (via `release/August-release`). See `R2-MEDIA-UPLOAD-PLAN.md` for the full history.

### Booking Page Promo Gallery
`/book/[slug]` renders active `shop_promo_images` as a CSS multi-column ("masonry") gallery in a `<section>` below the entire booking-step flow (`.booking-page__gallery`, capped at 640px to match `.booking-page__card` exactly so their edges align), not a strip above it. Deliberate placement: a visitor on this page already intends to book, so a persuasion-focused gallery belongs on a future dedicated shop promo page (see Quick Reference above), not competing with the primary CTA here. `columns: 2` (mobile) / `columns: 3` (≥640px) — chosen over CSS Grid's `masonry` value, which is still unsupported in Chrome/Safari — packs admin-uploaded images of any aspect ratio (portrait/landscape/square) with no layout logic of our own; each `<img>` has `break-inside: avoid` and `loading="lazy"`/`decoding="async"` since these sit below the fold.

---

## Current Build Status

See `barbershop-build-steps.md` for the full phased checklist and exactly what's done/next, and `PROJECT-LOG.md` for the story behind each shipped feature.

**Merged to `main`:** `feature/cloudeflare` (via `release/August-release`) — Cloudflare Turnstile bot protection on login/register/booking (real prod keys live in Netlify since 2026-09-10) and R2-backed media storage for shop logos + promo images, both fully verified end-to-end (logo upload, promo image CRUD, a 30/30 green Playwright suite). See "Bot Protection" and "Media Storage (Cloudflare R2)" Quick Reference entries above for detail. Section 10 (Playwright) is separately on hold waiting for the staging Resend send quota to reset — all 8 P0 critical journeys were green as of 2026-08-29 before that, and the `supabase_realtime` gap is fixed (two stacked bugs — missing publication membership, then a missing realtime auth-token sync — see PROJECT-LOG.md). See `barbershop-build-steps.md`'s Pickup List for where to resume Section 10.

**Also merged to `main`:** `feature/cookieFixes` (PR #38) — a full GDPR cookie-consent system (site-wide accept/reject/granular consent gating GA/Contentsquare behind real opt-in, plus new Account Settings pages for admin and customer). See "Cookie Consent" Quick Reference entry above. Same branch also ran a full lint/type-check audit (114 ESLint errors, 92 `svelte-check` warnings) and fixed Tiers 1–3 (114 → 0 ESLint errors — real-bug fixes, all 24 `each`-block keys, and full codebase-wide adoption of `resolve()` for internal navigation).

**Merged to `admin/CICD_Branch` (the real production branch) and live on prod as of 2026-09-12:** `feature/terminal-error-tidy-up` (PR #40) — finished the lint/type-check audit's Tier 4 (2026-09-11), taking `svelte-check` from 88 warnings to 0 (`css_unused_selector`, `state_referenced_locally`, `event_directive_deprecated`, `a11y_*`), ESLint at 0 errors, only the 2 pre-existing unrelated `RingChart.svelte` type errors remain, plus a full manual smoke test (30/30 Playwright, all 27 routes visited, zero console errors) closing out the whole Tiers 1–4 cleanup. Real findings along the way, not a mechanical pass: most `css_unused_selector` warnings were a Svelte compiler false positive (nested `&--modifier` selectors genuinely in use, fixed by de-nesting) rather than actual dead code; `Modal.svelte`'s Escape-to-close needed a real fix (a `<svelte:window>` listener, since a `<div>`-level `onkeydown` never received the event when focus stayed outside it); a same-line `svelte-ignore ... -- reasoning` comment caused a real 0→88 ESLint regression (`no-unused-svelte-ignore`) that had to be found and fixed; and two genuine bugs were found and fixed (a missing resync effect in `admin/services/[id]/edit`, and `book/[slug]`/`confirm` destructuring `data` — the exact anti-pattern this file already documents). Full detail in PROJECT-LOG.md's "Lint & Type-Check Audit, Tier 4 Fixed" entry.

**Also merged to `admin/CICD_Branch` and live on prod, same day:** `fix/security-hardening` (PR #39, branch since deleted) — a full private security audit (`securityTest.md`, gitignored) found and fixed 16 issues (1 Critical privilege-escalation bug, 3 High, 6 Medium, 6 Low) spanning RLS policies, an IDOR in the booking-confirm action, forgeable DB-webhook calls, unescaped email HTML, and missing CSP/security headers. Verified on staging first, then rolled out to prod the same day — surfacing along the way that `admin/CICD_Branch` (not `main`) is the actual Netlify/Supabase-linked production branch, with its own CI pipeline that auto-applies migrations and most (not all) edge function redeploys on merge. Full detail, including a brief self-caught webhook-auth outage window during the cutover, in PROJECT-LOG.md's "Security Audit + Remediation" entry and `barbershop-build-steps.md`'s Pickup List.

**Also merged (PR #42):** `bug/bookInPast` — same-day bookings could pick an already-passed slot; fixed in `get-available-slots`, server-side in the booking `confirm` action, and with an inline client-side check at the date/time step. See PROJECT-LOG.md's "Same-Day Past-Slot Booking Bug" entry.

**Current branch:** `feature/NewUserRegDetails` — not yet merged. Applied to `jottem-staging` only so far: the `customer_profiles` migrations (`20260920000000`–`20260920000002`, `20261201000000`), which must reach prod with the merge.
- Customer registration collects `date_of_birth` (16+ gate) and `phone` into `customer_profiles`. **Home address was dropped from registration on 2026-12-01** and is now optional on `/account` only (see the "Customer Registration" Quick Reference entry). `RingChart.svelte`'s long-tolerated type errors were fixed.
- 2026-11-30 `modern-web-guidance` pass (native `<dialog>`, autofill tokens, `TableScroll`, `:user-invalid`, ARIA-switch `Toggle`, `@email` Playwright tag): committed as `39f3a2e`. The Safari check of dialog click-outside is deferred to release-branch manual testing.
- 2026-12-01: shared `AddressFields` + `Input` `block` layout, postcode normalisation plus a postcodes.io existence check (fail-open), registration hardening (empty-`identities` duplicate-email guard, `upsert` for unconfirmed re-registration, non-fatal profile write, Turnstile checked first), and a placeholder `/privacy-policy` page linked site-wide. The address-component part is committed (`b0cae3a`); the rest was left for the user to commit/sync. **Next session:** DeepSource findings first, then the privacy policy's `[TO CONFIRM]` details. See the Pickup List's "Next session" block.

---

## Reference Docs

These files contain the full project plan, build checklist, and narrative history — read them when you need broader context:

- [`barbershop-booking-app-plan.md`](./barbershop-booking-app-plan.md) — full technical plan (architecture, DB schema, routes, edge functions, RLS strategy, feature list)
- [`barbershop-build-steps.md`](./barbershop-build-steps.md) — phased build checklist (companion to the plan above) and the active pickup list
- [`jottem-playwright-testing-plan.md`](./jottem-playwright-testing-plan.md) — the Section 10 (Playwright) testing checklist, organised by user journey/functional area, with per-item tick-off progress. Deliberately overlaps with `barbershop-build-steps.md`'s own Section 10 tracking — kept as a separate, finer-grained checklist since that's more useful while actually writing tests
- [`PROJECT-LOG.md`](./PROJECT-LOG.md) — narrative history: session write-ups, bugs found and fixed, gotchas, and decision rationale. Read on demand, not every session
- [`onboarding.md`](./onboarding.md) — manual runbook for standing up a new client shop (Supabase Auth invite, shop/role creation, branding, go-live checks). Read before onboarding any new client, or before touching the Invite/signup/reset auth email flows
