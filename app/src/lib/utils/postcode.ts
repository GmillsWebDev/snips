// UK postcode helpers — pure string logic, safe for both browser and server.

// Loose structural check (outward code + inward code), not a lookup against
// real postcodes. Covers every standard UK format plus GIR 0AA.
const UK_POSTCODE = /^(GIR 0AA|[A-Z]{1,2}\d[A-Z\d]? \d[A-Z]{2})$/

/** Uppercases, strips stray whitespace and re-inserts the single space before the
 *  inward code — "sw1a1aa" / " SW1A  1AA " → "SW1A 1AA". Leaves anything too short
 *  to be a postcode as just trimmed + uppercased, so validation can reject it. */
export function normalisePostcode(raw: string): string {
  const compact = raw.replace(/\s+/g, '').toUpperCase()
  if (compact.length < 5) return compact
  return `${compact.slice(0, -3)} ${compact.slice(-3)}`
}

export function isValidUkPostcode(raw: string): boolean {
  return UK_POSTCODE.test(normalisePostcode(raw))
}
