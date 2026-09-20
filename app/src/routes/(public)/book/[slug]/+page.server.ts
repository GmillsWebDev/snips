import { error, fail, redirect } from '@sveltejs/kit'
import type { PageServerLoad, Actions } from './$types'
import { createSupabaseAdminClient } from '$lib/server/supabase'
import { resolveCustomer } from '$lib/server/resolveCustomer'
import { resolveChair } from '$lib/server/resolveChair'
import { verifyTurnstile } from '$lib/server/verifyTurnstile'
import { validateDiscount } from '$lib/server/validateDiscount'
import type { SupabaseClient } from '@supabase/supabase-js'

export type RewardTier = {
  id: string
  name: string
  points_required: number
  reward_description: string
  reward_value_pence: number | null
}

export type CustomerWaitlistEntry = {
  service_id: string
  requested_date: string
}

type AdminClient = ReturnType<typeof createSupabaseAdminClient>

function todayInLondon(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())
}

async function trackDiscountUse(
  admin: AdminClient,
  discountCodeId: string,
  customerId: string,
  bookingId: string,
): Promise<void> {
  const { data: codeRow } = await admin
    .from('discount_codes')
    .select('times_used')
    .eq('id', discountCodeId)
    .single()

  await Promise.all([
    admin.from('discount_code_uses').insert({
      discount_code_id: discountCodeId,
      customer_id: customerId,
      booking_id: bookingId,
    }),
    admin.from('discount_codes')
      .update({ times_used: (codeRow?.times_used ?? 0) + 1 })
      .eq('id', discountCodeId),
  ])
}

async function redeemLoyaltyReward(
  admin: AdminClient,
  bookingId: string,
  loyaltyTierId: string,
  customerId: string,
  shopId: string,
): Promise<void> {
  const { data: tier } = await admin
    .from('loyalty_reward_tiers')
    .select('id, name, points_required, reward_value_pence')
    .eq('id', loyaltyTierId)
    .eq('shop_id', shopId)
    .eq('is_active', true)
    .maybeSingle()

  if (!tier) throw new Error('Loyalty reward tier not found or inactive.')

  const { data: customerRow } = await admin
    .from('customers')
    .select('loyalty_points')
    .eq('id', customerId)
    .single()

  const currentPoints = customerRow?.loyalty_points ?? 0
  if (currentPoints < tier.points_required) {
    throw new Error(`You no longer have enough points for this reward (you have ${currentPoints}, need ${tier.points_required}).`)
  }

  await admin
    .from('bookings')
    .update({
      loyalty_tier_id: tier.id,
      loyalty_points_redeemed: tier.points_required,
      loyalty_discount_amount_pence: tier.reward_value_pence ?? 0,
    })
    .eq('id', bookingId)

  await Promise.all([
    admin.from('loyalty_points_log').insert({
      customer_id: customerId,
      shop_id: shopId,
      booking_id: bookingId,
      change: -tier.points_required,
      reason: 'redeemed',
      note: tier.name,
    }),
    admin.from('customers')
      .update({ loyalty_points: currentPoints - tier.points_required })
      .eq('id', customerId),
  ])
}

type ParsedBookingForm = {
  service_id: string
  start_at: string
  first_name: string
  last_name: string
  email: string
  phone: string
  is_guest: boolean
  discount_code_id: string | null
  loyalty_tier_id: string | null
  loyalty_points_required: number | null
}

function parseBookingForm(form: FormData): ParsedBookingForm | null {
  const service_id = form.get('service_id') as string | null
  const start_at   = form.get('start_at')   as string | null
  const first_name = form.get('first_name') as string | null
  const last_name  = form.get('last_name')  as string | null
  const email      = form.get('email')      as string | null
  const phone      = form.get('phone')      as string | null

  if (!service_id || !start_at || !first_name || !last_name || !email || !phone) return null

  const is_guest         = form.get('is_guest') === 'true'
  const discount_code_id = (form.get('discount_code_id') as string | null) || null
  const loyalty_tier_id  = (form.get('loyalty_tier_id')  as string | null) || null

  // discount_amount_pence is deliberately NOT read from the form here — the
  // confirm action re-validates and recomputes it server-side via
  // validateDiscount() rather than trusting a client-supplied amount (see
  // securityTest.md H3).
  return {
    service_id, start_at, first_name, last_name, email, phone,
    is_guest, discount_code_id,
    loyalty_tier_id,
    loyalty_points_required: loyalty_tier_id
      ? (parseInt(form.get('loyalty_points_required') as string ?? '0', 10) || 0)
      : null,
  }
}

type BookingContext = {
  shop: { id: string; timezone: string }
  end_at: string
  barber: { id: string }
  chair_id: string
  service: { price_pence: number }
}

async function resolveBookingContext(
  supabase: SupabaseClient,
  slug: string,
  serviceId: string,
  startAt: string,
): Promise<BookingContext> {
  const { data: shop, error: shopErr } = await supabase
    .from('shops')
    .select('id, timezone')
    .eq('slug', slug)
    .eq('is_active', true)
    .single()
  if (shopErr || !shop) throw new Error('Shop not found.')

  const { data: service, error: serviceErr } = await supabase
    .from('services')
    .select('id, duration_minutes, price_pence')
    .eq('id', serviceId)
    .eq('shop_id', shop.id)
    .eq('is_active', true)
    .eq('is_deleted', false)
    .single()
  if (serviceErr || !service) throw new Error('Service not found.')

  // Never trust the client's chosen time — a cached slot list can go stale
  // between page load and submit, and this is also the actual enforcement
  // point regardless of what get-available-slots offered (see PROJECT-LOG.md's
  // "same-day past slot" bug entry). Admin manual entry deliberately allows
  // backdated bookings for logging walk-ins after the fact (createManualBooking.ts)
  // and is unaffected — this check only runs in the public booking flow.
  if (new Date(startAt).getTime() <= Date.now()) {
    throw new Error('This time has already passed. Please choose another time.')
  }

  const end_at = new Date(
    new Date(startAt).getTime() + service.duration_minutes * 60_000
  ).toISOString()

  const { data: barber, error: barberErr } = await supabase
    .from('barbers')
    .select('id')
    .eq('shop_id', shop.id)
    .eq('is_active', true)
    .limit(1)
    .single()
  if (barberErr || !barber) throw new Error('No barber available.')

  const chair_id = await resolveChair(supabase, barber.id, shop.id)
  if (!chair_id) throw new Error('No chair available.')

  return { shop, end_at, barber, chair_id, service: { price_pence: service.price_pence } }
}

export const load: PageServerLoad = async ({ params, locals }) => {
  const { user } = await locals.safeGetSession()

  const { data: shopRaw, error: shopError } = await locals.supabase
    .from('shops')
    .select('id, name, plan_type, timezone')
    .eq('slug', params.slug)
    .eq('is_active', true)
    .single()

  if (shopError) {
    if (shopError.code === 'PGRST116') error(404, 'Shop not found')
    throw shopError
  }

  const admin = createSupabaseAdminClient()

  const [servicesResult, barberResult, prefsResult, tiersResult, customerResult, brandingResult, promoImagesResult, profileResult] = await Promise.all([
    locals.supabase
      .from('services')
      .select('id, name, description, duration_minutes, price_pence')
      .eq('shop_id', shopRaw.id)
      .eq('is_active', true)
      .eq('is_deleted', false)
      .order('display_order'),
    locals.supabase
      .from('barbers')
      .select('id')
      .eq('shop_id', shopRaw.id)
      .eq('is_active', true)
      .limit(1)
      .single(),
    admin
      .from('shop_preferences')
      .select('booking_window_days, loyalty_enabled, waitlist_enabled, cancellation_policy_enabled, cancellation_charge_hours, cancellation_block_hours, cancellation_policy_wording')
      .eq('shop_id', shopRaw.id)
      .single(),
    admin
      .from('loyalty_reward_tiers')
      .select('id, name, points_required, reward_description, reward_value_pence')
      .eq('shop_id', shopRaw.id)
      .eq('is_active', true)
      .order('points_required', { ascending: true }),
    user
      ? admin
          .from('customers')
          .select('id, loyalty_points')
          .eq('shop_id', shopRaw.id)
          .eq('user_id', user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    admin
      .from('client_branding')
      .select('color_primary, color_on_primary, color_secondary, color_on_secondary, logo_url')
      .eq('shop_id', shopRaw.id)
      .maybeSingle(),
    admin
      .from('shop_promo_images')
      .select('id, image_url')
      .eq('shop_id', shopRaw.id)
      .eq('is_active', true)
      .order('display_order', { ascending: true }),
    user
      ? admin.from('customer_profiles').select('phone').eq('user_id', user.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ])

  if (servicesResult.error) throw servicesResult.error
  if (barberResult.error && barberResult.error.code !== 'PGRST116') throw barberResult.error

  const loyaltyEnabled = prefsResult.data?.loyalty_enabled ?? false
  const waitlistEnabled = prefsResult.data?.waitlist_enabled ?? false

  const shop = {
    id: shopRaw.id,
    name: shopRaw.name,
    plan_type: shopRaw.plan_type,
    timezone: shopRaw.timezone,
    booking_window_days: prefsResult.data?.booking_window_days ?? 30,
  }

  let customerWaitlistEntries: CustomerWaitlistEntry[] = []
  const waitlistCustomerId = customerResult.data?.id ?? null
  if (waitlistEnabled && waitlistCustomerId) {
    const { data: entries } = await admin
      .from('waitlist_entries')
      .select('service_id, requested_date')
      .eq('customer_id', waitlistCustomerId)
      .in('status', ['waiting', 'notified'])
    customerWaitlistEntries = entries ?? []
  }

  return {
    shop,
    services: servicesResult.data,
    barber_id: barberResult.data?.id ?? null,
    loyaltyEnabled,
    rewardTiers: (tiersResult.data ?? []) as RewardTier[],
    customerLoyaltyPoints: customerResult.data?.loyalty_points ?? null,
    branding: brandingResult.data ?? null,
    promoImages: promoImagesResult.data ?? [],
    waitlistEnabled,
    customerWaitlistEntries,
    customerProfilePhone: profileResult.data?.phone ?? null,
    cancellationPolicy: {
      enabled: prefsResult.data?.cancellation_policy_enabled ?? false,
      chargeHours: prefsResult.data?.cancellation_charge_hours ?? 24,
      blockHours: prefsResult.data?.cancellation_block_hours ?? 0,
      wording: prefsResult.data?.cancellation_policy_wording ?? null,
    },
  }
}

export const actions: Actions = {
  confirm: async ({ request, params, locals }) => {
    const form = await request.formData()
    const parsed = parseBookingForm(form)
    if (!parsed) return fail(400, { error: 'Missing required booking details.' })

    const turnstileToken = form.get('cf-turnstile-response') as string | null
    if (!(await verifyTurnstile(turnstileToken))) {
      return fail(400, { error: 'Verification failed. Please try again.' })
    }

    const {
      service_id, start_at, first_name, last_name, email, phone,
      is_guest, discount_code_id,
      loyalty_tier_id, loyalty_points_required,
    } = parsed

    const supabase = locals.supabase
    const admin = createSupabaseAdminClient()

    let ctx: BookingContext
    try {
      ctx = await resolveBookingContext(supabase, params.slug, service_id, start_at)
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Booking setup failed.'
      return fail(400, { error: msg })
    }

    const { shop, end_at, barber, chair_id } = ctx

    let resolved_customer_id: string

    // Authenticated bookings resolve the customer id from the session, never
    // from client input — a posted customer_id was previously trusted
    // verbatim, letting an attacker attach a booking (and any redeemed
    // loyalty reward) to a victim customer's row just by knowing their id
    // (see securityTest.md H3).
    if (!is_guest) {
      const { user } = await locals.safeGetSession()
      if (!user) return fail(401, { error: 'Not authenticated' })

      const { data: existing } = await admin
        .from('customers')
        .select('id')
        .eq('shop_id', shop.id)
        .eq('user_id', user.id)
        .maybeSingle()

      if (existing) {
        resolved_customer_id = existing.id
      } else {
        const id = await resolveCustomer(admin, {
          shopId: shop.id,
          email,
          firstName: first_name,
          lastName: last_name,
          phone,
          isGuest: false,
          userId: user.id,
        })
        if (!id) return fail(500, { error: 'Could not save your details. Please try again.' })
        resolved_customer_id = id
      }
    } else {
      const id = await resolveCustomer(admin, {
        shopId: shop.id,
        email,
        firstName: first_name,
        lastName: last_name,
        phone,
        isGuest: true,
        userId: null,
      })
      if (!id) return fail(500, { error: 'Could not save your details. Please try again.' })
      resolved_customer_id = id
    }

    // Re-validate the discount code server-side rather than trusting a
    // client-supplied discount_amount_pence — the client only ever sends the
    // already-resolved discountCodeId (from the earlier /api/validate-discount
    // call), never the raw code, so the lookup is by id, still shop-scoped so
    // an id can't be replayed against a different shop (see securityTest.md H3).
    let resolved_discount_code_id: string | null = null
    let resolved_discount_amount_pence: number | null = null

    if (discount_code_id) {
      const discountResult = await validateDiscount(
        admin,
        { discountCodeId: discount_code_id },
        {
          shopId: shop.id,
          serviceId: service_id,
          pricePence: ctx.service.price_pence,
          customerId: resolved_customer_id,
        },
      )
      if (!discountResult.valid) {
        return fail(400, { error: discountResult.error })
      }
      resolved_discount_code_id = discountResult.discountCodeId
      resolved_discount_amount_pence = discountResult.discountAmountPence
    }

    const { data: booking, error: bookingErr } = await admin
      .from('bookings')
      .insert({
        shop_id: shop.id,
        customer_id: resolved_customer_id,
        barber_id: barber.id,
        chair_id,
        service_id,
        start_at,
        end_at,
        status: 'pending',
        ...(resolved_discount_code_id
          ? { discount_code_id: resolved_discount_code_id, discount_amount_pence: resolved_discount_amount_pence }
          : {}),
      })
      .select('id')
      .single()

    if (bookingErr || !booking) {
      // 'BOOKING_OVERLAP' (P0001) is the pre-insert trigger's friendly check;
      // 23P01 is the bookings_no_overlap exclusion constraint, which is what
      // actually catches a genuine race between two simultaneous requests
      // for the same slot — see 20260821000000_bookings_no_overlap_exclusion.sql
      const isSlotTaken = bookingErr?.code === '23P01' || bookingErr?.message?.includes('BOOKING_OVERLAP')
      if (isSlotTaken) {
        return fail(409, { error: 'Sorry, that time slot was just booked by someone else. Please choose another time.' })
      }
      return fail(500, { error: 'Could not create booking. Please try again.' })
    }

    try {
      const bookedDate = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/London',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      })
        .format(new Date(start_at))
        .split('/')
        .reverse()
        .join('-')

      await admin
        .from('waitlist_entries')
        .update({ status: 'booked' })
        .eq('customer_id', resolved_customer_id)
        .eq('shop_id', shop.id)
        .eq('service_id', service_id)
        .eq('requested_date', bookedDate)
        .eq('status', 'notified')
    } catch {
      // Non-fatal — booking is already created
    }

    if (resolved_discount_code_id) {
      try {
        await trackDiscountUse(admin, resolved_discount_code_id, resolved_customer_id, booking.id)
      } catch {
        // Non-fatal — booking is already created
      }
    }

    if (loyalty_tier_id && loyalty_points_required !== null) {
      try {
        await redeemLoyaltyReward(admin, booking.id, loyalty_tier_id, resolved_customer_id, shop.id)
      } catch (e) {
        await admin.from('bookings').delete().eq('id', booking.id)
        const msg = e instanceof Error ? e.message : 'Failed to redeem loyalty reward. Please try again.'
        return fail(400, { error: msg })
      }
    }

    if (is_guest) {
      const origin = new URL(request.url).origin
      const redirectTo = `${origin}/book/${params.slug}/confirm?id=${booking.id}`
      await admin.functions.invoke('send-guest-booking-link', {
        body: { booking_id: booking.id, email, redirect_to: redirectTo },
      })
    }

    return redirect(303, `/book/${params.slug}/confirm?id=${booking.id}`)
  },

  joinWaitlist: async ({ request, locals }) => {
    const { user } = await locals.safeGetSession()
    if (!user) return fail(401, { message: 'You must be signed in to join the waitlist.' })

    const formData = await request.formData()
    const shopId = String(formData.get('shopId') ?? '')
    const serviceId = String(formData.get('serviceId') ?? '')
    const requestedDate = String(formData.get('requestedDate') ?? '')

    if (!shopId || !serviceId || !requestedDate) {
      return fail(400, { message: 'Missing required details.' })
    }

    if (requestedDate <= todayInLondon()) {
      return fail(400, { message: 'The requested date must be in the future.' })
    }

    const admin = createSupabaseAdminClient()

    const { data: prefs, error: prefsErr } = await admin
      .from('shop_preferences')
      .select('waitlist_enabled')
      .eq('shop_id', shopId)
      .single()

    if (prefsErr) return fail(500, { message: 'Could not join the waitlist. Please try again.' })
    if (!prefs.waitlist_enabled) return fail(400, { message: 'The waitlist is not available for this shop.' })

    const { data: service, error: serviceErr } = await admin
      .from('services')
      .select('id')
      .eq('id', serviceId)
      .eq('shop_id', shopId)
      .eq('is_active', true)
      .eq('is_deleted', false)
      .maybeSingle()

    if (serviceErr || !service) return fail(400, { message: 'Service not found.' })

    let customerId: string | null
    const { data: existingCustomer } = await admin
      .from('customers')
      .select('id')
      .eq('shop_id', shopId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (existingCustomer) {
      customerId = existingCustomer.id
    } else {
      if (!user.email) return fail(400, { message: 'Could not find your account details.' })
      const { data: profile } = await admin
        .from('customer_profiles')
        .select('phone')
        .eq('user_id', user.id)
        .maybeSingle()
      customerId = await resolveCustomer(admin, {
        shopId,
        email: user.email,
        firstName: String(user.user_metadata?.first_name ?? ''),
        lastName: String(user.user_metadata?.last_name ?? ''),
        phone: profile?.phone ?? '',
        isGuest: false,
        userId: user.id,
      })
      if (!customerId) return fail(500, { message: 'Could not save your details. Please try again.' })
    }

    const { data: existingEntry } = await admin
      .from('waitlist_entries')
      .select('id')
      .eq('shop_id', shopId)
      .eq('customer_id', customerId)
      .eq('service_id', serviceId)
      .eq('requested_date', requestedDate)
      .in('status', ['waiting', 'notified'])
      .maybeSingle()

    if (existingEntry) {
      return fail(400, { message: "You're already on the waitlist for this date." })
    }

    const { data: maxRow } = await admin
      .from('waitlist_entries')
      .select('position')
      .eq('shop_id', shopId)
      .eq('service_id', serviceId)
      .eq('requested_date', requestedDate)
      .eq('status', 'waiting')
      .order('position', { ascending: false })
      .limit(1)
      .maybeSingle()

    const position = (maxRow?.position ?? 0) + 1

    const { error: insertErr } = await admin
      .from('waitlist_entries')
      .insert({
        shop_id: shopId,
        customer_id: customerId,
        service_id: serviceId,
        requested_date: requestedDate,
        position,
        status: 'waiting',
      })

    if (insertErr) {
      if (insertErr.code === '23505') {
        return fail(400, { message: "You're already on the waitlist for this date." })
      }
      return fail(500, { message: 'Could not join the waitlist. Please try again.' })
    }

    return { success: true }
  },
}
