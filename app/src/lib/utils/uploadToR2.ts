export type MediaKind = 'logo' | 'promo'

// Two-step upload: ask the server for a pre-signed R2 URL scoped to the
// current shop, then PUT the file straight to R2 — file bytes never touch
// the SvelteKit server. Returns the final public (Worker-served) URL, which
// the caller then submits via a normal form action to persist it.
export async function uploadImage(file: File, kind: MediaKind): Promise<string> {
  const urlRes = await fetch('/admin/media/upload-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, contentType: file.type })
  })

  if (!urlRes.ok) {
    const body = await urlRes.json().catch(() => null) as { error?: string } | null
    throw new Error(body?.error ?? 'Could not prepare the upload. Please try again.')
  }

  const { uploadUrl, publicUrl } = await urlRes.json() as { uploadUrl: string; publicUrl: string }

  const putRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': file.type },
    body: file
  })

  if (!putRes.ok) throw new Error('Upload failed. Please try again.')

  return publicUrl
}
