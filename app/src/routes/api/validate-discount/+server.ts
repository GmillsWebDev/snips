import { json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { createSupabaseAdminClient } from '$lib/server/supabase'
import { validateDiscount } from '$lib/server/validateDiscount'

type RequestBody = {
  code: string
  shopId: string
  serviceId: string
  pricePence: number
  customerId?: string
}

export const POST: RequestHandler = async ({ request }) => {
  let body: RequestBody
  try {
    body = await request.json()
  } catch {
    return json({ error: 'Invalid request body.' }, { status: 400 })
  }

  const { code, shopId, serviceId, pricePence, customerId } = body

  if (!code || !shopId || !serviceId || typeof pricePence !== 'number') {
    return json({ error: 'Missing required fields.' }, { status: 400 })
  }

  const admin = createSupabaseAdminClient()
  const result = await validateDiscount(admin, { code }, { shopId, serviceId, pricePence, customerId })

  if (!result.valid) {
    return json({ error: result.error }, { status: 400 })
  }

  return json({
    valid: true,
    discountCodeId: result.discountCodeId,
    discountAmountPence: result.discountAmountPence,
    discountLabel: result.discountLabel,
    finalPricePence: result.finalPricePence,
  })
}
