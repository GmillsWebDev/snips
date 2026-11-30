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
  <title>Reset Password — Jottem</title>
</svelte:head>

<div class="auth-page-shell">
<div class="auth-page container">
  <div class="auth-card">
    {#if form?.success}
      <div class="auth-card__header">
        <h1>Check your email</h1>
        <p>We've sent a password reset link to your inbox.</p>
      </div>
      <a href={resolve('/login')}>Back to login</a>
    {:else}
      <div class="auth-card__header">
        <h1>Forgot password?</h1>
        <p>Enter your email and we'll send you a reset link.</p>
      </div>

      {#if form?.error}
        <div class="auth-card__error">{form.error}</div>
      {:else if data.expired}
        <div class="auth-card__error">That reset link had expired or already been used. Enter your email to get a new one.</div>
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

        {#if data.turnstileEnabled}
          {#key form}
            <Turnstile siteKey={data.turnstileSiteKey} bind:token={turnstileToken} />
          {/key}
        {/if}

        <Button type="submit" {loading} disabled={loading || (data.turnstileEnabled && !turnstileToken)}>
          Send reset link
        </Button>
      </form>

      <a href={resolve('/login')} class="auth-card__footer">Back to login</a>
    {/if}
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
</style>