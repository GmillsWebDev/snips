<script lang="ts">
  import { openCookieSettings } from '$lib/utils/cookieSettings'

  const year = new Date().getFullYear()
</script>

<footer class="site-footer">
  <div class="site-footer__container container">
    <span class="site-footer__copy">&copy; {year} Jottem. All rights reserved.</span>
    <button type="button" class="site-footer__link" onclick={openCookieSettings}>Cookie settings</button>
  </div>
</footer>

<style>
  .site-footer {
    width: 100%;
    border-top: 1px solid var(--color-border);
    padding: var(--space-4) 0;
    margin-top: auto;
  }

  .site-footer__container {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    margin-top: 0;
    margin-bottom: 0;
  }

  .site-footer__copy {
    font-size: var(--font-size-xs);
    color: var(--color-text-subtle);
  }

  .site-footer__link {
    background: none;
    border: none;
    padding: 0;
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 2px;
    transition: var(--transition);

    &:hover {
      color: var(--color-text);
    }
  }
</style>
