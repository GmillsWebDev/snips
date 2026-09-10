// Shared between client-side upload checks and the server's upload-url
// endpoint. No image resizing/compression pipeline exists (the R2 Worker is
// a pure GET proxy), so whatever gets uploaded here is exactly what renders
// on the public booking page — these caps protect page weight and storage
// cost directly at the source. Logos are capped tighter than promo images —
// a properly-sized logo mark needs nowhere near what a real photo does.
export const MAX_UPLOAD_SIZE_BYTES: Record<'logo' | 'promo', number> = {
  logo: 1 * 1024 * 1024,
  promo: 5 * 1024 * 1024
}

export function formatBytesAsMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`
}
