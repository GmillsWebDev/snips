<script lang="ts">
  import { enhance } from '$app/forms'
  import { resolve } from '$app/paths'
  import { Input, Button, Turnstile } from '$lib/components/ui'
  import Footer from '$lib/components/layout/Footer.svelte'
  import { yearsAgoDateStr } from '$lib/utils/localDate'
  import type { ActionData, PageData } from './$types'

  let { data, form }: { data: PageData, form: ActionData } = $props()
  let loading = $state(false)
  let turnstileToken = $state('')

  // Native date-input hint only — the real minimum-age gate is enforced
  // server-side in +page.server.ts, since a max attribute is trivially
  // bypassed by a forged POST.
  const maxDob = yearsAgoDateStr(16)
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
      <h2 class="auth-card__section">Name</h2>
      <div class="auth-card__row">
        <Input
          block
          name="first_name"
          autocomplete="given-name"
          label="First name"
          required
          placeholder="John"
        />
        <Input
          block
          name="last_name"
          autocomplete="family-name"
          label="Last name"
          required
          placeholder="Smith"
        />
      </div>

      <h2 class="auth-card__section">Contact details</h2>
      <Input
        block
        name="email"
        autocomplete="username"
        label="Email"
        type="email"
        required
        placeholder="you@example.com"
      />

      <Input
        block
        name="phone"
        autocomplete="tel"
        label="Phone number"
        type="tel"
        required
        placeholder="07700 900123"
      />

      <h2 class="auth-card__section">Security</h2>
      <Input
        block
        name="password"
        autocomplete="new-password"
        label="Password"
        type="password"
        required
        placeholder="Min. 10 characters"
      />

      <Input
        block
        name="confirm"
        autocomplete="new-password"
        label="Confirm password"
        type="password"
        required
        placeholder="••••••••"
      />

      <h2 class="auth-card__section">Date of birth</h2>
      <p class="auth-card__hint">You must be 16 or over to create an account.</p>
      <Input
        block
        name="date_of_birth"
        autocomplete="bday"
        label="Date of birth"
        type="date"
        required
        max={maxDob}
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

    <p class="auth-card__privacy">
      We'll use your details to run your account and bookings, as explained in our
      <a href={resolve('/privacy-policy')}>privacy policy</a>.
    </p>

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
  .auth-card__form {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }
  .auth-card__row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-4);
  }
  @media (max-width: 400px) {
    .auth-card__row { grid-template-columns: 1fr; }
  }
  .auth-card__section {
    font-size: var(--font-size-sm);
    font-weight: 600;
    color: var(--color-text-muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    margin-top: var(--space-2);
    padding-top: var(--space-4);
    border-top: 1px solid var(--color-border);
  }
  .auth-card__hint {
    font-size: var(--font-size-xs);
    color: var(--color-text-subtle);
    margin-top: calc(-1 * var(--space-3));
  }
  .auth-card__privacy {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    margin-top: var(--space-4);
    text-align: center;
  }
  .auth-card__section:first-of-type {
    margin-top: 0;
    padding-top: 0;
    border-top: none;
  }
</style>