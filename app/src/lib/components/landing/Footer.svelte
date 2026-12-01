<script lang="ts">
  import { resolve } from '$app/paths'
  import { openCookieSettings } from '$lib/utils/cookieSettings'

  const year = new Date().getFullYear()
</script>

<footer class="footer">
  <div class="footer__container container">
    <span class="footer__brand">Jottem</span>
    <span class="footer__copy">&copy; {year} Jottem. All rights reserved.</span>
    <a href="mailto:info@jottem.co.uk" class="footer__contact">info@jottem.co.uk</a>
    <a href={resolve('/privacy-policy')} class="footer__contact">Privacy policy</a>
    <button type="button" class="footer__contact footer__cookie-btn" onclick={openCookieSettings}>Cookie settings</button>
  </div>
</footer>

<style>
  .footer {
    width: 100%;
    background: var(--color-brand-background);
    border-top: 1px solid color-mix(in srgb, var(--color-brand-text) 12%, transparent);
    padding: var(--space-6) 0;
  }

  .footer__container {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .footer__brand {
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    font-size: var(--font-size-sm);
    color: var(--color-brand-text);
  }

  .footer__copy {
    font-size: var(--font-size-xs);
    color: var(--color-brand-subtext);
  }

  .footer__contact {
    font-size: var(--font-size-xs);
    color: var(--color-brand-subtext);
    text-decoration: none;
    transition: color 0.2s;

    &:hover {
      color: var(--color-brand-text);
    }
  }

  .footer__cookie-btn {
    background: none;
    border: none;
    padding: 0;
    cursor: pointer;
    font-family: inherit;
  }

  @media (max-width: 480px) {
    .footer__container {
      flex-direction: column;
      text-align: center;
    }
  }
</style>
