import { test, expect } from '@playwright/test'
import { adminClient } from './utils/adminClient'
import { TEST_SHOP_SLUG, SERVICE_NAME } from './seed/seedTestShop'

// P0 §1.1 — guest books an appointment end-to-end. No storageState is set for
// the chromium project by default, so this runs as a genuinely logged-out
// visitor. Depends on the shop shared by the whole suite (seeded once by the
// setup project) — this test only creates and tears down its own booking.

test('guest books an appointment end-to-end', async ({ page }) => {
  const guestEmail = `guest-${Date.now()}@jottem-test.local`

  await page.goto(`/book/${TEST_SHOP_SLUG}`)

  // 1. Service
  await page.getByText(SERVICE_NAME, { exact: false }).click()
  await page.getByRole('button', { name: 'Next', exact: true }).click()

  // 2. Date & time — pick the first date that isn't loading/unavailable, then
  // the first open slot. The fixture seeds every day of the week as working,
  // so the very first selectable date should always have real slots.
  const firstAvailableDate = page.locator('.date-card:not(.date-card--unavailable):not(.date-card--loading)').first()
  await firstAvailableDate.click()

  const firstSlot = page.locator('.slot-btn').first()
  await expect(firstSlot).toBeVisible()
  await firstSlot.click()
  await page.getByRole('button', { name: 'Next', exact: true }).click()

  // 3. Customer details — continue as guest
  await page.getByRole('button', { name: 'Continue as guest' }).click()
  await page.getByLabel('First name').fill('Playwright')
  await page.getByLabel('Last name').fill('Guest')
  await page.getByLabel('Email').fill(guestEmail)
  await page.getByLabel('Phone number').fill('07700900123')
  await page.getByRole('button', { name: 'Next', exact: true }).click()

  // 4. Confirm
  await page.getByRole('button', { name: 'Confirm booking' }).click()
  await expect(page).toHaveURL(/\/book\/[^/]+\/confirm\?id=/)

  const bookingId = new URL(page.url()).searchParams.get('id')
  expect(bookingId).toBeTruthy()

  // 5. Verify server-side state directly — the booking row and the real
  // notification_log row on-booking-created's own logic wrote after sending
  // the confirmation email.
  const admin = adminClient()

  const { data: booking, error: bookingErr } = await admin
    .from('bookings')
    .select('id, status, customers(email)')
    .eq('id', bookingId)
    .single()
  expect(bookingErr).toBeNull()
  expect(booking?.status).toBe('pending')
  expect((booking?.customers as unknown as { email: string } | null)?.email).toBe(guestEmail)

  const { data: notifications, error: notifErr } = await admin
    .from('notification_log')
    .select('type, channel, status')
    .eq('booking_id', bookingId)
  expect(notifErr).toBeNull()
  expect(notifications?.some((n) => n.type === 'confirmation' && n.status === 'sent')).toBe(true)

  // Teardown — this test's own booking/notification/customer rows only,
  // never the shared shop/service/availability fixture.
  await admin.from('notification_log').delete().eq('booking_id', bookingId)
  await admin.from('bookings').delete().eq('id', bookingId)
  await admin.from('customers').delete().eq('email', guestEmail)
})
