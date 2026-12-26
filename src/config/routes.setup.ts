import ValueError from '@/exceptions/value.error';
import type {
	PermissionEntityType,
	PermissionOperationType,
} from '@/models/permission.model';

export const RouteAuthEnum = {
	PUBLIC: 'public',
	UNAUTHENTICATED: 'unauthenticated',
	AUTHENTICATED: 'authenticated',
	PROTECTED: 'protected', // `admin` OR `operator` OR `member`
	// An admin and nobody else - no grant reaches it, so it takes no permission entity.
	ADMIN: 'admin',
} as const;

export type RouteAuth = (typeof RouteAuthEnum)[keyof typeof RouteAuthEnum];

type RouteProps = {
	type?: string;
	auth?: RouteAuth;
	permissionEntity?: PermissionEntityType;
	permissionOperation?: PermissionOperationType;
};

type RoutesData = {
	[key: string]: { path: string } & RouteProps;
};

export type RouteMatch = {
	name: string;
	props: RouteProps;
} | null;

class RouteBuilder {
	constructor(
		private readonly parent: RoutesCollection,
		private readonly type: string,
		private _routeAuth?: RouteAuth,
	) {}

	public auth(routeAuth: RouteAuth): this {
		this._routeAuth = routeAuth;

		return this;
	}

	public add(
		name: string,
		path: string,
		props: Partial<RouteProps> = {},
	): this {
		this.parent.add(name, path, {
			type: this.type,
			auth: props.auth ?? this._routeAuth ?? RouteAuthEnum.PUBLIC,
			...props,
		});
		return this;
	}
}

class RoutesCollection {
	private data: RoutesData = {};

	public add(name: string, path: string, props?: RouteProps): this {
		if (!name || !path) {
			throw new ValueError('Route name and path are required');
		}

		props = {
			...props,
			auth: props?.auth ?? RouteAuthEnum.PUBLIC,
		};

		this.data[name] = { path, ...props };

		return this;
	}

	// Start a scoped group
	public group(name: string): RouteBuilder {
		return new RouteBuilder(this, name);
	}

	public get(
		name: string,
		args?: Record<string, string | number | string[]>,
	): string {
		if (!this.data[name]) {
			throw new ValueError(`Route not defined for: ${name}`);
		}

		const [basePath, query] = this.data[name].path.split('?');
		const replacedPath = this.replacePathParams(basePath, args);

		return query ? `${replacedPath}?${query}` : replacedPath;
	}

	private replacePathParams(
		path: string,
		args?: Record<string, string | number | string[]>,
	): string {
		if (!args) {
			return path;
		}

		let result = path;

		for (const [key, value] of Object.entries(args)) {
			if (Array.isArray(value)) {
				result = result.replace(
					`:${key}*`,
					value.map(encodeURIComponent).join('/'),
				);
			} else {
				result = result.replace(
					`:${key}`,
					encodeURIComponent(String(value)),
				);
			}
		}

		return result;
	}

	public match(pathname: string): RouteMatch {
		for (const [name, props] of Object.entries(this.data)) {
			const pattern = this.convertPathToRegex(props.path);
			const match = pathname.match(pattern);

			if (match) {
				return {
					name: name,
					props: props,
				};
			}
		}

		return null;
	}

	private convertPathToRegex(path: string): RegExp {
		// Convert :param to named capture group
		// Convert :param* to wildcard match
		const pattern = path
			.replace(/\/:(\w+)(\*)?/g, (_, param, wildcard) =>
				wildcard
					? `/(?<${param}>[^/]+(?:/[^/]+)*)`
					: `/(?<${param}>[^/]+)`,
			)
			.replace(/\*/g, '.*');

		return new RegExp(`^${pattern}(?:\\?.*)?$`); // Include optional query string
	}

	public getRoutes(): RoutesData {
		return this.data;
	}
}

const Routes = new RoutesCollection();

Routes.add('home', '/');
// Admin only, as the backend's `ApiDocsPolicy` is: every other caller would get a 401/403 there.
Routes.add('api-docs', '/api-docs', { auth: RouteAuthEnum.ADMIN });
Routes.add('api-docs-feature', '/api-docs/:feature', {
	auth: RouteAuthEnum.ADMIN,
});
Routes.add('page', '/page/:label');
Routes.add('products', '/products');
Routes.add('products-categories', '/products/categories');
Routes.add('products-brands', '/products/brands');
Routes.add('products-category', '/products/category/:slug');
Routes.add('products-brand', '/products/brand/:slug');
// Added after the static siblings on purpose: `match` returns the first pattern that fits,
// and `/products/:slug` fits every one of those paths too. Next resolves the file-system
// routes by the same precedence, static segment before dynamic.
Routes.add('product-view', '/products/:slug');
// The shopper's own basket. Public: a guest has a cart before they have an account.
Routes.add('cart-view', '/cart');
// Authenticated: the order is billed to one of the account's own clients. A guest is sent to
// login with `?from=/checkout`, and signing in folds their guest cart into the account's.
Routes.add('checkout', '/checkout', { auth: RouteAuthEnum.AUTHENTICATED });
Routes.add('articles', '/articles');
Routes.add('articles-categories', '/articles/categories');
Routes.add('articles-category', '/articles/category/:slug');
// Same ordering rule as the products block above: `/articles/:slug` also fits
// `/articles/categories`, so both static siblings are registered ahead of it.
Routes.add('article-view', '/articles/:slug');
// The permalink a notification email links a comment by. It resolves the comment's target and
// redirects, so a link in an old inbox survives the article being re-slugged or re-filed.
Routes.add('comment-link', '/comments/:id');
// The unsubscribe landing an emailed notification links to. Public and tokenized: a guest
// subscriber has no account, and requiring one to stop unsolicited email would be requiring an
// account to withdraw consent.
Routes.add('comment-unsubscribe', '/comments/unsubscribe/:token');
Routes.add('status', '/status/:type');

// API
Routes.group('api')
	.add('proxy', '/api/proxy/:path*')
	.add('csrf', '/api/csrf')
	.add('auth-session', '/api/auth/session')
	// The OAuth equivalent: verifies `state`, redeems the code, writes the session.
	.add('auth-oauth-session', '/api/auth/oauth/:provider')
	.add('oauth-start', '/api/oauth/:provider')
	.add('language', '/api/language');

// Account
Routes.group('account')
	.auth(RouteAuthEnum.UNAUTHENTICATED)
	.add('login', '/account/login')
	.add('logout', '/account/logout', { auth: RouteAuthEnum.AUTHENTICATED })
	.add('register', '/account/register')
	.add('password-recover', '/account/password-recover')
	.add('password-recover-change', '/account/password-recover-change/:token')
	.add('email-confirm', '/account/email-confirm/:token', {
		auth: RouteAuthEnum.PUBLIC,
	})
	.add('email-confirm-send', '/account/email-confirm-send')
	// Where the provider returns the browser; must match `getOAuthRedirectUri`.
	.add('oauth-callback', '/account/oauth/:provider')
	.add('account-me', '/account/me', { auth: RouteAuthEnum.AUTHENTICATED })
	// The static list ahead of its `:id` sibling, for the first-match reason the products block gives.
	.add('account-orders', '/account/orders', {
		auth: RouteAuthEnum.AUTHENTICATED,
	})
	.add('account-order-view', '/account/orders/:id', {
		auth: RouteAuthEnum.AUTHENTICATED,
	})
	// The printable copy of one of the order's invoices. Outside `/account` in the file tree so
	// it renders without the site's header and footer - the page is the document.
	.add('account-order-invoice', '/document/invoice/:order_id/:id', {
		auth: RouteAuthEnum.AUTHENTICATED,
	});

// Dashboard
Routes.group('dashboard')
	.auth(RouteAuthEnum.PROTECTED)
	.add('dashboard', '/dashboard', {
		permissionEntity: 'dashboard',
	})
	.add('template', '/dashboard/template', {
		permissionEntity: 'template',
	})
	.add('client', '/dashboard/client', {
		permissionEntity: 'client',
	})
	.add('address', '/dashboard/address', {
		permissionEntity: 'address',
	})
	.add('place', '/dashboard/place', {
		permissionEntity: 'place',
	})
	.add('brand', '/dashboard/brand', {
		permissionEntity: 'brand',
	})
	.add('brand-order', '/dashboard/brand/order', {
		permissionEntity: 'brand',
		permissionOperation: 'update',
	})
	.add('category', '/dashboard/category', {
		permissionEntity: 'category',
	})
	.add('category-order', '/dashboard/category/order', {
		permissionEntity: 'category',
		permissionOperation: 'update',
	})
	.add('category-tree', '/dashboard/category/tree', {
		permissionEntity: 'category',
	})
	.add('cash-flow', '/dashboard/cash-flow', {
		permissionEntity: 'cash-flow',
	})
	.add('client-ledger', '/dashboard/client-ledger', {
		permissionEntity: 'client-ledger',
	})
	.add('invoice', '/dashboard/invoice', {
		permissionEntity: 'invoice',
	})
	// The back office's printable copy - outside `/dashboard` in the file tree, for the reason
	// `account-order-invoice` is: the page is the document, with no dashboard chrome around it
	.add('invoice-print', '/document/dashboard/invoice/:id', {
		permissionEntity: 'invoice',
	})
	.add('discount', '/dashboard/discount', {
		permissionEntity: 'discount',
	})
	.add('product', '/dashboard/product', {
		permissionEntity: 'product',
	})
	.add('log-data', '/dashboard/log-data', {
		permissionEntity: 'log-data',
	})
	.add('log-history', '/dashboard/log-history', {
		permissionEntity: 'log-history',
	})
	.add('cron-history', '/dashboard/cron-history', {
		permissionEntity: 'cron-history',
	})
	.add('document-series', '/dashboard/document-series', {
		permissionEntity: 'document-series',
	})
	.add('exchange-rate', '/dashboard/exchange-rate', {
		permissionEntity: 'exchange-rate',
	})
	.add('vat-rate', '/dashboard/vat-rate', {
		permissionEntity: 'vat-rate',
	})
	.add('image', '/dashboard/image', {
		permissionEntity: 'image',
	})
	.add('image-order', '/dashboard/image/order', {
		permissionEntity: 'image',
		permissionOperation: 'update',
	})
	.add('mail-queue', '/dashboard/mail-queue', {
		permissionEntity: 'mail-queue',
	})
	.add('user', '/dashboard/user', {
		permissionEntity: 'user',
	})
	.add('permission', '/dashboard/permission', {
		permissionEntity: 'permission',
	})
	.add('vendor', '/dashboard/vendor', {
		permissionEntity: 'vendor',
	})
	.add('carrier', '/dashboard/carrier', {
		permissionEntity: 'carrier',
	})
	.add('warehouse', '/dashboard/warehouse', {
		permissionEntity: 'warehouse',
	})
	.add('grn', '/dashboard/grn', {
		permissionEntity: 'grn',
	})
	.add('warehouse-movement', '/dashboard/warehouse-movement', {
		permissionEntity: 'warehouse-movement',
	})
	// A report over the ledger, so gated the way the backend gates it: a `find` of the ledger
	.add('low-stock', '/dashboard/low-stock', {
		permissionEntity: 'warehouse-movement',
		permissionOperation: 'find',
	})
	// A report over receipts and prices, gated the way the backend gates it: a `find` of `grn`
	.add('cost-over-floor', '/dashboard/cost-over-floor', {
		permissionEntity: 'grn',
		permissionOperation: 'find',
	})
	.add('stock-adjustment', '/dashboard/stock-adjustment', {
		permissionEntity: 'stock-adjustment',
	})
	.add('order', '/dashboard/order', {
		permissionEntity: 'order',
	})
	.add('shipping', '/dashboard/shipping', {
		permissionEntity: 'shipping',
	})
	.add('order-return', '/dashboard/order-return', {
		permissionEntity: 'order-return',
	})
	.add('subscription', '/dashboard/subscription', {
		permissionEntity: 'subscription',
	})
	.add('subscription-plan', '/dashboard/subscription-plan', {
		permissionEntity: 'subscription',
	})
	.add('term', '/dashboard/term', {
		permissionEntity: 'term',
	})
	.add('article', '/dashboard/article', {
		permissionEntity: 'article',
	})
	.add('article-order', '/dashboard/article/order', {
		permissionEntity: 'article',
		permissionOperation: 'update',
	})
	.add('rating', '/dashboard/rating', {
		permissionEntity: 'rating',
	})
	.add('comment', '/dashboard/comment', {
		permissionEntity: 'comment',
	})
	.add('complaint', '/dashboard/complaint', {
		permissionEntity: 'complaint',
	})
	.add('review', '/dashboard/review', {
		permissionEntity: 'review',
	})
	.add('cart', '/dashboard/cart', {
		permissionEntity: 'cart',
	});

/**
 * Routes a signed-in user must never be sent back to.
 *
 * Held as route *names*, not paths: `Routes.get('email-confirm')` returns the pattern
 * `/account/email-confirm/:token` verbatim, which no real pathname ever equals - so a
 * path-based list silently failed to exclude every parameterised route in it.
 */
const EXCLUDED_ROUTE_NAMES: ReadonlySet<string> = new Set([
	'login',
	'logout',
	'register',
	'password-recover',
	'password-recover-change',
	'email-confirm',
	'email-confirm-send',
	'oauth-callback',
]);

/**
 * Check if the given path is an excluded route (usually auth related routes)
 * On successful login it doesn't redirect back to excluded routes
 *
 * Resolves the pathname to a route first, so `/account/email-confirm/abc123` is recognized
 * as `email-confirm` rather than compared as a literal string.
 *
 * @param pathname - a pathname without its query string
 */
export function isExcludedRoute(pathname: string) {
	const route = Routes.match(pathname);

	return route !== null && EXCLUDED_ROUTE_NAMES.has(route.name);
}

/**
 * Check if the given route is protected
 *
 * @param auth
 */
export function isProtectedRoute(
	auth: RouteAuth,
): auth is 'authenticated' | 'protected' | 'admin' {
	return (
		auth === RouteAuthEnum.AUTHENTICATED ||
		auth === RouteAuthEnum.PROTECTED ||
		auth === RouteAuthEnum.ADMIN
	);
}

export default Routes;
