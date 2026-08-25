import type { SupabaseClient } from '@supabase/supabase-js'
import { londonDayBounds } from '$lib/utils/london'

export type AgendaEntry = {
  id: string
  startTime: string // HH:MM, Europe/London
  endTime: string
  label: string
  kind: 'booking' | 'block'
}

type BookingRow = {
  id: string
  start_at: string
  end_at: string
  customers: { first_name: string; last_name: string } | null
  services: { name: string } | null
}

type BlockRow = {
  id: string
  start_at: string
  end_at: string
  reason: string | null
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-GB', {
    timeZone: 'Europe/London',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/**
 * Read-only agenda for one barber's calendar day — existing bookings plus
 * blocked slots, for display alongside the manual-entry free time picker.
 *
 * Deliberately a single-date primitive (no date range) so a future
 * multi-day/recurring booking flow can call it once per candidate date to
 * preview each occurrence before committing.
 */
export async function getDayAgenda(
  admin: SupabaseClient,
  barberId: string,
  dateStr: string,
): Promise<AgendaEntry[]> {
  const { start, end } = londonDayBounds(dateStr)

  const [bookingsResult, blocksResult] = await Promise.all([
    admin
      .from('bookings')
      .select('id, start_at, end_at, customers ( first_name, last_name ), services ( name )')
      .eq('barber_id', barberId)
      .in('status', ['pending', 'accepted'])
      .lt('start_at', end)
      .gt('end_at', start),
    admin
      .from('blocked_slots')
      .select('id, start_at, end_at, reason')
      .eq('barber_id', barberId)
      .lt('start_at', end)
      .gt('end_at', start),
  ])

  const bookingEntries: AgendaEntry[] = ((bookingsResult.data ?? []) as unknown as BookingRow[]).map(b => ({
    id: b.id,
    startTime: formatTime(b.start_at),
    endTime: formatTime(b.end_at),
    label: `${b.customers?.first_name ?? ''} ${b.customers?.last_name ?? ''}`.trim() + (b.services?.name ? ` — ${b.services.name}` : ''),
    kind: 'booking',
  }))

  const blockEntries: AgendaEntry[] = ((blocksResult.data ?? []) as unknown as BlockRow[]).map(b => ({
    id: b.id,
    startTime: formatTime(b.start_at),
    endTime: formatTime(b.end_at),
    label: b.reason ?? 'Blocked',
    kind: 'block',
  }))

  return [...bookingEntries, ...blockEntries].sort((a, b) => a.startTime.localeCompare(b.startTime))
}
