<script lang="ts">
  import Input from './Input.svelte'
  import { normalisePostcode, isValidUkPostcode } from '$lib/utils/postcode'

  // Shared UK home-address block for /register and /account's "Home address" card.
  // The parent owns the section heading; this owns field order, layout and postcode
  // formatting. Field names match the customer_profiles columns the server actions read.
  let {
    addressLine1 = $bindable(''),
    addressLine2 = $bindable(''),
    townCity = $bindable(''),
    postcode = $bindable(''),
    showRequiredErrors = false,
    serverPostcodeError = '',
  }: {
    addressLine1?: string
    addressLine2?: string
    townCity?: string
    postcode?: string
    /** Flag empty required fields — set after a failed server save. */
    showRequiredErrors?: boolean
    serverPostcodeError?: string
  } = $props()

  let postcodeFormatError = $state('')
  /** Local authority area for a confirmed postcode — shown as reassurance only. It is
   *  deliberately NOT used to prefill Town / City: it's a council district ("Cheshire
   *  East", "Westminster"), not a postal town, so it'd be wrong as often as right. */
  let postcodeArea = $state('')
  let latestCheck = 0

  let postcodeError = $derived.by(() => {
    if (postcodeFormatError) return postcodeFormatError
    if (showRequiredErrors && !postcode) return 'Required'
    return serverPostcodeError
  })

  async function tidyPostcode() {
    postcodeArea = ''
    if (!postcode.trim()) {
      postcodeFormatError = ''
      return
    }
    postcode = normalisePostcode(postcode)
    if (!isValidUkPostcode(postcode)) {
      postcodeFormatError = 'Enter a full UK postcode, e.g. SW1A 1AA'
      return
    }
    postcodeFormatError = ''
    await checkExists(postcode)
  }

  // Confirms the postcode really exists (postcodes.io, via our own endpoint). Anything
  // other than a definite "not found" — outage, timeout, network — stays silent, since
  // the server actions fail open too and we never want to block a real address.
  async function checkExists(value: string) {
    const requestId = ++latestCheck
    try {
      const res = await fetch(`/api/postcode-check?postcode=${encodeURIComponent(value)}`)
      const result = (await res.json()) as { status: string; area?: string | null }
      if (requestId !== latestCheck || value !== postcode) return // superseded by a newer edit
      if (result.status === 'not_found') {
        postcodeFormatError = "We couldn't find that postcode — please check it"
      } else if (result.status === 'found' && result.area) {
        postcodeArea = result.area
      }
    } catch {
      // fail open
    }
  }
</script>

<fieldset class="address" aria-label="Home address">
  <Input
    block
    label="Address line 1"
    name="address_line1"
    autocomplete="address-line1"
    bind:value={addressLine1}
    required
    placeholder="123 High Street"
    error={showRequiredErrors && !addressLine1 ? 'Required' : ''}
  />
  <Input
    block
    label="Address line 2"
    name="address_line2"
    autocomplete="address-line2"
    bind:value={addressLine2}
    placeholder="Flat, building or area (optional)"
  />
  <div class="address__row">
    <Input
      block
      label="Town / City"
      name="town_city"
      autocomplete="address-level2"
      bind:value={townCity}
      required
      placeholder="London"
      error={showRequiredErrors && !townCity ? 'Required' : ''}
    />
    <Input
      block
      label="Postcode"
      name="postcode"
      autocomplete="postal-code"
      bind:value={postcode}
      required
      placeholder="SW1A 1AA"
      maxlength={8}
      autocapitalize="characters"
      spellcheck={false}
      onblur={tidyPostcode}
      error={postcodeError}
    />
  </div>
  {#if postcodeArea && !postcodeError}
    <p class="address__confirmed" role="status">✓ Postcode found — {postcodeArea}</p>
  {/if}
</fieldset>

<style>
  .address {
    border: none;
    padding: 0;
    margin: 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  /* Town takes the wider column — a postcode never needs more than 8 characters. */
  .address__row {
    display: grid;
    grid-template-columns: 2fr 1fr;
    gap: var(--space-4);
  }

  .address__confirmed {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    margin-top: calc(-1 * var(--space-2));
    text-align: right;
  }

  @media (max-width: 400px) {
    .address__row { grid-template-columns: 1fr; }
  }
</style>
