<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements'

  let {
    label,
    name,
    type = 'text',
    value = $bindable(''),
    placeholder = '',
    error = '',
    required = false,
    disabled = false,
    readonly = false,
    min = undefined,
    max = undefined,
    autocomplete = undefined,
  }: {
    label?: string
    name: string
    type?: string
    value?: string
    placeholder?: string
    error?: string
    required?: boolean
    disabled?: boolean
    readonly?: boolean
    min?: string
    max?: string
    autocomplete?: HTMLInputAttributes['autocomplete']
  } = $props()

  // Mirrors the native :user-invalid state (only true once the user has interacted with
  // the field or tried to submit) so assistive tech hears "invalid" at the same moment the
  // red border appears — CSS :user-invalid alone never updates aria-invalid.
  let userInvalid = $state(false)
  let errorId = $derived(`${name}-error`)

  function syncValidity(e: Event) {
    userInvalid = (e.currentTarget as HTMLInputElement).matches(':user-invalid')
  }
</script>

<div class="field">
  {#if label}
    <label class="field__label" for={name}>
      {label}{required ? ' *' : ''}
    </label>
  {/if}

  <input
    id={name}
    {name}
    {type}
    {placeholder}
    {required}
    {disabled}
    {readonly}
    {min}
    {max}
    {autocomplete}
    bind:value
    class="field__input {error ? 'field__input--error' : ''}"
    aria-invalid={Boolean(error) || userInvalid}
    aria-describedby={error ? errorId : undefined}
    onblur={syncValidity}
    onchange={syncValidity}
    oninput={syncValidity}
    oninvalid={syncValidity}
  />

  {#if error}
    <p class="field__error" id={errorId}>{error}</p>
  {/if}
</div>

<style>
  .field {
    margin: var(--space-4) var(--space-2) var(--space-4) 0;
   }
  .field__label {
    margin-right: var(--space-2);
   }
  .field__input {
    padding: var(--space-1) var(--space-2);
   }
  /* :user-invalid only matches after the user has interacted or submitted, so nobody
     sees a red border on a required field they haven't reached yet. */
  .field__input--error,
  .field__input:user-invalid {
    border: 2px solid var(--color-error);
   }
  .field__error {
    color: var(--color-error);
   }
</style>