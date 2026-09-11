<script lang="ts">
  import { enhance } from '$app/forms'
  import Button from '$lib/components/ui/Button.svelte'
  import Toggle from '$lib/components/ui/Toggle.svelte'
  import ComingSoon from '$lib/components/ui/ComingSoon.svelte'
  import SettingsSection from '$lib/components/admin/settings/SettingsSection.svelte'

  type NotificationsForm = {
    notificationsErrors?: { form?: string }
  }

  let {
    preferences,
    form,
  }: {
    preferences: { notify_loyalty_tier_reached: boolean; loyalty_enabled: boolean }
    form?: NotificationsForm | null
  } = $props()

  // The $effect below re-syncs this on every change to `preferences` (e.g. after a
  // same-route form-action revalidation), so the initializer only ever supplies the
  // value for the very first render.
  // svelte-ignore state_referenced_locally
  let notifyLoyaltyTierReached = $state(preferences.notify_loyalty_tier_reached)
  let notificationsSubmitting = $state(false)
  let open = $derived(!!form?.notificationsErrors)

  $effect(() => {
    notifyLoyaltyTierReached = preferences.notify_loyalty_tier_reached
  })
</script>

<SettingsSection
  title="Notifications"
  subdesc="Control which automated notifications are sent to customers."
  enabled={notifyLoyaltyTierReached}
  {open}
>
  <form
    id="notifications"
    method="POST"
    action="?/updateNotifications"
    use:enhance={() => {
      notificationsSubmitting = true
      return async ({ update }) => {
        notificationsSubmitting = false
        await update()
      }
    }}
  >
    {#if notifyLoyaltyTierReached}
      <input type="hidden" name="notifyLoyaltyTierReached" value="on" />
    {/if}

    <div class="notif-subsection">
      <h3 class="notif-subsection__title">Email notifications</h3>

      <div class="setting-row" class:setting-row--muted={!preferences.loyalty_enabled}>
        <div class="setting-row__info">
          <span class="setting-row__label">Notify customer when they unlock a new loyalty reward tier</span>
          {#if preferences.loyalty_enabled}
            <span class="setting-row__desc">
              Sends an email when a customer's points balance crosses a tier threshold for the first time.
            </span>
          {:else}
            <span class="setting-row__desc">Enable the loyalty scheme to configure loyalty notifications.</span>
          {/if}
        </div>
        <Toggle
          checked={notifyLoyaltyTierReached}
          onclick={() => { notifyLoyaltyTierReached = !notifyLoyaltyTierReached }}
          disabled={!preferences.loyalty_enabled}
          label="Notify customer when they unlock a new loyalty reward tier"
        />
      </div>
    </div>

    <hr class="divider" />

    <div class="notif-subsection">
      <h3 class="notif-subsection__title notif-subsection__title--muted">SMS notifications <ComingSoon /></h3>
    </div>

    <hr class="divider" />

    <div class="notif-subsection">
      <h3 class="notif-subsection__title notif-subsection__title--muted">WhatsApp notifications <ComingSoon /></h3>
    </div>

    {#if form?.notificationsErrors?.form}
      <p class="form-error">{form.notificationsErrors.form}</p>
    {/if}

    <div class="settings-section__footer">
      <Button type="submit" edges="soft" disabled={notificationsSubmitting} loading={notificationsSubmitting}>
        {notificationsSubmitting ? 'Saving…' : 'Save notification settings'}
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

  .form-error {
    margin-top: var(--space-4);
    padding: var(--space-3) var(--space-4);
    background: var(--color-rejected-bg);
    color: var(--color-rejected-text);
    border-radius: var(--radius-md);
    font-size: var(--font-size-sm);
  }

  /* ── Notifications sub-sections ────────────────── */

  .notif-subsection {
    padding: var(--space-3) 0;
  }

  .notif-subsection__title {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--font-size-sm);
    font-weight: 600;
    color: var(--color-text);
    margin: 0 0 var(--space-2);
  }

  .notif-subsection__title--muted {
    color: var(--color-text-muted);
  }
</style>
