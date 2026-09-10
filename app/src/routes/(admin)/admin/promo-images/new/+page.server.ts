import { redirect, fail } from '@sveltejs/kit'
import { createSupabaseAdminClient } from '$lib/server/supabase'
import { getRole } from '$lib/server/getRole'
import type { PageServerLoad, Actions } from './$types'

const MAX_ACTIVE_IMAGES = 10

export const load: PageServerLoad = async ({ parent }) => {
  const { role } = await parent()
  const admin = createSupabaseAdminClient()

  const { data } = await admin
    .from('shop_promo_images')
    .select('display_order')
    .eq('shop_id', role.shop_id)
    .order('display_order', { ascending: false })
    .limit(1)
    .maybeSingle()

  return { defaultOrder: (data?.display_order ?? 0) + 1 }
}

export const actions: Actions = {
  create: async ({ request, locals }) => {
    const { user } = await locals.safeGetSession()
    if (!user) return fail(403, { error: 'Not authenticated' })

    const role = await getRole(locals.supabase, user.id)
    if (!role) return fail(403, { error: 'Not authorized' })

    const fd = await request.formData()
    const imageUrl = fd.get('image_url')
    const orderStr = fd.get('display_order')

    if (typeof imageUrl !== 'string' || !imageUrl) {
      return fail(400, { error: 'No image was uploaded.' })
    }

    const displayOrder = parseInt(typeof orderStr === 'string' ? orderStr : '', 10)
    if (isNaN(displayOrder) || displayOrder < 1) {
      return fail(400, { error: 'Invalid display order.' })
    }

    const admin = createSupabaseAdminClient()

    const { count, error: countErr } = await admin
      .from('shop_promo_images')
      .select('id', { count: 'exact', head: true })
      .eq('shop_id', role.shop_id)
      .eq('is_active', true)

    if (countErr) return fail(500, { error: 'Failed to check existing images. Please try again.' })
    if ((count ?? 0) >= MAX_ACTIVE_IMAGES) {
      return fail(400, { error: `You can have up to ${MAX_ACTIVE_IMAGES} active promo images. Deactivate one first.` })
    }

    const { error: insertErr } = await admin.from('shop_promo_images').insert({
      shop_id: role.shop_id,
      image_url: imageUrl,
      display_order: displayOrder,
      is_active: true,
    })

    if (insertErr) return fail(500, { error: 'Failed to save image. Please try again.' })

    return redirect(303, '/admin/promo-images')
  },
}
