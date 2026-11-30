import { test, expect } from '@playwright/test'
import { adminClient } from './utils/adminClient'
import { waitForNotification } from './utils/waitForNotification'
import { ownerAuthFile } from './utils/authFiles'
import { createTestBooking } from './utils/createTestBooking'

// P0 §6 — owner accepts a pending booking → correct email fires.
test.use({ storageState: ownerAuthFile })

function daysFromNowAt(days: number, hour: number): string {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + days)
  d.setUTCHours(hour, 0, 0, 0)
  return d.toISOString()
}

test('owner accepts a pending booking and the accepted email fires', { tag: '@email' }, async ({ page }) => {
  const { bookingId, cleanup } = await createTestBooking(daysFromNowAt(3, 10))

  try {
    await page.goto(`/admin/bookings/${bookingId}`)
    await page.getByRole('button', { name: 'Accept booking' }).click()
    // Assert on the status badge actually changing, not the button text —
    // the button's own accessible name changes to "Accepting…" mid-request
    // regardless of outcome, so checking for "Accept booking" to disappear
    // can pass on a transient loading state even when the action ultimately
    // no-ops. Scoped to the header banner specifically — .badge--accepted
    // can also appear elsewhere on the page (e.g. a status-history entry),
    // which is a strict-mode violation once the bare class matches more
    // than one element.
    await expect(page.getByRole('banner').locator('.badge--accepted')).toBeVisible()

    const admin = adminClient()

    const { data: booking } = await admin.from('bookings').select('status').eq('id', bookingId).single()
    expect(booking?.status).toBe('accepted')

    expect(await waitForNotification(admin, bookingId, 'accepted')).toBe(true)
  } finally {
    await cleanup()
  }
})
