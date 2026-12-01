<script lang="ts">
  import { resolve } from '$app/paths'
  import { openCookieSettings } from '$lib/utils/cookieSettings'
</script>

<!-- Deliberately minimal — admins see this on every page load, unlike a
     customer passing through once. A slim, muted line rather than the fuller
     customer-facing footer. -->
<footer class="admin-footer">
  <a href={resolve('/privacy-policy')} class="admin-footer__link">Privacy policy</a>
  <button type="button" class="admin-footer__link" onclick={openCookieSettings}>Cookie settings</button>
</footer>

<style>
  .admin-footer {
    padding: var(--space-2) var(--space-6);
    text-align: right;
  }

  .admin-footer__link {
    background: none;
    border: none;
    padding: 0;
    font-size: var(--font-size-xs);
    color: var(--color-text-subtle);
    cursor: pointer;
    text-decoration: none;
    margin-left: var(--space-4);

    &:hover {
      color: var(--color-text-muted);
    }
  }
</style>
