import { test, expect } from '@playwright/test'
import { adminClient } from './utils/adminClient'
import { TEST_SHOP_SLUG, SERVICE_NAME, SERVICE_PRICE_PENCE } from './seed/seedTestShop'

// Testing plan §2 — discount code entry: valid, invalid, expired. Tests the
// public /api/validate-discount JSON endpoint directly (no UI needed — it's
// a plain POST endpoint, same rationale as doubleBookingRace.spec.ts for
// going API-level over driving the booking form), plus one full booking
// through the real confirm action to prove the validated discount actually
// gets applied end-to-end (stored on the booking row, times_used
// incremented, a discount_code_uses row created).
//
// No storageState — discount validation and guest booking are both public.

const origin = process.env.PUBLIC_APP_URL ?? 'http://localhost:4173'

test.describe('discount codes', () => {
  let shopId: string
  let serviceId: string

  test.beforeAll(async () => {
    const admin = adminClient()
    const { data: shop } = await admin.from('shops').select('id').eq('slug', TEST_SHOP_SLUG).single()
    if (!shop) throw new Error('Test shop not found — has the setup project run?')
    shopId = shop.id
    const { data: service } = await admin.from('services').select('id').eq('shop_id', shop.id).eq('name', SERVICE_NAME).single()
    if (!service) throw new Error('Test service not found')
    serviceId = service.id
  })

  test('valid code returns the correct calculated discount', async ({ request }) => {
    const admin = adminClient()
    const { data: code } = await admin
      .from('discount_codes')
      .insert({ shop_id: shopId, code: 'PWVALID10', discount_type: 'percentage', discount_value: 10, is_active: true })
      .select('id')
      .single()
    if (!code) throw new Error('Discount code insert returned no row')

    try {
      const res = await request.post('/api/validate-discount', {
        data: { code: 'pwvalid10', shopId, serviceId, pricePence: SERVICE_PRICE_PENCE },
      })
      expect(res.status()).toBe(200)
      const body = await res.json()
      expect(body.valid).toBe(true)
      expect(body.discountCodeId).toBe(code.id)
      expect(body.discountAmountPence).toBe(Math.floor(SERVICE_PRICE_PENCE * 0.1))
      expect(body.finalPricePence).toBe(SERVICE_PRICE_PENCE - Math.floor(SERVICE_PRICE_PENCE * 0.1))
    } finally {
      await admin.from('discount_code_uses').delete().eq('discount_code_id', code.id)
      await admin.from('discount_codes').delete().eq('id', code.id)
    }
  })

  test('invalid (nonexistent) code is rejected', async ({ request }) => {
    const res = await request.post('/api/validate-discount', {
      data: { code: 'PWDOESNOTEXIST', shopId, serviceId, pricePence: SERVICE_PRICE_PENCE },
    })
    expect(res.status()).toBe(400)
    const body = await res.json()
    expect(body.error).toContain('Invalid or inactive')
  })

  test('expired code is rejected', async ({ request }) => {
    const admin = adminClient()
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    const { data: code } = await admin
      .from('discount_codes')
      .insert({
        shop_id: shopId,
        code: 'PWEXPIRED',
        discount_type: 'fixed',
        discount_value: 500,
        is_active: true,
        valid_until: yesterday,
      })
      .select('id')
      .single()
    if (!code) throw new Error('Discount code insert returned no row')

    try {
      const res = await request.post('/api/validate-discount', {
        data: { code: 'PWEXPIRED', shopId, serviceId, pricePence: SERVICE_PRICE_PENCE },
      })
      expect(res.status()).toBe(400)
      const body = await res.json()
      expect(body.error).toContain('expired')
    } finally {
      await admin.from('discount_codes').delete().eq('id', code.id)
    }
  })

  test('a validated discount code is actually applied when the booking is confirmed', { tag: '@email' }, async ({ request }) => {
    const admin = adminClient()
    const { data: code } = await admin
      .from('discount_codes')
      .insert({ shop_id: shopId, code: 'PWAPPLYME', discount_type: 'fixed', discount_value: 300, is_active: true })
      .select('id')
      .single()
    if (!code) throw new Error('Discount code insert returned no row')

    let bookingId: string | null = null
    let customerId: string | null = null
    try {
      const validateRes = await request.post('/api/validate-discount', {
        data: { code: 'PWAPPLYME', shopId, serviceId, pricePence: SERVICE_PRICE_PENCE },
      })
      const validated = await validateRes.json()
      expect(validated.valid).toBe(true)

      const startAt = new Date()
      startAt.setUTCDate(startAt.getUTCDate() + 48)
      startAt.setUTCHours(9, 0, 0, 0)

      const bookRes = await request.post(`/book/${TEST_SHOP_SLUG}?/confirm`, {
        form: {
          service_id: serviceId,
          start_at: startAt.toISOString(),
          first_name: 'Playwright',
          last_name: 'Discount',
          email: `playwright-discount-${Date.now()}@jottem-test.dev`,
          phone: '07700900004',
          is_guest: 'true',
          discount_code_id: validated.discountCodeId,
          discount_amount_pence: String(validated.discountAmountPence),
          // Matches TURNSTILE_TEST_BYPASS_TOKEN in
          // $lib/server/verifyTurnstile.ts — not imported directly since
          // e2e specs run outside SvelteKit's Vite build and can't resolve
          // $lib/$env aliases.
          'cf-turnstile-response': 'playwright-test-bypass',
        },
        headers: { 'x-sveltekit-action': 'true', origin },
      })
      const bookBody: { type: string; location?: string } = await bookRes.json()
      expect(bookBody.type).toBe('redirect')
      bookingId = new URL(bookBody.location ?? '', origin).searchParams.get('id')
      if (!bookingId) throw new Error('No booking id in redirect location')

      const { data: booking } = await admin
        .from('bookings')
        .select('discount_code_id, discount_amount_pence, customer_id')
        .eq('id', bookingId)
        .single()
      expect(booking?.discount_code_id).toBe(code.id)
      expect(booking?.discount_amount_pence).toBe(300)
      customerId = booking?.customer_id ?? null

      const { data: updatedCode } = await admin.from('discount_codes').select('times_used').eq('id', code.id).single()
      expect(updatedCode?.times_used).toBe(1)

      const { data: uses } = await admin.from('discount_code_uses').select('id').eq('discount_code_id', code.id).eq('booking_id', bookingId)
      expect(uses?.length).toBe(1)
    } finally {
      if (bookingId) {
        await admin.from('notification_log').delete().eq('booking_id', bookingId)
        await admin.from('bookings').delete().eq('id', bookingId)
      }
      if (customerId) await admin.from('customers').delete().eq('id', customerId)
      await admin.from('discount_code_uses').delete().eq('discount_code_id', code.id)
      await admin.from('discount_codes').delete().eq('id', code.id)
    }
  })
})
