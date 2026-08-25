/**
 * Probes the UTC offset in effect for a given calendar date in Europe/London
 * (handles BST vs GMT), returning it as e.g. '+01:00' or '+00:00'.
 */
export function londonOffset(dateStr: string): string {
  const probe = new Date(`${dateStr}T12:00:00Z`)
  const part = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/London',
    timeZoneName: 'shortOffset',
  }).formatToParts(probe).find(p => p.type === 'timeZoneName')?.value ?? 'GMT'
  const match = part.match(/GMT([+-])(\d+)/)
  return match ? `${match[1]}${match[2].padStart(2, '0')}:00` : '+00:00'
}

/** Combines a YYYY-MM-DD date and HH:MM time as entered in Europe/London into a UTC ISO string. */
export function londonDateTimeToIso(dateStr: string, timeStr: string): string {
  return new Date(`${dateStr}T${timeStr}:00${londonOffset(dateStr)}`).toISOString()
}

/** Returns the UTC ISO start/end instants of a calendar day in Europe/London. */
export function londonDayBounds(dateStr: string): { start: string; end: string } {
  return {
    start: new Date(`${dateStr}T00:00:00${londonOffset(dateStr)}`).toISOString(),
    end: new Date(`${dateStr}T23:59:59${londonOffset(dateStr)}`).toISOString(),
  }
}
