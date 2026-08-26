import { test, expect } from '@playwright/test'
import { ownerAuthFile } from './utils/authFiles'

// P0 §5 — owner logs in → dashboard loads. Login itself is already exercised
// by auth.setup.ts; this test starts from the saved storageState and checks
// the dashboard actually renders real content, not just that the URL is right.
test.use({ storageState: ownerAuthFile })

test('owner dashboard loads with real content', async ({ page }) => {
  await page.goto('/admin/dashboard')

  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible()
  await expect(page.locator('.stats__card', { hasText: 'Total' })).toBeVisible()
  await expect(page.locator('.stats__card', { hasText: 'Pending' })).toBeVisible()
  await expect(page.locator('.stats__card', { hasText: 'Confirmed' })).toBeVisible()
  await expect(page.locator('.stats__card', { hasText: 'Completed' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'All bookings' })).toBeVisible()
})
