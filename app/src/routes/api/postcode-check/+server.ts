import { json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { isValidUkPostcode } from '$lib/utils/postcode'
import { checkPostcode } from '$lib/server/postcodeLookup'

// Same-origin proxy for AddressFields' on-blur check, so the browser never talks to
// postcodes.io directly (keeps the CSP's connect-src first-party). Format is checked
// first so malformed input never leaves our server.
export const GET: RequestHandler = async ({ url, setHeaders }) => {
  const postcode = url.searchParams.get('postcode') ?? ''
  if (!isValidUkPostcode(postcode)) return json({ status: 'not_found' })

  const result = await checkPostcode(postcode)
  // Postcodes are effectively static — let the browser reuse a positive answer.
  if (result.status === 'found') setHeaders({ 'cache-control': 'private, max-age=86400' })
  return json(result)
}
