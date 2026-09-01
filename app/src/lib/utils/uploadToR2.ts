import { MAX_UPLOAD_SIZE_BYTES, formatBytesAsMb } from './media'

export type MediaKind = 'logo' | 'promo'

// Two-step upload: ask the server for a pre-signed R2 URL scoped to the
// current shop, then PUT the file straight to R2 — file bytes never touch
// the SvelteKit server. Returns the final public (Worker-served) URL, which
// the caller then submits via a normal form action to persist it.
export async function uploadImage(file: File, kind: MediaKind): Promise<string> {
  const maxSize = MAX_UPLOAD_SIZE_BYTES[kind]
  if (file.size > maxSize) {
    throw new Error(`Image is too large (${formatBytesAsMb(file.size)}). Maximum size is ${formatBytesAsMb(maxSize)}.`)
  }

  let urlRes: Response
  try {
    urlRes = await fetch('/admin/media/upload-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, contentType: file.type, size: file.size })
    })
  } catch {
    throw new Error('Could not reach the server to prepare the upload. Check your connection and try again.')
  }

  if (!urlRes.ok) {
    const body = await urlRes.json().catch(() => null) as { error?: string } | null
    throw new Error(body?.error ?? `Could not prepare the upload (server returned ${urlRes.status}). Please try again.`)
  }

  const { uploadUrl, publicUrl } = await urlRes.json() as { uploadUrl: string; publicUrl: string }

  let putRes: Response
  try {
    putRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': file.type },
      body: file
    })
  } catch {
    // A pre-signed R2 PUT that never reaches the server (as opposed to reaching it
    // and getting a non-2xx) is almost always the bucket's CORS policy rejecting the
    // request's origin/method/header — see R2-MEDIA-UPLOAD-PLAN.md Part 1.
    throw new Error('Could not upload to storage — this usually means the storage bucket\'s CORS policy doesn\'t allow this origin. Please try again or contact support.')
  }

  if (!putRes.ok) {
    throw new Error(`Upload to storage failed (HTTP ${putRes.status}). Please try again.`)
  }

  return publicUrl
}
