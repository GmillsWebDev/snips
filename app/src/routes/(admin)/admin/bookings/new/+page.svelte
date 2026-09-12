<script lang="ts">
  import { goto } from '$app/navigation'
  import { resolve } from '$app/paths'
  import { enhance } from '$app/forms'
  import CustomerPicker from '$lib/components/admin/CustomerPicker.svelte'
  import Button from '$lib/components/ui/Button.svelte'
  import type { PageData, ActionData } from './$types'

  let { data, form }: { data: PageData; form: ActionData } = $props()

  // The $effect below re-syncs this whenever data.agendaDate changes (e.g. onDateChange
  // navigating to a new ?date= query, same route, no remount), so the initializer only
  // supplies the very first render's value.
  // svelte-ignore state_referenced_locally
  let selectedDate = $state(data.agendaDate)
  let hour = $state('')
  let minute = $state('')
  let status = $state<'accepted' | 'completed'>('accepted')
  let submitting = $state(false)

  const hourOptions = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))
  const minuteOptions = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'))

  const time = $derived(hour && minute ? `${hour}:${minute}` : '')

  $effect(() => {
    selectedDate = data.agendaDate
  })

  function formatPrice(pence: number): string {
    return `£${(pence / 100).toFixed(2)}`
  }

  function onDateChange(value: string) {
    selectedDate = value
    goto(resolve(`/admin/bookings/new?date=${value}`), { keepFocus: true, noScroll: true })
  }
</script>

<div class="new-booking-page">
  <header class="new-booking-page__header">
    <a href={resolve('/admin/bookings')} class="back-link">← Back to bookings</a>
    <h1>New booking</h1>
  </header>

  <div class="new-booking-page__layout">
    <form
      method="POST"
      action="?/create"
      class="booking-form"
      use:enhance={() => {
        submitting = true
        return async ({ update }) => {
          submitting = false
          await update()
        }
      }}
    >
      <section class="form-section">
        <h2 class="form-section__title">Customer</h2>
        <CustomerPicker />
      </section>

      <section class="form-section">
        <h2 class="form-section__title">Service</h2>
        <select name="serviceId" class="select-input" required>
          <option value="" disabled selected>Choose a service…</option>
          {#each data.services as service (service.id)}
            <option value={service.id}>{service.name} — {service.durationMinutes}min, {formatPrice(service.pricePence)}</option>
          {/each}
        </select>
      </section>

      <section class="form-section">
        <h2 class="form-section__title">Date &amp; time</h2>
        <div class="datetime-row">
          <input
            type="date"
            name="date"
            class="select-input select-input--date"
            value={selectedDate}
            onchange={(e) => onDateChange((e.currentTarget as HTMLInputElement).value)}
            required
          />
          <div class="time-group">
            <select class="select-input select-input--time" bind:value={hour} required>
              <option value="" disabled selected>Hour</option>
              {#each hourOptions as h (h)}
                <option value={h}>{h}</option>
              {/each}
            </select>
            <select class="select-input select-input--time" bind:value={minute} required>
              <option value="" disabled selected>Min</option>
              {#each minuteOptions as m (m)}
                <option value={m}>{m}</option>
              {/each}
            </select>
          </div>
          <input type="hidden" name="time" value={time} />
        </div>
      </section>

      <section class="form-section">
        <h2 class="form-section__title">Status</h2>
        <div class="segmented" role="radiogroup" aria-label="Booking status">
          <label class="segmented__option" class:segmented__option--active={status === 'accepted'}>
            <input type="radio" name="status" value="accepted" checked={status === 'accepted'} onchange={() => { status = 'accepted' }} />
            Accepted
          </label>
          <label class="segmented__option" class:segmented__option--active={status === 'completed'}>
            <input type="radio" name="status" value="completed" checked={status === 'completed'} onchange={() => { status = 'completed' }} />
            Completed
          </label>
        </div>

        {#if status === 'accepted'}
          <label class="checkbox-row">
            <input type="checkbox" name="sendNotification" />
            Send confirmation email to customer
          </label>
        {/if}
      </section>

      <section class="form-section">
        <h2 class="form-section__title">Notes</h2>
        <textarea name="notes" class="textarea" placeholder="Customer-facing notes (optional)" rows="2"></textarea>
        <textarea name="internalNotes" class="textarea" placeholder="Internal notes, staff only (optional)" rows="2"></textarea>
      </section>

      {#if form?.error}
        <p class="form-error">{form.error}</p>
      {/if}

      <div class="submit-row">
        <Button type="submit" edges="soft" disabled={submitting} loading={submitting}>
          {submitting ? 'Creating…' : 'Create booking'}
        </Button>
      </div>
    </form>

    <aside class="agenda">
      <h2 class="agenda__title">{selectedDate} — this barber's day</h2>
      {#if data.agenda.length === 0}
        <p class="agenda__empty">Nothing else booked this day.</p>
      {:else}
        <ul class="agenda__list">
          {#each data.agenda as entry (entry.id)}
            <li class="agenda__entry agenda__entry--{entry.kind}">
              <span class="agenda__time">{entry.startTime}–{entry.endTime}</span>
              <span class="agenda__label">{entry.label}</span>
            </li>
          {/each}
        </ul>
      {/if}
    </aside>
  </div>
</div>

<style>
  .new-booking-page {
    max-width: 1100px;
    margin: 0 auto;
    padding: var(--space-8) var(--space-4);
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
  }

  .new-booking-page__header {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .back-link {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    text-decoration: none;

    &:hover {
      color: var(--color-text);
    }
  }

  .new-booking-page__header h1 {
    font-size: var(--font-size-2xl);
    font-weight: 700;
  }

  .new-booking-page__layout {
    display: grid;
    grid-template-columns: 2fr 1fr;
    gap: var(--space-6);
    align-items: start;
  }

  @media (max-width: 900px) {
    .new-booking-page__layout {
      grid-template-columns: 1fr;
    }
  }

  .booking-form {
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: var(--space-6);
    /* Grid items default to min-width: auto, which lets an unshrinkable
       descendant (the .time-group pair below, deliberately flex-shrink: 0)
       push this whole card wider than its grid track instead of letting
       .datetime-row wrap. min-width: 0 lets the card actually shrink to
       the track's real width so wrapping kicks in as intended. */
    min-width: 0;
  }

  .form-section {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .form-section__title {
    font-size: var(--font-size-xs);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--color-text-muted);
  }

  .select-input,
  .textarea {
    padding: var(--space-2) var(--space-3);
    font-size: var(--font-size-sm);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-bg);
    color: var(--color-text);
    width: 100%;
  }

  .textarea {
    resize: vertical;
  }

  .datetime-row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
  }

  /* Lets the row wrap naturally on narrow screens instead of squeezing all
     three controls to fit — the date input drops to its own line first
     (it needs the most room), rather than being crushed by the two
     non-shrinking time selects until it's too small to tap reliably. */
  .select-input--date {
    flex: 1 1 160px;
    min-width: 140px;
    max-width: 12rem;
    width: auto;
  }

  /* Wraps as one unit so hour/minute always land on the same line as each
     other — flex-wrap on .datetime-row would otherwise wrap them
     independently, splitting the pair apart on narrow screens. */
  .time-group {
    display: flex;
    gap: var(--space-3);
    flex: 0 0 auto;
  }

  .select-input--time {
    flex: 0 0 5.5rem;
    width: auto;
  }

  .checkbox-row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .segmented {
    display: flex;
    gap: var(--space-2);
  }

  @media (max-width: 640px) {
    .segmented {
      flex-direction: column;
      align-items: stretch;
    }
  }

  .segmented__option {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    background: var(--color-bg);
    cursor: pointer;
    transition: var(--transition);
  }

  .segmented__option--active {
    border-color: var(--color-primary);
    color: var(--color-text);
    background: var(--color-surface-hover);
  }

  .submit-row {
    align-self: flex-start;
  }

  .form-error {
    padding: var(--space-3) var(--space-4);
    background: var(--color-rejected-bg);
    color: var(--color-rejected-text);
    border-radius: var(--radius-md);
    font-size: var(--font-size-sm);
  }

  .agenda {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: var(--space-4);
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .agenda__title {
    font-size: var(--font-size-xs);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--color-text-muted);
  }

  .agenda__empty {
    font-size: var(--font-size-sm);
    color: var(--color-text-subtle);
  }

  .agenda__list {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .agenda__entry {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-md);
    background: var(--color-bg);
  }

  .agenda__entry--block {
    background: var(--color-cancelled-bg);
  }

  .agenda__time {
    font-size: var(--font-size-xs);
    font-weight: 600;
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
  }

  .agenda__label {
    font-size: var(--font-size-sm);
    color: var(--color-text);
  }
</style>
