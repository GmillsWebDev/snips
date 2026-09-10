import { redirect, fail } from '@sveltejs/kit'
import type { SupabaseClient } from '@supabase/supabase-js'
import { postAuthRedirectPath } from '$lib/server/postAuthRedirect'
import { verifyTurnstile } from '$lib/server/verifyTurnstile'
import type { Actions, PageServerLoad } from './$types'

// Honours an explicit redirectTo (e.g. bounced back here from a guarded page);
// otherwise routes by role — owners/staff to /admin, everyone else to /dashboard.
function resolveRedirect(value: string | null, supabase: SupabaseClient, userId: string): Promise<string> {
  // Only allow internal paths — must start with / but not // (protocol-relative URLs)
  if (value && /^\/[^/]/.test(value)) return Promise.resolve(value)
  return postAuthRedirectPath(supabase, userId)
}

export const load: PageServerLoad = async ({ locals, url }) => {
  const { user } = await locals.safeGetSession()
  if (user) return redirect(303, await resolveRedirect(url.searchParams.get('redirectTo'), locals.supabase, user.id))
  return { expired: url.searchParams.get('expired') === '1' }
}

export const actions: Actions = {
  default: async ({ request, url, locals }) => {
    const form = await request.formData()
    const email = form.get('email') as string
    const password = form.get('password') as string

    if (!email || !password) {
      return fail(400, { error: 'Email and password are required' })
    }

    const turnstileToken = form.get('cf-turnstile-response') as string | null
    if (!(await verifyTurnstile(turnstileToken))) {
      return fail(400, { error: 'Verification failed. Please try again.' })
    }

    const { data, error } = await locals.supabase.auth.signInWithPassword({
      email,
      password
    })

    if (error || !data.user) {
      return fail(401, { error: 'Invalid email or password' })
    }

    return redirect(303, await resolveRedirect(url.searchParams.get('redirectTo'), locals.supabase, data.user.id))
  }
}