<script lang="ts">
  import { enhance } from '$app/forms'
  import Button from '$lib/components/ui/Button.svelte'
  import Toggle from '$lib/components/ui/Toggle.svelte'

  type WaitlistForm = {
    waitlistErrors?: { form?: string; waitlistMode?: string }
  }

  let {
    preferences,
    form,
  }: {
    preferences: { waitlist_enabled: boolean; waitlist_mode: 'fifo' | 'broadcast' }
    form?: WaitlistForm | null
  } = $props()

  let waitlistEnabled = $state(preferences.waitlist_enabled)
  let waitlistMode = $state(preferences.waitlist_mode)
  let waitlistSubmitting = $state(false)

  $effect(() => {
    waitlistEnabled = preferences.waitlist_enabled
    waitlistMode = preferences.waitlist_mode
  })
</script>

<section class="settings-section">
  <h2 class="settings-section__title">Waitlist</h2>
  <p class="settings-section__subdesc">Allow customers to join a waitlist when their preferred date is fully booked.</p>

  <form
    method="POST"
    action="?/updateWaitlist"
    use:enhance={() => {
      waitlistSubmitting = true
      return async ({ update }) => {
        waitlistSubmitting = false
        await update()
      }
    }}
  >
    {#if waitlistEnabled}
      <input type="hidden" name="waitlistEnabled" value="on" />
    {/if}

    <div class="setting-row">
      <div class="setting-row__info">
        <span class="setting-row__label">Enable waitlist</span>
        {#if !waitlistEnabled}
          <span class="setting-row__desc">
            The waitlist is currently disabled. Enable it to let customers join a queue for fully booked dates.
          </span>
        {/if}
      </div>
      <Toggle
        checked={waitlistEnabled}
        onclick={() => { waitlistEnabled = !waitlistEnabled }}
        label="Enable waitlist"
      />
    </div>

    <hr class="divider" />

    <div class="setting-row setting-row--stacked" class:setting-row--muted={!waitlistEnabled}>
      <span class="setting-row__label">Notification mode</span>

      <div class="segmented" role="radiogroup" aria-label="Notification mode">
        <label class="segmented__option" class:segmented__option--active={waitlistMode === 'fifo'}>
          <input
            type="radio"
            name="waitlistMode"
            value="fifo"
            checked={waitlistMode === 'fifo'}
            onchange={() => { waitlistMode = 'fifo' }}
            disabled={!waitlistEnabled}
          />
          First in, first out (FIFO)
        </label>
        <label class="segmented__option" class:segmented__option--active={waitlistMode === 'broadcast'}>
          <input
            type="radio"
            name="waitlistMode"
            value="broadcast"
            checked={waitlistMode === 'broadcast'}
            onchange={() => { waitlistMode = 'broadcast' }}
            disabled={!waitlistEnabled}
          />
          Broadcast
        </label>
      </div>

      <p class="segmented__helper">
        {#if waitlistMode === 'fifo'}
          Notify the next customer in the queue when a slot opens. They have 24 hours to book before the next person is notified.
        {:else}
          Notify all waitlisted customers simultaneously when a slot opens.
        {/if}
      </p>

      {#if form?.waitlistErrors?.waitlistMode}
        <p class="field-error">{form.waitlistErrors.waitlistMode}</p>
      {/if}
    </div>

    {#if form?.waitlistErrors?.form}
      <p class="form-error">{form.waitlistErrors.form}</p>
    {/if}

    <div class="settings-section__footer">
      <Button type="submit" edges="soft" disabled={waitlistSubmitting} loading={waitlistSubmitting}>
        {waitlistSubmitting ? 'Saving…' : 'Save waitlist settings'}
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

  .settings-section__subdesc {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    margin-bottom: var(--space-2);
    line-height: 1.4;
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

  .setting-row--stacked {
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-2);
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

  .setting-row--muted {
    opacity: 0.5;
    pointer-events: none;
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

  /* ── Segmented control (waitlist notification mode) ── */

  .segmented {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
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

    &:has(input:disabled) {
      cursor: not-allowed;
      opacity: 0.6;
    }
  }

  .segmented__option--active {
    border-color: var(--color-primary);
    color: var(--color-text);
    background: var(--color-surface-hover);
  }

  .segmented__helper {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    line-height: 1.4;
    margin: 0;
  }
</style>
