<script lang="ts">
  import Footer from '$lib/components/layout/Footer.svelte'
  let { children } = $props()
</script>

<div class="customer-shell">
  <div class="customer-main">
    {@render children()}
  </div>
  <Footer />
</div>

<style>
  .customer-shell {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
  }

  .customer-main {
    flex: 1;
  }
</style>
