<script lang="ts">
  import Toggle from '$lib/components/ui/Toggle.svelte'
  import ComingSoon from '$lib/components/ui/ComingSoon.svelte'
</script>

<section class="settings-section">
  <h2 class="settings-section__title">Display Settings</h2>

  <!-- Info panel toggle (coming soon) -->
  <div class="setting-row">
    <div class="setting-row__info">
      <span class="setting-row__label">Customer info panel <ComingSoon /></span>
      <span class="setting-row__desc">Show a temporary message to customers during the booking flow (e.g. holiday hours, promotions)</span>
    </div>
    <Toggle checked={false} disabled label="Customer info panel" />
  </div>

  <hr class="divider" />

  <!-- Info panel message (coming soon) -->
  <div class="setting-row setting-row--stacked">
    <span class="setting-row__label">Info panel message <ComingSoon /></span>
    <textarea
      class="panel-textarea"
      placeholder="Enter a message to display to customers"
      disabled
      rows="3"
    ></textarea>
  </div>

  <hr class="divider" />

  <!-- Info panel expiry (coming soon) -->
  <div class="setting-row">
    <div class="setting-row__info">
      <span class="setting-row__label">Hide panel after <ComingSoon /></span>
    </div>
    <input type="date" class="date-input" disabled />
  </div>
</section>

<style>
  .settings-section {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: var(--space-6);
    display: flex;
    flex-direction: column;
  }

  .settings-section__title {
    font-size: var(--font-size-xs);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--color-text-muted);
    margin-bottom: var(--space-4);
  }

  .divider {
    border: none;
    border-top: 1px solid var(--color-border);
    margin: 0;
  }

  .setting-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-6);
    padding: var(--space-4) 0;
  }

  .setting-row--stacked {
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-2);
  }

  .setting-row__info {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    flex: 1;
    min-width: 0;
  }

  .setting-row__label {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--font-size-sm);
    font-weight: 600;
    color: var(--color-text);
  }

  .setting-row__desc {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    line-height: 1.4;
  }

  .panel-textarea {
    width: 100%;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    font-size: var(--font-size-sm);
    font-family: var(--font-sans);
    color: var(--color-text-muted);
    background: var(--color-bg);
    resize: vertical;
    min-height: 5rem;
    box-sizing: border-box;
    opacity: 0.6;
    cursor: not-allowed;
  }

  .date-input {
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    font-size: var(--font-size-sm);
    font-family: var(--font-sans);
    color: var(--color-text-muted);
    background: var(--color-bg);
    opacity: 0.6;
    cursor: not-allowed;
  }
</style>
