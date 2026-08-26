import { test as setup, expect } from '@playwright/test'
import {
  seedTestShop,
  OWNER_EMAIL,
  OWNER_PASSWORD,
  CUSTOMER_EMAIL,
  CUSTOMER_PASSWORD,
} from './seed/seedTestShop'

export const ownerAuthFile = 'e2e/.auth/owner.json'
export const customerAuthFile = 'e2e/.auth/customer.json'

// Serial on purpose: login can't succeed until the seed step has created the
// owner/customer users. fullyParallel defaults to true in playwright.config.ts,
// which runs tests in this file across workers with no ordering guarantee at
// all — confirmed the hard way (the login tests raced ahead of seeding and
// failed against not-yet-created accounts). describe.serial forces order and
// skips the rest of the block on a failure, rather than leaving that to chance.
setup.describe.serial('test shop setup', () => {
  setup('seed test shop', async () => {
    await seedTestShop()
  })

  setup('authenticate as owner', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Email').fill(OWNER_EMAIL)
    await page.getByLabel('Password').fill(OWNER_PASSWORD)
    await page.getByRole('button', { name: /sign in/i }).click()
    await expect(page).toHaveURL(/\/admin\/dashboard/)
    await page.context().storageState({ path: ownerAuthFile })
  })

  setup('authenticate as customer', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('Email').fill(CUSTOMER_EMAIL)
    await page.getByLabel('Password').fill(CUSTOMER_PASSWORD)
    await page.getByRole('button', { name: /sign in/i }).click()
    await expect(page).toHaveURL(/\/dashboard/)
    await page.context().storageState({ path: customerAuthFile })
  })
})
