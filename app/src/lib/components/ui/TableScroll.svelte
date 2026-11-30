<script lang="ts">
  import type { Snippet } from 'svelte'

  let {
    label,
    bordered = true,
    children,
  }: {
    label: string
    bordered?: boolean
    children: Snippet
  } = $props()
</script>

<!--
  Horizontally scrollable wrapper for wide tables. A scroll container must be keyboard-
  focusable or keyboard-only users can't scroll it at all (WCAG 2.1.1; axe's
  scrollable-region-focusable rule), and a focusable region needs a role and an accessible
  name so screen readers announce what it is when it receives focus. Svelte's generic
  a11y_no_noninteractive_tabindex rule doesn't know about this case, hence the ignore.
-->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="table-scroll" class:table-scroll--bordered={bordered} role="region" tabindex="0" aria-label={label}>
  {@render children()}
</div>

<style>
  .table-scroll {
    overflow-x: auto;

    &:focus-visible {
      outline: 3px solid var(--color-primary);
      outline-offset: 2px;
    }
  }

  .table-scroll--bordered {
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
  }
</style>
