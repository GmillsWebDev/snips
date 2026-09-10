<script lang="ts">
  import type { Snippet } from 'svelte'

  let {
    title,
    subdesc = null,
    id = undefined,
    open = false,
    enabled = null,
    headerExtra = null,
    children,
  }: {
    title: string
    subdesc?: string | null
    id?: string
    open?: boolean
    enabled?: boolean | null
    headerExtra?: Snippet | null
    children: Snippet
  } = $props()
</script>

<!--
  Native <details>/<summary> rather than a hand-rolled JS accordion — free
  keyboard support (Enter/Space to toggle, focusable by default), and
  browsers already auto-expand a closed <details> when an in-page anchor
  link targets an element inside it (e.g. LoyaltyPoints' "Tier emails"
  status pill linking to #notifications), which a custom component would
  have to reimplement by hand.
-->
<details class="settings-section" {id} {open}>
  <summary class="settings-section__title">
    <span class="settings-section__title-row">
      <span class="settings-section__title-text">{title}</span>
      {#if headerExtra}
        {@render headerExtra()}
      {/if}
    </span>
    <span class="settings-section__status-row">
      {#if enabled !== null}
        <span
          class="settings-section__status-dot"
          class:settings-section__status-dot--on={enabled}
          title={enabled ? 'Enabled' : 'Disabled'}
          aria-label={enabled ? 'Enabled' : 'Disabled'}
        ></span>
      {/if}
      <svg class="settings-section__chevron" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </span>
  </summary>

  {#if subdesc}
    <p class="settings-section__subdesc">{subdesc}</p>
  {/if}

  <div class="settings-section__body">
    {@render children()}
  </div>
</details>

<style>
  .settings-section {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: var(--space-6);
  }

  .settings-section__title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
    cursor: pointer;
    list-style: none;
    user-select: none;

    &::-webkit-details-marker {
      display: none;
    }
  }

  .settings-section__title-row {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-width: 0;
  }

  .settings-section__title-text {
    font-size: var(--font-size-xs);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--color-text-muted);
  }

  .settings-section__status-row {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    flex-shrink: 0;
  }

  .settings-section__status-dot {
    width: 8px;
    height: 8px;
    border-radius: var(--radius-full);
    background: var(--color-rejected-text);
    flex-shrink: 0;
  }

  .settings-section__status-dot--on {
    background: var(--color-accepted-text);
  }

  .settings-section__chevron {
    color: var(--color-text-muted);
    flex-shrink: 0;
    transition: transform var(--transition);
  }

  .settings-section[open] > .settings-section__title .settings-section__chevron {
    transform: rotate(180deg);
  }

  .settings-section__subdesc {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    line-height: 1.4;
    margin-top: var(--space-2);
  }

  .settings-section__body {
    margin-top: var(--space-4);
  }
</style>
