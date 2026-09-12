<script lang="ts">
  import { onDestroy, onMount } from 'svelte'

  const SCRIPT_ID = 'cf-turnstile-script'
  const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js'

  let {
    siteKey,
    // eslint-disable-next-line no-useless-assignment -- the '' default is real: it's the fallback for unbound usage, even though this component always binds it in practice and never reads it back itself
    token = $bindable(''),
  }: {
    siteKey: string
    token?: string
  } = $props()

  let container: HTMLDivElement
  let widgetId: string | undefined
  let pollId: ReturnType<typeof setInterval> | undefined

  function render() {
    if (!window.turnstile || !container) return
    widgetId = window.turnstile.render(container, {
      sitekey: siteKey,
      callback: (t: string) => { token = t },
      'expired-callback': () => { token = '' },
      'error-callback': () => { token = '' },
    })
  }

  onMount(() => {
    if (window.turnstile) {
      render()
      return
    }

    if (!document.getElementById(SCRIPT_ID)) {
      const script = document.createElement('script')
      script.id = SCRIPT_ID
      script.src = SCRIPT_SRC
      script.async = true
      script.defer = true
      document.head.appendChild(script)
    }

    // The script loads asynchronously; poll rather than wire up a global
    // onload callback, since only one widget is ever on a page at a time.
    pollId = setInterval(() => {
      if (!window.turnstile) return
      clearInterval(pollId)
      render()
    }, 50)
  })

  onDestroy(() => {
    if (pollId) clearInterval(pollId)
    if (widgetId && window.turnstile) window.turnstile.remove(widgetId)
  })
</script>

<div bind:this={container}></div>
