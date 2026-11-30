import { test, expect } from '@playwright/test'
import { adminClient } from './utils/adminClient'
import { TEST_SHOP_SLUG, SERVICE_NAME } from './seed/seedTestShop'

// Testing plan §2 — double-booking race condition, done as an API-level
// test against the `confirm` action directly rather than two browser tabs,
// per the testing plan's own recommendation ("really an API test wearing a
// UI-test disguise"). Reuses the exact manual-curl methodology already
// proved once by hand (see PROJECT-LOG.md "Booking Auto-Accept &
// Double-Booking Race Fix") — two genuinely concurrent requests for the
// identical slot, fired via Promise.all so they actually race rather than
// running sequentially.
//
// Guards the `bookings_no_overlap` GiST exclusion constraint
// (20260821000000_bookings_no_overlap_exclusion.sql) — the actual
// race-safe backstop. The friendlier `enforce_booking_no_overlap` trigger
// only catches the *non-racing* case (booking against stale client-side
// slot data), so this test deliberately doesn't touch it.
//
// No storageState — this hits the public confirm action as two anonymous
// guests, exactly like two different people trying to book the same slot.

test('two simultaneous booking requests for the identical slot: one succeeds, one gets a clean 409', { tag: '@email' }, async ({ request }) => {
  const admin = adminClient()

  const { data: shop } = await admin.from('shops').select('id').eq('slug', TEST_SHOP_SLUG).single()
  if (!shop) throw new Error('Test shop not found — has the setup project run?')
  const { data: service } = await admin.from('services').select('id').eq('shop_id', shop.id).eq('name', SERVICE_NAME).single()
  if (!service) throw new Error('Test service not found')

  // Far enough out, and at a distinctive time, to be extremely unlikely to
  // collide with any other spec's fixture bookings in the same suite run.
  const startAt = new Date()
  startAt.setUTCDate(startAt.getUTCDate() + 45)
  startAt.setUTCHours(11, 15, 0, 0)
  const startAtIso = startAt.toISOString()

  const emails = ['a', 'b'].map((suffix) => `playwright-race-${suffix}-${Date.now()}@jottem-test.dev`)

  const buildForm = (suffix: string, email: string) => ({
    service_id: service.id,
    start_at: startAtIso,
    first_name: 'Playwright',
    last_name: `Race${suffix}`,
    email,
    phone: '07700900002',
    is_guest: 'true',
    // Matches TURNSTILE_TEST_BYPASS_TOKEN in $lib/server/verifyTurnstile.ts —
    // not imported directly since e2e specs run outside SvelteKit's Vite
    // build and can't resolve $lib/$env aliases.
    'cf-turnstile-response': 'playwright-test-bypass',
  })

  // SvelteKit's built-in CSRF check requires the Origin header to match the
  // request's own host for state-changing requests — Playwright's
  // standalone `request` fixture (not bound to a real browser page/tab)
  // doesn't send one automatically the way page.request does, and the
  // action rejects it with a plain-text "Cross-site POST form submissions
  // are forbidden" response instead of JSON.
  const origin = process.env.PUBLIC_APP_URL ?? 'http://localhost:4173'
  const post = (suffix: string, email: string) =>
    request.post(`/book/${TEST_SHOP_SLUG}?/confirm`, {
      form: buildForm(suffix, email),
      headers: { 'x-sveltekit-action': 'true', origin },
    })

  const [resA, resB] = await Promise.all([post('a', emails[0]), post('b', emails[1])])

  const bodies: { type: string; status?: number }[] = await Promise.all([resA.json(), resB.json()])

  try {
    // Both HTTP responses come back 200 regardless of outcome — that's just
    // the x-sveltekit-action JSON envelope, not the action's own result
    // (see CLAUDE.md "Calling form actions via fetch"). The `confirm`
    // action always redirect()s on success (never returns a plain success
    // object), so a real win is type: 'redirect', not 'success'. The loser
    // is type: 'failure' with the fail(409, ...) status embedded in the
    // body, not the outer HTTP status.
    const successCount = bodies.filter((b) => b.type === 'redirect').length
    const conflictCount = bodies.filter((b) => b.type === 'failure' && b.status === 409).length

    expect(successCount).toBe(1)
    expect(conflictCount).toBe(1)

    const { data: rows } = await admin
      .from('bookings')
      .select('id')
      .eq('shop_id', shop.id)
      .eq('service_id', service.id)
      .eq('start_at', startAtIso)
    expect(rows?.length).toBe(1)
  } finally {
    // Both requests create a guest customer row before attempting the
    // booking insert (resolveCustomer runs first) — clean up by email, not
    // just via whichever booking row survived, so the *losing* request's
    // now-orphaned customer row doesn't leak too.
    const { data: cleanupCustomers } = await admin
      .from('customers')
      .select('id')
      .eq('shop_id', shop.id)
      .in('email', emails)
    const customerIds = (cleanupCustomers ?? []).map((c) => c.id)

    if (customerIds.length > 0) {
      const { data: cleanupBookings } = await admin.from('bookings').select('id').in('customer_id', customerIds)
      for (const b of cleanupBookings ?? []) {
        await admin.from('notification_log').delete().eq('booking_id', b.id)
      }
      await admin.from('bookings').delete().in('customer_id', customerIds)
      await admin.from('customers').delete().in('id', customerIds)
    }
  }
})
