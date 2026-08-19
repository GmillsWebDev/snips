import { init, handleErrorWithSentry } from '@sentry/sveltekit'
import { env } from '$env/dynamic/public'

init({
  dsn: env.PUBLIC_SENTRY_DSN || undefined,
  tracesSampleRate: 0,
})

export const handleError = handleErrorWithSentry()
