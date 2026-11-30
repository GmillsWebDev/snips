import { test, expect } from '@playwright/test'
import { adminClient } from './utils/adminClient'
import { waitForNotification } from './utils/waitForNotification'
import { ownerAuthFile } from './utils/authFiles'
import { createTestBooking } from './utils/createTestBooking'

// P0 §7 — owner rejects a booking → correct email fires. Loyalty-points
// refund-on-reject is a separate, dedicated test once loyalty fixtures exist
// (§8 of the testing plan) — this booking never redeems points, so that path
// isn't exercised here.
test.use({ storageState: ownerAuthFile })

function daysFromNowAt(days: number, hour: number): string {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + days)
  d.setUTCHours(hour, 0, 0, 0)
  return d.toISOString()
}

test('owner rejects a booking and the rejected email fires', { tag: '@email' }, async ({ page }) => {
  const { bookingId, cleanup } = await createTestBooking(daysFromNowAt(3, 14))

  try {
    await page.goto(`/admin/bookings/${bookingId}`)
    await page.getByRole('button', { name: 'Reject booking' }).click()
    // Assert on the status badge actually changing, not the button text — see
    // ownerAcceptBooking.spec.ts for why checking button-text disappearance
    // is unreliable (it also changes during the "Rejecting…" loading state,
    // independent of whether the action ultimately succeeds). Scoped to the
    // header banner specifically — .badge--rejected also appears elsewhere
    // on the page (e.g. a status-history entry), so the bare class alone is
    // a strict-mode violation once the booking actually is rejected.
    await expect(page.getByRole('banner').locator('.badge--rejected')).toBeVisible()

    const admin = adminClient()

    const { data: booking } = await admin.from('bookings').select('status').eq('id', bookingId).single()
    expect(booking?.status).toBe('rejected')

    expect(await waitForNotification(admin, bookingId, 'rejected')).toBe(true)
  } finally {
    await cleanup()
  }
})
