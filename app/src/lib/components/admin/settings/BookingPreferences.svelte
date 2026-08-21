<script lang="ts">
  import { enhance } from '$app/forms'
  import Button from '$lib/components/ui/Button.svelte'
  import Toggle from '$lib/components/ui/Toggle.svelte'
  import ComingSoon from '$lib/components/ui/ComingSoon.svelte'

  type BookingPreferencesForm = {
    errors?: { form?: string; booking_window_days?: string; buffer_minutes?: string }
    values?: { booking_window_days: string; buffer_minutes: string }
  }

  let {
    preferences,
    form,
  }: {
    preferences: { auto_accept: boolean; booking_window_days: number; buffer_minutes: number }
    form?: BookingPreferencesForm | null
  } = $props()

  let autoAccept = $state(preferences.auto_accept)
  let submitting = $state(false)

  $effect(() => {
    autoAccept = preferences.auto_accept
  })
</script>

<section class="settings-section">
  <h2 class="settings-section__title">Booking Preferences</h2>

  <form
    method="POST"
    action="?/updatePreferences"
    use:enhance={() => {
      submitting = true
      return async ({ update }) => {
        submitting = false
        await update()
      }
    }}
  >
    {#if autoAccept}
      <input type="hidden" name="auto_accept" value="on" />
    {/if}

    <!-- Auto-accept -->
    <div class="setting-row">
      <div class="setting-row__info">
        <span class="setting-row__label">Auto-accept bookings</span>
        <span class="setting-row__desc">Automatically accept all incoming bookings without manual review. Customers get straight to the "accepted" email — the "we've received your request" email is skipped, since it would otherwise arrive seconds before the acceptance one.</span>
      </div>
      <Toggle
        checked={autoAccept}
        onclick={() => { autoAccept = !autoAccept }}
        label="Auto-accept bookings"
      />
    </div>

    <hr class="divider" />

    <!-- Booking window -->
    <div class="setting-row">
      <div class="setting-row__info">
        <span class="setting-row__label">Booking window</span>
        <span class="setting-row__desc">How many days ahead customers can book</span>
        {#if form?.errors?.booking_window_days}
          <p class="field-error">{form.errors.booking_window_days}</p>
        {/if}
      </div>
      <div class="setting-row__number">
        <input
          id="booking_window_days"
          name="booking_window_days"
          type="number"
          class="number-input"
          class:number-input--error={form?.errors?.booking_window_days}
          value={form?.values?.booking_window_days ?? preferences.booking_window_days}
          min="1"
          max="365"
          step="1"
        />
        <span class="setting-row__unit">days</span>
      </div>
    </div>

    <hr class="divider" />

    <!-- Buffer time -->
    <div class="setting-row">
      <div class="setting-row__info">
        <span class="setting-row__label">Buffer time</span>
        <span class="setting-row__desc">Gap added between appointments (minutes)</span>
        {#if form?.errors?.buffer_minutes}
          <p class="field-error">{form.errors.buffer_minutes}</p>
        {/if}
      </div>
      <div class="setting-row__number">
        <input
          id="buffer_minutes"
          name="buffer_minutes"
          type="number"
          class="number-input"
          class:number-input--error={form?.errors?.buffer_minutes}
          value={form?.values?.buffer_minutes ?? preferences.buffer_minutes}
          min="0"
          max="120"
          step="1"
        />
        <span class="setting-row__unit">min</span>
      </div>
    </div>

    <hr class="divider" />

    <!-- Require deposit (coming soon) -->
    <div class="setting-row">
      <div class="setting-row__info">
        <span class="setting-row__label">Require deposit <ComingSoon /></span>
        <span class="setting-row__desc">Require customers to pay a deposit when booking</span>
      </div>
      <Toggle checked={false} disabled label="Require deposit" />
    </div>

    <hr class="divider" />

    <!-- Enable shop page (coming soon) -->
    <div class="setting-row">
      <div class="setting-row__info">
        <span class="setting-row__label">Enable shop page <ComingSoon /></span>
        <span class="setting-row__desc">Show a branded shop page as part of the booking flow</span>
      </div>
      <Toggle checked={false} disabled label="Enable shop page" />
    </div>

    {#if form?.errors?.form}
      <p class="form-error">{form.errors.form}</p>
    {/if}

    <div class="settings-section__footer">
      <Button type="submit" edges="soft" disabled={submitting} loading={submitting}>
        {submitting ? 'Saving…' : 'Save changes'}
      </Button>
    </div>
  </form>
</section>

<style>
  .settings-section {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: var(--space-6);
    display: flex;
    flex-direction: column;
  }

  .settings-section__title {
    font-size: var(--font-size-xs);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--color-text-muted);
    margin-bottom: var(--space-4);
  }

  .settings-section__footer {
    border-top: 1px solid var(--color-border);
    padding-top: var(--space-4);
    margin-top: var(--space-2);
  }

  .divider {
    border: none;
    border-top: 1px solid var(--color-border);
    margin: 0;
  }

  .setting-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-6);
    padding: var(--space-4) 0;
  }

  .setting-row__info {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    flex: 1;
    min-width: 0;
  }

  .setting-row__label {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--font-size-sm);
    font-weight: 600;
    color: var(--color-text);
  }

  .setting-row__desc {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    line-height: 1.4;
  }

  .setting-row__number {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex-shrink: 0;
  }

  .setting-row__unit {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .number-input {
    width: 5rem;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    font-size: var(--font-size-sm);
    font-family: var(--font-sans);
    color: var(--color-text);
    background: var(--color-bg);
    transition: var(--transition);
    text-align: right;

    &:focus {
      outline: none;
      border-color: var(--color-primary);
    }

    &--error {
      border-color: var(--color-rejected-text);
    }
  }

  .field-error {
    font-size: var(--font-size-xs);
    color: var(--color-rejected-text);
  }

  .form-error {
    margin-top: var(--space-4);
    padding: var(--space-3) var(--space-4);
    background: var(--color-rejected-bg);
    color: var(--color-rejected-text);
    border-radius: var(--radius-md);
    font-size: var(--font-size-sm);
  }
</style>
