<script lang="ts">
  import { enhance } from '$app/forms'
  import Button from '$lib/components/ui/Button.svelte'
  import Toggle from '$lib/components/ui/Toggle.svelte'
  import SettingsSection from '$lib/components/admin/settings/SettingsSection.svelte'

  const WORDING_MAX_LENGTH = 600

  type CancellationPolicyForm = {
    cancellationErrors?: { form?: string; chargeHours?: string; blockHours?: string; wording?: string }
    cancellationValues?: { chargeHours: string; blockHours: string; wording: string }
  }

  let {
    preferences,
    form,
  }: {
    preferences: {
      cancellation_policy_enabled: boolean
      cancellation_charge_hours: number
      cancellation_block_hours: number
      cancellation_policy_wording: string | null
    }
    form?: CancellationPolicyForm | null
  } = $props()

  // The $effect below re-syncs both of these on every change to `preferences`/`form`
  // (e.g. after a same-route form-action revalidation), so the initializers only ever
  // supply the value for the very first render.
  // svelte-ignore state_referenced_locally
  let policyEnabled = $state(preferences.cancellation_policy_enabled)
  let submitting = $state(false)
  let open = $derived(!!form?.cancellationErrors)
  // svelte-ignore state_referenced_locally
  let wordingValue = $state(form?.cancellationValues?.wording ?? (preferences.cancellation_policy_wording ?? ''))

  $effect(() => {
    policyEnabled = preferences.cancellation_policy_enabled
    wordingValue = form?.cancellationValues?.wording ?? (preferences.cancellation_policy_wording ?? '')
  })
</script>

<SettingsSection
  title="Cancellation Policy"
  subdesc="Set how close to an appointment customers can cancel it themselves, and describe what happens if they cancel late. There's no payment processing in Jottem yet, so any charge described here has to be collected by you directly — the app can only enforce the timing and show customers what to expect."
  enabled={policyEnabled}
  {open}
>
  <form
    method="POST"
    action="?/updateCancellationPolicy"
    use:enhance={() => {
      submitting = true
      return async ({ update }) => {
        submitting = false
        await update()
      }
    }}
  >
    {#if policyEnabled}
      <input type="hidden" name="cancellationPolicyEnabled" value="on" />
    {/if}

    <div class="setting-row">
      <div class="setting-row__info">
        <span class="setting-row__label">Enable cancellation policy</span>
        {#if !policyEnabled}
          <span class="setting-row__desc">
            Customers can cancel their own bookings at any time right up until the appointment. Enable this to restrict how
            close to the appointment a self-service cancellation is allowed.
          </span>
        {/if}
      </div>
      <Toggle
        checked={policyEnabled}
        onclick={() => { policyEnabled = !policyEnabled }}
        label="Enable cancellation policy"
      />
    </div>

    <hr class="divider" />

    <div class="setting-row" class:setting-row--muted={!policyEnabled}>
      <div class="setting-row__info">
        <span class="setting-row__label">Charge window</span>
        <span class="setting-row__desc">
          Cancelling within this many hours of the appointment shows the customer a warning (with your wording below) before
          they confirm. Self-service cancellation still works.
        </span>
        {#if form?.cancellationErrors?.chargeHours}
          <p class="field-error">{form.cancellationErrors.chargeHours}</p>
        {/if}
      </div>
      <div class="setting-row__number">
        <input
          id="cancellationChargeHours"
          name="cancellationChargeHours"
          type="number"
          class="number-input"
          class:number-input--error={form?.cancellationErrors?.chargeHours}
          value={form?.cancellationValues?.chargeHours ?? preferences.cancellation_charge_hours}
          min="0"
          max="168"
          step="1"
        />
        <span class="setting-row__unit">hours</span>
      </div>
    </div>

    <hr class="divider" />

    <div class="setting-row" class:setting-row--muted={!policyEnabled}>
      <div class="setting-row__info">
        <span class="setting-row__label">Block window</span>
        <span class="setting-row__desc">
          Cancelling within this many hours is not allowed online at all — the customer must contact you directly. Set to 0 to
          skip this stricter tier and only use the charge window above.
        </span>
        {#if form?.cancellationErrors?.blockHours}
          <p class="field-error">{form.cancellationErrors.blockHours}</p>
        {/if}
      </div>
      <div class="setting-row__number">
        <input
          id="cancellationBlockHours"
          name="cancellationBlockHours"
          type="number"
          class="number-input"
          class:number-input--error={form?.cancellationErrors?.blockHours}
          value={form?.cancellationValues?.blockHours ?? preferences.cancellation_block_hours}
          min="0"
          max="168"
          step="1"
        />
        <span class="setting-row__unit">hours</span>
      </div>
    </div>

    <hr class="divider" />

    <div class="setting-row setting-row--stacked" class:setting-row--muted={!policyEnabled}>
      <span class="setting-row__label">Policy wording</span>
      <span class="setting-row__desc">
        Shown to customers when booking and when cancelling. Describe the actual consequence in your own words — e.g. "A 50%
        charge applies within 24 hours. Cancellations within 6 hours must be made by phone on 01234 567890."
      </span>
      <span
        class="char-counter"
        class:char-counter--near-limit={wordingValue.length >= WORDING_MAX_LENGTH * 0.9}
      >
        {wordingValue.length} / {WORDING_MAX_LENGTH}
      </span>
      <textarea
        id="cancellationPolicyWording"
        name="cancellationPolicyWording"
        class="policy-textarea"
        class:policy-textarea--error={form?.cancellationErrors?.wording}
        placeholder="Describe your cancellation policy for customers…"
        rows="3"
        maxlength={WORDING_MAX_LENGTH}
        bind:value={wordingValue}
      ></textarea>
      {#if form?.cancellationErrors?.wording}
        <p class="field-error">{form.cancellationErrors.wording}</p>
      {/if}
    </div>

    {#if form?.cancellationErrors?.form}
      <p class="form-error">{form.cancellationErrors.form}</p>
    {/if}

    <div class="settings-section__footer">
      <Button type="submit" edges="soft" disabled={submitting} loading={submitting}>
        {submitting ? 'Saving…' : 'Save cancellation policy'}
      </Button>
    </div>
  </form>
</SettingsSection>

<style>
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

  .setting-row--muted {
    opacity: 0.6;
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
  }

  .number-input--error {
    border-color: var(--color-rejected-text);
  }

  .char-counter {
    align-self: flex-end;
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
  }

  .char-counter--near-limit {
    color: var(--color-pending-text);
    font-weight: 600;
  }

  .policy-textarea {
    width: 100%;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    font-size: var(--font-size-sm);
    font-family: var(--font-sans);
    color: var(--color-text);
    background: var(--color-bg);
    resize: vertical;
    min-height: 5rem;
    box-sizing: border-box;

    &:focus {
      outline: none;
      border-color: var(--color-primary);
    }
  }

  .policy-textarea--error {
    border-color: var(--color-rejected-text);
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
