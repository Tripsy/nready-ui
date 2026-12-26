import { ApiRequest, buildQueryString } from '@/helpers/api.helper';
import type {
	SubscriptionEvidenceModel,
	SubscriptionEvidenceStatus,
	SubscriptionModel,
} from '@/models/subscription.model';
import type { FindFunctionResponseType } from '@/types/action.type';
import type { ApiResponseFetch, QueryFiltersType } from '@/types/api.type';
import type { EntityId } from '@/types/entity-id.type';

/**
 * Subscriptions - `../nready-api/src/features/subscription`, gated on the `subscription`
 * permission (plans included). The standard CRUD of `/subscriptions` and `/subscription-plans`,
 * and pause / resume through the status route, go through `services.helper.ts`; what is here are
 * the actions it cannot express.
 */

/**
 * Dashboard: ends a subscription. With `atPeriodEnd` the paid period runs out first - the status
 * stays `active` and nothing renews it; the backend ends it at once instead when the period is
 * already over, the subscription is paused, or a renewal is being collected. Answers the row.
 */
export async function requestCancelSubscription(
	id: EntityId,
	atPeriodEnd: boolean,
): Promise<ApiResponseFetch<SubscriptionModel>> {
	return await new ApiRequest().doFetch(`/subscriptions/${id}/cancel`, {
		method: 'POST',
		body: JSON.stringify({ at_period_end: atPeriodEnd }),
	});
}

/** Dashboard: a subscription's collection attempts, newest first. */
export async function requestSubscriptionEvidence(
	id: EntityId,
	params: {
		page?: number;
		limit?: number;
		filter?: { status?: SubscriptionEvidenceStatus };
	} = {},
): Promise<
	ApiResponseFetch<FindFunctionResponseType<SubscriptionEvidenceModel>>
> {
	const query = buildQueryString(params as QueryFiltersType);

	return await new ApiRequest().doFetch(
		`/subscriptions/${id}/evidence${query ? `?${query}` : ''}`,
		{ method: 'GET' },
	);
}
