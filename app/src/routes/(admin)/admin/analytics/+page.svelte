<script lang="ts">
  import { afterNavigate } from '$app/navigation'
  import { page } from '$app/stores'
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

  let fromDate = $state(data.from.slice(0, 10))
  let toDate   = $state(data.to.slice(0, 10))

  function fmtAxisDate(d: string): string {
    return new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', {
      day: 'numeric', month: 'short', timeZone: 'UTC',
    })
  }

  type StatCard = { label: string; value: string; sub?: string }
  function buildStatCards(): StatCard[] {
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
  }

  const statCards = $derived(buildStatCards())

  // Canvas refs — no $state needed; only read after mount inside initCharts
  let cvBookings:  HTMLCanvasElement | null = null
  let cvRevenue:   HTMLCanvasElement | null = null
  let cvServices:  HTMLCanvasElement | null = null
  let cvBreakdown: HTMLCanvasElement | null = null
  let cvRetention: HTMLCanvasElement | null = null

  type ChartLike = { destroy(): void }
  let charts: ChartLike[] = []

  function destroyCharts() {
    for (const c of charts) c.destroy()
    charts = []
  }

  async function initCharts() {
    destroyCharts()

    const { Chart, registerables } = await import('chart.js')
    Chart.register(...registerables)

    const brand    = getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim() || '#2d5a27'
    const grid     = 'rgba(0,0,0,0.06)'
    const tick     = '#71717a'
    const tooltip  = { backgroundColor: '#18181b', titleColor: '#e5e7eb', bodyColor: '#9ca3af', padding: 10 }
    const legend   = { labels: { color: tick, boxWidth: 12, font: { size: 12 } } }
    const labels   = data.bookingsOverTime.map(d => fmtAxisDate(d.day))
    const nPoints  = labels.length > 30 ? 0 : 3

    // 1. Bookings over time
    if (cvBookings) {
      charts.push(new Chart(cvBookings, {
        type: 'line',
        data: {
          labels,
          datasets: [
            {
              label: 'Total',
              data: data.bookingsOverTime.map(d => d.total),
              borderColor: brand,
              backgroundColor: `${brand}22`,
              fill: true,
              tension: 0.3,
              pointRadius: nPoints,
            },
            {
              label: 'Completed',
              data: data.bookingsOverTime.map(d => d.completed),
              borderColor: '#22c55e',
              backgroundColor: 'transparent',
              fill: false,
              tension: 0.3,
              pointRadius: nPoints,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { tooltip, legend },
          scales: {
            x: { ticks: { color: tick, maxTicksLimit: 12 }, grid: { color: grid } },
            y: { ticks: { color: tick, stepSize: 1 }, grid: { color: grid }, beginAtZero: true },
          },
        },
      }))
    }

    // 2. Revenue over time
    if (cvRevenue) {
      charts.push(new Chart(cvRevenue, {
        type: 'line',
        data: {
          labels,
          datasets: [{
            label: 'Revenue',
            data: data.bookingsOverTime.map(d => +(d.revenue_pence / 100).toFixed(2)),
            borderColor: '#f59e0b',
            backgroundColor: '#f59e0b22',
            fill: true,
            tension: 0.3,
            pointRadius: nPoints,
          }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { tooltip, legend: { display: false } },
          scales: {
            x: { ticks: { color: tick, maxTicksLimit: 12 }, grid: { color: grid } },
            y: {
              ticks: { color: tick, callback: (v: unknown) => `£${v}` },
              grid: { color: grid },
              beginAtZero: true,
            },
          },
        },
      }))
    }

    // 3. Popular services (horizontal bar)
    if (cvServices && data.popularServices.length) {
      charts.push(new Chart(cvServices, {
        type: 'bar',
        data: {
          labels: data.popularServices.map(s => s.name),
          datasets: [{
            label: 'Bookings',
            data: data.popularServices.map(s => s.booking_count),
            backgroundColor: `${brand}cc`,
            borderColor: brand,
            borderWidth: 1,
            borderRadius: 4,
          }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          indexAxis: 'y' as const,
          plugins: { tooltip, legend: { display: false } },
          scales: {
            x: { ticks: { color: tick, stepSize: 1 }, grid: { color: grid }, beginAtZero: true },
            y: { ticks: { color: tick } },
          },
        },
      }))
    }

    // Shared inline plugin for doughnut center total
    const centerText = {
      id: 'centerText',
      beforeDraw(chart: { config: { type: string }; data: { datasets: { data: number[] }[] }; ctx: CanvasRenderingContext2D; chartArea: { left: number; right: number; top: number; bottom: number } | null }) {
        if (chart.config.type !== 'doughnut' || !chart.chartArea) return
        const { ctx, chartArea } = chart
        const cx = (chartArea.left + chartArea.right) / 2
        const cy = (chartArea.top + chartArea.bottom) / 2
        const total = chart.data.datasets[0]?.data.reduce((a, b) => a + b, 0) ?? 0
        ctx.save()
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = '#18181b'
        ctx.font = 'bold 22px system-ui, sans-serif'
        ctx.fillText(String(total), cx, cy)
        ctx.restore()
      },
    }

    const doughnutOptions = {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '65%',
      plugins: {
        tooltip,
        legend: { position: 'bottom' as const, labels: { color: tick, boxWidth: 12, padding: 16, font: { size: 12 } } },
      },
    }

    // 4. Booking breakdown
    if (cvBreakdown && data.summary.total > 0) {
      const s = data.summary
      charts.push(new Chart(cvBreakdown, {
        type: 'doughnut',
        data: {
          labels: ['Completed', 'No-show', 'Cancelled', 'Other'],
          datasets: [{
            data: [s.completed, s.no_shows, s.cancelled, Math.max(0, s.total - s.completed - s.no_shows - s.cancelled)],
            backgroundColor: ['#22c55e', '#ef4444', '#71717a', '#f59e0b'],
            borderWidth: 0,
            hoverOffset: 4,
          }],
        },
        options: doughnutOptions,
        plugins: [centerText],
      }))
    }

    // 5. Retention
    const retTotal = data.retention.new_customers + data.retention.returning_customers
    if (cvRetention && retTotal > 0) {
      charts.push(new Chart(cvRetention, {
        type: 'doughnut',
        data: {
          labels: ['New', 'Returning'],
          datasets: [{
            data: [data.retention.new_customers, data.retention.returning_customers],
            backgroundColor: [brand, '#a1a1aa'],
            borderWidth: 0,
            hoverOffset: 4,
          }],
        },
        options: doughnutOptions,
        plugins: [centerText],
      }))
    }
  }

  afterNavigate(async () => {
    fromDate = data.from.slice(0, 10)
    toDate   = data.to.slice(0, 10)
    await initCharts()
  })
</script>

<svelte:head>
  <title>Analytics — Snips Admin</title>
</svelte:head>

<div class="analytics">

  <header class="analytics__header">
    <h1>Analytics</h1>
  </header>

  <div class="range-bar" role="group" aria-label="Date range">
    {#each RANGES as opt}
      <a
        href={opt.value === 'custom' ? `?range=custom` : `?range=${opt.value}`}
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
      <a href="?range=custom&from={fromDate}&to={toDate}" class="custom-range__apply">Apply</a>
    </div>
  {/if}

  <div class="stats-grid">
    {#each statCards as card}
      <div class="stat-card">
        <span class="stat-card__value">{card.value}</span>
        <span class="stat-card__label">{card.label}</span>
        {#if card.sub}
          <span class="stat-card__sub">{card.sub}</span>
        {/if}
      </div>
    {/each}
  </div>

  <div class="chart-card">
    <h2 class="chart-card__title">Bookings over time</h2>
    <div class="chart-wrap">
      {#if data.bookingsOverTime.length === 0}
        <p class="chart-empty">No data for this period</p>
      {:else}
        <canvas bind:this={cvBookings}></canvas>
      {/if}
    </div>
  </div>

  <div class="chart-card">
    <h2 class="chart-card__title">Revenue over time</h2>
    <div class="chart-wrap">
      {#if data.bookingsOverTime.every(d => d.revenue_pence === 0)}
        <p class="chart-empty">No completed bookings in this period</p>
      {:else}
        <canvas bind:this={cvRevenue}></canvas>
      {/if}
    </div>
  </div>

  <div class="chart-grid-3">

    <div class="chart-card">
      <h2 class="chart-card__title">Popular services</h2>
      <div class="chart-wrap chart-wrap--tall">
        {#if data.popularServices.length === 0}
          <p class="chart-empty">No bookings in this period</p>
        {:else}
          <canvas bind:this={cvServices}></canvas>
        {/if}
      </div>
    </div>

    <div class="chart-card">
      <h2 class="chart-card__title">Booking breakdown</h2>
      <div class="chart-wrap chart-wrap--doughnut">
        {#if data.summary.total === 0}
          <p class="chart-empty">No bookings in this period</p>
        {:else}
          <canvas bind:this={cvBreakdown}></canvas>
        {/if}
      </div>
    </div>

    <div class="chart-card">
      <h2 class="chart-card__title">Customer retention</h2>
      <div class="chart-wrap chart-wrap--doughnut">
        {#if data.retention.new_customers + data.retention.returning_customers === 0}
          <p class="chart-empty">No customers in this period</p>
        {:else}
          <canvas bind:this={cvRetention}></canvas>
        {/if}
      </div>
    </div>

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

  .analytics__header h1 {
    font-size: var(--font-size-2xl);
    font-weight: 700;
  }

  /* ── Range bar ───────────────────────────────────── */

  .range-bar {
    display: flex;
    width: max-content;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    overflow: hidden;
    flex-wrap: wrap;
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

  @media (max-width: 768px) {
    .stats-grid {
      grid-template-columns: repeat(2, 1fr);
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

  /* ── Chart cards ─────────────────────────────────── */

  .chart-card {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: var(--space-6);
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .chart-card__title {
    font-size: var(--font-size-base);
    font-weight: 600;
    color: var(--color-text);
  }

  .chart-wrap {
    position: relative;
    height: 280px;
    display: flex;
    align-items: center;
    justify-content: center;

    & canvas {
      position: absolute;
      inset: 0;
      width: 100% !important;
      height: 100% !important;
    }
  }

  .chart-wrap--tall {
    height: 260px;
  }

  .chart-wrap--doughnut {
    height: 300px;
  }

  .chart-empty {
    font-size: var(--font-size-sm);
    color: var(--color-text-subtle);
    text-align: center;
  }

  /* ── 3-col chart grid ────────────────────────────── */

  .chart-grid-3 {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--space-4);
  }

  @media (max-width: 1024px) {
    .chart-grid-3 {
      grid-template-columns: 1fr;
    }
  }
</style>
