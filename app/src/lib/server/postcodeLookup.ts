import { normalisePostcode } from '$lib/utils/postcode'

// postcodes.io — free, keyless, open-data (ONS Postcode Directory). It confirms a
// postcode really exists and returns its area, but NOT street addresses — full
// address-line autofill needs a paid PAF-licensed provider (see the Pickup List's
// getAddress.io note in barbershop-build-steps.md).

export type PostcodeCheck =
  | { status: 'found'; postcode: string; area: string | null }
  | { status: 'not_found' }
  /** Lookup failed (timeout, outage, rate limit) — callers must fail open. */
  | { status: 'unavailable' }

interface PostcodesIoResponse {
  status: number
  result?: { postcode: string; admin_district: string | null } | null
}

const TIMEOUT_MS = 3000

export async function checkPostcode(raw: string): Promise<PostcodeCheck> {
  const postcode = normalisePostcode(raw)
  try {
    const res = await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(postcode)}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (res.status === 404) return { status: 'not_found' }
    if (!res.ok) return { status: 'unavailable' }

    const body = (await res.json()) as PostcodesIoResponse
    if (!body.result) return { status: 'not_found' }
    return { status: 'found', postcode: body.result.postcode, area: body.result.admin_district }
  } catch {
    return { status: 'unavailable' }
  }
}

/** Server-action helper: true unless postcodes.io positively says the postcode doesn't
 *  exist. An outage must never block registration or an address save. */
export async function postcodeExistsOrUnknown(postcode: string): Promise<boolean> {
  return (await checkPostcode(postcode)).status !== 'not_found'
}
