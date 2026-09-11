<script lang="ts">
  import { afterNavigate } from '$app/navigation'
  import { page } from '$app/stores'
  import { resolve } from '$app/paths'
  import LineChart from '$lib/components/charts/LineChart.svelte'
  import BarChart from '$lib/components/charts/BarChart.svelte'
  import RingChart from '$lib/components/charts/RingChart.svelte'
  import type { LineDataset } from '$lib/components/charts/LineChart.svelte'
  import type { RingSegment } from '$lib/components/charts/RingChart.svelte'
  import type { PageData } from './$types'

  let { data }: { data: PageData } = $props()

  const RANGES = [
    { value: 'last7',  label: '7 days'   },
    { value: 'last30', label: '30 days'  },
    { value: 'last90', label: '90 days'  },
    { value: 'all',    label: 'All time' },
    { value: 'custom', label: 'Custom'   },
  ]

  const activeRange = $derived($page.url.searchParams.get('range') ?? 'last30')
  const isCustom    = $derived(activeRange === 'custom')

  // The afterNavigate below re-syncs both of these whenever the range/date query params
  // change (same route, no remount) — each needs its own ignore comment, since
  // an ignore comment only applies to the one statement directly after it.
  // svelte-ignore state_referenced_locally
  let fromDate = $state(data.from.slice(0, 10))
  // svelte-ignore state_referenced_locally
  let toDate   = $state(data.to.slice(0, 10))

  afterNavigate(() => {
    fromDate = data.from.slice(0, 10)
    toDate   = data.to.slice(0, 10)
  })

  function fmtAxisDate(d: string): string {
    return new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', {
      day: 'numeric', month: 'short', timeZone: 'UTC',
    })
  }

  // ── Chart data ─────────────────────────────────────────

  const lineLabels = $derived(data.bookingsOverTime.map(d => fmtAxisDate(d.day)))

  const bookingDatasets = $derived<LineDataset[]>([
    {
      label: 'Total',
      data: data.bookingsOverTime.map(d => d.total),
      color: 'var(--color-primary)',
      fill: true,
    },
    {
      label: 'Completed',
      data: data.bookingsOverTime.map(d => d.completed),
      color: '#22c55e',
      fill: false,
    },
  ])

  const revenueDatasets = $derived<LineDataset[]>([
    {
      label: 'Revenue',
      data: data.bookingsOverTime.map(d => +(d.revenue_pence / 100).toFixed(2)),
      color: '#f59e0b',
      fill: true,
    },
  ])

  const noRevenue = $derived(data.bookingsOverTime.every(d => d.revenue_pence === 0))

  const breakdownSegments = $derived<RingSegment[]>([
    { label: 'Completed', value: data.summary.completed,                                                                                          color: '#22c55e' },
    { label: 'No-show',   value: data.summary.no_shows,                                                                                           color: '#ef4444' },
    { label: 'Cancelled', value: data.summary.cancelled,                                                                                          color: '#71717a' },
    { label: 'Other',     value: Math.max(0, data.summary.total - data.summary.completed - data.summary.no_shows - data.summary.cancelled),        color: '#f59e0b' },
  ])

  const retentionSegments = $derived<RingSegment[]>([
    { label: 'New',       value: data.retention.new_customers,       color: 'var(--color-primary)' },
    { label: 'Returning', value: data.retention.returning_customers, color: '#a1a1aa'              },
  ])

  // ── Stat cards ─────────────────────────────────────────

  type StatCard = { label: string; value: string; sub?: string }

  const statCards = $derived.by((): StatCard[] => {
    const s   = data.summary
    const r   = data.revenue
    const ret = data.retention
    const cards: StatCard[] = [
      { label: 'Total Bookings',      value: String(s.total) },
      { label: 'Completed',           value: String(s.completed) },
      { label: 'No-show Rate',        value: `${s.no_show_rate}%`, sub: `${s.no_shows} no-shows` },
      { label: 'Cancellations',       value: String(s.cancelled) },
      { label: 'Total Revenue',       value: `£${(r.total_revenue_pence / 100).toFixed(2)}` },
      { label: 'Avg Booking Value',   value: `£${(r.avg_booking_value_pence / 100).toFixed(2)}` },
      { label: 'New Customers',       value: String(ret.new_customers) },
      { label: 'Returning Customers', value: String(ret.returning_customers) },
    ]
    if (data.loyaltyEnabled && data.loyalty) {
      cards.push(
        { label: 'Points Issued',   value: String(data.loyalty.points_issued)   },
        { label: 'Points Redeemed', value: String(data.loyalty.points_redeemed) },
      )
    }
    return cards
  })
</script>

<svelte:head>
  <title>Analytics — Jottem Admin</title>
</svelte:head>

<div class="analytics">

  <header class="analytics__header">
    <h1>Analytics</h1>
  </header>

  <div class="range-bar" role="group" aria-label="Date range">
    {#each RANGES as opt (opt.value)}
      <a
        href="{resolve('/admin/analytics')}?range={opt.value}"
        class="range-btn"
        class:range-btn--active={activeRange === opt.value}
      >{opt.label}</a>
    {/each}
  </div>

  {#if isCustom}
    <div class="custom-range">
      <label class="custom-range__field">
        <span>From</span>
        <input type="date" bind:value={fromDate} max={toDate} />
      </label>
      <label class="custom-range__field">
        <span>To</span>
        <input type="date" bind:value={toDate} min={fromDate} />
      </label>
      <a href="{resolve('/admin/analytics')}?range=custom&from={fromDate}&to={toDate}" class="custom-range__apply">Apply</a>
    </div>
  {/if}

  <div class="stats-grid">
    {#each statCards as card (card.label)}
      <div class="stat-card">
        <span class="stat-card__value">{card.value}</span>
        <span class="stat-card__label">{card.label}</span>
        {#if card.sub}
          <span class="stat-card__sub">{card.sub}</span>
        {/if}
      </div>
    {/each}
  </div>

  <LineChart
    title="Bookings over time"
    labels={lineLabels}
    datasets={bookingDatasets}
    emptyMessage="No data for this period"
  />

  <LineChart
    title="Revenue over time"
    labels={lineLabels}
    datasets={revenueDatasets}
    yTickPrefix="£"
    showLegend={false}
    empty={noRevenue}
    emptyMessage="No completed bookings in this period"
  />

  <div class="chart-grid-3">
    <div class="chart-grid-3__primary">
      <BarChart
        title="Popular services"
        labels={data.popularServices.map(s => s.name)}
        values={data.popularServices.map(s => s.booking_count)}
        empty={data.popularServices.length === 0}
        emptyMessage="No bookings in this period"
      />
    </div>

    <RingChart
      title="Booking breakdown"
      segments={breakdownSegments}
      empty={data.summary.total === 0}
      emptyMessage="No bookings in this period"
    />

    <RingChart
      title="Customer retention"
      segments={retentionSegments}
      empty={data.retention.new_customers + data.retention.returning_customers === 0}
      emptyMessage="No customers in this period"
    />
  </div>

</div>

<style>
  .analytics {
    max-width: 1400px;
    margin: 0 auto;
    padding: var(--space-8) var(--space-4);
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
  }

  @media (max-width: 640px) {
    .analytics {
      padding: var(--space-4) var(--space-3);
      gap: var(--space-4);
    }
  }

  .analytics__header h1 {
    font-size: var(--font-size-2xl);
    font-weight: 700;
  }

  /* ── Range bar ───────────────────────────────────── */

  .range-bar {
    display: flex;
    max-width: 100%;
    overflow-x: auto;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    width: max-content;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;

    &::-webkit-scrollbar {
      display: none;
    }
  }

  .range-btn {
    display: inline-flex;
    align-items: center;
    padding: var(--space-2) var(--space-4);
    font-size: var(--font-size-sm);
    font-weight: 500;
    color: var(--color-text-muted);
    background: var(--color-surface);
    text-decoration: none;
    border-right: 1px solid var(--color-border);
    white-space: nowrap;
    transition: var(--transition);

    &:last-child {
      border-right: none;
    }

    &:hover {
      color: var(--color-text);
      background: var(--color-surface-hover);
      text-decoration: none;
    }
  }

  .range-btn--active {
    background: var(--color-primary);
    color: var(--color-on-primary);

    &:hover {
      background: var(--color-primary-hover);
      color: var(--color-on-primary);
    }
  }

  /* ── Custom range ────────────────────────────────── */

  .custom-range {
    display: flex;
    align-items: flex-end;
    gap: var(--space-4);
    flex-wrap: wrap;
  }

  .custom-range__field {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    font-size: var(--font-size-sm);
    font-weight: 500;
    color: var(--color-text-muted);

    & input[type='date'] {
      padding: var(--space-2) var(--space-3);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      background: var(--color-surface);
      color: var(--color-text);
      font-size: var(--font-size-sm);
      font-family: var(--font-sans);
      transition: var(--transition);

      &:focus {
        outline: 2px solid var(--color-primary);
        outline-offset: 1px;
        border-color: var(--color-primary);
      }
    }
  }

  .custom-range__apply {
    display: inline-flex;
    align-items: center;
    padding: var(--space-2) var(--space-4);
    background: var(--color-primary);
    color: var(--color-on-primary);
    font-size: var(--font-size-sm);
    font-weight: 600;
    border-radius: var(--radius-md);
    text-decoration: none;
    transition: var(--transition);

    &:hover {
      background: var(--color-primary-hover);
      text-decoration: none;
    }
  }

  /* ── Stat grid ───────────────────────────────────── */

  .stats-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: var(--space-4);
  }

  @media (max-width: 900px) {
    .stats-grid {
      grid-template-columns: repeat(2, 1fr);
      gap: var(--space-3);
    }
  }

  @media (max-width: 400px) {
    .stats-grid {
      grid-template-columns: 1fr;
    }
  }

  .stat-card {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: var(--space-4) var(--space-6);
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }

  @media (max-width: 640px) {
    .stat-card {
      padding: var(--space-3) var(--space-4);
    }
  }

  .stat-card__value {
    font-size: var(--font-size-2xl);
    font-weight: 700;
    line-height: 1;
    color: var(--color-text);
  }

  .stat-card__label {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
  }

  .stat-card__sub {
    font-size: var(--font-size-xs);
    color: var(--color-text-subtle);
  }

  /* ── 3-col chart grid ────────────────────────────── */

  .chart-grid-3 {
    display: grid;
    grid-template-columns: 1fr;
    gap: var(--space-4);
  }

  @media (min-width: 640px) {
    .chart-grid-3 {
      grid-template-columns: 1fr 1fr;
    }

    /* Services bar spans full width; two ring charts share the row below */
    .chart-grid-3__primary {
      grid-column: 1 / -1;
    }
  }

  @media (min-width: 1024px) {
    .chart-grid-3 {
      grid-template-columns: repeat(3, 1fr);
    }

    .chart-grid-3__primary {
      grid-column: auto;
    }
  }
</style>
