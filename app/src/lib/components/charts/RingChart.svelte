<script lang="ts">
  import { afterNavigate } from '$app/navigation'

  export type RingSegment = {
    label: string
    value: number
    color: string   // hex or 'var(--css-prop)'
  }

  let {
    title,
    segments,
    emptyMessage = 'No data for this period',
    height       = 300,
    showTotal    = true,
    empty        = false,
  }: {
    title: string
    segments: RingSegment[]
    emptyMessage?: string
    height?: number
    showTotal?: boolean
    empty?: boolean
  } = $props()

  const isEmpty = $derived(empty || segments.length === 0 || segments.every(s => s.value === 0))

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

    const tick = '#71717a'

    const centerTextPlugin = showTotal ? {
      id: 'centerText',
      beforeDraw(c: { config: { type: string }; data: { datasets: { data: number[] }[] }; ctx: CanvasRenderingContext2D; chartArea: { left: number; right: number; top: number; bottom: number } | null }) {
        if (c.config.type !== 'doughnut' || !c.chartArea) return
        const { ctx, chartArea } = c
        const cx = (chartArea.left + chartArea.right) / 2
        const cy = (chartArea.top + chartArea.bottom) / 2
        const total = c.data.datasets[0]?.data.reduce((a, b) => a + b, 0) ?? 0
        ctx.save()
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = '#18181b'
        ctx.font = 'bold 22px system-ui, sans-serif'
        ctx.fillText(String(total), cx, cy)
        ctx.restore()
      },
    } : null

    chart = new Chart(canvas, {
      type: 'doughnut',
      data: {
        labels: segments.map(s => s.label),
        datasets: [{
          data: segments.map(s => s.value),
          backgroundColor: segments.map(s => resolveColor(s.color)),
          borderWidth: 0,
          hoverOffset: 4,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '65%',
        plugins: {
          tooltip: { backgroundColor: '#18181b', titleColor: '#e5e7eb', bodyColor: '#9ca3af', padding: 10 },
          legend: { position: 'bottom', labels: { color: tick, boxWidth: 12, padding: 16, font: { size: 12 } } },
        },
      },
      plugins: centerTextPlugin ? [centerTextPlugin] : [],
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
    height: var(--chart-h, 300px);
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
      height: min(260px, var(--chart-h, 300px));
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
