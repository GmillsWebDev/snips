import adapter from '@sveltejs/adapter-netlify';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	compilerOptions: {
		// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
		runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true)
	},
	kit: {
		adapter: adapter(),
		// securityTest.md L1 — no Content-Security-Policy was set anywhere.
		// SvelteKit's own csp option (not a static _headers rule) is used
		// specifically because it auto-generates a per-request nonce for
		// SvelteKit's own hydration script — 'auto' mode picks nonce over hash
		// since this runs as real per-request SSR (Netlify Functions), never
		// prerendered. Third-party origins below are exactly what's actually
		// loaded: GA (googletagmanager.com + its collect endpoints),
		// Contentsquare/Hotjar (static.hj.contentsquare.net), Cloudflare
		// Turnstile (script + the widget's own iframe + its verify fetch),
		// Sentry (error ingest), Supabase (REST/Auth + Realtime websocket —
		// wildcarded since prod/staging are different project refs under the
		// same *.supabase.co domain), and the R2 media Workers (also
		// wildcarded — prod/staging are different *.workers.dev subdomains).
		csp: {
			mode: 'auto',
			directives: {
				'default-src': ['self'],
				'script-src': [
					'self',
					'https://www.googletagmanager.com',
					'https://static.hj.contentsquare.net',
					'https://challenges.cloudflare.com'
				],
				// Heavy use of dynamic inline style="" attributes for per-shop
				// branding colours (see client_branding) — nonce/hashing every one
				// of those isn't practical, so style-src stays 'unsafe-inline'.
				// This is a real, deliberate trade-off, not an oversight: inline
				// style injection is a much narrower attack surface than inline
				// script injection (no code execution), which is why script-src
				// above does NOT carry 'unsafe-inline'.
				'style-src': ['self', 'unsafe-inline'],
				'img-src': ['self', 'data:', 'https://*.workers.dev', 'https://www.googletagmanager.com', 'https://www.google-analytics.com'],
				'font-src': ['self'],
				'connect-src': [
					'self',
					'https://*.supabase.co',
					'wss://*.supabase.co',
					'https://*.sentry.io',
					'https://www.google-analytics.com',
					'https://analytics.google.com',
					'https://*.contentsquare.net',
					'https://*.hotjar.com',
					'https://challenges.cloudflare.com'
				],
				'frame-src': ['https://challenges.cloudflare.com'],
				'object-src': ['none'],
				'base-uri': ['self']
			}
		}
	}
};

export default config;
