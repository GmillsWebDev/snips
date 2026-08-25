import { json } from '@sveltejs/kit'
import { createSupabaseAdminClient } from '$lib/server/supabase'
import { getRole } from '$lib/server/getRole'
import type { RequestHandler } from './$types'

export const GET: RequestHandler = async ({ url, locals }) => {
  const { user } = await locals.safeGetSession()
  if (!user) return new Response('Forbidden', { status: 403 })

  const role = await getRole(locals.supabase, user.id)
  if (!role) return new Response('Forbidden', { status: 403 })

  const q = (url.searchParams.get('q') ?? '').trim()
  if (q.length < 2) return json({ customers: [] })

  const admin = createSupabaseAdminClient()
  const like = `%${q}%`

  const { data, error: searchErr } = await admin
    .from('customers')
    .select('id, first_name, last_name, email, phone')
    .eq('shop_id', role.shop_id)
    .or(`first_name.ilike.${like},last_name.ilike.${like},email.ilike.${like},phone.ilike.${like}`)
    .limit(8)

  if (searchErr) return new Response('Search failed', { status: 500 })

  const customers = (data ?? []).map(c => ({
    id: c.id,
    name: `${c.first_name} ${c.last_name}`.trim(),
    email: c.email,
    phone: c.phone,
  }))

  return json({ customers })
}
