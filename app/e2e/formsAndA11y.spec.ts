import { test, expect } from '@playwright/test'
import { ownerAuthFile } from './utils/authFiles'

// Regression coverage for the modern-web-guidance pass: autofill tokens on auth forms,
// :user-invalid + aria-invalid sync in the shared Input component, Toggle exposed as an
// ARIA switch, and admin table scrollers as focusable, named regions (TableScroll).

test.describe('public forms', () => {
  test('auth forms carry the autocomplete tokens password managers rely on', async ({ page }) => {
    await page.goto('/login')
    await expect(page.locator('input[name="email"]')).toHaveAttribute('autocomplete', 'username')
    await expect(page.locator('input[name="password"]')).toHaveAttribute('autocomplete', 'current-password')

    await page.goto('/register')
    const expected: Record<string, string> = {
      first_name: 'given-name',
      last_name: 'family-name',
      email: 'username',
      phone: 'tel',
      password: 'new-password',
      confirm: 'new-password',
      date_of_birth: 'bday',
      address_line1: 'address-line1',
      address_line2: 'address-line2',
      town_city: 'address-level2',
      postcode: 'postal-code',
    }
    for (const [name, token] of Object.entries(expected)) {
      await expect(page.locator(`input[name="${name}"]`)).toHaveAttribute('autocomplete', token)
    }
  })

  test('Input only reports invalid after interaction, and recovers once fixed', async ({ page }) => {
    await page.goto('/login')
    const email = page.locator('input[name="email"]')

    // Untouched required field: not flagged yet (no premature "invalid entry" announcement)
    await expect(email).toHaveAttribute('aria-invalid', 'false')
    expect(await email.evaluate((el) => el.matches(':user-invalid'))).toBe(false)

    // Commit a bad value and leave the field → visual + programmatic invalid state together
    await email.fill('not-an-email')
    await email.blur()
    expect(await email.evaluate((el) => el.matches(':user-invalid'))).toBe(true)
    await expect(email).toHaveAttribute('aria-invalid', 'true')

    // Correcting it clears both immediately
    await email.fill('someone@example.com')
    await expect(email).toHaveAttribute('aria-invalid', 'false')
    expect(await email.evaluate((el) => el.matches(':user-invalid'))).toBe(false)
  })
})

test.describe('admin', () => {
  test.use({ storageState: ownerAuthFile })

  test('settings toggles are exposed as switches with a live checked state', async ({ page }) => {
    await page.goto('/admin/settings')
    await page.locator('summary', { hasText: 'Waitlist' }).click()

    const toggle = page.getByRole('switch', { name: 'Enable waitlist' })
    await expect(toggle).toBeVisible()
    const before = await toggle.getAttribute('aria-checked')
    expect(['true', 'false']).toContain(before)

    // Flip and flip back — local state only, never saved, so staging data is untouched
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', before === 'true' ? 'false' : 'true')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-checked', before ?? '')
  })

  test('wide admin tables sit in a keyboard-focusable, named scroll region', async ({ page }) => {
    await page.goto('/admin/services')
    const region = page.getByRole('region', { name: 'Services' })
    await expect(region).toBeVisible()
    await expect(region.locator('table')).toBeVisible()
    await region.focus()
    await expect(region).toBeFocused()
  })
})
