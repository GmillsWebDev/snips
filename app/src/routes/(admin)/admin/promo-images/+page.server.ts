import { fail } from '@sveltejs/kit'
import { createSupabaseAdminClient } from '$lib/server/supabase'
import { getRole } from '$lib/server/getRole'
import { deleteObject, keyFromPublicUrl } from '$lib/server/r2'
import type { PageServerLoad, Actions } from './$types'

export type PromoImage = {
  id: string
  image_url: string
  display_order: number
  is_active: boolean
}

export const load: PageServerLoad = async ({ parent }) => {
  const { role } = await parent()
  const admin = createSupabaseAdminClient()

  const { data, error } = await admin
    .from('shop_promo_images')
    .select('id, image_url, display_order, is_active')
    .eq('shop_id', role.shop_id)
    .order('display_order', { ascending: true })

  if (error) throw error

  return { images: (data ?? []) as PromoImage[] }
}

export const actions: Actions = {
  reorder: async ({ request, locals }) => {
    const { user } = await locals.safeGetSession()
    if (!user) return fail(403, { reorderError: 'Not authenticated' })

    const role = await getRole(locals.supabase, user.id)
    if (!role) return fail(403, { reorderError: 'Not authorized' })

    const formData = await request.formData()
    const imageId = formData.get('imageId')
    const direction = formData.get('direction')

    if (typeof imageId !== 'string' || (direction !== 'up' && direction !== 'down')) {
      return fail(400, { reorderError: 'Invalid input' })
    }

    const admin = createSupabaseAdminClient()

    const { data: current, error: currentErr } = await admin
      .from('shop_promo_images')
      .select('id, display_order')
      .eq('id', imageId)
      .eq('shop_id', role.shop_id)
      .single()

    if (currentErr || !current) return fail(404, { reorderError: 'Image not found' })

    const neighborBase = admin
      .from('shop_promo_images')
      .select('id, display_order')
      .eq('shop_id', role.shop_id)

    const { data: neighbor, error: neighborErr } = direction === 'up'
      ? await neighborBase
          .lt('display_order', current.display_order)
          .order('display_order', { ascending: false })
          .limit(1)
          .maybeSingle()
      : await neighborBase
          .gt('display_order', current.display_order)
          .order('display_order', { ascending: true })
          .limit(1)
          .maybeSingle()

    if (neighborErr) return fail(500, { reorderError: 'Failed to reorder' })
    if (!neighbor) return { reordered: false }

    const [resA, resB] = await Promise.all([
      admin.from('shop_promo_images').update({ display_order: neighbor.display_order }).eq('id', current.id),
      admin.from('shop_promo_images').update({ display_order: current.display_order }).eq('id', neighbor.id),
    ])

    if (resA.error || resB.error) return fail(500, { reorderError: 'Failed to update order' })

    return { reordered: true }
  },

  toggleActive: async ({ request, locals }) => {
    const { user } = await locals.safeGetSession()
    if (!user) return fail(403, { toggleError: 'Not authenticated' })

    const role = await getRole(locals.supabase, user.id)
    if (!role) return fail(403, { toggleError: 'Not authorized' })

    const formData = await request.formData()
    const imageId = formData.get('imageId')
    if (typeof imageId !== 'string') return fail(400, { toggleError: 'Invalid request' })

    const admin = createSupabaseAdminClient()

    const { data: image, error: imageErr } = await admin
      .from('shop_promo_images')
      .select('is_active')
      .eq('id', imageId)
      .eq('shop_id', role.shop_id)
      .maybeSingle()

    if (imageErr) return fail(500, { toggleError: 'Failed to verify image.' })
    if (!image) return fail(404, { toggleError: 'Image not found.' })

    const { error: updateErr } = await admin
      .from('shop_promo_images')
      .update({ is_active: !image.is_active })
      .eq('id', imageId)
      .eq('shop_id', role.shop_id)

    if (updateErr) return fail(500, { toggleError: 'Failed to update image.' })

    return { toggled: true }
  },

  delete: async ({ request, locals }) => {
    const { user } = await locals.safeGetSession()
    if (!user) return fail(403, { deleteError: 'Not authenticated' })

    const role = await getRole(locals.supabase, user.id)
    if (!role) return fail(403, { deleteError: 'Not authorized' })

    const formData = await request.formData()
    const imageId = formData.get('imageId')
    if (typeof imageId !== 'string') return fail(400, { deleteError: 'Invalid request' })

    const admin = createSupabaseAdminClient()

    const { data: image, error: imageErr } = await admin
      .from('shop_promo_images')
      .select('image_url')
      .eq('id', imageId)
      .eq('shop_id', role.shop_id)
      .maybeSingle()

    if (imageErr) return fail(500, { deleteError: 'Failed to verify image.' })
    if (!image) return fail(404, { deleteError: 'Image not found.' })

    const { error: deleteErr } = await admin
      .from('shop_promo_images')
      .delete()
      .eq('id', imageId)
      .eq('shop_id', role.shop_id)

    if (deleteErr) return fail(500, { deleteError: 'Failed to delete image.' })

    const oldKey = keyFromPublicUrl(image.image_url)
    if (oldKey) {
      try { await deleteObject(oldKey) } catch { /* best-effort — the DB row is already gone */ }
    }

    return { deleted: true }
  },
}
