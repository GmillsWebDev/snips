import { json } from '@sveltejs/kit'
import { getRole } from '$lib/server/getRole'
import { buildLogoKey, buildPromoKey, getUploadUrl } from '$lib/server/r2'
import { MAX_UPLOAD_SIZE_BYTES, formatBytesAsMb } from '$lib/utils/media'
import { PUBLIC_R2_PUBLIC_URL } from '$env/static/public'
import type { RequestHandler } from './$types'

const ALLOWED_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp'
}

interface UploadUrlRequest {
  kind?: string
  contentType?: string
  size?: number
}

export const POST: RequestHandler = async ({ request, locals }) => {
  const { user } = await locals.safeGetSession()
  if (!user) return new Response('Forbidden', { status: 403 })

  const role = await getRole(locals.supabase, user.id)
  if (!role) return new Response('Forbidden', { status: 403 })

  const body = await request.json().catch(() => null) as UploadUrlRequest | null
  const kind = body?.kind
  const contentType = body?.contentType
  const size = body?.size

  if (kind !== 'logo' && kind !== 'promo') return json({ error: 'Invalid kind' }, { status: 400 })
  if (!contentType || !(contentType in ALLOWED_TYPES)) {
    return json({ error: 'Unsupported file type. Use PNG, JPEG or WEBP.' }, { status: 400 })
  }
  if (typeof size !== 'number' || size <= 0) return json({ error: 'Invalid file size' }, { status: 400 })
  const maxSize = MAX_UPLOAD_SIZE_BYTES[kind]
  if (size > maxSize) {
    return json({ error: `Image is too large (${formatBytesAsMb(size)}). Maximum size is ${formatBytesAsMb(maxSize)}.` }, { status: 400 })
  }

  const ext = ALLOWED_TYPES[contentType]
  const key = kind === 'logo' ? buildLogoKey(role.shop_id, ext) : buildPromoKey(role.shop_id, ext)
  const uploadUrl = await getUploadUrl(key, contentType)
  const publicUrl = `${PUBLIC_R2_PUBLIC_URL}/${key}`

  return json({ uploadUrl, publicUrl })
}
