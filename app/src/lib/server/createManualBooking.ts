import type { SupabaseClient } from '@supabase/supabase-js'
import { resolveChair } from './resolveChair'

type CreateManualBookingParams = {
  shopId: string
  customerId: string
  barberId: string
  serviceId: string
  startAt: string // ISO
  endAt: string // ISO
  notes: string | null
  internalNotes: string | null
  finalStatus: 'accepted' | 'completed'
  sendNotification: boolean // only meaningful when finalStatus === 'accepted'
}

type CreateManualBookingResult =
  | { bookingId: string }
  | { conflict: true }
  | { error: string }

/**
 * Creates a single staff-entered booking (walk-in / phone booking).
 *
 * Deliberately one booking in, one result out, with no shared state — so a
 * future multi-booking flow (several bookings the same day, or a recurring
 * series) can call this once per booking in a loop without needing a rewrite.
 *
 * Controls the customer-facing notification purely via which status the row
 * lands in and whether a follow-up UPDATE happens, reusing the existing
 * on-booking-created/on-booking-updated webhook logic unchanged rather than
 * duplicating email-sending here:
 * - accepted + silent: insert directly at 'accepted' — no UPDATE ever fires,
 *   so on-booking-updated never runs.
 * - accepted + notify: insert at 'pending', then update to 'accepted' — the
 *   UPDATE fires on-booking-updated's real handleAccepted.
 * - completed: insert at 'pending', then update straight to 'completed'
 *   (skipping 'accepted' as an intermediate step) — fires handleCompleted
 *   (loyalty award, tier check, review invite) without a spurious
 *   "accepted" email for something that already happened.
 */
export async function createManualBooking(
  admin: SupabaseClient,
  params: CreateManualBookingParams,
): Promise<CreateManualBookingResult> {
  const {
    shopId, customerId, barberId, serviceId, startAt, endAt,
    notes, internalNotes, finalStatus, sendNotification,
  } = params

  const chairId = await resolveChair(admin, barberId, shopId)
  if (!chairId) return { error: 'No chair available for this barber.' }

  const insertStatus = finalStatus === 'accepted' && !sendNotification ? 'accepted' : 'pending'

  const { data: booking, error: insertErr } = await admin
    .from('bookings')
    .insert({
      shop_id: shopId,
      customer_id: customerId,
      barber_id: barberId,
      chair_id: chairId,
      service_id: serviceId,
      start_at: startAt,
      end_at: endAt,
      status: insertStatus,
      notes,
      internal_notes: internalNotes,
      created_by_staff: true,
    })
    .select('id')
    .single()

  if (insertErr || !booking) {
    // Same overlap-detection pattern as the public booking flow's confirm
    // action — 23P01 is the bookings_no_overlap exclusion constraint.
    const isConflict = insertErr?.code === '23P01' || insertErr?.message?.includes('BOOKING_OVERLAP')
    if (isConflict) return { conflict: true }
    return { error: 'Could not create booking. Please try again.' }
  }

  if (insertStatus !== finalStatus) {
    const { error: updateErr } = await admin
      .from('bookings')
      .update({ status: finalStatus })
      .eq('id', booking.id)

    if (updateErr) return { error: 'Booking was created but could not be updated to its final status.' }
  }

  return { bookingId: booking.id }
}
