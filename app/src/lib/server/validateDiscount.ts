import type { SupabaseClient } from '@supabase/supabase-js'

// Shared by /api/validate-discount (the live "apply code" step in the booking
// wizard, looked up by the typed code) and the booking confirm action (which
// only ever has the already-resolved discountCodeId, and must re-check it
// server-side rather than trusting the client-supplied discount_amount_pence
// — see securityTest.md H3). Always scoped by shopId, even when looking up
// by id, so a discountCodeId can never be reused across shops.
export type DiscountLookup = { code: string } | { discountCodeId: string }

export type DiscountValidationResult =
  | {
      valid: true
      discountCodeId: string
      discountAmountPence: number
      discountLabel: string
      finalPricePence: number
    }
  | { valid: false; error: string }

type RawDiscount = {
  id: string
  discount_type: 'percentage' | 'fixed'
  discount_value: number
  min_spend_pence: number | null
  max_uses: number | null
  max_uses_per_customer: number | null
  times_used: number
  valid_from: string | null
  valid_until: string | null
  is_active: boolean
  discount_code_services: Array<{ service_id: string; services: { name: string } | null }>
}

export async function validateDiscount(
  admin: SupabaseClient,
  lookup: DiscountLookup,
  params: { shopId: string; serviceId: string; pricePence: number; customerId?: string },
): Promise<DiscountValidationResult> {
  const { shopId, serviceId, pricePence, customerId } = params

  let query = admin
    .from('discount_codes')
    .select(`
      id, discount_type, discount_value, min_spend_pence,
      max_uses, max_uses_per_customer, times_used,
      valid_from, valid_until, is_active,
      discount_code_services ( service_id, services ( name ) )
    `)
    .eq('shop_id', shopId)

  query = 'code' in lookup
    ? query.eq('code', String(lookup.code).trim().toUpperCase())
    : query.eq('id', lookup.discountCodeId)

  const { data: raw, error: fetchErr } = await query.maybeSingle()

  if (fetchErr) return { valid: false, error: 'Failed to validate code.' }

  const dc = raw as unknown as RawDiscount | null

  if (!dc || !dc.is_active) {
    return { valid: false, error: 'Invalid or inactive discount code.' }
  }

  const now = new Date()

  if (dc.valid_from && now < new Date(dc.valid_from)) {
    return { valid: false, error: 'This code is not yet valid.' }
  }

  if (dc.valid_until && now > new Date(dc.valid_until)) {
    return { valid: false, error: 'This discount code has expired.' }
  }

  if (dc.max_uses !== null && dc.times_used >= dc.max_uses) {
    return { valid: false, error: 'This discount code has reached its usage limit.' }
  }

  if (dc.max_uses_per_customer !== null && customerId) {
    const { count } = await admin
      .from('discount_code_uses')
      .select('*', { count: 'exact', head: true })
      .eq('discount_code_id', dc.id)
      .eq('customer_id', customerId)

    if ((count ?? 0) >= dc.max_uses_per_customer) {
      return { valid: false, error: 'You have already used this discount code.' }
    }
  }

  const restrictedServiceIds = dc.discount_code_services.map((s) => s.service_id)
  if (restrictedServiceIds.length > 0 && !restrictedServiceIds.includes(serviceId)) {
    const names = dc.discount_code_services
      .map((s) => (s.services as { name: string } | null)?.name)
      .filter(Boolean)
    const list = names.length > 0
      ? `This code is only valid for: ${names.join(', ')}.`
      : 'This code is not valid for the selected service.'
    return { valid: false, error: list }
  }

  if (dc.min_spend_pence !== null && pricePence < dc.min_spend_pence) {
    const shortfall = dc.min_spend_pence - pricePence
    return {
      valid: false,
      error: `This code requires a minimum spend of £${(dc.min_spend_pence / 100).toFixed(2)}. ` +
        `Your booking is £${(pricePence / 100).toFixed(2)} — you're £${(shortfall / 100).toFixed(2)} short.`,
    }
  }

  let discountAmountPence: number
  if (dc.discount_type === 'percentage') {
    discountAmountPence = Math.floor(pricePence * dc.discount_value / 100)
  } else {
    discountAmountPence = Math.min(dc.discount_value, pricePence)
  }

  const discountLabel = dc.discount_type === 'percentage'
    ? `${dc.discount_value}% off`
    : `£${(dc.discount_value / 100).toFixed(2)} off`

  return {
    valid: true,
    discountCodeId: dc.id,
    discountAmountPence,
    discountLabel,
    finalPricePence: pricePence - discountAmountPence,
  }
}
