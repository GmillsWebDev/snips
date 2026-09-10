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
  <title>Create Account — Jottem</title>
</svelte:head>

<div class="auth-page-shell">
<div class="auth-page container">
  <div class="auth-card">
    <div class="auth-card__header">
      <h1>Create account</h1>
      <p>Get started with Jottem</p>
    </div>

    {#if form?.error}
      <div class="auth-card__error">
        {form.error}
      </div>
    {:else if data.expired}
      <div class="auth-card__error">That confirmation link had expired or already been used. Please sign up again.</div>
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
        name="first_name"
        label="First name"
        required
        placeholder="John"
        />

        <Input
        name="last_name"
        label="Last name"
        required
        placeholder="Smith"
        />

      <Input
        name="email"
        label="Email"
        type="email"
        required
        placeholder="you@example.com"
      />

      <Input
        name="password"
        label="Password"
        type="password"
        required
        placeholder="Min. 10 characters"
      />

      <Input
        name="confirm"
        label="Confirm password"
        type="password"
        required
        placeholder="••••••••"
      />

      {#if data.turnstileEnabled}
        {#key form}
          <Turnstile siteKey={data.turnstileSiteKey} bind:token={turnstileToken} />
        {/key}
      {/if}

      <Button type="submit" {loading} disabled={loading || (data.turnstileEnabled && !turnstileToken)}>
        Create account
      </Button>
    </form>

    <p class="auth-card__footer">
      Already have an account? <a href={resolve('/login')}>Sign in</a>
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
</style>