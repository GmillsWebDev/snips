<script lang="ts">
  import { tick } from 'svelte'
  import { enhance } from '$app/forms'
  import Button from '$lib/components/ui/Button.svelte'
  import ColourRow from '$lib/components/admin/ColourRow.svelte'
  import { getContrastRatio, getContrastRating } from '$lib/utils/contrast'
  import { uploadImage } from '$lib/utils/uploadToR2'
  import { MAX_UPLOAD_SIZE_BYTES, formatBytesAsMb } from '$lib/utils/media'
  import SettingsSection from '$lib/components/admin/settings/SettingsSection.svelte'

  type ClientBranding = {
    id: string
    color_primary: string
    color_secondary: string
    color_on_primary: string
    color_on_secondary: string
    logo_url: string | null
  }

  type BrandingForm = {
    brandingErrors?: {
      form?: string
      color_primary?: string
      color_secondary?: string
      color_on_primary?: string
      color_on_secondary?: string
    }
    logoErrors?: {
      form?: string
    }
  }

  let {
    branding,
    form,
  }: {
    branding: ClientBranding
    form?: BrandingForm | null
  } = $props()

  let brandingSubmitting = $state(false)

  // The $effect below re-syncs all eight of these on every change to `branding`
  // (e.g. after a same-route form-action revalidation), so these initializers only
  // ever supply the very first render's value — each needs its own ignore comment,
  // since an ignore comment only applies to the one statement directly following it.
  // svelte-ignore state_referenced_locally
  let pickerPrimary      = $state(branding.color_primary)
  // svelte-ignore state_referenced_locally
  let hexPrimary         = $state(branding.color_primary.slice(1))
  // svelte-ignore state_referenced_locally
  let pickerSecondary    = $state(branding.color_secondary)
  // svelte-ignore state_referenced_locally
  let hexSecondary       = $state(branding.color_secondary.slice(1))
  // svelte-ignore state_referenced_locally
  let pickerOnPrimary    = $state(branding.color_on_primary)
  // svelte-ignore state_referenced_locally
  let hexOnPrimary       = $state(branding.color_on_primary.slice(1))
  // svelte-ignore state_referenced_locally
  let pickerOnSecondary  = $state(branding.color_on_secondary)
  // svelte-ignore state_referenced_locally
  let hexOnSecondary     = $state(branding.color_on_secondary.slice(1))

  let showContrastWarning = $state(false)
  let bypassWarning = $state(false)
  let brandingFormEl: HTMLFormElement | null = null

  let logoFormEl: HTMLFormElement | null = null
  let pendingLogoUrl = $state('')
  let logoUploading = $state(false)
  let logoUploadError = $state('')
  let pendingLogoFile: File | null = $state(null)
  let showReplaceLogoWarning = $state(false)

  function handleLogoChange(event: Event) {
    const input = event.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return

    logoUploadError = ''

    // Only one logo is ever stored — a new upload replaces and deletes the
    // current one server-side. Nothing to lose on the very first upload, so
    // only warn when there's an existing logo that would actually be replaced.
    if (branding.logo_url) {
      pendingLogoFile = file
      showReplaceLogoWarning = true
      return
    }

    startLogoUpload(file)
  }

  async function startLogoUpload(file: File) {
    logoUploadError = ''
    logoUploading = true
    try {
      pendingLogoUrl = await uploadImage(file, 'logo')
      // Svelte batches DOM updates onto a microtask — without this, requestSubmit()
      // can fire before the hidden logo_url input actually reflects pendingLogoUrl,
      // submitting an empty value and hitting the server's "No image was uploaded" guard.
      await tick()
      logoFormEl?.requestSubmit()
    } catch (err) {
      logoUploadError = err instanceof Error ? err.message : 'Upload failed. Please try again.'
    } finally {
      logoUploading = false
    }
  }

  function confirmReplaceLogo() {
    showReplaceLogoWarning = false
    const file = pendingLogoFile
    pendingLogoFile = null
    if (file) startLogoUpload(file)
  }

  function cancelReplaceLogo() {
    showReplaceLogoWarning = false
    pendingLogoFile = null
  }

  let ratioPrimary   = $derived(getContrastRatio(pickerPrimary, pickerOnPrimary))
  let ratioSecondary = $derived(getContrastRatio(pickerSecondary, pickerOnSecondary))
  let contrastPrimary   = $derived(getContrastRating(ratioPrimary))
  let contrastSecondary = $derived(getContrastRating(ratioSecondary))
  let open = $derived(!!form?.brandingErrors || !!form?.logoErrors || showContrastWarning || showReplaceLogoWarning)

  $effect(() => {
    pickerPrimary     = branding.color_primary
    hexPrimary        = branding.color_primary.slice(1)
    pickerSecondary   = branding.color_secondary
    hexSecondary      = branding.color_secondary.slice(1)
    pickerOnPrimary   = branding.color_on_primary
    hexOnPrimary      = branding.color_on_primary.slice(1)
    pickerOnSecondary = branding.color_on_secondary
    hexOnSecondary    = branding.color_on_secondary.slice(1)
  })
</script>

<SettingsSection title="Branding" {open}>
  <div class="logo-section">
    <span class="logo-section__label">Logo</span>

    {#if branding.logo_url}
      <img src={branding.logo_url} alt="Current logo" class="logo-section__preview" />
    {/if}

    <p class="logo-section__hint">
      Only one logo is stored at a time — uploading a new one replaces and permanently deletes the current one.
      Use a transparent background so the logo sits cleanly on any colour; a free tool like
      <a href="https://www.remove.bg" target="_blank" rel="noopener noreferrer">remove.bg</a>
      can strip the background from an existing image for you.
    </p>

    <form
      method="POST"
      action="?/updateLogo"
      bind:this={logoFormEl}
      use:enhance={() => async ({ update }) => { await update() }}
    >
      <input type="hidden" name="logo_url" value={pendingLogoUrl} />
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp"
        disabled={logoUploading}
        onchange={handleLogoChange}
      />
      <p class="logo-section__filehint">
        PNG, JPEG or WEBP — up to {formatBytesAsMb(MAX_UPLOAD_SIZE_BYTES.logo)}
      </p>
    </form>

    {#if logoUploading}
      <span class="logo-section__status">Uploading…</span>
    {/if}

    {#if logoUploadError}
      <p class="form-error">{logoUploadError}</p>
    {/if}

    {#if form?.logoErrors?.form}
      <p class="form-error">{form.logoErrors.form}</p>
    {/if}

    {#if showReplaceLogoWarning}
      <div class="settings-warning">
        <p class="settings-warning__text">
          This will replace your current logo — the old one will be permanently deleted and can't be recovered.
        </p>
        <div class="settings-warning__actions">
          <Button type="button" edges="soft" onclick={confirmReplaceLogo}>Replace logo</Button>
          <button type="button" class="settings-warning__dismiss" onclick={cancelReplaceLogo}>
            Cancel
          </button>
        </div>
      </div>
    {/if}
  </div>

  <hr class="divider" />

  <form
    method="POST"
    action="?/updateBranding"
    bind:this={brandingFormEl}
    use:enhance={({ cancel }) => {
      if (!bypassWarning && (!contrastPrimary.pass || !contrastSecondary.pass)) {
        cancel()
        showContrastWarning = true
        return
      }
      brandingSubmitting = true
      bypassWarning = false
      return async ({ update }) => {
        brandingSubmitting = false
        showContrastWarning = false
        await update()
      }
    }}
  >
    <input type="hidden" name="color_primary"     value={'#' + hexPrimary} />
    <input type="hidden" name="color_secondary"   value={'#' + hexSecondary} />
    <input type="hidden" name="color_on_primary"  value={'#' + hexOnPrimary} />
    <input type="hidden" name="color_on_secondary" value={'#' + hexOnSecondary} />

    <ColourRow
      label="Primary colour"
      description="Main brand colour used across the site for buttons, booking screen and navigation bar"
      error={form?.brandingErrors?.color_primary}
      bind:pickerValue={pickerPrimary}
      bind:hexValue={hexPrimary}
    />

    <hr class="divider" />

    <ColourRow
      label="Text over primary colour"
      description="Text and icon colour displayed on top of your primary colour"
      error={form?.brandingErrors?.color_on_primary}
      bind:pickerValue={pickerOnPrimary}
      bind:hexValue={hexOnPrimary}
    />

    <hr class="divider" />

    <ColourRow
      label="Secondary colour"
      description="Supporting brand colour used for accents, highlights and secondary buttons"
      error={form?.brandingErrors?.color_secondary}
      bind:pickerValue={pickerSecondary}
      bind:hexValue={hexSecondary}
    />

    <hr class="divider" />

    <ColourRow
      label="Text over secondary colour"
      description="Text and icon colour displayed on top of your secondary colour"
      error={form?.brandingErrors?.color_on_secondary}
      bind:pickerValue={pickerOnSecondary}
      bind:hexValue={hexOnSecondary}
    />

    <!-- Live preview -->
    <div class="branding-preview">
      <span class="branding-preview__label">Preview &amp; Accessibility Check</span>
      <div class="branding-preview__buttons">
        <div class="branding-preview__pair">
          <div style="pointer-events: none; --color-primary: {pickerPrimary}; --color-on-primary: {pickerOnPrimary}">
            <Button type="button" variant="primary" edges="soft">Book now</Button>
          </div>
          <div class="contrast-info">
            <span class="contrast-info__ratio">{ratioPrimary.toFixed(2)}:1</span>
            <span class="contrast-badge contrast-badge--{contrastPrimary.level}">{contrastPrimary.label}</span>
            <span class="contrast-info__detail">{contrastPrimary.detail}</span>
          </div>
        </div>
        <div class="branding-preview__pair">
          <div style="pointer-events: none; --color-secondary: {pickerSecondary}; --color-on-secondary: {pickerOnSecondary}">
            <Button type="button" variant="secondary" edges="soft">View services</Button>
          </div>
          <div class="contrast-info">
            <span class="contrast-info__ratio">{ratioSecondary.toFixed(2)}:1</span>
            <span class="contrast-badge contrast-badge--{contrastSecondary.level}">{contrastSecondary.label}</span>
            <span class="contrast-info__detail">{contrastSecondary.detail}</span>
          </div>
        </div>
      </div>
    </div>

    {#if form?.brandingErrors?.form}
      <p class="form-error">{form.brandingErrors.form}</p>
    {/if}

    {#if showContrastWarning}
      <div class="settings-warning">
        <p class="settings-warning__text">
          One or more colour pairs don't meet WCAG AA contrast (4.5:1) for normal text.
          Affected users may have difficulty reading button labels.
        </p>
        <div class="settings-warning__actions">
          <Button
            type="button"
            edges="soft"
            onclick={() => { bypassWarning = true; brandingFormEl?.requestSubmit() }}
          >
            Save anyway
          </Button>
          <button
            type="button"
            class="settings-warning__dismiss"
            onclick={() => { showContrastWarning = false }}
          >
            Go back and adjust
          </button>
        </div>
      </div>
    {/if}

    <div class="settings-section__footer">
      <Button type="submit" edges="soft" disabled={brandingSubmitting} loading={brandingSubmitting}>
        {brandingSubmitting ? 'Saving…' : 'Save branding'}
      </Button>
    </div>
  </form>
</SettingsSection>

<style>
  .settings-section__footer {
    border-top: 1px solid var(--color-border);
    padding-top: var(--space-4);
    margin-top: var(--space-2);
  }

  .divider {
    border: none;
    border-top: 1px solid var(--color-border);
    margin: 0;
  }

  .logo-section {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding-bottom: var(--space-4);
  }

  .logo-section__label {
    font-size: var(--font-size-sm);
    font-weight: 600;
    color: var(--color-text);
  }

  .logo-section__hint {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    line-height: 1.5;

    & a {
      color: var(--color-primary);
    }
  }

  .logo-section__filehint {
    font-size: var(--font-size-xs);
    color: var(--color-text-subtle);
    margin-top: var(--space-1);
  }

  .logo-section__preview {
    max-width: 200px;
    max-height: 80px;
    object-fit: contain;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    padding: var(--space-2);
    background: var(--color-bg);
  }

  .logo-section__status {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
  }

  .form-error {
    margin-top: var(--space-4);
    padding: var(--space-3) var(--space-4);
    background: var(--color-rejected-bg);
    color: var(--color-rejected-text);
    border-radius: var(--radius-md);
    font-size: var(--font-size-sm);
  }

  /* ── Branding preview ───────────────────────────── */

  .branding-preview {
    margin-top: var(--space-6);
    padding: var(--space-4);
    background: var(--color-bg);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .branding-preview__label {
    font-size: var(--font-size-xs);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--color-text-muted);
  }

  .branding-preview__buttons {
    display: flex;
    gap: var(--space-3);
    flex-wrap: wrap;
    align-items: flex-start;
  }

  .branding-preview__pair {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .contrast-info {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex-wrap: wrap;
  }

  .contrast-info__ratio {
    font-size: var(--font-size-xs);
    font-family: monospace;
    color: var(--color-text);
    font-weight: 600;
  }

  .contrast-info__detail {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    display: block;
    width: 100%;
  }

  .contrast-badge {
    font-size: var(--font-size-xs);
    font-weight: 600;
    padding: 1px var(--space-2);
    border-radius: var(--radius-full);
  }

  .contrast-badge--aa {
    background: var(--color-accepted-bg);
    color: var(--color-accepted-text);
  }

  .contrast-badge--aa-large {
    background: var(--color-pending-bg);
    color: var(--color-pending-text);
  }

  .contrast-badge--fail {
    background: var(--color-rejected-bg);
    color: var(--color-rejected-text);
  }

  /* ── Contrast warning ───────────────────────── */

  .settings-warning {
    margin-top: var(--space-4);
    padding: var(--space-4);
    background: var(--color-pending-bg);
    border: 1px solid var(--color-pending-text);
    border-radius: var(--radius-md);
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .settings-warning__text {
    font-size: var(--font-size-sm);
    color: var(--color-pending-text);
    line-height: 1.5;
  }

  .settings-warning__actions {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    flex-wrap: wrap;
  }

  .settings-warning__dismiss {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    background: none;
    border: none;
    padding: 0;
    cursor: pointer;
    text-decoration: underline;

    &:hover {
      color: var(--color-text);
    }
  }
</style>
