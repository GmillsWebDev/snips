<script lang="ts">
  import { createSupabaseBrowserClient } from '$lib/supabase'
  import { toLocalDateStr } from '$lib/utils/localDate'
  import { dialogLightDismiss } from '$lib/utils/dialogLightDismiss'

  type CustomerWaitlistEntry = { service_id: string; requested_date: string }

  let {
    barber_id,
    service_id,
    booking_window_days,
    timezone,
    shopId,
    waitlistEnabled = false,
    isLoggedIn = false,
    customerWaitlistEntries = [],
    onloginredirect,
    selected_start_at = $bindable(null),
    invalidateDate = null,
  }: {
    barber_id: string
    service_id: string
    booking_window_days: number
    timezone: string
    shopId: string
    waitlistEnabled?: boolean
    isLoggedIn?: boolean
    customerWaitlistEntries?: CustomerWaitlistEntry[]
    onloginredirect?: () => void
    selected_start_at?: string | null
    // Set by the parent (to a browser-local YYYY-MM-DD date string, matching
    // toDateStr below) when it discovers the previously-selected slot has
    // since passed — drops that date's cached slot list so the stale
    // now-past time doesn't keep showing as bookable. A no-op if unset.
    invalidateDate?: string | null
  } = $props()

  const supabase = createSupabaseBrowserClient()

  const toDateStr = toLocalDateStr

  function noon(s: string): Date {
    return new Date(`${s}T12:00:00`)
  }

  const todayStr = toDateStr(new Date())
  const todayYear = new Date().getFullYear()
  const todayMonthIndex = new Date().getMonth()
  // This booking flow never revalidates or navigates between two different shop slugs
  // within one mounted instance of this component, so booking_window_days can't
  // actually change during its lifetime.
  // svelte-ignore state_referenced_locally
  const maxDateStr = toDateStr(new Date(noon(todayStr).getTime() + booking_window_days * 86_400_000))

  let windowStart = $state(noon(todayStr))
  let showMonth = $state(false)
  let monthDialogEl = $state<HTMLDialogElement | null>(null)
  let monthYear = $state(todayYear)
  let monthMonth = $state(todayMonthIndex)
  let selectedDate = $state<string | null>(null)
  let isMobile = $state(false)
  let dateCardsEl: HTMLDivElement | null = null
  let mobileCardWidthPx = $state(0)
  let mobilePeekPx = $state(0)

  $effect(() => {
    const mq = window.matchMedia('(max-width: 640px)')
    isMobile = mq.matches
    const onChange = (e: MediaQueryListEvent) => { isMobile = e.matches }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  })

  // Sync showMonth onto the native <dialog>. Both reactive reads happen before any early
  // return so the effect always tracks them (see CLAUDE.md's Svelte 5 $effect rule).
  $effect(() => {
    const open = showMonth
    const el = monthDialogEl
    if (!el) return
    if (open && !el.open) el.showModal()
    else if (!open && el.open) el.close()
  })

  // Size cards from the container's actual pixel width so the peek at each
  // end is a true 0.25 card-widths — percentage-based sizing can't do this
  // cleanly because the container's own peek padding shrinks the box that
  // percentages are resolved against.
  $effect(() => {
    if (!isMobile || !dateCardsEl) return
    const el = dateCardsEl
    function measure() {
      const gap = parseFloat(getComputedStyle(el).columnGap) || 0
      const c = (el.clientWidth - 4 * gap) / 4.5
      mobileCardWidthPx = c
      mobilePeekPx = c * 0.25
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  })

  // Deeply reactive — property assignments are tracked by Svelte 5
  let availability = $state<Record<string, string>>({})
  let slotCache = $state<Record<string, string[]>>({})

  let slots = $derived(selectedDate ? (slotCache[selectedDate] ?? []) : [])

  let stripDates = $derived.by(() => {
    const out: string[] = []
    for (let i = 0; i < 7; i++) {
      // eslint-disable-next-line svelte/prefer-svelte-reactivity -- local, discarded after this loop iteration; never stored as reactive state
      const d = new Date(windowStart)
      d.setDate(d.getDate() + i)
      out.push(toDateStr(d))
    }
    return out
  })

  // Mobile: one continuous swipeable strip covering the full booking window,
  // rather than the desktop's paged 7-day-at-a-time view.
  let allDates = $derived.by(() => {
    const out: string[] = []
    for (let i = 0; i <= booking_window_days; i++) {
      // eslint-disable-next-line svelte/prefer-svelte-reactivity -- local, discarded after this loop iteration; never stored as reactive state
      const d = new Date(noon(todayStr))
      d.setDate(d.getDate() + i)
      out.push(toDateStr(d))
    }
    return out
  })

  let displayDates = $derived(isMobile ? allDates : stripDates)

  let canGoPrev = $derived(toDateStr(windowStart) > todayStr)
  let canGoNext = $derived.by(() => {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- local, discarded within this derivation; never stored as reactive state
    const d = new Date(windowStart)
    d.setDate(d.getDate() + 7)
    return toDateStr(d) <= maxDateStr
  })

  let monthGrid = $derived.by(() => {
    const first = new Date(monthYear, monthMonth, 1)
    const last = new Date(monthYear, monthMonth + 1, 0)
    const cells: (string | null)[] = Array((first.getDay() + 6) % 7).fill(null)
    for (let d = 1; d <= last.getDate(); d++) cells.push(toDateStr(new Date(monthYear, monthMonth, d)))
    while (cells.length % 7) cells.push(null)
    const weeks: (string | null)[][] = []
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
    return weeks
  })

  let monthLabel = $derived(
    new Date(monthYear, monthMonth).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
  )
  let canPrevMonth = $derived(
    monthYear > todayYear || (monthYear === todayYear && monthMonth > todayMonthIndex)
  )
  let canNextMonth = $derived(
    toDateStr(new Date(monthYear, monthMonth + 1, 1)) <= maxDateStr
  )

  function outOfRange(s: string): boolean {
    return s < todayStr || s > maxDateStr
  }

  // force=true (used by the invalidateDate effect below) skips the cache
  // guard entirely via the `!force &&` short-circuit, so it never reads
  // availability[dateStr] — reading that key here and then writing it two
  // lines later, inside the same effect run that just deleted it, is what
  // caused an infinite effect_update_depth_exceeded loop the first time
  // this was wired up (Svelte reruns an effect that reads and writes the
  // same reactive property in one pass).
  async function fetchAvailability(dateStr: string, force = false) {
    if (!force && availability[dateStr] && availability[dateStr] !== 'error') return
    availability[dateStr] = 'loading'
    const { data, error } = await supabase.functions.invoke('get-available-slots', {
      body: { barber_id, service_id, date: dateStr },
    })
    if (error) { availability[dateStr] = 'error'; return }
    const fetched: string[] = data?.slots ?? []
    slotCache[dateStr] = fetched
    availability[dateStr] = fetched.length > 0 ? 'available' : 'unavailable'
  }

  // Read invalidateDate unconditionally before any early return, or Svelte
  // never registers it as a dependency on the first (null) run and this
  // would never fire again — see CLAUDE.md's Svelte 5 $effect rule.
  $effect(() => {
    const staleDate = invalidateDate
    if (!staleDate) return
    delete slotCache[staleDate]
    fetchAvailability(staleDate, true)
  })

  function observe(node: HTMLElement, dateStr: string) {
    let io: IntersectionObserver | null = null
    function attach(s: string) {
      io?.disconnect()
      if (!s || outOfRange(s)) return
      if (!('IntersectionObserver' in window)) { fetchAvailability(s); return }
      io = new IntersectionObserver(([e]) => {
        if (e.isIntersecting) { fetchAvailability(s); io?.disconnect() }
      }, { threshold: 0.1 })
      io.observe(node)
    }
    attach(dateStr)
    return { update: attach, destroy: () => io?.disconnect() }
  }

  async function selectDate(dateStr: string) {
    // A date with zero slots must still be selectable — that's what surfaces
    // the "no availability" message and the waitlist card. Only genuinely
    // out-of-range dates (past, or beyond the booking window) are blocked.
    if (outOfRange(dateStr)) return
    selectedDate = dateStr
    selected_start_at = null
    waitlistError = null
    if (!slotCache[dateStr]) await fetchAvailability(dateStr)
  }

  // Dates already on the waitlist (for this service) before this component
  // mounted, vs. ones joined during this session — kept separate so the
  // "already on the waitlist" and "you just joined" messages read correctly.
  // Deliberately a one-time snapshot, not a value that should track
  // customerWaitlistEntries live (see comment above).
  // svelte-ignore state_referenced_locally
  const priorWaitlistDates = new Set(
    customerWaitlistEntries.filter(e => e.service_id === service_id).map(e => e.requested_date)
  )
  let justJoinedDates = $state<Set<string>>(new Set())
  let waitlistJoining = $state(false)
  let waitlistError = $state<string | null>(null)

  let onWaitlistPriorly = $derived(selectedDate !== null && priorWaitlistDates.has(selectedDate))
  let onWaitlistJustNow = $derived(selectedDate !== null && justJoinedDates.has(selectedDate))

  $effect(() => {
    if (selectedDate && slots.length === 0 && availability[selectedDate] === 'unavailable') {
      console.log('[DatePicker] no slots for', selectedDate, { waitlistEnabled, isLoggedIn, onWaitlistPriorly })
    }
  })

  async function joinWaitlist() {
    if (!selectedDate) return
    waitlistJoining = true
    waitlistError = null

    const fd = new FormData()
    fd.set('shopId', shopId)
    fd.set('serviceId', service_id)
    fd.set('requestedDate', selectedDate)

    try {
      const response = await fetch('?/joinWaitlist', {
        method: 'POST',
        body: fd,
        headers: { 'x-sveltekit-action': 'true' },
      })
      const result = (await response.json()) as { type: string; data?: { message?: string } }

      if (result.type === 'success') {
        justJoinedDates.add(selectedDate)
      } else {
        waitlistError = result.data?.message ?? 'Could not join the waitlist. Please try again.'
      }
    } catch {
      waitlistError = 'Could not join the waitlist. Please try again.'
    } finally {
      waitlistJoining = false
    }
  }

  function fmtWaitlistDate(s: string): string {
    return noon(s).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
  }

  function prevWeek() {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- local; the result (not this object) is what gets assigned to windowStart
    const d = new Date(windowStart); d.setDate(d.getDate() - 7)
    windowStart = toDateStr(d) >= todayStr ? d : noon(todayStr)
  }
  function nextWeek() {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- local; the result (not this object) is what gets assigned to windowStart
    const d = new Date(windowStart); d.setDate(d.getDate() + 7); windowStart = d
  }
  function prevMonth() { if (monthMonth === 0) { monthYear--; monthMonth = 11 } else monthMonth-- }
  function nextMonth() { if (monthMonth === 11) { monthYear++; monthMonth = 0 } else monthMonth++ }
  function openMonth() { monthYear = windowStart.getFullYear(); monthMonth = windowStart.getMonth(); showMonth = true }

  function pickFromMonth(dateStr: string) {
    if (!dateStr || outOfRange(dateStr)) return
    showMonth = false
    windowStart = noon(dateStr)
    selectDate(dateStr)
  }

  function fmtDay(s: string) { return noon(s).toLocaleDateString('en-GB', { weekday: 'short' }) }
  function fmtDate(s: string) { return noon(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) }
  function fmtSlot(iso: string) {
    return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: timezone })
  }
</script>

<h2 class="step__title">Choose a date & time</h2>

<div class="date-strip">
  <div class="date-strip__row">
    <button class="nav-btn" onclick={prevWeek} disabled={!canGoPrev} aria-label="Previous week">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M10 12L6 8l4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </button>

    <div
      class="date-cards"
      bind:this={dateCardsEl}
      style={isMobile && mobileCardWidthPx ? `--mobile-card-w: ${mobileCardWidthPx}px; --mobile-peek: ${mobilePeekPx}px` : undefined}
    >
      {#each displayDates as dateStr (dateStr)}
        {@const oor = outOfRange(dateStr)}
        {@const status = availability[dateStr]}
        {@const unavail = oor || status === 'unavailable'}
        {@const isLoading = status === 'loading'}
        <button
          class="date-card"
          class:date-card--selected={selectedDate === dateStr}
          class:date-card--unavailable={unavail}
          class:date-card--loading={isLoading}
          disabled={oor || isLoading}
          onclick={() => selectDate(dateStr)}
          use:observe={dateStr}
          aria-pressed={selectedDate === dateStr}
        >
          {#if isLoading}
            <span class="skel skel--sm" aria-hidden="true"></span>
            <span class="skel" aria-hidden="true"></span>
          {:else}
            <span class="date-card__day">{fmtDay(dateStr)}</span>
            <span class="date-card__num">{fmtDate(dateStr)}</span>
            {#if status === 'unavailable'}
              <span class="date-card__badge">Unavailable</span>
            {/if}
          {/if}
        </button>
      {/each}
    </div>

    <button class="nav-btn" onclick={nextWeek} disabled={!canGoNext} aria-label="Next week">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M6 4l4 4-4 4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </button>
  </div>

  <button class="view-month-btn" onclick={openMonth}>View full calendar</button>
</div>

<!-- Native modal <dialog> (opened via showModal() in the effect above): focus containment,
     inert page behind, Esc/back-gesture close and focus return to "View full calendar" all
     come from the browser. closedby="any" adds click-outside (Safari: dialogLightDismiss). -->
<dialog
  bind:this={monthDialogEl}
  class="month-panel"
  closedby="any"
  aria-label="Monthly calendar"
  use:dialogLightDismiss={() => (showMonth = false)}
  onclose={() => (showMonth = false)}
>
{#if showMonth}
    <div class="month-panel__header">
      <button class="nav-btn" onclick={prevMonth} disabled={!canPrevMonth} aria-label="Previous month">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M10 12L6 8l4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>
      <span class="month-panel__label">{monthLabel}</span>
      <button class="nav-btn" onclick={nextMonth} disabled={!canNextMonth} aria-label="Next month">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M6 4l4 4-4 4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>
    </div>

    <div class="month-grid">
      {#each ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as hdr (hdr)}
        <span class="month-grid__hdr">{hdr}</span>
      {/each}
      {#each monthGrid as week, weekIndex (weekIndex)}
        {#each week as cell, cellIndex (cellIndex)}
          {#if cell}
            {@const oor = outOfRange(cell)}
            {@const status = availability[cell]}
            {@const unavail = oor || status === 'unavailable'}
            <button
              class="month-cell"
              class:month-cell--selected={selectedDate === cell}
              class:month-cell--disabled={unavail}
              class:month-cell--today={cell === todayStr}
              class:month-cell--loading={status === 'loading'}
              disabled={oor}
              onclick={() => pickFromMonth(cell)}
              use:observe={cell}
              aria-label="{noon(cell).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}"
              aria-pressed={selectedDate === cell}
            >
              {noon(cell).getDate()}
            </button>
          {:else}
            <span class="month-cell month-cell--empty"></span>
          {/if}
        {/each}
      {/each}
    </div>

    <button class="month-panel__close" onclick={() => (showMonth = false)}>Close</button>
{/if}
</dialog>

{#if selectedDate}
  <div class="slots-section">
    {#if availability[selectedDate] === 'loading'}
      <div class="slots-loading" aria-live="polite">
        <span class="spinner" aria-hidden="true"></span>
        <span>Finding available times…</span>
      </div>
    {:else if availability[selectedDate] === 'error'}
      <p class="slots-msg slots-msg--error" role="alert">
        Could not load available times. Please try again.
      </p>
    {:else if slots.length === 0}
      <p class="slots-msg">No availability on this date — please try another day.</p>

      {#if waitlistEnabled}
        <div class="waitlist-card">
          <p class="waitlist-card__text">No slots available on {fmtWaitlistDate(selectedDate)}.</p>

          {#if onWaitlistJustNow}
            <p class="waitlist-card__hint waitlist-card__hint--success">
              You're on the waitlist! We'll email you if a slot opens up.
            </p>
          {:else if onWaitlistPriorly}
            <p class="waitlist-card__hint">
              You're already on the waitlist for this date. We'll email you if a slot opens up.
            </p>
          {:else if !isLoggedIn}
            <p class="waitlist-card__hint">
              <button type="button" class="waitlist-card__link" onclick={onloginredirect}>Sign in</button>
              to join the waitlist.
            </p>
          {:else}
            <p class="waitlist-card__text">Want to be notified if a slot opens up?</p>
            <button
              type="button"
              class="waitlist-card__btn"
              disabled={waitlistJoining}
              onclick={joinWaitlist}
            >{waitlistJoining ? 'Joining…' : 'Join waitlist'}</button>
            {#if waitlistError}
              <p class="waitlist-card__error">{waitlistError}</p>
            {/if}
          {/if}
        </div>
      {/if}
    {:else}
      <p class="slots__label">Available times</p>
      <ul class="slots__grid">
        {#each slots as slot (slot)}
          <li>
            <button
              class="slot-btn"
              class:slot-btn--selected={selected_start_at === slot}
              onclick={() => (selected_start_at = slot)}
              aria-pressed={selected_start_at === slot}
            >
              {fmtSlot(slot)}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
{/if}

<style>
  .step__title {
    margin-bottom: var(--space-4);
  }

  /* ── Strip ──────────────────────────────────────────────── */
  .date-strip {
    margin-bottom: var(--space-6);
  }

  .date-strip__row {
    display: flex;
    align-items: stretch;
    gap: var(--space-2);
    margin-bottom: var(--space-3);
  }

  .date-cards {
    display: flex;
    flex: 1;
    gap: var(--space-1);
    min-width: 0;
  }

  .date-card {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-1);
    padding: var(--space-2) var(--space-1);
    min-height: 72px;
    border: 2px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    cursor: pointer;
    transition: border-color var(--transition), background var(--transition);

    &:hover:not(:disabled) {
      border-color: var(--color-primary);
      background: var(--color-surface-hover);
    }
  }

  .date-card--selected {
    border-color: var(--color-primary);
    background: color-mix(in srgb, var(--color-primary) 12%, var(--color-surface));

    & .date-card__day,
    & .date-card__num {
      color: var(--color-primary);
    }
  }

  .date-card--unavailable {
    opacity: 0.45;
  }

  .date-card:disabled {
    cursor: not-allowed;
  }

  .date-card--loading {
    cursor: default;
  }

  .date-card__day {
    font-size: var(--font-size-xs);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--color-text-muted);
  }

  .date-card__num {
    font-size: var(--font-size-sm);
    font-weight: 700;
    color: var(--color-text);
  }

  .date-card__badge {
    font-size: 9px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-text-subtle);
  }

  @media (max-width: 640px) {
    .date-strip__row > .nav-btn {
      display: none;
    }

    .date-cards {
      overflow-x: auto;
      touch-action: pan-x;
      overscroll-behavior-x: contain;
      -webkit-overflow-scrolling: touch;
      scrollbar-width: none;
      padding-inline: var(--mobile-peek, 0);

      &::-webkit-scrollbar {
        display: none;
      }
    }

    .date-card {
      flex: 0 0 var(--mobile-card-w, calc((100% - 3 * var(--space-1)) / 4));
    }
  }

  /* ── Nav buttons ────────────────────────────────────────── */
  .nav-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    flex-shrink: 0;
    border: 2px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-text);
    cursor: pointer;
    transition: border-color var(--transition), color var(--transition);

    &:hover:not(:disabled) {
      border-color: var(--color-primary);
      color: var(--color-primary);
    }

    &:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }
  }

  /* ── View month link ────────────────────────────────────── */
  .view-month-btn {
    background: none;
    border: none;
    padding: 0;
    font-size: var(--font-size-sm);
    color: var(--color-primary);
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 2px;

    &:hover {
      color: var(--color-primary-hover);
    }
  }

  /* ── Skeleton ───────────────────────────────────────────── */
  .skel {
    width: 80%;
    height: 12px;
    border-radius: var(--radius-sm);
    background: var(--color-border);
    animation: pulse 1.2s ease-in-out infinite;
  }

  .skel--sm {
    width: 50%;
    height: 10px;
  }

  @keyframes pulse {
    0%, 100% { opacity: 1 }
    50% { opacity: 0.35 }
  }

  /* ── Month overlay ──────────────────────────────────────── */
  /* Centring and stacking come from the native modal <dialog> (top layer), so no
     position/transform/z-index needed. */
  .month-panel {
    width: min(360px, calc(100vw - var(--space-8)));
    /* Re-assert the UA's centring: app.css's global margin reset otherwise pins the
       dialog to the top-left corner. */
    margin: auto;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-lg);
    padding: var(--space-6);
    color: var(--color-text);
    overscroll-behavior: contain;

    &::backdrop {
      background: var(--color-overlay);
      overflow: hidden;
      overscroll-behavior: contain;
    }
  }

  .month-panel__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: var(--space-4);
  }

  .month-panel__label {
    font-size: var(--font-size-base);
    font-weight: 700;
    color: var(--color-text);
  }

  /* ── Month grid ─────────────────────────────────────────── */
  .month-grid {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 2px;
    margin-bottom: var(--space-4);
  }

  .month-grid__hdr {
    font-size: var(--font-size-xs);
    font-weight: 600;
    text-align: center;
    color: var(--color-text-muted);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    padding-bottom: var(--space-2);
  }

  .month-cell {
    aspect-ratio: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--font-size-sm);
    font-weight: 500;
    border: none;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--color-text);
    cursor: pointer;
    transition: background var(--transition), color var(--transition);

    &:hover:not(:disabled) {
      background: var(--color-surface-hover);
    }
  }

  .month-cell--empty {
    pointer-events: none;
  }

  .month-cell--today {
    font-weight: 700;
    box-shadow: inset 0 0 0 1px var(--color-primary);
  }

  .month-cell--selected {
    background: var(--color-primary);
    color: white;
  }

  .month-cell--disabled {
    opacity: 0.3;
  }

  .month-cell:disabled {
    cursor: not-allowed;
  }

  .month-cell--loading {
    animation: pulse 1.2s ease-in-out infinite;
  }

  .month-panel__close {
    display: block;
    width: 100%;
    padding: var(--space-2);
    border: 2px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-text-muted);
    font-size: var(--font-size-sm);
    cursor: pointer;
    transition: border-color var(--transition);

    &:hover {
      border-color: var(--color-primary);
    }
  }

  /* ── Slots ──────────────────────────────────────────────── */
  .slots-section {
    margin-top: var(--space-2);
  }

  .slots-loading {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-text-muted);
    font-size: var(--font-size-sm);
    padding: var(--space-4) 0;
  }

  .spinner {
    width: 1rem;
    height: 1rem;
    border: 2px solid var(--color-border);
    border-top-color: var(--color-primary);
    border-radius: 50%;
    animation: spin 0.7s linear infinite;
    flex-shrink: 0;
  }

  @keyframes spin { to { transform: rotate(360deg) } }

  .slots-msg {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    padding: var(--space-4) 0;
  }

  .slots-msg--error { color: var(--color-error); }

  /* ── Waitlist card ──────────────────────────────────────── */
  .waitlist-card {
    margin-top: var(--space-2);
    padding: var(--space-4);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .waitlist-card__text {
    font-size: var(--font-size-sm);
    color: var(--color-text);
  }

  .waitlist-card__hint {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .waitlist-card__hint--success {
    color: var(--color-accepted-text);
    font-weight: 600;
  }

  .waitlist-card__link {
    background: none;
    border: none;
    padding: 0;
    font: inherit;
    color: var(--color-primary);
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .waitlist-card__btn {
    align-self: flex-start;
    padding: var(--space-2) var(--space-4);
    background: var(--color-primary);
    color: var(--color-on-primary, #fff);
    border: none;
    border-radius: var(--radius-md);
    font-size: var(--font-size-sm);
    font-weight: 600;
    cursor: pointer;
    transition: var(--transition);

    &:hover:not(:disabled) { background: var(--color-primary-hover); }
    &:disabled { opacity: 0.6; cursor: default; }
  }

  .waitlist-card__error {
    font-size: var(--font-size-xs);
    color: var(--color-error);
  }

  .slots__label {
    font-size: var(--font-size-sm);
    font-weight: 600;
    color: var(--color-text);
    margin-bottom: var(--space-3);
  }

  .slots__grid {
    list-style: none;
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .slot-btn {
    padding: var(--space-2) var(--space-3);
    border: 2px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    font-size: var(--font-size-sm);
    font-weight: 600;
    color: var(--color-text);
    cursor: pointer;
    transition: border-color var(--transition), background var(--transition);

    &:hover {
      border-color: var(--color-primary);
      background: var(--color-surface-hover);
    }
  }

  .slot-btn--selected {
    border-color: var(--color-primary);
    background: color-mix(in srgb, var(--color-primary) 12%, var(--color-surface));
    color: var(--color-primary);
  }
</style>
