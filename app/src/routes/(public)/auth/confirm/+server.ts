import { redirect } from '@sveltejs/kit'
import type { EmailOtpType } from '@supabase/supabase-js'
import type { RequestHandler } from './$types'

export const GET: RequestHandler = async ({ url, locals }) => {
  const token_hash = url.searchParams.get('token_hash')
  const type = url.searchParams.get('type') as EmailOtpType | null
  const next = url.searchParams.get('next') ?? '/dashboard'

  if (token_hash && type) {
    const { error } = await locals.supabase.auth.verifyOtp({ type, token_hash })
    if (!error) {
      return redirect(303, next)
    }
  }

  if (type === 'signup') return redirect(303, '/register?expired=1')
  if (type === 'invite') return redirect(303, '/login?expired=1')
  return redirect(303, '/forgot-password?expired=1')
}
