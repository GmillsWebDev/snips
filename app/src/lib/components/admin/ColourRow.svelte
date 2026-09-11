<script lang="ts">
  import { onMount, onDestroy } from 'svelte'
  import '@simonwep/pickr/dist/themes/nano.min.css'
  import type Pickr from '@simonwep/pickr'

  let {
    label,
    description,
    error = '',
    pickerValue = $bindable(''),
    hexValue = $bindable(''),
  }: {
    label: string
    description: string
    error?: string
    pickerValue?: string
    hexValue?: string
  } = $props()

  let pickrContainer: HTMLDivElement
  let pickr = $state<Pickr | undefined>(undefined)

  // Shared by both the picker's own callbacks and manual hex entry, so
  // pickerValue (full "#rrggbb", drives the live preview + contrast check)
  // and hexValue (bare "rrggbb", what's actually submitted) never drift apart.
  function applyColor(hex: string) {
    pickerValue = hex
    hexValue = hex.slice(1)
  }

  onMount(async () => {
    // Pickr touches the DOM at import time, so it's loaded dynamically here
    // rather than as a top-level import — same reason Chart.js is dynamically
    // imported in the chart components, to avoid breaking SvelteKit's SSR pass.
    const { default: PickrCtor } = await import('@simonwep/pickr')

    pickr = PickrCtor.create({
      el: pickrContainer,
      theme: 'nano',
      default: pickerValue || '#000000',
      defaultRepresentation: 'HEXA',
      components: {
        preview: true,
        opacity: false,
        hue: true,
        interaction: {
          hex: true,
          rgba: false,
          hsla: false,
          hsva: false,
          cmyk: false,
          input: true,
          cancel: true,
          clear: false,
          save: true,
        },
      },
    })

    pickr.on('change', (color: Pickr.HSVaColor) => {
      applyColor(color.toHEXA().toString().substring(0, 7).toLowerCase())
    })

    pickr.on('save', (color: Pickr.HSVaColor | null) => {
      if (color) applyColor(color.toHEXA().toString().substring(0, 7).toLowerCase())
      pickr?.hide()
    })
  })

  onDestroy(() => {
    pickr?.destroyAndRemove()
  })

  // Keeps Pickr's own swatch in sync when pickerValue changes from somewhere
  // other than the picker itself — manual hex entry below, or the settings
  // page resetting to the saved values. setColor() alone only updates the
  // popup's internal state; applyColor() is what actually repaints the
  // visible trigger button (same as clicking Save) — both silent to avoid
  // re-firing 'change'/'save' back through our own handlers.
  $effect(() => {
    // pickerValue must be read unconditionally (before the pickr-readiness
    // check) so Svelte tracks it as a dependency even on the first run, when
    // pickr is still undefined — otherwise this effect never re-runs at all.
    const hex = pickerValue || '#000000'
    if (!pickr) return
    pickr.setColor(hex, true)
    pickr.applyColor(true)
  })

  // Only live-apply once the value is a genuinely complete 6-digit hex.
  // Checking the 3-digit shorthand on every keystroke would also match a
  // 3-character prefix of an in-progress 6-digit value (e.g. typing toward
  // "ff0000" passes through "ff0", itself valid shorthand for "ffff00") and
  // hijack the rest of the input. 3-digit entry is still supported — see
  // handleHexBlur below — just not evaluated mid-keystroke.
  function handleHexInput(e: Event) {
    const v = (e.target as HTMLInputElement).value
    if (/^[A-Fa-f0-9]{6}$/.test(v)) pickerValue = '#' + v
  }

  // Accepts a deliberately-entered 3-digit shorthand once the user is done
  // typing (tabs or clicks away), rather than mid-keystroke.
  function handleHexBlur(e: Event) {
    const v = (e.target as HTMLInputElement).value
    if (/^[A-Fa-f0-9]{3}$/.test(v)) pickerValue = '#' + v
  }
</script>

<div class="setting-row">
  <div class="setting-row__info">
    <span class="setting-row__label">{label}</span>
    <span class="setting-row__desc">{description}</span>
    {#if error}
      <p class="field-error">{error}</p>
    {/if}
  </div>
  <div class="colour-controls">
    <div bind:this={pickrContainer} class="pickr-container"></div>
    <span class="colour-hash">#</span>
    <input
      type="text"
      class="colour-hex"
      class:colour-hex--error={error}
      maxlength="6"
      bind:value={hexValue}
      oninput={handleHexInput}
      onblur={handleHexBlur}
    />
  </div>
</div>

<style>
  .setting-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-6);
    padding: var(--space-4) 0;
  }

  .setting-row__info {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    flex: 1;
    min-width: 0;
  }

  .setting-row__label {
    font-size: var(--font-size-sm);
    font-weight: 600;
    color: var(--color-text);
  }

  .setting-row__desc {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    line-height: 1.4;
  }

  .field-error {
    font-size: var(--font-size-xs);
    color: var(--color-rejected-text);
  }

  .colour-controls {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex-shrink: 0;
  }

  .pickr-container {
    width: 2.25rem;
    height: 2.25rem;
    flex-shrink: 0;
  }

  /* Pickr renders its trigger button and popup outside this component's DOM
     (the popup is portalled to <body>), so Svelte's scoped styles can't reach
     them — :global() is necessary here, not just convenient. Kept minimal:
     just enough to match the app's own surface/border tokens instead of
     Pickr's hardcoded nano theme defaults. */
  :global(.pickr-container .pcr-button) {
    width: 2.25rem;
    height: 2.25rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
  }

  :global(.pcr-app) {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    box-shadow: var(--shadow-md);
  }

  :global(.pcr-app .pcr-interaction input) {
    background: var(--color-bg);
    color: var(--color-text);
  }

  .colour-hash {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    user-select: none;
  }

  .colour-hex {
    width: 5.5rem;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    font-size: var(--font-size-sm);
    font-family: monospace;
    color: var(--color-text);
    background: var(--color-bg);
    transition: var(--transition);
    letter-spacing: 0.05em;

    &:focus {
      outline: none;
      border-color: var(--color-primary);
    }
  }

  .colour-hex--error {
    border-color: var(--color-rejected-text);
  }
</style>
