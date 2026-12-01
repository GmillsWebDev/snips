<script lang="ts">
  import { page } from '$app/stores'
  import { resolve } from '$app/paths'
  import Footer from '$lib/components/layout/Footer.svelte'

  // Placeholder copy, not legally reviewed — see the notice rendered below.
  // Anything in [TO CONFIRM] brackets is a fact only the business can supply.
  const LAST_UPDATED = '1 December 2026'
</script>

<svelte:head>
  <title>Privacy Policy — Jottem</title>
  <meta name="description" content="What personal data Jottem collects, why, who it's shared with, and your rights over it." />
  <link rel="canonical" href="{$page.url.origin}{$page.url.pathname}" />
</svelte:head>

<main class="container policy">
  <h1>Privacy Policy</h1>
  <p class="policy__updated">Last updated: {LAST_UPDATED}</p>
  <p class="policy__placeholder-notice">
    Placeholder text — pending legal review. Items marked [TO CONFIRM] still need real details.
    Replace before this page is relied on for real compliance purposes.
  </p>

  <section class="policy__section">
    <h2>Who we are</h2>
    <p>
      Jottem is an online booking platform used by independent businesses such as barbershops.
      Jottem is operated by [TO CONFIRM: legal name of the business or sole trader], [TO CONFIRM:
      registered or trading address]. ICO registration number: [TO CONFIRM].
    </p>
    <p>
      For anything in this policy, contact us at
      <a href="mailto:info@jottem.co.uk">info@jottem.co.uk</a>.
    </p>
  </section>

  <section class="policy__section">
    <h2>Our role, and the shop's role</h2>
    <p>
      <strong>Your Jottem account</strong> (login, date of birth, phone number, preferences) is
      controlled by us. We decide how it's used, and this policy covers it fully.
    </p>
    <p>
      <strong>Your bookings with a shop</strong> (appointments, the details you give when booking,
      any notes the shop keeps, loyalty points) belong to that shop. The shop decides how to use
      that information, and we store and process it on the shop's behalf. Questions about how a
      particular shop uses your details are best sent to that shop. We'll help pass on any
      request you send to us.
    </p>
  </section>

  <section class="policy__section">
    <h2>What we collect</h2>
    <ul>
      <li><strong>Account details:</strong> your name, email address, phone number and a securely hashed password.</li>
      <li><strong>Date of birth:</strong> used only to confirm you're 16 or over when you register.</li>
      <li><strong>Home address (optional):</strong> only if you choose to add it under Account Settings. We don't use it for anything yet, and you can remove it at any time.</li>
      <li><strong>Booking details:</strong> the shop, service, date and time, any notes you add, and the booking's status.</li>
      <li><strong>Shop records:</strong> notes a shop keeps about your appointments, your loyalty points balance, and waitlist entries.</li>
      <li><strong>Reviews:</strong> ratings and comments you choose to leave for a shop. These are shown publicly on the shop's reviews page with your first name and the service you had.</li>
      <li><strong>Email preferences and history:</strong> which emails you've opted into, and a record of the booking emails we've sent you.</li>
      <li><strong>Technical data:</strong> information your browser sends when you use the site (such as IP address and device type), used for security, bot protection and fixing errors.</li>
      <li><strong>Cookies:</strong> see our <a href={resolve('/cookie-policy')}>cookie policy</a>.</li>
    </ul>
  </section>

  <section class="policy__section">
    <h2>Why we use it, and our lawful basis</h2>
    <ul>
      <li><strong>Running your account and bookings</strong> (sign-in, making and managing appointments, booking emails): necessary to provide the service you've asked for (contract).</li>
      <li><strong>Checking you're 16 or over:</strong> our legitimate interest in keeping the platform to users old enough to agree to its terms.</li>
      <li><strong>Reminder emails:</strong> sent only if you've left reminders switched on. You can turn them off at any time under Account Settings.</li>
      <li><strong>Security, bot protection and error monitoring:</strong> our legitimate interest in keeping the service safe and working.</li>
      <li><strong>Optional home address, site analytics and product diagnostics:</strong> your consent, which you can withdraw at any time.</li>
    </ul>
    <p>We don't sell your data, and we don't use it for advertising.</p>
  </section>

  <section class="policy__section">
    <h2>Who we share it with</h2>
    <p>
      <strong>The shops you book with</strong> see your name, contact details and booking
      details for their own appointments. They never see your date of birth or home address.
    </p>
    <p>We also use trusted service providers who process data for us under contract:</p>
    <ul>
      <li><strong>Supabase:</strong> database and account sign-in.</li>
      <li><strong>Netlify:</strong> website hosting.</li>
      <li><strong>Resend:</strong> sending booking emails.</li>
      <li><strong>Cloudflare:</strong> bot protection (Turnstile) and image storage.</li>
      <li><strong>Sentry:</strong> error monitoring.</li>
      <li><strong>postcodes.io:</strong> checking a postcode exists when you save an address. Only the postcode is sent.</li>
      <li><strong>Google Analytics and Contentsquare:</strong> only if you opt in through cookie settings.</li>
    </ul>
    <p>
      Some of these providers are based in, or store data in, the United States. Where data
      leaves the UK, it's protected by the UK's adequacy regulations (including the UK–US data
      bridge) or the ICO's approved transfer agreements. [TO CONFIRM: hosting regions for each
      provider.]
    </p>
  </section>

  <section class="policy__section">
    <h2>How long we keep it</h2>
    <ul>
      <li><strong>Your account:</strong> until you ask us to delete it. [TO CONFIRM: whether inactive accounts are removed after a set period.]</li>
      <li><strong>Booking records:</strong> [TO CONFIRM: retention period, for example 6 years for accounting purposes, or as set by each shop].</li>
      <li><strong>Email history:</strong> [TO CONFIRM].</li>
      <li><strong>Error and security logs:</strong> kept for a limited period by our providers, typically up to 90 days. [TO CONFIRM.]</li>
    </ul>
  </section>

  <section class="policy__section">
    <h2>Your rights</h2>
    <p>Under UK data protection law you have the right to:</p>
    <ul>
      <li>ask for a copy of the personal data we hold about you</li>
      <li>have inaccurate data corrected (most of it you can edit yourself under Account Settings)</li>
      <li>have your data deleted</li>
      <li>restrict or object to how we use it</li>
      <li>receive your data in a portable format</li>
      <li>withdraw consent at any time, where we rely on it</li>
    </ul>
    <p>
      To use any of these rights, including deleting your account, email
      <a href="mailto:info@jottem.co.uk">info@jottem.co.uk</a>. We'll respond within one month.
      Deleting your account removes your login and profile. The records each shop holds about
      your past appointments are theirs, so we'll pass your request on to them too.
    </p>
    <p>
      If you're unhappy with how we've handled your data, you can complain to the Information
      Commissioner's Office at <a href="https://ico.org.uk/make-a-complaint/" rel="external">ico.org.uk</a>.
      We'd appreciate the chance to put things right first.
    </p>
  </section>

  <section class="policy__section">
    <h2>Children</h2>
    <p>
      You must be 16 or over to create a Jottem account. We don't knowingly collect data from
      anyone younger. If you believe a child has registered, contact us and we'll delete the account.
    </p>
  </section>

  <section class="policy__section">
    <h2>Changes to this policy</h2>
    <p>
      If we make significant changes, we'll update the date at the top of this page and, where
      appropriate, let you know by email.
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

  .policy__updated {
    font-size: var(--font-size-sm);
    color: var(--color-text-subtle);
    margin-top: var(--space-1);
    margin-bottom: var(--space-4);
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

    p,
    li {
      color: var(--color-text-muted);
      line-height: 1.6;
    }

    p + p,
    ul + p,
    p + ul {
      margin-top: var(--space-3);
    }

    ul {
      padding-left: var(--space-6);
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
    }
  }
</style>
