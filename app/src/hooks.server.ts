import { createSupabaseServerClient } from '$lib/server/supabase'
import { type Handle } from '@sveltejs/kit'
import { sequence } from '@sveltejs/kit/hooks'
import * as Sentry from '@sentry/sveltekit'
import { env } from '$env/dynamic/public'

Sentry.init({
  dsn: env.PUBLIC_SENTRY_DSN || undefined,
  tracesSampleRate: 0,
})

const supabaseHandle: Handle = async ({ event, resolve }) => {
  event.locals.supabase = createSupabaseServerClient(event.cookies)

  event.locals.safeGetSession = async () => {
    const { data: { session } } = await event.locals.supabase.auth.getSession()
    if (!session) return { session: null, user: null }

    // Validate the session server-side
    const { data: { user }, error } = await event.locals.supabase.auth.getUser()
    if (error) return { session: null, user: null }

    return { session, user }
  }

  return resolve(event, {
    filterSerializedResponseHeaders(name) {
      return name === 'content-range' || name === 'x-supabase-api-version'
    }
  })
}

export const handle = sequence(Sentry.sentryHandle(), supabaseHandle)
export const handleError = Sentry.handleErrorWithSentry()