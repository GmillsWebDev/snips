<script lang="ts">
  import { resolve } from '$app/paths'
  import Footer from '$lib/components/layout/Footer.svelte'
</script>

<svelte:head>
  <title>Check your email — Jottem</title>
</svelte:head>

<div class="auth-page-shell">
<div class="auth-page container">
  <div class="auth-card">
    <div class="auth-card__header">
      <h1>Check your email</h1>
      <p>
        We've sent you a confirmation link. Please check your inbox and
        click the link to activate your account.
      </p>
    </div>
    <a href={resolve('/login')}>Back to login</a>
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