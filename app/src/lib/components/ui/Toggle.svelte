<script lang="ts">
  let {
    checked,
    disabled = false,
    label,
    onclick,
  }: {
    checked: boolean
    disabled?: boolean
    label: string
    onclick?: () => void
  } = $props()
</script>

<button
  type="button"
  class="toggle"
  class:toggle--on={checked}
  {disabled}
  onclick={() => onclick?.()}
  aria-pressed={checked}
  aria-label={label}
>
  <span class="toggle__thumb"></span>
</button>

<style>
  .toggle {
    position: relative;
    display: inline-flex;
    align-items: center;
    width: 44px;
    height: 24px;
    padding: 2px;
    border: none;
    border-radius: var(--radius-full);
    background: var(--color-border);
    cursor: pointer;
    transition: background var(--transition);
    flex-shrink: 0;

    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  }

  .toggle--on {
    background: var(--color-primary);
  }

  .toggle__thumb {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: white;
    box-shadow: var(--shadow-sm);
    transition: transform var(--transition);
  }

  .toggle--on .toggle__thumb {
    transform: translateX(20px);
  }
</style>
