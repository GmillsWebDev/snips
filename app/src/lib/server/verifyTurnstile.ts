import { TURNSTILE_SECRET_KEY } from '$env/static/private'
import { isFeatureEnabled } from '$lib/server/featureFlags'

interface TurnstileSiteverifyResponse {
  success: boolean
}

// Returns true when Turnstile is disabled via the platform_feature_flags
// kill switch (see CLAUDE.md), or when the token verifies with Cloudflare.
// A missing token when the feature is enabled always fails closed.
export async function verifyTurnstile(token: string | null): Promise<boolean> {
  const enabled = await isFeatureEnabled('turnstile_enabled')
  if (!enabled) return true
  if (!token) return false

  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ secret: TURNSTILE_SECRET_KEY, response: token }),
  })

  const result = await response.json() as TurnstileSiteverifyResponse
  return result.success === true
}
