// Lets a "Cookie settings" button in any footer reopen the consent banner
// that lives once, at the root layout, inside CookieConsent.svelte — rather
// than every page needing its own copy of the consent state/logic. Plain
// imperative registration, not reactive state: CookieConsent.svelte is
// always mounted before any footer button could plausibly be clicked, so
// there's no cross-module reactivity to coordinate, just a function to call.
let handler: (() => void) | null = null

export function registerCookieSettingsHandler(fn: () => void): void {
  handler = fn
}

export function openCookieSettings(): void {
  handler?.()
}
