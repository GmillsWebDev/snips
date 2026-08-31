import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME } from '$env/static/private'

const client = new S3Client({
  region: 'auto',
  endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY }
})

export function buildLogoKey(shopId: string, ext: string): string {
  return `logos/${shopId}/${Date.now()}.${ext}`
}

export function buildPromoKey(shopId: string, ext: string): string {
  return `promo/${shopId}/${crypto.randomUUID()}.${ext}`
}

// 5 min expiry — long enough for a real upload, short enough not to leave a
// usable pre-signed URL lying around. Signing ContentType means the actual
// PUT must send that exact header or R2 rejects it — free type enforcement.
export function getUploadUrl(key: string, contentType: string): Promise<string> {
  const command = new PutObjectCommand({ Bucket: R2_BUCKET_NAME, Key: key, ContentType: contentType })
  return getSignedUrl(client, command, { expiresIn: 300 })
}

// Best-effort cleanup — callers must never let this block the primary DB
// write (see the loyalty refund-on-reject pattern for the same shape).
export async function deleteObject(key: string): Promise<void> {
  await client.send(new DeleteObjectCommand({ Bucket: R2_BUCKET_NAME, Key: key }))
}

export function keyFromPublicUrl(publicUrl: string): string | null {
  try {
    return new URL(publicUrl).pathname.slice(1) || null
  } catch {
    return null
  }
}
