<script lang="ts">
  import { enhance } from '$app/forms'
  import { resolve } from '$app/paths'
  import Modal from '$lib/components/ui/Modal.svelte'
  import type { PageData } from './$types'

  let { data }: { data: PageData } = $props()

  let reordering = $state<string | null>(null)
  let toggling = $state<string | null>(null)
  let deleteTargetId = $state<string | null>(null)
  let deleting = $state(false)
</script>

<svelte:head>
  <title>Promo images — Jottem Admin</title>
</svelte:head>

<div class="promo-page">
  <header class="promo-page__header">
    <h1>Promo images</h1>
    <a href={resolve('/admin/promo-images/new')} class="add-btn">Add image</a>
  </header>

  <p class="promo-page__hint">Up to 10 active images shown on your public booking page. Reorder, deactivate or delete below.</p>

  {#if data.images.length === 0}
    <div class="empty-state">
      <p class="empty-state__message">No promo images yet.</p>
      <p class="empty-state__hint">Add a few photos to showcase your shop on your booking page.</p>
    </div>
  {:else}
    <div class="promo-grid">
      {#each data.images as image, index (image.id)}
        <div class="promo-card" class:promo-card--inactive={!image.is_active}>
          <img src={image.image_url} alt="" class="promo-card__image" />

          <div class="promo-card__body">
            <span class="status-badge status-badge--{image.is_active ? 'active' : 'inactive'}">
              {image.is_active ? 'Active' : 'Inactive'}
            </span>

            <div class="promo-card__actions">
              <div class="reorder">
                <form
                  method="post"
                  action="?/reorder"
                  use:enhance={() => {
                    reordering = `${image.id}-up`
                    return async ({ update }) => { await update(); reordering = null }
                  }}
                >
                  <input type="hidden" name="imageId" value={image.id} />
                  <input type="hidden" name="direction" value="up" />
                  <button type="submit" class="reorder-btn" disabled={index === 0 || reordering !== null} aria-label="Move up">↑</button>
                </form>
                <form
                  method="post"
                  action="?/reorder"
                  use:enhance={() => {
                    reordering = `${image.id}-down`
                    return async ({ update }) => { await update(); reordering = null }
                  }}
                >
                  <input type="hidden" name="imageId" value={image.id} />
                  <input type="hidden" name="direction" value="down" />
                  <button type="submit" class="reorder-btn" disabled={index === data.images.length - 1 || reordering !== null} aria-label="Move down">↓</button>
                </form>
              </div>

              <form
                method="post"
                action="?/toggleActive"
                use:enhance={() => {
                  toggling = image.id
                  return async ({ update }) => { await update(); toggling = null }
                }}
              >
                <input type="hidden" name="imageId" value={image.id} />
                <button type="submit" class="action-btn" disabled={toggling !== null}>
                  {image.is_active ? 'Deactivate' : 'Activate'}
                </button>
              </form>

              <button type="button" class="action-btn action-btn--danger" onclick={() => deleteTargetId = image.id}>
                Delete
              </button>
            </div>
          </div>
        </div>
      {/each}
    </div>
  {/if}

  <Modal open={deleteTargetId !== null} title="Delete promo image" onclose={() => { if (!deleting) deleteTargetId = null }}>
    <div class="delete-confirm">
      <p class="delete-confirm__instruction">This will permanently delete this promo image.</p>
      <form
        method="post"
        action="?/delete"
        use:enhance={() => {
          deleting = true
          return async ({ update }) => { await update(); deleting = false; deleteTargetId = null }
        }}
      >
        <input type="hidden" name="imageId" value={deleteTargetId} />
        <div class="delete-confirm__actions">
          <button type="button" class="action-btn" onclick={() => deleteTargetId = null} disabled={deleting}>Cancel</button>
          <button type="submit" class="action-btn action-btn--danger" disabled={deleting}>
            {deleting ? 'Deleting…' : 'Confirm delete'}
          </button>
        </div>
      </form>
    </div>
  </Modal>
</div>

<style>
  .promo-page {
    max-width: 960px;
    margin: 0 auto;
    padding: var(--space-8) var(--space-4);
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .promo-page__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
  }

  .promo-page__header h1 {
    font-size: var(--font-size-2xl);
    font-weight: 700;
  }

  .promo-page__hint {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .add-btn {
    display: inline-flex;
    align-items: center;
    font-size: var(--font-size-sm);
    font-weight: 500;
    color: var(--color-on-primary, #fff);
    background: var(--color-primary);
    text-decoration: none;
    padding: var(--space-2) var(--space-4);
    border-radius: var(--radius-md);
    transition: var(--transition);

    &:hover {
      background: var(--color-primary-hover);
    }
  }

  .empty-state {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: var(--space-12) var(--space-8);
    text-align: center;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .empty-state__message {
    font-size: var(--font-size-lg);
    font-weight: 500;
  }

  .empty-state__hint {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .promo-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: var(--space-4);
  }

  .promo-card {
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }

  .promo-card--inactive {
    opacity: 0.6;
  }

  .promo-card__image {
    width: 100%;
    height: 140px;
    object-fit: cover;
    background: var(--color-bg);
  }

  .promo-card__body {
    padding: var(--space-3);
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .status-badge {
    display: inline-flex;
    align-items: center;
    align-self: flex-start;
    padding: 2px var(--space-2);
    border-radius: var(--radius-full);
    font-size: var(--font-size-xs);
    font-weight: 500;
  }

  .status-badge--active {
    background: var(--color-accepted-bg);
    color: var(--color-accepted-text);
  }

  .status-badge--inactive {
    background: var(--color-cancelled-bg);
    color: var(--color-cancelled-text);
  }

  .promo-card__actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .reorder {
    display: flex;
    gap: var(--space-1);
  }

  .reorder-btn {
    width: 1.75rem;
    height: 1.75rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    background: none;
    color: var(--color-text-muted);
    font-size: var(--font-size-xs);
    cursor: pointer;
    transition: var(--transition);

    &:hover:not(:disabled) {
      border-color: var(--color-text-subtle);
      color: var(--color-text);
      background: var(--color-surface-hover);
    }

    &:disabled {
      opacity: 0.3;
      cursor: default;
    }
  }

  .action-btn {
    display: inline-flex;
    align-items: center;
    font-size: var(--font-size-xs);
    font-weight: 500;
    color: var(--color-text-muted);
    text-decoration: none;
    padding: var(--space-1) var(--space-2);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    background: none;
    cursor: pointer;
    transition: var(--transition);

    &:hover:not(:disabled) {
      color: var(--color-text);
      border-color: var(--color-text-subtle);
      background: var(--color-surface-hover);
    }

    &:disabled {
      opacity: 0.4;
      cursor: default;
    }
  }

  .action-btn--danger:hover:not(:disabled) {
    color: var(--color-rejected-text);
    border-color: var(--color-rejected-text);
    background: var(--color-rejected-bg);
  }

  .delete-confirm {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .delete-confirm__instruction {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    line-height: 1.5;
  }

  .delete-confirm__actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
  }
</style>
