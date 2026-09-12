<script lang="ts">
  import { afterNavigate } from '$app/navigation'

  export type LineDataset = {
    label: string
    data: number[]
    color: string        // hex or 'var(--css-prop)'
    fill?: boolean       // fills to x-axis; defaults false
    fillColor?: string   // explicit fill bg; defaults to color + '22'
  }

  let {
    title,
    labels,
    datasets,
    yTickPrefix  = '',
    showLegend   = true,
    emptyMessage = 'No data for this period',
    height       = 280,
    empty        = false,
  }: {
    title: string
    labels: string[]
    datasets: LineDataset[]
    yTickPrefix?: string
    showLegend?: boolean
    emptyMessage?: string
    height?: number
    empty?: boolean
  } = $props()

  const isEmpty = $derived(empty || labels.length === 0)

  let canvas: HTMLCanvasElement | null = $state(null)
  let chart: { destroy(): void } | null = null

  function resolveColor(color: string): string {
    if (!color.startsWith('var(')) return color
    const m = color.match(/var\(\s*(--[^,)]+)/)
    return m ? getComputedStyle(document.documentElement).getPropertyValue(m[1]).trim() || '#2d5a27' : color
  }

  async function initChart() {
    chart?.destroy()
    chart = null
    if (!canvas || isEmpty) return

    const { Chart, registerables } = await import('chart.js')
    Chart.register(...registerables)

    const tick    = '#71717a'
    const grid    = 'rgba(0,0,0,0.06)'
    const nPoints = labels.length > 30 ? 0 : 3

    chart = new Chart(canvas, {
      type: 'line',
      data: {
        labels,
        datasets: datasets.map(ds => {
          const color = resolveColor(ds.color)
          return {
            label: ds.label,
            data: ds.data,
            borderColor: color,
            backgroundColor: ds.fillColor ?? (ds.fill ? `${color}22` : 'transparent'),
            fill: ds.fill ?? false,
            tension: 0.3,
            pointRadius: nPoints,
          }
        }),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          tooltip: { backgroundColor: '#18181b', titleColor: '#e5e7eb', bodyColor: '#9ca3af', padding: 10 },
          legend: showLegend
            ? { labels: { color: tick, boxWidth: 12, font: { size: 12 } } }
            : { display: false },
        },
        scales: {
          x: {
            ticks: { color: tick, maxTicksLimit: 10 },
            grid: { color: grid },
          },
          y: {
            ticks: {
              color: tick,
              stepSize: 1,
              ...(yTickPrefix ? { callback: (v: unknown) => `${yTickPrefix}${v}` } : {}),
            },
            grid: { color: grid },
            beginAtZero: true,
          },
        },
      },
    })
  }

  afterNavigate(() => { initChart() })
</script>

<div class="chart-card">
  <h2 class="chart-card__title">{title}</h2>
  <div class="chart-wrap" style="--chart-h: {height}px">
    {#if isEmpty}
      <p class="chart-empty">{emptyMessage}</p>
    {:else}
      <canvas bind:this={canvas}></canvas>
    {/if}
  </div>
</div>

<style>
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
    height: var(--chart-h, 280px);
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

  @media (max-width: 640px) {
    .chart-wrap {
      height: min(220px, var(--chart-h, 280px));
    }
    .chart-card {
      padding: var(--space-4);
    }
  }

  .chart-empty {
    font-size: var(--font-size-sm);
    color: var(--color-text-subtle);
    text-align: center;
  }
</style>
