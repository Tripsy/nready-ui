import type { StatusTransitions } from '@/types/common.type';
import type { EntityId } from '@/types/entity-id.type';

/** Mirrors `SubscriptionIntervalUnitEnum` on `../nready-api/src/features/subscription/subscription-plan.entity.ts`. */
export const SubscriptionIntervalUnitEnum = {
	DAY: 'day',
	WEEK: 'week',
	MONTH: 'month',
	YEAR: 'year',
} as const;

export type SubscriptionIntervalUnit =
	(typeof SubscriptionIntervalUnitEnum)[keyof typeof SubscriptionIntervalUnitEnum];

/**
 * Mirrors `SubscriptionPlanStatusEnum` on `../nready-api/src/features/subscription/subscription-plan.entity.ts`.
 * A new plan is a `draft` and starts nothing; only an `active` one starts a subscription when an
 * order is confirmed. `inactive` withdraws it - the running subscriptions keep renewing, and one
 * can still be started by hand, which a draft cannot.
 */
export const SubscriptionPlanStatusEnum = {
	DRAFT: 'draft',
	ACTIVE: 'active',
	INACTIVE: 'inactive',
} as const;

export type SubscriptionPlanStatus =
	(typeof SubscriptionPlanStatusEnum)[keyof typeof SubscriptionPlanStatusEnum];

/** Mirrors the plan's `STATUS_TRANSITIONS` - a plan never goes back to `draft`. */
export const SUBSCRIPTION_PLAN_STATUS_TRANSITIONS: StatusTransitions<SubscriptionPlanStatus> =
	{
		[SubscriptionPlanStatusEnum.DRAFT]: [SubscriptionPlanStatusEnum.ACTIVE],
		[SubscriptionPlanStatusEnum.ACTIVE]: [
			SubscriptionPlanStatusEnum.INACTIVE,
		],
		[SubscriptionPlanStatusEnum.INACTIVE]: [
			SubscriptionPlanStatusEnum.ACTIVE,
		],
	};

/** Mirrors `SubscriptionStatusEnum` on `../nready-api/src/features/subscription/subscription.entity.ts`. */
export const SubscriptionStatusEnum = {
	ACTIVE: 'active',
	PAUSED: 'paused',
	CANCELED: 'canceled',
	EXPIRED: 'expired',
} as const;

export type SubscriptionStatus =
	(typeof SubscriptionStatusEnum)[keyof typeof SubscriptionStatusEnum];

/**
 * Mirrors `STATUS_TRANSITIONS` on the entity. `expired` is written by the renewal cron only, and
 * `canceled` goes through `POST /subscriptions/:id/cancel`, which can also defer it to the end of
 * the period - so the status route takes pause and resume alone (`SUBSCRIPTION_MANUAL_STATUSES`).
 */
export const SUBSCRIPTION_STATUS_TRANSITIONS: StatusTransitions<SubscriptionStatus> =
	{
		[SubscriptionStatusEnum.ACTIVE]: [
			SubscriptionStatusEnum.PAUSED,
			SubscriptionStatusEnum.CANCELED,
			SubscriptionStatusEnum.EXPIRED,
		],
		[SubscriptionStatusEnum.PAUSED]: [
			SubscriptionStatusEnum.ACTIVE,
			SubscriptionStatusEnum.CANCELED,
		],
		[SubscriptionStatusEnum.CANCELED]: [],
		[SubscriptionStatusEnum.EXPIRED]: [],
	};

/** The moves `PATCH /subscriptions/:id/status/:status` takes - `MANUAL_STATUSES` on the entity. */
export const SUBSCRIPTION_MANUAL_STATUSES: readonly SubscriptionStatus[] = [
	SubscriptionStatusEnum.ACTIVE,
	SubscriptionStatusEnum.PAUSED,
];

/** Mirrors `SubscriptionEvidenceStatusEnum` on `subscription-evidence.entity.ts`. */
export const SubscriptionEvidenceStatusEnum = {
	SUCCESS: 'success',
	FAILED: 'failed',
} as const;

export type SubscriptionEvidenceStatus =
	(typeof SubscriptionEvidenceStatusEnum)[keyof typeof SubscriptionEvidenceStatusEnum];

/** Mirrors the backend validators' ceilings (`subscription*.validator.ts`). */
export const SUBSCRIPTION_COUNT_MAX = 366;
export const SUBSCRIPTION_NOTES_MAX = 2000;

/**
 * The terms a variant is sold under as a subscription. No price: a subscription copies the price
 * of the order line it was bought on.
 */
export type SubscriptionPlanModel<D = Date | string> = {
	id: EntityId;
	variant_id: EntityId;
	interval_unit: SubscriptionIntervalUnit;
	interval_count: number;
	/** Days an unpaid renewal is still waited for once the retries run out. */
	grace_period: number;
	/** Collection attempts after the first before an unpaid renewal lapses. */
	retry_count: number;
	/** Days between two attempts. */
	retry_interval: number;
	/** Set through the status route only - see `SubscriptionPlanStatusEnum`. */
	status: SubscriptionPlanStatus;

	/** Joined by the listing only - the read does not carry it. */
	variant?: { id: EntityId; product_id: EntityId; sku: string } | null;

	created_at: D;
	updated_at: D;
	deleted_at?: D | null;
};

/**
 * One subscription, started from an order line. Its terms (price, VAT, quantity, interval and the
 * renewal settings) are copied when it starts, so a plan edit changes no running subscription.
 *
 * The listing joins the order's reference and the variant's SKU and carries every field the
 * dashboard shows; the cached read joins the order's reference only.
 */
export type SubscriptionModel<D = Date | string> = {
	id: EntityId;
	ref_code: string;
	ref_number: number;
	status: SubscriptionStatus;

	order_id: EntityId;
	order_line_id: EntityId;
	plan_id: EntityId;
	/** Who the subscription grants access to; null when the client has no account. */
	user_id: EntityId | null;

	price: number;
	currency: string;
	vat_rate: number;
	quantity: number;
	interval_unit: SubscriptionIntervalUnit;
	interval_count: number;

	current_period_start: D;
	current_period_end: D;
	/** When the cron next acts; null while paused, or once it will end with its period. */
	next_billing_at: D | null;
	canceled_at: D | null;
	ended_at: D | null;

	auto_renew: boolean;
	/** The renewal document being collected; null between renewals. */
	renewal_invoice_id: EntityId | null;
	grace_period: number;
	retry_count: number;
	retry_interval: number;
	/** Failed attempts on the renewal being collected. */
	retry_attempts: number;
	notes: string | null;

	order?: { id: EntityId; ref_code: string; ref_number: number } | null;
	order_line?: {
		id: EntityId;
		variant_id: EntityId;
		variant?: { id: EntityId; sku: string } | null;
	} | null;

	created_at: D;
	updated_at: D;
	deleted_at?: D | null;
};

/** One collection attempt of a renewal - written by the renewal cron, never edited. */
export type SubscriptionEvidenceModel<D = Date | string> = {
	id: EntityId;
	subscription_id: EntityId;
	/** The renewal document; null when raising it was what failed. */
	invoice_id: EntityId | null;
	status: SubscriptionEvidenceStatus;
	/** Which attempt of the renewal this was, from 1. */
	attempt: number;
	/** End of the period the renewal was for. */
	period_end: D;
	fail_reason: string | null;
	response_data: Record<string, unknown> | null;
	recorded_at: D;
};

/** The reference printed on the document, `S-7`. */
export const displaySubscriptionReference = (
	entry: Pick<SubscriptionModel, 'ref_code' | 'ref_number'>,
): string => `${entry.ref_code}-${entry.ref_number}`;

export const displaySubscriptionLabel = (entry: SubscriptionModel): string =>
	displaySubscriptionReference(entry);

/** A plan names itself by the variant it is for, falling back to its id off the listing. */
export const displaySubscriptionPlanLabel = (
	entry: SubscriptionPlanModel,
): string => entry.variant?.sku ?? `#${entry.id}`;

/** Whether the subscription has ended - only its notes can still change. */
export const isSubscriptionEnded = (
	entry: Pick<SubscriptionModel, 'status'>,
): boolean =>
	entry.status === SubscriptionStatusEnum.CANCELED ||
	entry.status === SubscriptionStatusEnum.EXPIRED;

/**
 * Set to end with its period: still running, but nothing renews it. The backend marks it by
 * turning `auto_renew` off and stamping `canceled_at` while the status stays `active`.
 */
export const isSubscriptionEnding = (
	entry: Pick<SubscriptionModel, 'status' | 'auto_renew'>,
): boolean =>
	entry.status === SubscriptionStatusEnum.ACTIVE && !entry.auto_renew;
