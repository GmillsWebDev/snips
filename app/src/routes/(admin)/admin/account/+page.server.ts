import { fail } from '@sveltejs/kit'
import { getRole } from '$lib/server/getRole'
import type { PageServerLoad, Actions } from './$types'

export const load: PageServerLoad = async ({ locals }) => {
  const { user } = await locals.safeGetSession()
  return { email: user?.email ?? '' }
}

export const actions: Actions = {
  updatePassword: async ({ request, locals }) => {
    const { user } = await locals.safeGetSession()
    if (!user) return fail(403, { passwordError: 'Not authenticated' })

    const role = await getRole(locals.supabase, user.id)
    if (!role) return fail(403, { passwordError: 'Not authorized' })

    const form = await request.formData()
    const password = form.get('password') as string | null
    const confirm = form.get('confirm') as string | null

    if (!password || !confirm) return fail(400, { passwordError: 'All fields are required' })
    if (password !== confirm) return fail(400, { passwordError: 'Passwords do not match' })
    if (password.length < 10) return fail(400, { passwordError: 'Password must be at least 10 characters' })

    const { error } = await locals.supabase.auth.updateUser({ password })
    if (error) return fail(400, { passwordError: error.message })

    return { passwordSuccess: true }
  },
}
