<script lang="ts">
  import { enhance } from '$app/forms'
  import { resolve } from '$app/paths'
  import Toast from '$lib/components/ui/Toast.svelte'
  import type { PageData } from './$types'
  import type { WaitlistEntry } from './+page.server'

  let { data }: { data: PageData } = $props()

  let closingId = $state<string | null>(null)
  let showToast = $state(false)
  let toastMessage = $state('')

  $effect(() => {
    if (!showToast) return
    const t = setTimeout(() => { showToast = false }, 5000)
    return () => clearTimeout(t)
  })

  type ServiceGroup = { serviceName: string; entries: WaitlistEntry[] }
  type DateGroup = { date: string; serviceGroups: ServiceGroup[] }

  const groupedByDate = $derived.by((): DateGroup[] => {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- local grouping scratch structure, converted to a plain array below; never stored as reactive state
    const dateMap = new Map<string, Map<string, WaitlistEntry[]>>()

    for (const entry of data.entries) {
      let serviceMap = dateMap.get(entry.requestedDate)
      if (!serviceMap) {
        // eslint-disable-next-line svelte/prefer-svelte-reactivity -- same local scratch structure as dateMap above
        serviceMap = new Map()
        dateMap.set(entry.requestedDate, serviceMap)
      }
      let list = serviceMap.get(entry.serviceName)
      if (!list) {
        list = []
        serviceMap.set(entry.serviceName, list)
      }
      list.push(entry)
    }

    return Array.from(dateMap.entries()).map(([date, serviceMap]) => ({
      date,
      serviceGroups: Array.from(serviceMap.entries()).map(([serviceName, entries]) => ({
        serviceName,
        entries,
      })),
    }))
  })

  function formatDateHeading(dateStr: string): string {
    const d = new Date(`${dateStr}T12:00:00Z`)
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(d)
  }

  function formatExpires(iso: string): string {
    const d = new Date(iso)
    const time = d.toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' })
    const date = d.toLocaleDateString('en-GB', { timeZone: 'Europe/London', day: '2-digit', month: 'short' })
    return `${time} ${date}`
  }

  function formatJoined(iso: string): string {
    const date = new Date(iso).toLocaleDateString('en-GB', {
      timeZone: 'Europe/London',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
    const time = new Date(iso).toLocaleTimeString('en-GB', {
      timeZone: 'Europe/London',
      hour: '2-digit',
      minute: '2-digit',
    })
    return `${date} ${time}`
  }

  const statusLabels: Record<WaitlistEntry['status'], string> = {
    waiting: 'Waiting',
    notified: 'Notified',
    booked: 'Booked',
    expired: 'Expired',
    closed: 'Closed',
  }

  const emptyMessage = $derived(
    data.tab === 'past'
      ? 'No waitlist entries in the last 7 days.'
      : 'No upcoming waitlist entries.'
  )

  const hasCustomRange = $derived(!!data.from || !!data.to)
  const showRangeFilter = $derived(groupedByDate.length > 3 || hasCustomRange)
</script>

<svelte:head>
  <title>Waitlist — Jottem Admin</title>
</svelte:head>

<div class="wl-page">
  <header class="wl-page__header">
    <h1>Waitlist</h1>
  </header>

  {#if !data.waitlistEnabled}
    <div class="wl-disabled-banner">
      <p class="wl-disabled-banner__text">
        The waitlist is currently disabled. <a href={resolve('/admin/settings')}>Enable it in Settings</a> to start accepting waitlist entries.
      </p>
    </div>
  {/if}

  <nav class="wl-tabs">
    <a href="{resolve('/admin/waitlist')}?tab=upcoming" class="wl-tab" class:wl-tab--active={data.tab === 'upcoming'}>Upcoming</a>
    <a href="{resolve('/admin/waitlist')}?tab=past" class="wl-tab" class:wl-tab--active={data.tab === 'past'}>Past</a>
  </nav>

  {#if showRangeFilter}
    <form method="get" class="wl-range-filter">
      <input type="hidden" name="tab" value={data.tab} />
      <label class="wl-range-filter__field">
        From
        <input
          type="date"
          name="from"
          value={data.from ?? ''}
          min={data.tabBounds.floor}
          max={data.tabBounds.ceiling ?? undefined}
        />
      </label>
      <label class="wl-range-filter__field">
        To
        <input
          type="date"
          name="to"
          value={data.to ?? ''}
          min={data.tabBounds.floor}
          max={data.tabBounds.ceiling ?? undefined}
        />
      </label>
      <button type="submit" class="wl-range-filter__submit">Filter</button>
      {#if hasCustomRange}
        <a href="{resolve('/admin/waitlist')}?tab={data.tab}" class="wl-range-filter__clear">Clear</a>
      {/if}
    </form>
  {/if}

  {#if data.entries.length === 0}
    <div class="empty-state">
      <p class="empty-state__message">{emptyMessage}</p>
    </div>
  {:else}
    <div class="wl-groups">
      {#each groupedByDate as dateGroup (dateGroup.date)}
        <section class="wl-date-group">
          <h2 class="wl-date-group__heading">{formatDateHeading(dateGroup.date)}</h2>

          {#each dateGroup.serviceGroups as serviceGroup (serviceGroup.serviceName)}
            <div class="wl-service-group">
              <h3 class="wl-service-group__heading">
                {serviceGroup.serviceName} &mdash; {serviceGroup.entries.length}
                {serviceGroup.entries.length === 1 ? 'entry' : 'entries'}
              </h3>

              <div class="table-wrap">
                <table class="wl-table">
                  <thead>
                    <tr>
                      <th>Position</th>
                      <th>Customer</th>
                      <th>Email</th>
                      <th>Status</th>
                      <th>Joined</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {#each serviceGroup.entries as entry (entry.id)}
                      <tr>
                        <td class="wl-table__position">#{entry.position}</td>
                        <td>{entry.customerName}</td>
                        <td class="wl-table__email">{entry.customerEmail}</td>
                        <td>
                          <span class="status-badge status-badge--{entry.status}">
                            {statusLabels[entry.status]}
                          </span>
                          {#if entry.status === 'notified' && entry.expiresAt}
                            <span class="wl-table__expires">Expires {formatExpires(entry.expiresAt)}</span>
                          {/if}
                        </td>
                        <td class="wl-table__meta">{formatJoined(entry.createdAt)}</td>
                        <td class="wl-table__actions">
                          {#if entry.status === 'waiting' || entry.status === 'notified'}
                            <form
                              method="post"
                              action="?/closeEntry"
                              use:enhance={() => {
                                closingId = entry.id
                                return async ({ result, update }) => {
                                  if (result.type === 'failure') {
                                    const d = result.data as Record<string, unknown>
                                    toastMessage = String(d.message ?? 'Failed to close entry')
                                    showToast = true
                                  }
                                  await update()
                                  closingId = null
                                }
                              }}
                            >
                              <input type="hidden" name="entryId" value={entry.id} />
                              <button
                                type="submit"
                                class="action-btn"
                                disabled={closingId === entry.id}
                              >{closingId === entry.id ? 'Closing…' : 'Close'}</button>
                            </form>
                          {/if}
                        </td>
                      </tr>
                    {/each}
                  </tbody>
                </table>
              </div>
            </div>
          {/each}
        </section>
      {/each}
    </div>
  {/if}

  <div class="toast-container">
    <Toast show={showToast} message={toastMessage} type="error" />
  </div>
</div>

<style>
  .wl-page {
    max-width: 960px;
    margin: 0 auto;
    padding: var(--space-8) var(--space-4);
    display: flex;
    flex-direction: column;
    gap: var(--space-6);
  }

  .wl-page__header h1 {
    font-size: var(--font-size-2xl);
    font-weight: 700;
  }

  /* ── Disabled banner ─────────────────────────────── */

  .wl-disabled-banner {
    padding: var(--space-4);
    background: var(--color-pending-bg);
    border: 1px solid var(--color-pending-text);
    border-radius: var(--radius-lg);
  }

  .wl-disabled-banner__text {
    font-size: var(--font-size-sm);
    color: var(--color-pending-text);
    margin: 0;
    line-height: 1.5;
  }

  .wl-disabled-banner__text a {
    color: inherit;
    font-weight: 600;
    text-decoration: underline;
  }

  /* ── Tabs ────────────────────────────────────────── */

  .wl-tabs {
    display: flex;
    gap: var(--space-1);
    border-bottom: 1px solid var(--color-border);
  }

  .wl-tab {
    padding: var(--space-2) var(--space-3);
    font-size: var(--font-size-sm);
    font-weight: 500;
    color: var(--color-text-muted);
    text-decoration: none;
    border-bottom: 2px solid transparent;
    transition: var(--transition);

    &:hover { color: var(--color-text); }
  }

  .wl-tab--active {
    color: var(--color-text);
    border-bottom-color: var(--color-primary);
  }

  /* ── Range filter ────────────────────────────────── */

  .wl-range-filter {
    display: flex;
    align-items: flex-end;
    flex-wrap: wrap;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
  }

  .wl-range-filter__field {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    font-size: var(--font-size-xs);
    font-weight: 500;
    color: var(--color-text-muted);
  }

  .wl-range-filter__field input {
    padding: var(--space-1) var(--space-2);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    font-size: var(--font-size-sm);
    color: var(--color-text);
    background: var(--color-bg);

    &:focus {
      outline: none;
      border-color: var(--color-primary);
    }
  }

  .wl-range-filter__submit {
    padding: var(--space-1) var(--space-4);
    background: var(--color-primary);
    color: var(--color-on-primary, #fff);
    border: none;
    border-radius: var(--radius-md);
    font-size: var(--font-size-sm);
    font-weight: 500;
    cursor: pointer;
    transition: var(--transition);

    &:hover { background: var(--color-primary-hover); }
  }

  .wl-range-filter__clear {
    font-size: var(--font-size-sm);
    color: var(--color-text-muted);
    text-decoration: underline;
    padding-bottom: var(--space-1);
  }

  /* ── Empty state ─────────────────────────────────── */

  .empty-state {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: var(--space-12) var(--space-8);
    text-align: center;
  }

  .empty-state__message {
    font-size: var(--font-size-lg);
    font-weight: 500;
    color: var(--color-text-muted);
  }

  /* ── Groups ──────────────────────────────────────── */

  .wl-groups {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
  }

  .wl-date-group {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .wl-date-group__heading {
    font-size: var(--font-size-lg);
    font-weight: 700;
    padding-bottom: var(--space-2);
    border-bottom: 1px solid var(--color-border);
  }

  .wl-service-group {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .wl-service-group__heading {
    font-size: var(--font-size-sm);
    font-weight: 600;
    color: var(--color-text-muted);
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  /* ── Table ───────────────────────────────────────── */

  .table-wrap {
    overflow-x: auto;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
  }

  .wl-table {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--font-size-sm);
  }

  .wl-table thead {
    border-bottom: 1px solid var(--color-border);
  }

  .wl-table th {
    padding: var(--space-3) var(--space-4);
    text-align: left;
    font-weight: 600;
    font-size: var(--font-size-xs);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .wl-table td {
    padding: var(--space-3) var(--space-4);
    color: var(--color-text);
    border-bottom: 1px solid var(--color-border);
    vertical-align: middle;
  }

  .wl-table tbody tr:last-child td { border-bottom: none; }

  .wl-table tbody tr {
    transition: var(--transition);

    &:hover { background: var(--color-surface-hover); }
  }

  .wl-table__position {
    font-variant-numeric: tabular-nums;
    color: var(--color-text-muted);
  }

  .wl-table__email {
    color: var(--color-text-muted);
  }

  .wl-table__meta {
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .wl-table__expires {
    display: block;
    margin-top: var(--space-1);
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .wl-table__actions {
    white-space: nowrap;
    width: 1px;
  }

  /* ── Status badge ────────────────────────────────── */

  .status-badge {
    display: inline-flex;
    align-items: center;
    padding: 2px var(--space-2);
    border-radius: var(--radius-full);
    font-size: var(--font-size-xs);
    font-weight: 500;
    white-space: nowrap;
  }

  .status-badge--waiting {
    background: var(--color-surface-hover);
    color: var(--color-text-muted);
    border: 1px solid var(--color-border);
  }

  .status-badge--notified {
    background: var(--color-pending-bg);
    color: var(--color-pending-text);
  }

  .status-badge--booked {
    background: var(--color-accepted-bg);
    color: var(--color-accepted-text);
  }

  .status-badge--expired {
    background: var(--color-rejected-bg);
    color: var(--color-rejected-text);
  }

  .status-badge--closed {
    background: var(--color-surface-hover);
    color: var(--color-text-muted);
    border: 1px solid var(--color-border);
  }

  /* ── Action button ───────────────────────────────── */

  .action-btn {
    display: inline-flex;
    align-items: center;
    font-size: var(--font-size-xs);
    font-weight: 500;
    color: var(--color-text-muted);
    padding: var(--space-1) var(--space-2);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    background: none;
    cursor: pointer;
    transition: var(--transition);

    &:hover:not(:disabled) {
      color: var(--color-rejected-text);
      border-color: var(--color-rejected-text);
      background: var(--color-rejected-bg);
    }

    &:disabled {
      opacity: 0.4;
      cursor: default;
    }
  }

  /* ── Toast ───────────────────────────────────────── */

  .toast-container {
    position: fixed;
    bottom: var(--space-6);
    left: 50%;
    transform: translateX(-50%);
    z-index: 200;
    width: max-content;
    max-width: calc(100vw - var(--space-8));
    pointer-events: none;
  }
</style>
