import { fail } from '@sveltejs/kit'
import { createSupabaseAdminClient } from '$lib/server/supabase'
import { getRole } from '$lib/server/getRole'
import type { PageServerLoad, Actions } from './$types'

export const load: PageServerLoad = async ({ parent }) => {
  const { role } = await parent()
  const shopId = role.shop_id
  const admin = createSupabaseAdminClient()

  const { data, error } = await admin
    .from('reviews')
    .select(`
      id,
      rating,
      comment,
      is_visible,
      created_at,
      customers(first_name, last_name),
      bookings!inner(id, shop_id, services(name))
    `)
    .eq('bookings.shop_id', shopId)
    .order('created_at', { ascending: false })

  if (error) throw error

  type ReviewRow = {
    id: string
    rating: number
    comment: string | null
    is_visible: boolean
    created_at: string
    customers: { first_name: string; last_name: string } | null
    bookings: { id: string; shop_id: string; services: { name: string } | null } | null
  }

  const rawReviews = (data ?? []) as unknown as ReviewRow[]

  const reviews = rawReviews.map(r => ({
    id: r.id,
    rating: r.rating,
    comment: r.comment,
    is_visible: r.is_visible,
    created_at: r.created_at,
    customer_name: `${r.customers?.first_name ?? ''} ${r.customers?.last_name ?? ''}`.trim(),
    service_name: r.bookings?.services?.name ?? '',
    booking_id: r.bookings?.id ?? '',
  }))

  return { reviews }
}

export const actions: Actions = {
  toggleVisibility: async ({ request, locals }) => {
    // Unlike every other admin action in this codebase, this one previously
    // had no getRole() check and no shop scoping at all — any authenticated
    // owner/staff of ANY shop could toggle ANY review's visibility platform-
    // wide (see securityTest.md M1).
    const { user } = await locals.safeGetSession()
    if (!user) return fail(403, { message: 'Not authenticated' })

    const role = await getRole(locals.supabase, user.id)
    if (!role) return fail(403, { message: 'Not authorized' })

    const form = await request.formData()
    const reviewId = form.get('reviewId') as string | null
    const currentVisibility = form.get('currentVisibility') as string | null

    if (!reviewId) return fail(400, { message: 'Missing review ID.' })

    const newVisibility = currentVisibility !== 'true'

    const admin = createSupabaseAdminClient()

    // Confirm the review belongs to this admin's own shop before touching it.
    const { data: review, error: fetchErr } = await admin
      .from('reviews')
      .select('id, bookings ( shop_id )')
      .eq('id', reviewId)
      .maybeSingle()

    if (fetchErr) return fail(500, { message: 'Failed to verify review.' })
    const reviewShopId = (review?.bookings as unknown as { shop_id: string } | null)?.shop_id
    if (!review || reviewShopId !== role.shop_id) return fail(404, { message: 'Review not found.' })

    const { error } = await admin
      .from('reviews')
      .update({ is_visible: newVisibility })
      .eq('id', reviewId)

    if (error) return fail(500, { message: error.message })

    return { success: true }
  },
}
