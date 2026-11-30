import { test, expect } from '@playwright/test'
import { adminClient } from './utils/adminClient'
import { waitForNotification } from './utils/waitForNotification'
import { waitForBookingStatus } from './utils/waitForBookingStatus'
import { TEST_SHOP_SLUG, SERVICE_NAME } from './seed/seedTestShop'

// Testing plan §2 — auto-accept vs manual-accept shops produce the correct
// status and email in each case. Toggles the fixture shop's
// shop_preferences.auto_accept directly (no need to drive the real settings
// UI form for this — that's a separate settings-persistence concern), then
// submits a real booking through the public confirm action so the real
// on-booking-created webhook fires, exactly the same code path a genuine
// customer hits.
//
// Regression coverage for a real bug fixed 2026-08-21 (see PROJECT-LOG.md
// "Booking Auto-Accept & Double-Booking Race Fix"): auto-accept shops used
// to send customers *two* emails seconds apart — the "request received"
// confirmation, immediately followed by "accepted" from the status-update
// webhook. The auto-accept assertion below specifically checks that only
// the accepted email logs, not both.
//
// No storageState — public booking flow, same as doubleBookingRace.spec.ts.

const origin = process.env.PUBLIC_APP_URL ?? 'http://localhost:4173'

function daysFromNowAt(days: number, hour: number): Date {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + days)
  d.setUTCHours(hour, 0, 0, 0)
  return d
}

async function submitGuestBooking(
  request: import('@playwright/test').APIRequestContext,
  serviceId: string,
  startAt: Date,
  email: string,
): Promise<{ redirected: boolean; bookingId: string | null }> {
  const res = await request.post(`/book/${TEST_SHOP_SLUG}?/confirm`, {
    form: {
      service_id: serviceId,
      start_at: startAt.toISOString(),
      first_name: 'Playwright',
      last_name: 'AutoAccept',
      email,
      phone: '07700900003',
      is_guest: 'true',
      // Matches TURNSTILE_TEST_BYPASS_TOKEN in $lib/server/verifyTurnstile.ts
      // — not imported directly since e2e specs run outside SvelteKit's Vite
      // build and can't resolve $lib/$env aliases.
      'cf-turnstile-response': 'playwright-test-bypass',
    },
    headers: { 'x-sveltekit-action': 'true', origin },
  })
  const body: { type: string; location?: string } = await res.json()
  if (body.type !== 'redirect') throw new Error(`Booking submission did not redirect: ${JSON.stringify(body)}`)
  const bookingId = new URL(body.location ?? '', origin).searchParams.get('id')
  return { redirected: true, bookingId }
}

async function cleanupBookingAndCustomer(admin: ReturnType<typeof adminClient>, bookingId: string): Promise<void> {
  const { data: booking } = await admin.from('bookings').select('customer_id').eq('id', bookingId).single()
  await admin.from('notification_log').delete().eq('booking_id', bookingId)
  await admin.from('bookings').delete().eq('id', bookingId)
  if (booking?.customer_id) await admin.from('customers').delete().eq('id', booking.customer_id)
}

test.describe.serial('auto-accept vs manual-accept', () => {
  test('auto-accept shop: booking lands directly as accepted, exactly one email (accepted, not confirmation)', { tag: '@email' }, async ({ request }) => {
    const admin = adminClient()
    const { data: shop } = await admin.from('shops').select('id').eq('slug', TEST_SHOP_SLUG).single()
    if (!shop) throw new Error('Test shop not found')
    const { data: service } = await admin.from('services').select('id').eq('shop_id', shop.id).eq('name', SERVICE_NAME).single()
    if (!service) throw new Error('Test service not found')

    await admin.from('shop_preferences').update({ auto_accept: true }).eq('shop_id', shop.id)

    let bookingId: string | null = null
    try {
      const email = `playwright-autoaccept-${Date.now()}@jottem-test.dev`
      const result = await submitGuestBooking(request, service.id, daysFromNowAt(46, 9), email)
      bookingId = result.bookingId
      if (!bookingId) throw new Error('No booking id in redirect location')

      expect(await waitForBookingStatus(admin, bookingId, 'accepted')).toBe(true)
      expect(await waitForNotification(admin, bookingId, 'accepted')).toBe(true)

      const { data: allNotifications } = await admin.from('notification_log').select('type').eq('booking_id', bookingId)
      const types = (allNotifications ?? []).map((n) => n.type)
      expect(types).toContain('accepted')
      expect(types).not.toContain('confirmation')
      expect(types.length).toBe(1)
    } finally {
      await admin.from('shop_preferences').update({ auto_accept: false }).eq('shop_id', shop.id)
      if (bookingId) await cleanupBookingAndCustomer(admin, bookingId)
    }
  })

  test('manual-accept shop (default): booking stays pending, confirmation email only', { tag: '@email' }, async ({ request }) => {
    const admin = adminClient()
    const { data: shop } = await admin.from('shops').select('id').eq('slug', TEST_SHOP_SLUG).single()
    if (!shop) throw new Error('Test shop not found')
    const { data: service } = await admin.from('services').select('id').eq('shop_id', shop.id).eq('name', SERVICE_NAME).single()
    if (!service) throw new Error('Test service not found')

    // Belt and braces — the previous test already resets this in its own
    // finally, but this test shouldn't depend on that ordering to be correct.
    await admin.from('shop_preferences').update({ auto_accept: false }).eq('shop_id', shop.id)

    let bookingId: string | null = null
    try {
      const email = `playwright-manualaccept-${Date.now()}@jottem-test.dev`
      const result = await submitGuestBooking(request, service.id, daysFromNowAt(47, 9), email)
      bookingId = result.bookingId
      if (!bookingId) throw new Error('No booking id in redirect location')

      const { data: booking } = await admin.from('bookings').select('status').eq('id', bookingId).single()
      expect(booking?.status).toBe('pending')

      expect(await waitForNotification(admin, bookingId, 'confirmation')).toBe(true)

      const { data: allNotifications } = await admin.from('notification_log').select('type').eq('booking_id', bookingId)
      const types = (allNotifications ?? []).map((n) => n.type)
      expect(types).toContain('confirmation')
      expect(types).not.toContain('accepted')
      expect(types.length).toBe(1)
    } finally {
      if (bookingId) await cleanupBookingAndCustomer(admin, bookingId)
    }
  })
})
