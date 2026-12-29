import { withSentryConfig } from '@sentry/nextjs/config';
import type { NextConfig } from 'next';

/*
 * The CloudFront distribution public S3 images render from (`showImage`). Listed so next/image
 * optimizes them - resized, WebP/AVIF - instead of refusing an unconfigured host. Read at build
 * time, like every `NEXT_PUBLIC_` value.
 */
const imagesCdnUrl = process.env.NEXT_PUBLIC_IMAGES_CDN_URL;

const nextConfig: NextConfig = {
	trailingSlash: false,
	images: {
		remotePatterns: imagesCdnUrl ? [new URL(`${imagesCdnUrl}/**`)] : [],
	},
	output: 'standalone', // Recommended for Amplify
	allowedDevOrigins: ['nready-ui.test'],
	// reactStrictMode: false,
	// With this or `experimental.agentUpgrade` on, `next dev` writes an AGENTS.md at the root on
	// every start. Agents read .claude/CLAUDE.md here.
	agentRules: false,
	experimental: {
		// nodeMiddleware: true,

		/*
		 * Keep Turbopack under the container's `mem_limit` (docker-compose.yml). Past it the
		 * cgroup OOM killer SIGKILLs next-server - which looks like the dev server silently
		 * exiting, with nothing in the log.
		 *
		 * `full` drops what it can on every save to the disk cache. The default, `auto`, waits
		 * for memory pressure reported by the operating system, which in Docker is the whole VM
		 * and not this container. The cost is recompile speed on a cold page graph.
		 *
		 * Development only, and it bounds memory, not the on-disk `.next/dev/cache`, which still
		 * grows across sessions - `pnpm run clean` drops it.
		 */
		turbopackMemoryEviction: 'full',
		agentUpgrade: false,
	},
};

export default withSentryConfig(nextConfig, {
	org: process.env.SENTRY_ORG,
	project: process.env.SENTRY_PROJECT,

	// Build-time only, and absent on a dev machine - without it the build still succeeds,
	// it just skips the source map upload and stack traces stay minified.
	authToken: process.env.SENTRY_AUTH_TOKEN,

	sourcemaps: {
		// Maps are uploaded to Sentry, then removed from the output. `output: 'standalone'`
		// would otherwise ship them into the image, where they are publicly fetchable and
		// hand anyone the unminified source.
		delete: true,
	},

	// Client events POST to this app's own origin, which then forwards them. Ad blockers
	// routinely drop requests to sentry.io outright, and a report that never arrives is
	// indistinguishable from no error. The route is outside `/api/`, so the CSRF gate in
	// `src/proxy.ts` does not apply, and a same-origin POST satisfies its origin check. The
	// server SDK answers it, so the path is a 404 wherever `Sentry.init` does not run (no DSN).
	tunnelRoute: '/sentry-tunnel',

	// Covers bundles Next emits outside the default upload scope, so a stack trace through
	// a shared chunk is not left half-symbolicated.
	widenClientFileUpload: true,

	silent: !process.env.CI,
});
