import { test, expect } from '@playwright/test'
import { adminClient } from './utils/adminClient'

// P0 §8 — forgot password → reset → lands on the *correct role's* dashboard.
// This exact bug shipped once (owners were dropped onto the customer
// /dashboard instead of /admin/dashboard — see PROJECT-LOG.md "Auth Flow
// Hardening, Continued") — deliberately run against an *owner* account, not
// a customer, since that's the role where the regression actually happened;
// a customer landing on /dashboard would pass even with the bug still
// present.
//
// Uses a dedicated throwaway owner + shop, not the shared seeded
// OWNER_EMAIL fixture. Real bug found the hard way: resetting OWNER_EMAIL's
// password here invalidated the *other* already-logged-in session stored in
// e2e/.auth/owner.json (Supabase revokes a user's other sessions on a
// password change) — ownerDashboard.spec.ts/ownerAcceptBooking.spec.ts/
// ownerRejectBooking.spec.ts all reuse that storageState and started
// bouncing to /login once this test ran ahead of them in the same suite.
// A fully separate owner sidesteps that instead of racing test order or
// re-authenticating those other specs.
//
// Drives the real /forgot-password form once (the one thing under test),
// then — same no-real-inbox approach as the other auth-flow specs — uses
// generateLink({ type: 'recovery' }) + /auth/confirm instead of clicking an
// actual emailed link.

test('owner: forgot password → reset → lands on /admin/dashboard, not /dashboard', { tag: '@email' }, async ({ page }) => {
  const admin = adminClient()
  const email = `playwright-forgot-owner-${Date.now()}@jottem-test.dev`
  const originalPassword = 'PlaywrightForgotOwner123!'
  let userId: string | undefined

  try {
    const { data: ownerUser, error: ownerErr } = await admin.auth.admin.createUser({
      email,
      password: originalPassword,
      email_confirm: true,
    })
    if (ownerErr || !ownerUser.user) throw ownerErr ?? new Error('Throwaway owner creation returned no user')
    userId = ownerUser.user.id

    const { data: shop, error: shopErr } = await admin
      .from('shops')
      .insert({ owner_id: userId, name: 'Playwright Forgot-Password Shop', slug: `playwright-forgot-owner-${Date.now()}`, plan_type: 'solo' })
      .select('id')
      .single()
    if (shopErr || !shop) throw shopErr ?? new Error('Throwaway shop insert returned no row')

    const { error: roleErr } = await admin.from('user_roles').insert({ user_id: userId, shop_id: shop.id, role: 'owner' })
    if (roleErr) throw roleErr

    await page.goto('/forgot-password')
    await page.getByLabel('Email').fill(email)
    await page.getByRole('button', { name: 'Send reset link' }).click()
    await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()

    const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
      type: 'recovery',
      email,
    })
    expect(linkErr).toBeNull()
    const tokenHash = linkData?.properties?.hashed_token
    expect(tokenHash).toBeTruthy()

    await page.goto(`/auth/confirm?token_hash=${tokenHash}&type=recovery&next=/reset-password`)
    await expect(page).toHaveURL(/\/reset-password/)

    const newPassword = 'PlaywrightResetOwner123!'
    // Required-field labels render with a trailing " *", and "New password"
    // is itself a substring of "Confirm new password" — anchor on the start
    // of the label to avoid a strict-mode violation (same gotcha as
    // registerConfirmLogin.spec.ts's Password/Confirm password fields).
    await page.getByLabel(/^New password/).fill(newPassword)
    await page.getByLabel(/^Confirm new password/).fill(newPassword)
    await page.getByRole('button', { name: 'Update password' }).click()

    // The regression: this used to land on /dashboard (customer area)
    // regardless of role.
    await expect(page).toHaveURL(/\/admin\/dashboard/)
  } finally {
    // Cascades the shop + user_roles row too (shops.owner_id references
    // auth.users(id) on delete cascade — see seedTestShop.ts).
    if (userId) await admin.auth.admin.deleteUser(userId)
  }
})
