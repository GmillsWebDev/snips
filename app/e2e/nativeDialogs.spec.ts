import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { ownerAuthFile } from './utils/authFiles'
import { TEST_SHOP_SLUG, SERVICE_NAME } from './seed/seedTestShop'

// Regression coverage for the native <dialog> migration (Modal.svelte + DatePicker's
// month calendar). Both used to be <div role="dialog"> with hand-rolled Esc/backdrop
// handling; these check the browser-provided behaviour we now rely on instead:
// genuinely modal (:modal — page behind is inert), Esc closes, click-outside closes
// (closedby="any"), the explicit close control closes, and focus returns to the opener.
// Chromium supports closedby natively, so dialogLightDismiss's Safari fallback is a
// no-op here and isn't exercised by this spec.

async function isModal(page: Page, selector: string) {
  return page.locator(selector).evaluate((el) => el.matches(':modal'))
}

test.describe('booking page month calendar', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`/book/${TEST_SHOP_SLUG}`)
    await page.getByText(SERVICE_NAME, { exact: false }).click()
    await page.getByRole('button', { name: 'Next', exact: true }).click()
  })

  test('opens as a true modal and closes via Esc, outside click, Close and picking a date', async ({ page }) => {
    const opener = page.getByRole('button', { name: 'View full calendar' })
    const calendar = page.getByRole('dialog', { name: 'Monthly calendar' })

    // Esc — and focus returns to the opener without any code of ours doing it
    await opener.click()
    await expect(calendar).toBeVisible()
    expect(await isModal(page, 'dialog.month-panel')).toBe(true)
    await page.keyboard.press('Escape')
    await expect(calendar).toBeHidden()
    await expect(opener).toBeFocused()

    // Click outside (backdrop)
    await opener.click()
    await expect(calendar).toBeVisible()
    await page.mouse.click(5, 5)
    await expect(calendar).toBeHidden()

    // Explicit Close button
    await opener.click()
    await calendar.getByRole('button', { name: 'Close' }).click()
    await expect(calendar).toBeHidden()

    // Picking a date closes it and selects that date
    await opener.click()
    const firstPickable = calendar.locator('button.month-cell:not([disabled]):not(.month-cell--disabled)').first()
    await firstPickable.click()
    await expect(calendar).toBeHidden()
    await expect(page.locator('.slots-section')).toBeVisible()
  })
})

test.describe('admin Modal component', () => {
  test.use({ storageState: ownerAuthFile })

  test('blocked-slots "Add block" modal behaves as a native modal dialog', async ({ page }) => {
    await page.goto('/admin/blocked-slots')

    const opener = page.getByRole('button', { name: 'Add block' })
    const modal = page.getByRole('dialog', { name: 'Add blocked slot' })

    // Esc + focus return
    await opener.click()
    await expect(modal).toBeVisible()
    expect(await isModal(page, 'dialog.modal[open]')).toBe(true)
    await page.keyboard.press('Escape')
    await expect(modal).toBeHidden()
    await expect(opener).toBeFocused()

    // Click outside
    await opener.click()
    await expect(modal).toBeVisible()
    await page.mouse.click(5, 5)
    await expect(modal).toBeHidden()

    // Header close button
    await opener.click()
    await modal.getByRole('button', { name: 'Close' }).click()
    await expect(modal).toBeHidden()

    // Reopening still works after every dismissal path (parent state stayed in sync)
    await opener.click()
    await expect(modal).toBeVisible()
  })
})
