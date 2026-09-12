<script lang="ts">
  import { resolve } from '$app/paths'

  let {
    consent = $bindable(),
    isLoggedIn = false,
    onaccept,
    onreject,
    onsave,
  }: {
    consent: { analytics: boolean; recording: boolean }
    isLoggedIn?: boolean
    onaccept: () => void
    onreject: () => void
    onsave: () => void
  } = $props()
</script>

<div class="cookie-consent" role="dialog" aria-live="polite" aria-label="Cookie preferences">
  <p class="cookie-consent__text">
    We use cookies for <strong>site analytics</strong> and <strong>product diagnostics</strong> to
    help us understand usage and improve the product. You can choose which of these run on this
    site — see our <a href={resolve('/cookie-policy')}>cookie policy</a> for details.
    {#if isLoggedIn}
      You can update this anytime under Account Settings.
    {:else}
      You can update this anytime using the "Cookie settings" link in the page footer.
    {/if}
  </p>

  <div class="cookie-consent__options">
    <label class="cookie-consent__option">
      <input type="checkbox" bind:checked={consent.analytics} />
      Site analytics
    </label>
    <label class="cookie-consent__option">
      <input type="checkbox" bind:checked={consent.recording} />
      Product diagnostics
    </label>
  </div>

  <div class="cookie-consent__actions">
  <button type="button" class="cookie-consent__btn cookie-consent__btn--primary" onclick={onaccept}>Accept all</button>
    <button type="button" class="cookie-consent__btn cookie-consent__btn--primary" onclick={onreject}>Reject all</button>
    <button type="button" class="cookie-consent__btn" onclick={onsave}>Save preferences</button>
  </div>
</div>

<style>
  /* Uses Jottem's own --color-brand-* platform tokens (fixed on :root, never
     overridden per-shop — unlike --color-primary/--color-secondary, which
     the booking page repoints to each shop's own branding) for the accent,
     since this banner is Jottem's own compliance UI, not shop-branded
     content. Background/text stay locally-scoped fixed values so the banner
     reads identically whether it's sitting over the light app-wide palette
     or the landing pages' separate dark palette. */
  .cookie-consent {
    --consent-bg: #1f1f1f;
    --consent-text: #f5f5f5;
    --consent-text-muted: #c7c7c7;
    --consent-accent: var(--color-brand-primary);

    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 1000;
    background: var(--consent-bg);
    color: var(--consent-text);
    padding: var(--space-4);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-3);
    box-shadow: var(--shadow-lg);
  }

  .cookie-consent__text {
    max-width: 720px;
    margin: 0;
    text-align: center;
    font-size: var(--font-size-sm);
    color: var(--consent-text-muted);

    a {
      color: var(--consent-accent);
    }
  }

  .cookie-consent__options {
    display: flex;
    gap: var(--space-4);
    flex-wrap: wrap;
    justify-content: center;
  }

  .cookie-consent__option {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--font-size-sm);
    cursor: pointer;
  }

  .cookie-consent__actions {
    display: flex;
    gap: var(--space-2);
    flex-wrap: wrap;
    justify-content: center;
  }

  .cookie-consent__btn {
    padding: var(--space-2) var(--space-4);
    border-radius: var(--radius-md);
    border: 1px solid var(--consent-text-muted);
    background: transparent;
    color: var(--consent-text);
    font-size: var(--font-size-sm);
    cursor: pointer;
    transition: var(--transition);

    &:hover {
      background: rgba(255, 255, 255, 0.1);
    }
  }

  .cookie-consent__btn--primary {
    background: var(--color-brand-primary);
    border-color: var(--color-brand-primary);
    color: var(--color-brand-text);
    font-weight: 600;

    &:hover {
      filter: brightness(0.92);
    }
  }
</style>
