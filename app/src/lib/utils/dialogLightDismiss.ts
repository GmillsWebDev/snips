import type { Action } from 'svelte/action'

/**
 * Click-outside-to-close fallback for a modal <dialog closedby="any">.
 *
 * `closedby="any"` gives native light dismiss in Chrome/Edge/Firefox, but Safari doesn't
 * support it yet — there, a modal <dialog> still closes on Esc/back gesture but ignores
 * backdrop clicks. This action fills only that gap, and is a no-op where `closedby` is
 * supported natively.
 *
 * Tests the pointer position rather than event.target: the <dialog> element is also the
 * target for clicks on its own padding and the gaps between its children, so a target
 * check would wrongly dismiss on those. Requires both press and release outside, so a
 * text-selection drag that ends on the backdrop doesn't dismiss.
 */
export const dialogLightDismiss: Action<HTMLDialogElement, () => void> = (node, onDismiss) => {
  if ('closedBy' in HTMLDialogElement.prototype) return

  let dismiss = onDismiss
  let pressedOutside = false

  const outside = (e: PointerEvent) => {
    const r = node.getBoundingClientRect()
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
  }
  const down = (e: PointerEvent) => {
    pressedOutside = outside(e)
  }
  const up = (e: PointerEvent) => {
    if (pressedOutside && outside(e)) dismiss()
  }

  node.addEventListener('pointerdown', down)
  node.addEventListener('pointerup', up)

  return {
    update(next) {
      dismiss = next
    },
    destroy() {
      node.removeEventListener('pointerdown', down)
      node.removeEventListener('pointerup', up)
    },
  }
}
