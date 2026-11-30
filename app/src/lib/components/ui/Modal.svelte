<script lang="ts">
  import { tick } from 'svelte'
  import type { Snippet } from 'svelte'
  import { dialogLightDismiss } from '$lib/utils/dialogLightDismiss'

  let {
    open = false,
    title = '',
    onclose,
    children
  }: {
    open?: boolean
    title?: string
    onclose?: () => void
    children: Snippet
  } = $props()

  const titleId = `modal-title-${Math.random().toString(36).slice(2, 10)}`
  let dialogEl: HTMLDialogElement | null = $state(null)

  // The parent owns `open`. Sync it onto the native <dialog> via showModal()/close() —
  // showModal() gives us focus containment, an inert page behind, Esc/back-gesture
  // close and focus return to the opener for free (no role/aria-modal/key listeners).
  $effect(() => {
    const shouldOpen = open
    const el = dialogEl
    if (!el) return
    if (shouldOpen && !el.open) el.showModal()
    else if (!shouldOpen && el.open) el.close()
  })

  // Esc / back gesture / light dismiss: don't let the browser close it on its own — ask
  // the parent instead, which may veto (e.g. while a delete request is in flight).
  function handleCancel(e: Event) {
    e.preventDefault()
    onclose?.()
  }

  // Browsers can skip `cancel` on a repeated Esc without user activation and close anyway.
  // If that happens while the parent still wants it open, tell the parent, then reopen if
  // it vetoed so the DOM never drifts from `open`.
  async function handleClose() {
    if (!open) return
    onclose?.()
    await tick()
    if (open && dialogEl && !dialogEl.open) dialogEl.showModal()
  }
</script>

<dialog
  bind:this={dialogEl}
  class="modal"
  closedby="any"
  use:dialogLightDismiss={() => onclose?.()}
  aria-labelledby={title ? titleId : undefined}
  aria-label={title ? undefined : 'Dialog'}
  oncancel={handleCancel}
  onclose={handleClose}
>
  {#if open}
    {#if title}
      <div class="modal__header">
        <h1 class="modal__title" id={titleId}>{title}</h1>
        <button type="button" class="modal__close" onclick={() => onclose?.()} aria-label="Close">✕</button>
      </div>
    {/if}
    <div class="modal__body">
      {@render children()}
    </div>
  {/if}
</dialog>

<style>
  .modal {
    width: 90%;
    max-width: 800px;
    /* Re-assert the UA's centring: app.css's global margin reset otherwise pins the
       dialog to the top-left corner. */
    margin: auto;
    padding: var(--space-4);
    border: 1px solid var(--color-grey);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-lg);
    background-color: var(--color-surface);
    color: var(--color-text);
    /* Stop scroll gestures inside the dialog chaining to the page behind. */
    overscroll-behavior: contain;

    &::backdrop {
      background-color: var(--color-overlay);
      /* ::backdrop isn't a scroll container by default, so it would ignore overscroll-behavior. */
      overflow: hidden;
      overscroll-behavior: contain;
    }
  }

  .modal__header {
    position: relative;
  }

  .modal__title {
    margin: 0 var(--space-8) var(--space-4) 0;
    font-size: var(--font-size-xl);
  }

  .modal__close {
    position: absolute;
    top: 0;
    right: 0;
    padding: var(--space-1) var(--space-2);
    background: none;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    font-size: var(--font-size-xl);
    cursor: pointer;

    &:hover {
      border-color: var(--color-grey);
    }
  }
</style>
