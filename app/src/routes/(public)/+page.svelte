<script lang="ts">
  import { resolve } from '$app/paths'
  import Footer from '$lib/components/landing/Footer.svelte'
</script>

<svelte:head>
  <title>Jottem — Coming Soon</title>
  <meta name="description" content="Jottem is simple appointment booking for independent professionals. Coming soon." />
  <link rel="canonical" href="https://jottem.co.uk/" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="Jottem — Coming Soon" />
  <meta property="og:description" content="Jottem is simple appointment booking for independent professionals. Coming soon." />
  <meta property="og:url" content="https://jottem.co.uk/" />
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content="Jottem — Coming Soon" />
  <meta name="twitter:description" content="Jottem is simple appointment booking for independent professionals. Coming soon." />
</svelte:head>

<div class="page">
  <header class="topbar">
    <div class="topbar__container container">
      <span class="topbar__brand">Jottem</span>
      <a href={resolve('/login')} class="topbar__signin">Sign in</a>
    </div>
  </header>

  <main class="hero">
    <div class="hero__container container">
      <span class="hero__eyebrow">Coming soon</span>
      <h1 class="hero__wordmark">Jottem</h1>
      <p class="hero__tagline">Simple appointment booking for independent professionals.</p>
      <a href="mailto:info@jottem.co.uk" class="hero__contact">Contact us</a>
    </div>
  </main>

  <Footer />
</div>

<style>
  .page {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    background: var(--color-brand-background);
    color: var(--color-brand-text);
  }

  /* ── Top bar ──────────────────────────────────────────── */
  .topbar {
    padding: var(--space-6) 0;
  }

  .topbar__container {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .topbar__brand {
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    font-size: var(--font-size-sm);
    color: var(--color-brand-text);
  }

  .topbar__signin {
    font-size: var(--font-size-sm);
    color: var(--color-brand-subtext);
    text-decoration: none;
    transition: color 0.2s;

    &:hover {
      color: var(--color-brand-text);
    }
  }

  /* ── Hero ─────────────────────────────────────────────── */
  .hero {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: var(--space-12) 0;
  }

  .hero__container {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: var(--space-4);
    max-width: 40rem;
  }

  .hero__eyebrow {
    font-size: var(--font-size-xs);
    font-weight: 600;
    letter-spacing: 0.15em;
    text-transform: uppercase;
    color: var(--color-brand-secondary);
    padding: var(--space-1) var(--space-3);
    border: 1px solid var(--color-brand-secondary);
    border-radius: 999px;
  }

  .hero__wordmark {
    font-size: clamp(2.5rem, 8vw, 4.5rem);
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--color-brand-text);
    margin: 0;
  }

  .hero__tagline {
    font-size: var(--font-size-lg);
    color: var(--color-brand-subtext);
    max-width: 30rem;
    margin: 0;
  }

  .hero__contact {
    display: inline-block;
    margin-top: var(--space-4);
    padding: var(--space-3) var(--space-6);
    background: var(--color-brand-primary);
    color: var(--color-brand-text);
    border-radius: var(--space-1);
    text-decoration: none;
    font-weight: 500;
    transition: background-color 0.2s;

    &:hover {
      background: var(--color-brand-primary-hover);
    }
  }
</style>
