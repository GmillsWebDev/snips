
import { fail, redirect } from '@sveltejs/kit'
import { postAuthRedirectPath } from '$lib/server/postAuthRedirect'
import type { Actions } from './$types'

// Actions for handling reset password form submission
export const actions: Actions = {
  default: async ({ request, locals }) => {
    // Parse form data from the request
    const form = await request.formData()
    const password = form.get('password') as string
    const confirm = form.get('confirm') as string

    // Validate that both fields are provided
    if (!password || !confirm) {
      return fail(400, { error: 'All fields are required' })
    }

    // Check if passwords match
    if (password !== confirm) {
      return fail(400, { error: 'Passwords do not match' })
    }

    // Enforce minimum password length
    if (password.length < 10) {
      return fail(400, { error: 'Password must be at least 10 characters' })
    }

    // Attempt to update the user's password in Supabase
    const { data, error } = await locals.supabase.auth.updateUser({ password })

    // Handle errors from Supabase
    if (error || !data.user) {
      return fail(400, { error: error?.message ?? 'Something went wrong. Please try again.' })
    }

    // Route by role — owners/staff land in /admin, customers in /dashboard
    return redirect(303, await postAuthRedirectPath(locals.supabase, data.user.id))
  }
}