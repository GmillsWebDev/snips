<script lang="ts">
  import { goto } from '$app/navigation'
  import { resolve } from '$app/paths'
  import { page } from '$app/stores'
  import Toast from '$lib/components/ui/Toast.svelte'
  import BookingPreferences from '$lib/components/admin/settings/BookingPreferences.svelte'
  import CancellationPolicy from '$lib/components/admin/settings/CancellationPolicy.svelte'
  import LoyaltyPoints from '$lib/components/admin/settings/LoyaltyPoints.svelte'
  import Waitlist from '$lib/components/admin/settings/Waitlist.svelte'
  import Notifications from '$lib/components/admin/settings/Notifications.svelte'
  import DisplaySettings from '$lib/components/admin/settings/DisplaySettings.svelte'
  import Branding from '$lib/components/admin/settings/Branding.svelte'
  import type { PageData, ActionData } from './$types'

  let { data, form }: { data: PageData; form: ActionData } = $props()

  let showToast = $state(false)

  $effect(() => {
    if ($page.url.searchParams.get('saved') !== '1') return
    showToast = true
    goto(resolve('/admin/settings'), { replaceState: true })
  })

  $effect(() => {
    if (!showToast) return
    const t = setTimeout(() => { showToast = false }, 5000)
    return () => clearTimeout(t)
  })
</script>

<svelte:head>
  <title>Shop Settings — Jottem Admin</title>
</svelte:head>

<div class="settings-page">
  <header class="settings-page__header">
    <h1>Shop Settings</h1>
  </header>

  <BookingPreferences preferences={data.preferences} {form} />

  <CancellationPolicy preferences={data.preferences} {form} />

  <LoyaltyPoints preferences={data.preferences} tiers={data.tiers} {form} />

  <Waitlist preferences={data.preferences} {form} />

  <Notifications preferences={data.preferences} {form} />

  <DisplaySettings />

  <Branding branding={data.branding} {form} />
</div>

<div class="toast-container">
  <Toast show={showToast} message="Settings saved." type="success" />
</div>

<style>
  .settings-page {
    max-width: 640px;
    margin: var(--space-8) auto;
    padding: 0 var(--space-6);
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
  }

  .settings-page__header h1 {
    font-size: var(--font-size-2xl);
    font-weight: 700;
    color: var(--color-text);
  }

  .toast-container {
    position: fixed;
    bottom: var(--space-6);
    left: 50%;
    transform: translateX(-50%);
    z-index: 100;
    pointer-events: none;
  }
</style>
