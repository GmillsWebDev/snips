<script lang="ts">
  import { enhance } from '$app/forms'
  import { Input, Button } from '$lib/components/ui'
  import { openCookieSettings } from '$lib/utils/cookieSettings'
  import { resolve } from '$app/paths'
  import type { PageData, ActionData } from './$types'

  let { data, form }: { data: PageData; form: ActionData } = $props()

  let password = $state('')
  let confirm = $state('')
  let submitting = $state(false)
</script>

<svelte:head>
  <title>Account settings — Jottem</title>
</svelte:head>

<div class="account container">
  <header class="account__header">
    <h1>Account settings</h1>
  </header>

  <!-- ── Password section ─────────────────────────────── -->
  <section class="card">
    <h2 class="card__title">Password</h2>
    <p class="panel__subheading">Signed in as {data.email}.</p>
    <form
      method="POST"
      action="?/updatePassword"
      use:enhance={() => {
        submitting = true
        return async ({ update }) => {
          submitting = false
          password = ''
          confirm = ''
          await update()
        }
      }}
    >
      <Input
        label="New password"
        name="password"
        autocomplete="new-password"
        type="password"
        bind:value={password}
        required
        placeholder="Min. 10 characters"
      />
      <Input
        label="Confirm new password"
        name="confirm"
        autocomplete="new-password"
        type="password"
        bind:value={confirm}
        required
        placeholder="••••••••"
      />

      {#if form?.passwordError}
        <p class="form-error" role="alert">{form.passwordError}</p>
      {/if}

      {#if form?.passwordSuccess}
        <p class="form-success" role="status">Password updated.</p>
      {/if}

      <div class="card__actions">
        <Button type="submit" edges="soft" disabled={submitting} loading={submitting}>
          {submitting ? 'Saving…' : 'Update password'}
        </Button>
      </div>
    </form>
  </section>

  <!-- ── Cookie settings section ──────────────────────── -->
  <section class="card">
    <h2 class="card__title">Cookie settings</h2>
    <p class="panel__subheading">
      Control which cookies run on this site — see our <a href={resolve('/cookie-policy')}>cookie policy</a>
      for details.
    </p>
    <div class="card__actions">
      <Button type="button" edges="soft" variant="secondary" onclick={openCookieSettings}>
        Manage cookie settings
      </Button>
    </div>
  </section>

  <!-- ── Sign out section ─────────────────────────────── -->
  <section class="card">
    <h2 class="card__title">Sign out</h2>
    <p class="panel__subheading">End your session on this device.</p>
    <form method="POST" action={resolve('/signout')} use:enhance>
      <div class="card__actions">
        <Button type="submit" edges="soft" variant="secondary">Sign out</Button>
      </div>
    </form>
  </section>
</div>

<style>
  .account {
    max-width: 560px;
    padding-top: var(--space-8);
    padding-bottom: var(--space-8);
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
  }

  .account__header h1 {
    font-size: var(--font-size-2xl);
    font-weight: 700;
  }

  .card {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: var(--space-6) var(--space-8);
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .card__title {
    font-size: var(--font-size-xs);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--color-text-muted);
  }

  .card__actions {
    border-top: 1px solid var(--color-border);
    padding-top: var(--space-4);
  }

  .panel__subheading {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
  }

  .form-error {
    font-size: var(--font-size-sm);
    color: var(--color-error);
    padding: var(--space-3) var(--space-4);
    background: color-mix(in srgb, var(--color-error) 8%, var(--color-surface));
    border-radius: var(--radius-md);
  }

  .form-success {
    font-size: var(--font-size-sm);
    color: var(--color-accepted-text);
    padding: var(--space-3) var(--space-4);
    background: var(--color-accepted-bg);
    border-radius: var(--radius-md);
  }
</style>
