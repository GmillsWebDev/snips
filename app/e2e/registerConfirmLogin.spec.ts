import { test, expect } from '@playwright/test'
import { adminClient } from './utils/adminClient'

// P0 §3 — register → confirm → login, end to end through the real public
// forms.
//
// The "confirm" step can't wait for a real email — it drives /auth/confirm
// directly with a token from Supabase's admin generateLink() API instead of
// clicking a link in an actual inbox, matching this project's established
// no-real-inbox approach for auth-flow tests (see PROJECT-LOG.md "Staging
// Environment"). Unlike guestMagicLink.spec.ts, this test's whole point is
// exercising the real public /register form (that's what "Register" means
// in this P0 item), so it genuinely calls Supabase's public signUp() once —
// the one call in this whole suite that's subject to the built-in mailer's
// email-send rate limit on staging (not customized with SMTP the way prod
// is). Re-running this spec repeatedly in a short window can fail with
// "email rate limit exceeded"; that's an environment constraint, not a bug
// in the test or the app.

test('a new user can register, confirm via their emailed link, and log in', { tag: '@email' }, async ({ page, context }) => {
  const admin = adminClient()
  const email = `playwright-register-${Date.now()}@jottem-test.dev`
  const password = 'PlaywrightRegister123!'
  let userId: string | undefined

  try {
    await page.goto('/register')
    // The extra date-of-birth/address fields push "Create account" down near
    // the bottom of the viewport, where the fixed-position cookie-consent
    // banner sits — dismiss it first so it doesn't intercept the click.
    await page.getByRole('button', { name: 'Accept all' }).click()
    await page.getByLabel('First name').fill('Playwright')
    await page.getByLabel('Last name').fill('Register')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Phone number').fill('07700900123')
    // Required-field labels render with a trailing " *" (e.g. "Password *"),
    // so a plain getByLabel('Password') substring-matches both this field
    // and "Confirm password *" — a strict-mode violation. Anchor on the
    // start of the label instead of hardcoding the exact "*" formatting.
    await page.getByLabel(/^Password/).fill(password)
    await page.getByLabel('Confirm password').fill(password)
    await page.getByLabel('Date of birth').fill('2000-01-01')
    await page.getByLabel('Address line 1').fill('123 Test Street')
    await page.getByLabel(/^Town/).fill('Testville')
    await page.getByLabel('Postcode').fill('SW1A 1AA')
    await page.getByRole('button', { name: 'Create account' }).click()

    await expect(page).toHaveURL(/\/register\/confirm/)
    await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()

    const { data: usersPage, error: listErr } = await admin.auth.admin.listUsers()
    expect(listErr).toBeNull()
    const created = usersPage?.users.find((u) => u.email === email)
    if (!created) throw new Error('Newly registered user not found via admin.auth.admin.listUsers()')
    userId = created.id
    expect(created.email_confirmed_at).toBeFalsy()

    // Simulates clicking the real "Confirm signup" email link.
    const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
      type: 'signup',
      email,
      password,
    })
    expect(linkErr).toBeNull()
    const tokenHash = linkData?.properties?.hashed_token
    expect(tokenHash).toBeTruthy()

    await page.goto(`/auth/confirm?token_hash=${tokenHash}&type=signup&next=/dashboard`)
    await expect(page).toHaveURL(/\/dashboard/)

    const { data: confirmed } = await admin.auth.admin.getUserById(userId)
    expect(confirmed.user?.email_confirmed_at).toBeTruthy()

    // Confirming signs the browser in directly on the response — clear the
    // session so the login check below actually exercises /login, not the
    // confirm step's already-established one.
    await context.clearCookies()

    await page.goto('/login')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password').fill(password)
    await page.getByRole('button', { name: /sign in/i }).click()
    await expect(page).toHaveURL(/\/dashboard/)
  } finally {
    if (userId) await admin.auth.admin.deleteUser(userId)
  }
})
