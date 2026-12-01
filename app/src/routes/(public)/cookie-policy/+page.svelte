<script lang="ts">
  import { page } from '$app/stores'
  import { resolve } from '$app/paths'
  import Footer from '$lib/components/layout/Footer.svelte'
</script>

<svelte:head>
  <title>Cookie Policy — Jottem</title>
  <meta name="description" content="How Jottem uses cookies and similar technologies, and how to control them." />
  <link rel="canonical" href="{$page.url.origin}{$page.url.pathname}" />
</svelte:head>

<main class="container policy">
  <h1>Cookie Policy</h1>
  <p class="policy__placeholder-notice">
    Placeholder text — pending final review. Replace before this page is relied on for real
    compliance purposes.
  </p>

  <section class="policy__section">
    <h2>What this page covers</h2>
    <p>
      This page explains the cookies and similar technologies Jottem uses on this site, and how
      you can control them. You can change your choice at any time using the "Cookie settings"
      link in the page footer. For how we handle your personal data more generally, see our
      <a href={resolve('/privacy-policy')}>privacy policy</a>.
    </p>
  </section>

  <section class="policy__section">
    <h2>Strictly necessary</h2>
    <p>
      Cookies required for the site to function — for example, keeping you signed in and
      remembering your cookie preference itself. These are always active and cannot be switched
      off, since the site cannot work without them.
    </p>
  </section>

  <section class="policy__section">
    <h2>Site analytics</h2>
    <p>
      We use Google Analytics to understand how the site is used — pages visited, general
      location, device type — so we can improve it. This is off by default and only runs if you
      opt in.
    </p>
  </section>

  <section class="policy__section">
    <h2>Product diagnostics</h2>
    <p>
      We use Contentsquare to record anonymised sessions (clicks, scrolling, page navigation) so
      we can diagnose issues and improve the product. This is off by default and only runs if you
      opt in.
    </p>
  </section>

  <section class="policy__section">
    <h2>Changing your choice</h2>
    <p>
      Your preference is stored for around six months, after which you'll be asked again. You can
      change it at any time via the "Cookie settings" link in the page footer — or, if you're
      signed in, under Account Settings — or by clearing your browser's site data for this domain.
    </p>
  </section>
</main>

<Footer />

<style>
  .policy {
    max-width: 720px;
    padding-top: var(--space-8);
    padding-bottom: var(--space-12);
  }

  .policy__placeholder-notice {
    background: var(--color-pending-bg);
    color: var(--color-pending-text);
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-md);
    font-size: var(--font-size-sm);
    margin-bottom: var(--space-6);
  }

  .policy__section {
    margin-bottom: var(--space-6);

    h2 {
      font-size: var(--font-size-lg);
      margin-bottom: var(--space-2);
    }

    p {
      color: var(--color-text-muted);
      line-height: 1.6;
    }
  }
</style>
