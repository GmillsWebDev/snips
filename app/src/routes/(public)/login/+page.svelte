<script lang="ts">
  import { enhance } from '$app/forms'
  import { resolve } from '$app/paths'
  import { Input, Button, Turnstile } from '$lib/components/ui'
  import Footer from '$lib/components/layout/Footer.svelte'
  import type { ActionData, PageData } from './$types'

  let { data, form }: { data: PageData, form: ActionData } = $props()
  let loading = $state(false)
  let turnstileToken = $state('')
</script>

<svelte:head>
  <title>Login — Jottem</title>
</svelte:head>

<div class="auth-page-shell">
<div class="auth-page container">
  <div class="auth-card">
    <div class="auth-card__header">
      <h1>Welcome back</h1>
      <p>Sign in to your account</p>
    </div>

    {#if form?.error}
      <div class="auth-card__error">
        {form.error}
      </div>
    {:else if data.expired}
      <div class="auth-card__error">That invite link has expired or already been used. Please contact us for a new one.</div>
    {/if}

    <form
      method="POST"
      use:enhance={() => {
        loading = true
        return async ({ update }) => {
          loading = false
          // Turnstile tokens are single-use — clear it so a failed submit can't
          // silently retry with the already-consumed token before the widget
          // (remounted below via {#key form}) has issued a fresh one.
          turnstileToken = ''
          await update()
        }
      }}
      class="auth-card__form"
    >
      <Input
        name="email"
        autocomplete="username"
        label="Email"
        type="email"
        required
        placeholder="you@example.com"
      />

      <Input
        name="password"
        autocomplete="current-password"
        label="Password"
        type="password"
        required
        placeholder="••••••••"
      />

      <a href={resolve('/forgot-password')} class="auth-card__forgot">
        Forgot your password?
      </a>

      {#if data.turnstileEnabled}
        {#key form}
          <Turnstile siteKey={data.turnstileSiteKey} bind:token={turnstileToken} />
        {/key}
      {/if}

      <Button type="submit" {loading} disabled={loading || (data.turnstileEnabled && !turnstileToken)}>
        Sign in
      </Button>
    </form>

    <p class="auth-card__footer">
      Don't have an account? <a href={resolve('/register')}>Create one</a>
    </p>
  </div>
</div>
  <Footer />
</div>

<style>
  .auth-page-shell {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
  }
  .auth-page {
    flex: 1;
    display: flex;
    justify-content: center;
  }
  .auth-card__forgot {
    display: block;
    font-size: 0.75rem;
   }

  .auth-card__error{
    padding: 0.5rem;
    border: 1px solid var(--color-error);
    color: var(--color-error);
    border-radius: 0.25rem;
    margin-top: var(--space-2);
  }
</style>