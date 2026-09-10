import { TURNSTILE_SECRET_KEY } from '$env/static/private'
import { isFeatureEnabled } from '$lib/server/featureFlags'

interface TurnstileSiteverifyResponse {
  success: boolean
}

// Cloudflare's own published "always passes" test secret key (see CLAUDE.md's
// Bot Protection entry) — local dev and jottem-staging both use it. When it's
// active, a fixed dummy token skips the live siteverify HTTP call entirely,
// letting API-level e2e tests (which submit via request.post and never run
// the real widget, e.g. autoAcceptVsManual/discountCodes/doubleBookingRace)
// pass a sentinel instead. This can never fire in production, since prod
// uses the real secret key, which will never equal this published constant.
const TURNSTILE_TEST_SECRET_KEY = '1x0000000000000000000000000000000AA'
export const TURNSTILE_TEST_BYPASS_TOKEN = 'playwright-test-bypass'

// Returns true when Turnstile is disabled via the platform_feature_flags
// kill switch (see CLAUDE.md), or when the token verifies with Cloudflare.
// A missing token when the feature is enabled always fails closed.
export async function verifyTurnstile(token: string | null): Promise<boolean> {
  const enabled = await isFeatureEnabled('turnstile_enabled')
  if (!enabled) return true
  if (!token) return false

  if (TURNSTILE_SECRET_KEY === TURNSTILE_TEST_SECRET_KEY && token === TURNSTILE_TEST_BYPASS_TOKEN) return true

  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ secret: TURNSTILE_SECRET_KEY, response: token }),
  })

  const result = await response.json() as TurnstileSiteverifyResponse
  return result.success === true
}
