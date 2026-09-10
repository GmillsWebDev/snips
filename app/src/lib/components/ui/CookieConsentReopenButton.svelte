<script lang="ts">
  let { onclick }: { onclick: () => void } = $props()
</script>

<button type="button" class="cookie-consent__reopen" {onclick} aria-label="Open cookie settings">
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5">
    <circle cx="12" cy="12" r="9" />
    <circle cx="9" cy="9" r="1" fill="currentColor" />
    <circle cx="14" cy="8.5" r="1" fill="currentColor" />
    <circle cx="15" cy="13" r="1" fill="currentColor" />
    <circle cx="10" cy="14.5" r="1" fill="currentColor" />
  </svg>
</button>

<style>
  .cookie-consent__reopen {
    position: fixed;
    left: var(--space-4);
    bottom: var(--space-4);
    z-index: 1000;
    width: 3rem;
    height: 3rem;
    border-radius: var(--radius-full);
    border: none;
    background: #1f1f1f;
    color: #f5f5f5;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    box-shadow: var(--shadow-md);
    transition: var(--transition);

    &:hover {
      transform: scale(1.08);
    }
  }
</style>
