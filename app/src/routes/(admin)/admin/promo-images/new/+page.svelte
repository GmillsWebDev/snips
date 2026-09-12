<script lang="ts">
  import { enhance } from '$app/forms'
  import { goto } from '$app/navigation'
  import { resolve } from '$app/paths'
  import Button from '$lib/components/ui/Button.svelte'
  import { uploadImage } from '$lib/utils/uploadToR2'
  import { MAX_UPLOAD_SIZE_BYTES, formatBytesAsMb } from '$lib/utils/media'
  import type { PageData, ActionData } from './$types'

  let { data, form }: { data: PageData; form: ActionData } = $props()

  let submitting = $state(false)
  let uploading = $state(false)
  let uploadError = $state('')
  let imageUrl = $state('')

  async function handleFileChange(event: Event) {
    const input = event.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return

    uploadError = ''
    uploading = true
    try {
      imageUrl = await uploadImage(file, 'promo')
    } catch (err) {
      uploadError = err instanceof Error ? err.message : 'Upload failed. Please try again.'
      imageUrl = ''
    } finally {
      uploading = false
    }
  }
</script>

<svelte:head>
  <title>Add promo image — Jottem Admin</title>
</svelte:head>

<div class="form-page">
  <header class="form-page__header">
    <h1>Add promo image</h1>
    <a href={resolve('/admin/promo-images')} class="back-link">← Back to promo images</a>
  </header>

  <form
    method="post"
    action="?/create"
    class="form-card"
    use:enhance={() => {
      submitting = true
      return async ({ update }) => { await update(); submitting = false }
    }}
  >
    {#if form?.error}
      <div class="form-error">{form.error}</div>
    {/if}

    <input type="hidden" name="image_url" value={imageUrl} />
    <input type="hidden" name="display_order" value={data.defaultOrder} />

    <div class="field">
      <label for="image" class="field__label">Image *</label>
      <input
        id="image"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        disabled={uploading}
        onchange={handleFileChange}
      />
      <p class="field__hint">
        PNG, JPEG or WEBP — up to {formatBytesAsMb(MAX_UPLOAD_SIZE_BYTES.promo)}
      </p>
      {#if uploading}
        <span class="field__hint">Uploading…</span>
      {/if}
      {#if uploadError}
        <p class="field__error">{uploadError}</p>
      {/if}
      {#if imageUrl}
        <img src={imageUrl} alt="Preview" class="field__preview" />
      {/if}
    </div>

    <div class="form-actions">
      <Button variant="secondary" edges="soft" onclick={() => goto(resolve('/admin/promo-images'))}>Cancel</Button>
      <Button type="submit" variant="primary" edges="soft" disabled={submitting || uploading || !imageUrl} loading={submitting}>
        {submitting ? 'Saving…' : 'Add image'}
      </Button>
    </div>
  </form>
</div>

<style>
  .form-page {
    max-width: 560px;
    margin: 0 auto;
    padding: var(--space-8) var(--space-4);
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
  }

  .form-page__header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-4);
    flex-wrap: wrap;
  }

  .form-page__header h1 {
    font-size: var(--font-size-2xl);
    font-weight: 700;
  }

  .back-link {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    text-decoration: none;
    transition: var(--transition);

    &:hover { color: var(--color-text); }
  }

  .form-card {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: var(--space-6);
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
  }

  .form-error {
    padding: var(--space-3) var(--space-4);
    background: var(--color-rejected-bg);
    color: var(--color-rejected-text);
    border-radius: var(--radius-md);
    font-size: var(--font-size-sm);
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .field__label {
    font-size: var(--font-size-sm);
    font-weight: 500;
    color: var(--color-text);
  }

  .field__hint {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
  }

  .field__error {
    font-size: var(--font-size-xs);
    color: var(--color-rejected-text);
  }

  .field__preview {
    max-width: 100%;
    max-height: 240px;
    object-fit: contain;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    padding: var(--space-2);
    background: var(--color-bg);
  }

  .form-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-3);
    padding-top: var(--space-4);
    border-top: 1px solid var(--color-border);
  }

  .form-actions :global(.btn) {
    margin: 0;
  }
</style>
