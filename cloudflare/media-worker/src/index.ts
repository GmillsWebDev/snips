interface Env {
  BUCKET: R2Bucket
}

// Public, read-only proxy in front of a private R2 bucket. Uploads never go
// through this Worker — the SvelteKit app writes directly to R2 via
// pre-signed PUT URLs (see app/src/lib/server/r2.ts). This exists purely
// because a custom domain for R2 needs a paid Cloudflare plan unless the
// whole domain's DNS moves there — see R2-MEDIA-UPLOAD-PLAN.md.
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } })
    }

    const key = new URL(request.url).pathname.slice(1)
    if (!key) return new Response('Not Found', { status: 404 })

    const object = await env.BUCKET.get(key)
    if (!object) return new Response('Not Found', { status: 404 })

    const headers = new Headers()
    object.writeHttpMetadata(headers)
    headers.set('etag', object.httpEtag)
    headers.set('cache-control', 'public, max-age=31536000, immutable')

    if (request.method === 'HEAD') return new Response(null, { headers })
    return new Response(object.body, { headers })
  }
}
