import { test, expect } from '@playwright/test'
import { adminClient } from './utils/adminClient'
import { waitForNotification } from './utils/waitForNotification'
import { customerAuthFile } from './utils/authFiles'
import { TEST_SHOP_SLUG, SERVICE_NAME, CUSTOMER_EMAIL } from './seed/seedTestShop'

// P0 §2 — signed-in customer books an appointment. Genuinely different code
// path from the guest journey (booking.spec.ts): advanceFromDatetime() looks
// up an existing customers row for the logged-in user and, when found (as it
// will be here — the fixture customer already has one), skips the whole
// 'customer' details step and jumps straight to confirmation.
test.use({ storageState: customerAuthFile })

test('signed-in customer books an appointment', { tag: '@email' }, async ({ page }) => {
  await page.goto(`/book/${TEST_SHOP_SLUG}`)

  await page.getByText(SERVICE_NAME, { exact: false }).click()
  await page.getByRole('button', { name: 'Next', exact: true }).click()

  const firstAvailableDate = page.locator('.date-card:not(.date-card--unavailable):not(.date-card--loading)').first()
  await firstAvailableDate.click()

  const firstSlot = page.locator('.slot-btn').first()
  await expect(firstSlot).toBeVisible()
  await firstSlot.click()

  // Logged-in fast path: clicking Next here resolves the existing customer
  // record server-side and jumps directly to the confirmation step — no
  // "continue as guest" screen, no manual field entry.
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Confirm your booking' })).toBeVisible()

  await page.getByRole('button', { name: 'Confirm booking' }).click()
  await expect(page).toHaveURL(/\/book\/[^/]+\/confirm\?id=/)

  const bookingId = new URL(page.url()).searchParams.get('id')
  if (!bookingId) throw new Error('No booking id in confirmation URL')

  const admin = adminClient()

  const { data: booking, error: bookingErr } = await admin
    .from('bookings')
    .select('id, status, customers(email, is_guest)')
    .eq('id', bookingId)
    .single()
  expect(bookingErr).toBeNull()
  expect(booking?.status).toBe('pending')
  const bookingCustomer = booking?.customers as unknown as { email: string; is_guest: boolean } | null
  expect(bookingCustomer?.email).toBe(CUSTOMER_EMAIL)
  expect(bookingCustomer?.is_guest).toBe(false)

  expect(await waitForNotification(admin, bookingId, 'confirmation')).toBe(true)

  // Teardown this test's own booking/notification only — the reusable
  // customer fixture row itself is never touched.
  await admin.from('notification_log').delete().eq('booking_id', bookingId)
  await admin.from('bookings').delete().eq('id', bookingId)
})
