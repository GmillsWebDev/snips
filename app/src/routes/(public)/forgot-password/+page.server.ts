
import { fail } from '@sveltejs/kit'
import { verifyTurnstile } from '$lib/server/verifyTurnstile'
import type { Actions, PageServerLoad } from './$types'

export const load: PageServerLoad = ({ url }) => {
  return { expired: url.searchParams.get('expired') === '1' }
}

// Actions for handling forgot password form submission
export const actions: Actions = {
  default: async ({ request, locals, url }) => {
    // Parse form data from the request
    const form = await request.formData()
    const email = form.get('email') as string

    // Validate that email is provided
    if (!email) {
      return fail(400, { error: 'Email is required' })
    }

    // Unlike login/register/booking-confirm, this action had no Turnstile
    // check at all — an attacker could trigger resetPasswordForEmail for
    // arbitrary addresses repeatedly (email-bombing a victim, burning
    // Resend/Supabase send quota); see securityTest.md L3.
    const turnstileToken = form.get('cf-turnstile-response') as string | null
    if (!(await verifyTurnstile(turnstileToken))) {
      return fail(400, { error: 'Verification failed. Please try again.' })
    }

    // Attempt to send a password reset email
    const { error } = await locals.supabase.auth.resetPasswordForEmail(email, {
      // Set the redirect URL for the reset link
      redirectTo: `${url.origin}/reset-password`
    })

    // Handle errors from Supabase
    if (error) {
      return fail(400, { error: error.message })
    }

    // Indicate success if no errors occurred
    return { success: true }
  }
}