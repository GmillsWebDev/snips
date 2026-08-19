import type { RequestHandler } from './$types'

const SITE_URL = 'https://jottem.co.uk'

export const GET: RequestHandler = async ({ locals }) => {
  const { data: shops, error } = await locals.supabase
    .from('shops')
    .select('slug')
    .eq('is_active', true)
    .neq('slug', 'snips-test')

  if (error) throw error

  const urls = [
    { loc: `${SITE_URL}/`, changefreq: 'weekly', priority: '1.0' },
    ...(shops ?? []).flatMap((shop) => [
      { loc: `${SITE_URL}/book/${shop.slug}`, changefreq: 'daily', priority: '0.9' },
      { loc: `${SITE_URL}/reviews/${shop.slug}`, changefreq: 'weekly', priority: '0.5' },
    ]),
  ]

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${u.loc}</loc>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>
`

  return new Response(body, {
    headers: {
      'Content-Type': 'application/xml',
      'Cache-Control': 'max-age=0, s-maxage=3600',
    },
  })
}
