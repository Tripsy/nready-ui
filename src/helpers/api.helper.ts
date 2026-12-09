import Routes from '@/config/routes.setup';
import { Configuration } from '@/config/settings.config';
import { ApiError } from '@/exceptions/api.error';
import {
	CSRF_HEADER,
	CSRF_REJECTION_CODE,
	getCsrfToken,
	resetCsrfToken,
} from '@/helpers/csrf.helper';
import { logger } from '@/helpers/logger.helper';
import type {
	ApiRequestMode,
	ApiResponseFetch,
	QueryFiltersType,
} from '@/types/api.type';
import type { DataSourceKey } from '@/types/data-source.key';

/**
 * Build a query string from an object
 *
 * @param {Record<string, string | number | boolean | undefined | null>} params - The object to build the query string from
 * @returns {string} - The query string
 */
export const buildQueryString = (params: QueryFiltersType): string => {
	const query = new URLSearchParams();

	Object.entries(params).forEach(([key, value]) => {
		if (value === undefined || value === null || value === '') {
			return;
		}

		if (Array.isArray(value)) {
			value.forEach((v) => {
				query.append(key, String(v));
			});
			return;
		}

		if (typeof value === 'object') {
			if (key === 'filter') {
				Object.entries(value).forEach(([filterKey, filterValue]) => {
					// Prune exactly as the top-level branch above does. Without this an
					// unset filter is sent as the literal string "undefined", which the
					// backend then matches against.
					if (
						filterValue === undefined ||
						filterValue === null ||
						filterValue === ''
					) {
						return;
					}

					/*
					 * A list filter repeats the key with the PHP-style `[]` suffix, which
					 * is the shape the backend's `qs` query parser reads back as an array.
					 * `String()` on the array itself would send one comma-joined value.
					 */
					if (Array.isArray(filterValue)) {
						filterValue.forEach((entry) => {
							query.append(
								`filter[${filterKey}][]`,
								String(entry),
							);
						});

						return;
					}

					query.append(`filter[${filterKey}]`, String(filterValue));
				});
			} else {
				logger.warn('Skipping object param in query', undefined, {
					key,
				});
			}

			return;
		}

		query.append(key, String(value));
	});

	return query.toString();
};

export function getRemoteApiUrl(path: string): string {
	path = path.replace(/^\//, ''); // Remove the first ` / ` if exist

	return `${Configuration.get('remoteApi.url')}/${path}`;
}

/** The header the backend's `clientKeyMiddleware` reads. */
export const REMOTE_API_KEY_HEADER = 'x-api-key';

/**
 * The client key header for a call that leaves this app for the backend, or nothing when no
 * key is configured.
 *
 * Empty rather than a blank header when unset, so a deployment with the gate switched off on
 * both sides sends the same request it always did. `remoteApi.key` is server-only, so this
 * yields `{}` in the browser - which is correct there and never reached: `remote-api` mode
 * cannot work client-side anyway (`remoteApi.url` is server-only too).
 */
export function remoteApiKeyHeader(): Record<string, string> {
	const key = Configuration.get('remoteApi.key');

	return key ? { [REMOTE_API_KEY_HEADER]: key } : {};
}

export function getResponseData<T>(
	response: ApiResponseFetch<T>,
): T | undefined {
	return response?.data;
}

export class ApiRequest {
	static readonly ABORT_TIMEOUT: number = 10000; // 10s

	private requestInit: RequestInit = {
		method: 'GET',
		headers: {
			'Content-Type': 'application/json',
		},
	};

	private requestMode: ApiRequestMode = 'use-proxy';

	public setRequestMode(mode: ApiRequestMode): this {
		this.requestMode = mode;

		return this;
	}

	private static mergeRequestInit(
		base: RequestInit,
		override: RequestInit,
	): RequestInit {
		const mergedHeaders = new Headers(base.headers || {});

		if (override.headers) {
			new Headers(override.headers).forEach((value, key) => {
				mergedHeaders.set(key, value);
			});
		}

		return {
			...base,
			...override,
			headers: mergedHeaders,
		};
	}

	private async handleJsonResponse(res: Response) {
		const text = await res.text();

		if (!text) {
			return null;
		}

		try {
			return JSON.parse(text);
		} catch {
			if (res.ok) {
				throw new Error('Invalid JSON response');
			}

			return null; // Explicitly return null for non-JSON error responses
		}
	}

	/**
	 * Always throws - declared `never` so callers are known to be unreachable afterward.
	 */
	private handleError(error: unknown): never {
		if (error instanceof ApiError) {
			throw error;
		}

		// `AbortSignal.timeout` rejects with a TimeoutError; a manual `controller.abort()`
		// rejects with an AbortError. Both mean the request ran out of time.
		if (
			error instanceof Error &&
			(error.name === 'TimeoutError' || error.name === 'AbortError')
		) {
			throw new ApiError('Request timeout', 408);
		}

		throw new ApiError(
			error instanceof Error ? error.message : 'Network request failed',
			0,
		);
	}

	private buildProxyRoute(path: string) {
		const [rawPath, rawQuery] = path.split('?');

		const routeSegments = rawPath.split('/').filter(Boolean); // eg: filter(Boolean) removes empty segments

		let proxyRoute = Routes.get('proxy', { path: routeSegments });

		if (rawQuery) {
			proxyRoute += `?${rawQuery}`;
		}

		/*
		 * Relative in the browser, so the request is same-origin by construction whatever
		 * host the app is reached on - `localhost`, an IP, a preview domain. Absolute would
		 * pin it to `app.url`, and since these calls carry the `x-csrf-token` header they
		 * would then be preflighted as cross-origin and blocked, with the widgets silently
		 * rendering their empty state.
		 *
		 * `fetch` needs an absolute URL when there is no document to resolve against; no
		 * server-side caller uses this mode today (they use `remote-api`), but the branch
		 * keeps that from being a silent trap.
		 */
		return typeof window === 'undefined'
			? Configuration.get('app.url') + proxyRoute
			: proxyRoute;
	}

	/**
	 * The middleware gates mutating `/api/*` requests on the CSRF header, so only requests
	 * that actually go through it need a token - `remote-api` calls leave the app entirely.
	 *
	 * A `custom` URL gets one only when it is origin-relative (`/api/...`), which is what a
	 * call to one of this app's own route handlers looks like. An absolute or
	 * protocol-relative URL may point anywhere, and the token must not travel off-origin.
	 */
	private needsCsrfToken(
		requestUrl: string,
		requestOptions: RequestInit,
	): boolean {
		const method = (requestOptions.method || 'GET').toUpperCase();

		if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
			return false;
		}

		if (this.requestMode === 'custom') {
			return requestUrl.startsWith('/') && !requestUrl.startsWith('//');
		}

		return (
			this.requestMode === 'use-proxy' || this.requestMode === 'same-site'
		);
	}

	private static isStaleCsrfRejection(
		res: Response,
		payload: unknown,
	): boolean {
		return (
			res.status === 403 &&
			(payload as { code?: string } | null)?.code === CSRF_REJECTION_CODE
		);
	}

	private buildRequestUrl(path: string) {
		switch (this.requestMode) {
			case 'use-proxy':
				return this.buildProxyRoute(path);
			case 'same-site':
				return Configuration.get('app.url') + Routes.get(path);
			case 'remote-api':
				return getRemoteApiUrl(path);
			default:
				return path;
		}
	}

	/**
	 * Single funnel for every failure mode: whatever `performFetch` throws - a bad route
	 * name from `Routes.get`, a network or timeout rejection, an unparsable body, or the
	 * `ApiError` it raises for a non-2xx response - leaves this method as an `ApiError`.
	 */
	public async doFetch<T>(
		path: string,
		requestInit: RequestInit = {},
	): Promise<ApiResponseFetch<T>> {
		try {
			// Awaited rather than returned directly, so a rejection reaches the catch below
			// instead of escaping to the caller raw.
			return await this.performFetch<T>(path, requestInit);
		} catch (error) {
			this.handleError(error);
		}
	}

	private async performFetch<T>(
		path: string,
		requestInit: RequestInit,
	): Promise<ApiResponseFetch<T>> {
		const requestUrl = this.buildRequestUrl(path);

		const requestOptions = ApiRequest.mergeRequestInit(
			this.requestInit,
			requestInit,
		);

		// The platform has to set Content-Type for FormData because only it knows the
		// multipart boundary; the default JSON header would make the body unreadable.
		if (requestOptions.body instanceof FormData) {
			(requestOptions.headers as Headers).delete('Content-Type');
		}

		/*
		 * Only `remote-api` reaches the backend directly and so needs the client key.
		 * A `use-proxy` / `same-site` call stops at this app's own origin, where the
		 * route handler attaches it out of reach of the browser.
		 */
		if (this.requestMode === 'remote-api') {
			for (const [name, value] of Object.entries(remoteApiKeyHeader())) {
				(requestOptions.headers as Headers).set(name, value);
			}
		}

		const withCsrf = this.needsCsrfToken(requestUrl, requestOptions);

		/*
		 * Two attempts at most. The CSRF cookie lives an hour, so a tab left open past
		 * that submits a stale token and earns one 403 - refreshing and retrying turns
		 * it into a save the user never notices, where a bare failure would look
		 * arbitrary. Only a rejection the middleware explicitly marked as stale is
		 * retried; every other 403 is a real refusal.
		 */
		for (let attempt = 0; attempt < 2; attempt++) {
			if (withCsrf) {
				(requestOptions.headers as Headers).set(
					CSRF_HEADER,
					await getCsrfToken(),
				);
			}

			const res = await fetch(requestUrl, {
				...requestOptions,
				/*
				 * One signal covering the whole exchange, headers and body alike.
				 * `fetch` resolves as soon as the headers arrive, so a deadline that
				 * ended there would leave the body read below unbounded and a server
				 * stalling mid-response would hang the request indefinitely. A signal
				 * also cannot be leaked the way a manually cleared timer can when
				 * something throws before the clear.
				 */
				signal: AbortSignal.timeout(ApiRequest.ABORT_TIMEOUT),
			});

			// Handle non-JSON responses (like 204 No Content)
			if (res.status === 204) {
				return undefined;
			}

			const jsonResponse: ApiResponseFetch<T> =
				await this.handleJsonResponse(res);

			if (res.ok) {
				return jsonResponse;
			}

			if (
				withCsrf &&
				attempt === 0 &&
				ApiRequest.isStaleCsrfRejection(res, jsonResponse)
			) {
				resetCsrfToken();

				continue;
			}

			throw new ApiError(
				`HTTP ${res.status} Error`,
				res.status,
				jsonResponse,
			);
		}

		return undefined;
	}
}

/**
 * Data sources whose backend endpoint is not the naive `${key}s` plural.
 * Checked before `PLURAL_ENDPOINT_KEYS`, which cannot express `category -> categories`.
 */
const IRREGULAR_ENDPOINT_KEYS: Partial<Record<DataSourceKey, string>> = {
	category: 'categories',
	'client-address': 'client-addresses',
	'low-stock': 'warehouse-movements/low-stock',
	'cost-over-floor': 'grns/cost-over-floor',
};

/** Data sources whose backend endpoint is the plural of the key. */
const PLURAL_ENDPOINT_KEYS: ReadonlySet<DataSourceKey> = new Set([
	'article',
	'brand',
	'carrier',
	'cart',
	'client',
	'comment',
	'complaint',
	'discount',
	'exchange-rate',
	'grn',
	'image',
	'invoice',
	'permission',
	'place',
	'product',
	'product-category-attribute',
	'product-variant',
	'rating',
	'review',
	'template',
	'order',
	'order-return',
	'shipping',
	'stock-adjustment',
	'subscription',
	'subscription-plan',
	'term',
	'user',
	'vat-rate',
	'vendor',
	'warehouse',
	'warehouse-movement',
]);

export function resolveRequestPath(key: DataSourceKey) {
	const irregular = IRREGULAR_ENDPOINT_KEYS[key];

	if (irregular) {
		return irregular;
	}

	if (PLURAL_ENDPOINT_KEYS.has(key)) {
		return `${key}s`;
	}

	return key;
}
