// Browser-local (not shop-timezone) calendar date as YYYY-MM-DD, built
// manually rather than via toLocaleDateString('en-CA'). That locale trick
// relies on every engine's CLDR data agreeing on the same y-MM-dd pattern —
// true in practice for all evergreen browsers today, but not something the
// ECMAScript spec actually guarantees, and this string is sent as-is to
// get-available-slots, which parses it with a plain date.split('-').
export function toLocalDateStr(d: Date): string {
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

// Today minus N years, as a local YYYY-MM-DD string — e.g. for a date
// input's `max` attribute enforcing a minimum age. Kept in a plain .ts
// file rather than a .svelte component so mutable Date usage doesn't trip
// svelte/prefer-svelte-reactivity, which fires on any Date object touched
// directly inside a .svelte file's script.
export function yearsAgoDateStr(years: number): string {
  const d = new Date()
  d.setFullYear(d.getFullYear() - years)
  return toLocalDateStr(d)
}
