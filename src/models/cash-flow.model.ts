import { arrayHasValue } from '@/helpers/objects.helper';
import type { ClientModel } from '@/models/client.model';
import type { VendorModel } from '@/models/vendor.model';
import type { Currency, StatusTransitions } from '@/types/common.type';
import type { EntityId } from '@/types/entity-id.type';

export const CashFlowDirectionEnum = {
	IN: 'in', // money received relative to company
	OUT: 'out', // money sent relative to company
} as const;

export type CashFlowDirection =
	(typeof CashFlowDirectionEnum)[keyof typeof CashFlowDirectionEnum];

export const CashFlowCategoryTypeEnum = {
	REVENUE: 'revenue',
	EXPENSE: 'expense',
	CORRECTION: 'correction',
} as const;

export type CashFlowCategoryType =
	(typeof CashFlowCategoryTypeEnum)[keyof typeof CashFlowCategoryTypeEnum];

export const CashFlowCategoryEnum = {
	// Revenue
	SALE: 'sale', // When company receives money for something it sold

	// Business Expenses
	VENDOR: 'vendor', // Third-party services
	INSURANCE: 'insurance',
	TAXES: 'taxes',

	// Correction
	REFUND: 'refund',
} as const;

export type CashFlowCategory =
	(typeof CashFlowCategoryEnum)[keyof typeof CashFlowCategoryEnum];

export const CashFlowStatusEnum = {
	PENDING: 'pending', // Created, waiting for gateway or user redirect
	AUTHORIZED: 'authorized', // CashFlow authorized but not captured
	COMPLETED: 'completed', // Money captured
	FAILED: 'failed',
	CANCELED: 'canceled', // User canceled before completion
	EXPIRED: 'expired', // Authorization expired
	REQUIRES_ACTION: 'requires_action', // 3D Secure, etc.
} as const;

export type CashFlowStatus =
	(typeof CashFlowStatusEnum)[keyof typeof CashFlowStatusEnum];

// Only entries with specified statuses are available for update
export const MUTABLE_STATUSES = [
	CashFlowStatusEnum.PENDING,
	CashFlowStatusEnum.AUTHORIZED,
	CashFlowStatusEnum.REQUIRES_ACTION,
];

// Only entries with specified statuses are eligible for refund
export const REFUNDABLE_STATUSES = [CashFlowStatusEnum.COMPLETED];

// Allowed status transition configuration
export const STATUS_TRANSITIONS: StatusTransitions<CashFlowStatus> = {
	[CashFlowStatusEnum.PENDING]: [
		CashFlowStatusEnum.AUTHORIZED,
		CashFlowStatusEnum.COMPLETED,
		CashFlowStatusEnum.FAILED,
		CashFlowStatusEnum.CANCELED,
		CashFlowStatusEnum.EXPIRED,
		CashFlowStatusEnum.REQUIRES_ACTION,
	],

	[CashFlowStatusEnum.AUTHORIZED]: [
		CashFlowStatusEnum.COMPLETED,
		CashFlowStatusEnum.CANCELED,
		CashFlowStatusEnum.EXPIRED,
	],

	[CashFlowStatusEnum.REQUIRES_ACTION]: [
		CashFlowStatusEnum.AUTHORIZED,
		CashFlowStatusEnum.FAILED,
		CashFlowStatusEnum.CANCELED,
	],

	[CashFlowStatusEnum.COMPLETED]: [
		// Allow nothing
	],

	[CashFlowStatusEnum.FAILED]: [],
	[CashFlowStatusEnum.CANCELED]: [],
	[CashFlowStatusEnum.EXPIRED]: [],
};

export const CashFlowMethodEnum = {
	// Card methods
	CREDIT_CARD: 'credit_card',
	DEBIT_CARD: 'debit_card',

	// Digital wallets
	PAYPAL: 'paypal',

	// Traditional
	CASH: 'cash',
	BANK_TRANSFER: 'bank_transfer',
	CHECK: 'check',

	// Other
	CRYPTO: 'crypto',
	GIFT_CARD: 'gift_card',
} as const;

export type CashFlowMethod =
	(typeof CashFlowMethodEnum)[keyof typeof CashFlowMethodEnum];

export const getExpectedCategoryType = (
	category: CashFlowCategory,
): CashFlowCategoryType => {
	const revenueCategories = [CashFlowCategoryEnum.SALE];
	const expenseCategories = [
		CashFlowCategoryEnum.VENDOR,
		CashFlowCategoryEnum.INSURANCE,
		CashFlowCategoryEnum.TAXES,
	];
	const correctionCategories = [CashFlowCategoryEnum.REFUND];

	if (arrayHasValue(category, revenueCategories)) {
		return CashFlowCategoryTypeEnum.REVENUE;
	}

	if (arrayHasValue(category, expenseCategories)) {
		return CashFlowCategoryTypeEnum.EXPENSE;
	}

	if (arrayHasValue(category, correctionCategories)) {
		return CashFlowCategoryTypeEnum.CORRECTION;
	}

	throw new Error(`Unknown category: ${category}`);
};

/** Which categories each category type groups, in the order a select lists them. */
export const CASH_FLOW_CATEGORY_GROUPS: readonly {
	type: CashFlowCategoryType;
	categories: readonly CashFlowCategory[];
}[] = [
	{
		type: CashFlowCategoryTypeEnum.REVENUE,
		categories: [CashFlowCategoryEnum.SALE],
	},
	{
		type: CashFlowCategoryTypeEnum.EXPENSE,
		categories: [
			CashFlowCategoryEnum.VENDOR,
			CashFlowCategoryEnum.INSURANCE,
			CashFlowCategoryEnum.TAXES,
		],
	},
	{
		type: CashFlowCategoryTypeEnum.CORRECTION,
		categories: [CashFlowCategoryEnum.REFUND],
	},
];

/**
 * The category select's grouped options. The wording comes from the caller (`label`), so the
 * model holds none. A group left with no options is dropped, so its header does not render as an
 * empty section.
 */
export const groupedCategoryOptions = (
	label: {
		type: (type: CashFlowCategoryType) => string;
		category: (category: CashFlowCategory) => string;
	},
	excludeValues: readonly CashFlowCategory[] = [],
) => {
	return CASH_FLOW_CATEGORY_GROUPS.map((group) => ({
		label: label.type(group.type),
		options: group.categories
			.filter((category) => !excludeValues.includes(category))
			.map((category) => ({
				label: label.category(category),
				value: category,
			})),
	})).filter((group) => group.options.length > 0);
};

export const getExpectedDirection = (
	categoryType: CashFlowCategoryType,
	amount: number,
): CashFlowDirection => {
	switch (categoryType) {
		case CashFlowCategoryTypeEnum.REVENUE:
			return CashFlowDirectionEnum.IN;
		case CashFlowCategoryTypeEnum.EXPENSE:
			return CashFlowDirectionEnum.OUT;
		case CashFlowCategoryTypeEnum.CORRECTION:
			if (amount > 0) {
				return CashFlowDirectionEnum.IN;
			} else {
				return CashFlowDirectionEnum.OUT;
			}
		default:
			throw new Error(`Unknown category type: ${categoryType}`);
	}
};

/**
 * Mirrors the API's `OperationalRecordTypeEnum`. The first two name a counterparty - who the money
 * came from or went to - and `order` names the document the movement was raised for.
 *
 * `order` is how a payment exists before there is an invoice to allocate it against: a checkout
 * asks for the money up front, and the invoice is only raised once that money lands.
 */
export const OperationalRecordTypeEnum = {
	CLIENT: 'client',
	VENDOR: 'vendor',
	ORDER: 'order',
} as const;

export type OperationalRecordType =
	(typeof OperationalRecordTypeEnum)[keyof typeof OperationalRecordTypeEnum];

export type CashFlowCategoryOperationalRecordOptionsType = {
	required?: OperationalRecordType[];
	optional?: OperationalRecordType[];
};

type CashFlowCategoryOperationalRecordType = Partial<
	Record<CashFlowCategory, CashFlowCategoryOperationalRecordOptionsType>
>;

const CashFlowCategoryOperationalRecord: CashFlowCategoryOperationalRecordType =
	{
		// `order` is optional: a sale can stand on its own - a deposit, a correction typed up in
		// the back office - and only a checkout has a document to name up front. An operator may
		// attach one later, which is what lets such a movement be invoiced from that order
		[CashFlowCategoryEnum.SALE]: {
			required: [OperationalRecordTypeEnum.CLIENT],
			optional: [OperationalRecordTypeEnum.ORDER],
		},
		[CashFlowCategoryEnum.VENDOR]: {
			required: [OperationalRecordTypeEnum.VENDOR],
		},
		[CashFlowCategoryEnum.INSURANCE]: {
			required: [OperationalRecordTypeEnum.VENDOR],
		},
		[CashFlowCategoryEnum.TAXES]: {
			required: [OperationalRecordTypeEnum.VENDOR],
		},
	};

export const getOperationalRecordOptions = (
	category: CashFlowCategory,
	type?: keyof CashFlowCategoryOperationalRecordOptionsType,
): Record<
	OperationalRecordType,
	keyof CashFlowCategoryOperationalRecordOptionsType
> => {
	const options = CashFlowCategoryOperationalRecord[category];

	const result = {} as Record<
		OperationalRecordType,
		keyof CashFlowCategoryOperationalRecordOptionsType
	>;

	if (!options) {
		return result;
	}

	if (!type || type === 'required') {
		for (const requiredType of options.required ?? []) {
			result[requiredType] = 'required';
		}
	}

	if (!type || type === 'optional') {
		for (const requiredType of options.optional ?? []) {
			result[requiredType] = 'optional';
		}
	}

	return result;
};

export type CashFlowOperationalRecordsType = Partial<{
	[OperationalRecordTypeEnum.CLIENT]: ClientModel | null;
	[OperationalRecordTypeEnum.VENDOR]: VendorModel | null;
}>;

export type CashFlowModel<D = Date | string> = {
	id: EntityId;

	// Classification
	direction: CashFlowDirection;
	category_type: CashFlowCategoryType;
	category: CashFlowCategory;

	// Payment metadata
	method: CashFlowMethod;
	status: CashFlowStatus;

	// Amount data
	amount: number; // net, stored as an integer scaled by 10 ** 4 (see `AMOUNT_DECIMALS`)
	/*
	 * Both are virtual columns computed by the API from `amount` and `vat_rate`, and both are
	 * snake_case on the wire like every other column - a camelCase name here reads as
	 * `undefined` and every amount derived from it renders as `NaN`.
	 */
	net_amount: number; // decimal value (does not include VAT)
	gross_amount: number; // decimal value (includes VAT)
	/*
	 * Real numbers on the wire, not the strings Postgres hands out for `numeric` - the API's
	 * decimal columns carry `numericTransformer`, which converts on read. Do not "correct"
	 * these to `string`; the transformer is the contract.
	 */
	vat_rate: number;
	currency: Currency;
	exchange_rate: number;

	external_reference: string | null;
	parent_id: EntityId | null;

	// Other
	notes: string | null;

	// Timestamps
	created_at: D;
	updated_at: D;
	deleted_at: D;

	operational_records: CashFlowOperationalRecordsType;
};
