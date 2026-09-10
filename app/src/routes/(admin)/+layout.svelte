
<script lang="ts">
import '../../app.css'
  import Nav from '$lib/components/layout/Nav.svelte'
  import AdminFooter from '$lib/components/layout/AdminFooter.svelte'
  let { children } = $props()
</script>

<div class="admin-shell">
  <Nav />
  <div class="admin-main">
    {@render children()}
  </div>
  <AdminFooter />
</div>

<style>
  .admin-shell {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
  }
  .admin-main {
    flex: 1;
  }
</style>
