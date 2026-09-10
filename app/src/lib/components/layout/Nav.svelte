
<script lang="ts">
	import { page } from '$app/stores'
	import { resolve } from '$app/paths'

	type NavLink = { href: string; label: string; exact: boolean }
	type NavGroup = { label: string; links: NavLink[] }

	let {
		links = [
			{ href: '/admin/dashboard', label: 'Dashboard', exact: true },
			{ href: '/admin/bookings', label: 'Bookings', exact: false },
			{ href: '/admin/waitlist', label: 'Waitlist', exact: false },
			{ href: '/admin/customers', label: 'Customers', exact: false },
			{ href: '/admin/calendar', label: 'Calendar', exact: false },
		],
		groups = [
			{
				label: 'Insights',
				links: [
					{ href: '/admin/analytics', label: 'Analytics', exact: false },
					{ href: '/admin/reviews', label: 'Reviews', exact: false },
				],
			},
			{
				label: 'Manage',
				links: [
					{ href: '/admin/discount-codes', label: 'Discount Codes', exact: false },
					{ href: '/admin/services', label: 'Services', exact: false },
					{ href: '/admin/promo-images', label: 'Promo Images', exact: false },
					{ href: '/admin/schedule', label: 'Schedule', exact: false },
					{ href: '/admin/blocked-slots', label: 'Blocked Slots', exact: false },
					{ href: '/admin/settings', label: 'Settings', exact: false },
					{ href: '/admin/account', label: 'Account Settings', exact: false },
				],
			},
		],
		brand = 'Jottem',
	}: {
		links?: NavLink[]
		groups?: NavGroup[]
		brand?: string
	} = $props()

	let openGroup = $state<string | null>(null)
	let mobileOpen = $state(false)
	let navEl: HTMLElement | null = null

	function isGroupActive(group: NavGroup): boolean {
		return group.links.some((link) => $page.url.pathname.startsWith(link.href))
	}

	function isLinkActive(link: NavLink): boolean {
		return link.exact
			? $page.url.pathname === link.href
			: $page.url.pathname.startsWith(link.href)
	}

	// Closes any open dropdown/mobile menu whenever the route changes (including a click on one of its own links).
	// The bare $page.url.pathname read is deliberate, not dead code — it registers the dependency this
	// effect needs to re-run on navigation (see CLAUDE.md's Svelte 5 $effect gotcha for why this must be
	// read unconditionally, not inside a guard).
	$effect(() => {
		// eslint-disable-next-line @typescript-eslint/no-unused-expressions
		$page.url.pathname
		openGroup = null
		mobileOpen = false
	})

	function handleWindowClick(event: MouseEvent) {
		if (navEl && !navEl.contains(event.target as Node)) {
			openGroup = null
			mobileOpen = false
		}
	}
</script>

<svelte:window onclick={handleWindowClick} />

<nav class="nav" bind:this={navEl}>
	<div class="navContainer">
        <span class="nav__brand">{brand}</span>
        <ul class="admin-nav__links">
            {#each links as link (link.href)}
                <li>
                    <a
                        href={resolve(link.href as '/')}
                        class="admin-nav__link"
                        class:admin-nav__link--active={isLinkActive(link)}
                    >
                        {link.label}
                    </a>
                </li>
            {/each}
            {#each groups as group (group.label)}
                <li class="admin-nav__dropdown">
                    <button
                        type="button"
                        class="admin-nav__link admin-nav__dropdown-trigger"
                        class:admin-nav__link--active={isGroupActive(group)}
                        aria-expanded={openGroup === group.label}
                        onclick={() => (openGroup = openGroup === group.label ? null : group.label)}
                    >
                        {group.label}
                        <span class="admin-nav__dropdown-caret" class:admin-nav__dropdown-caret--open={openGroup === group.label}>▾</span>
                    </button>
                    {#if openGroup === group.label}
                        <ul class="admin-nav__dropdown-menu">
                            {#each group.links as link (link.href)}
                                <li>
                                    <a
                                        href={resolve(link.href as '/')}
                                        class="admin-nav__dropdown-link"
                                        class:admin-nav__dropdown-link--active={isLinkActive(link)}
                                    >
                                        {link.label}
                                    </a>
                                </li>
                            {/each}
                        </ul>
                    {/if}
                </li>
            {/each}
        </ul>
        <button
            type="button"
            class="admin-nav__hamburger"
            aria-label="Toggle navigation"
            aria-expanded={mobileOpen}
            onclick={() => (mobileOpen = !mobileOpen)}
        >
            <span class="admin-nav__hamburger-bar" class:admin-nav__hamburger-bar--open={mobileOpen}></span>
            <span class="admin-nav__hamburger-bar" class:admin-nav__hamburger-bar--open={mobileOpen}></span>
            <span class="admin-nav__hamburger-bar" class:admin-nav__hamburger-bar--open={mobileOpen}></span>
        </button>
    </div>
    {#if mobileOpen}
        <ul class="admin-nav__mobile-menu">
            {#each links as link (link.href)}
                <li>
                    <a
                        href={resolve(link.href as '/')}
                        class="admin-nav__mobile-link"
                        class:admin-nav__mobile-link--active={isLinkActive(link)}
                    >
                        {link.label}
                    </a>
                </li>
            {/each}
            {#each groups as group (group.label)}
                <li class="admin-nav__mobile-group-label">{group.label}</li>
                {#each group.links as link (link.href)}
                    <li>
                        <a
                            href={resolve(link.href as '/')}
                            class="admin-nav__mobile-link admin-nav__mobile-link--indent"
                            class:admin-nav__mobile-link--active={isLinkActive(link)}
                        >
                            {link.label}
                        </a>
                    </li>
                {/each}
            {/each}
        </ul>
    {/if}
</nav>

<style>
	.nav {
		position: sticky;
		top: 0;
		z-index: 10;
		display: flex;
		align-items: center;
		gap: var(--space-8);
		padding: 0 var(--space-6);
		height: 3rem;
		background: var(--color-bg);
		border-bottom: 1px solid var(--color-border);
	}

    .navContainer{
            max-width: var(--max-width-container);
            width: var(--width-container);
            margin: 3rem auto;
            display: flex;
            flex-direction: row;
            align-items: center;
        }

	.nav__brand {
		font-size: var(--font-size-md);
		font-weight: 700;
		color: var(--color-text);
		letter-spacing: -0.02em;
	}

	.admin-nav__links {
		display: flex;
		align-items: center;
		gap: var(--space-1);
		list-style: none;
		padding: 0;
		margin: 0;
	}

	.admin-nav__link {
		display: inline-flex;
		align-items: center;
		padding: var(--space-1) var(--space-3);
		font-size: var(--font-size-sm);
		font-weight: 500;
		color: var(--color-text-muted);
		text-decoration: none;
		border-radius: var(--radius-md);
		transition: var(--transition);

		&:hover {
			color: var(--color-text);
			background: var(--color-surface-hover);
		}
	}

	.admin-nav__link--active {
		color: var(--color-text);
		background: var(--color-surface);
	}

	.admin-nav__dropdown {
		position: relative;
	}

	.admin-nav__dropdown-trigger {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		font: inherit;
		background: none;
		border: none;
		cursor: pointer;
	}

	.admin-nav__dropdown-caret {
		font-size: 0.7em;
		transition: var(--transition);
	}

	.admin-nav__dropdown-caret--open {
		transform: rotate(180deg);
	}

	.admin-nav__dropdown-menu {
		position: absolute;
		top: calc(100% + var(--space-2));
		left: 0;
		display: flex;
		flex-direction: column;
		min-width: 10rem;
		padding: var(--space-2);
		margin: 0;
		list-style: none;
		background: var(--color-surface);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
		box-shadow: var(--shadow-md);
		z-index: 20;
	}

	.admin-nav__dropdown-link {
		display: block;
		padding: var(--space-2) var(--space-3);
		font-size: var(--font-size-sm);
		font-weight: 500;
		color: var(--color-text-muted);
		text-decoration: none;
		border-radius: var(--radius-md);
		transition: var(--transition);

		&:hover {
			color: var(--color-text);
			background: var(--color-surface-hover);
		}
	}

	.admin-nav__dropdown-link--active {
		color: var(--color-text);
		background: var(--color-surface-hover);
	}

	.admin-nav__hamburger {
		display: none;
		flex-direction: column;
		justify-content: center;
		align-items: center;
		gap: 5px;
		width: 2rem;
		height: 2rem;
		margin-left: auto;
		padding: 0;
		background: none;
		border: none;
		cursor: pointer;
		flex-shrink: 0;
	}

	.admin-nav__hamburger-bar {
		width: 1.25rem;
		height: 2px;
		background: var(--color-text);
		border-radius: var(--radius-full);
		transition: var(--transition);
	}

	.admin-nav__hamburger-bar--open:nth-child(1) {
		transform: translateY(7px) rotate(45deg);
	}

	.admin-nav__hamburger-bar--open:nth-child(2) {
		opacity: 0;
	}

	.admin-nav__hamburger-bar--open:nth-child(3) {
		transform: translateY(-7px) rotate(-45deg);
	}

	.admin-nav__mobile-menu {
		position: absolute;
		top: 100%;
		left: 0;
		right: 0;
		display: flex;
		flex-direction: column;
		max-height: calc(100vh - 3rem);
		overflow-y: auto;
		padding: var(--space-2) var(--space-6) var(--space-4);
		margin: 0;
		list-style: none;
		background: var(--color-bg);
		border-bottom: 1px solid var(--color-border);
		box-shadow: var(--shadow-md);
	}

	.admin-nav__mobile-group-label {
		padding: var(--space-3) var(--space-3) var(--space-1);
		font-size: var(--font-size-xs);
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--color-text-subtle);
	}

	.admin-nav__mobile-link {
		display: block;
		padding: var(--space-2) var(--space-3);
		font-size: var(--font-size-sm);
		font-weight: 500;
		color: var(--color-text-muted);
		text-decoration: none;
		border-radius: var(--radius-md);
		transition: var(--transition);

		&:hover {
			color: var(--color-text);
			background: var(--color-surface-hover);
		}
	}

	.admin-nav__mobile-link--indent {
		padding-left: var(--space-6);
	}

	.admin-nav__mobile-link--active {
		color: var(--color-text);
		background: var(--color-surface);
	}

	@media (max-width: 1024px) {
		.admin-nav__links {
			display: none;
		}

		.admin-nav__hamburger {
			display: flex;
		}
	}
</style>
