<script lang="ts">
  type CustomerResult = {
    id: string
    name: string
    email: string
    phone: string
  }

  let mode = $state<'existing' | 'new'>('existing')
  let selected = $state<CustomerResult | null>(null)
  let query = $state('')
  let results = $state<CustomerResult[]>([])
  let searching = $state(false)
  let searchTimer: ReturnType<typeof setTimeout> | undefined

  function scheduleSearch(q: string) {
    query = q
    selected = null
    if (searchTimer) clearTimeout(searchTimer)
    if (q.trim().length < 2) {
      results = []
      return
    }
    searchTimer = setTimeout(async () => {
      searching = true
      try {
        const res = await fetch(`/admin/bookings/new/search-customers?q=${encodeURIComponent(q)}`)
        const json = await res.json() as { customers?: CustomerResult[] }
        results = res.ok ? (json.customers ?? []) : []
      } catch {
        results = []
      } finally {
        searching = false
      }
    }, 300)
  }

  function pick(customer: CustomerResult) {
    selected = customer
    results = []
    query = ''
  }
</script>

<div class="customer-picker">
  <div class="customer-picker__tabs" role="tablist">
    <button type="button" class="tab" class:tab--active={mode === 'existing'} onclick={() => { mode = 'existing' }}>
      Existing customer
    </button>
    <button type="button" class="tab" class:tab--active={mode === 'new'} onclick={() => { mode = 'new' }}>
      New customer
    </button>
  </div>

  <input type="hidden" name="customerMode" value={mode} />

  {#if mode === 'existing'}
    {#if selected}
      <div class="selected-chip">
        <span>{selected.name} — {selected.email}</span>
        <button type="button" class="selected-chip__clear" onclick={() => { selected = null }} aria-label="Clear selected customer">×</button>
      </div>
      <input type="hidden" name="customerId" value={selected.id} />
    {:else}
      <input
        type="text"
        class="search-input"
        placeholder="Search by name, email, or phone…"
        value={query}
        oninput={(e) => scheduleSearch((e.currentTarget as HTMLInputElement).value)}
      />
      {#if searching}
        <p class="hint">Searching…</p>
      {:else if results.length > 0}
        <ul class="results">
          {#each results as customer (customer.id)}
            <li>
              <button type="button" class="result" onclick={() => pick(customer)}>
                <span class="result__name">{customer.name}</span>
                <span class="result__detail">{customer.email}{customer.phone ? ` · ${customer.phone}` : ''}</span>
              </button>
            </li>
          {/each}
        </ul>
      {:else if query.trim().length >= 2}
        <p class="hint">No matches — try "New customer" instead.</p>
      {/if}
    {/if}
  {:else}
    <div class="new-fields">
      <input type="text" name="firstName" placeholder="First name" aria-label="Customer first name" autocomplete="off" required class="field" />
      <input type="text" name="lastName" placeholder="Last name" aria-label="Customer last name" autocomplete="off" required class="field" />
      <input type="email" name="email" placeholder="Email" aria-label="Customer email" autocomplete="off" required class="field" />
      <input type="tel" name="phone" placeholder="Phone" aria-label="Customer phone" autocomplete="off" required class="field" />
    </div>
  {/if}
</div>

<style>
  .customer-picker {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .customer-picker__tabs {
    display: flex;
    gap: var(--space-2);
  }

  .tab {
    padding: var(--space-1) var(--space-3);
    font-size: var(--font-size-sm);
    font-weight: 500;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-full);
    background: var(--color-surface);
    color: var(--color-text-muted);
    cursor: pointer;
    transition: var(--transition);
  }

  .tab--active {
    background: var(--color-text);
    color: var(--color-surface);
    border-color: var(--color-text);
  }

  .search-input,
  .field {
    padding: var(--space-2) var(--space-3);
    font-size: var(--font-size-sm);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-bg);
    color: var(--color-text);
    width: 100%;
  }

  .new-fields {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
  }

  .hint {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
  }

  .results {
    list-style: none;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    overflow: hidden;
  }

  .result {
    display: flex;
    flex-direction: column;
    width: 100%;
    text-align: left;
    padding: var(--space-2) var(--space-3);
    background: var(--color-surface);
    border: none;
    border-bottom: 1px solid var(--color-border);
    cursor: pointer;
    transition: var(--transition);

    &:hover {
      background: var(--color-surface-hover);
    }
  }

  .results li:last-child .result {
    border-bottom: none;
  }

  .result__name {
    font-size: var(--font-size-sm);
    font-weight: 500;
    color: var(--color-text);
  }

  .result__detail {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
  }

  .selected-chip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    background: var(--color-accepted-bg);
    color: var(--color-accepted-text);
    border-radius: var(--radius-md);
    font-size: var(--font-size-sm);
  }

  .selected-chip__clear {
    background: none;
    border: none;
    color: inherit;
    font-size: var(--font-size-lg);
    line-height: 1;
    cursor: pointer;
  }
</style>
