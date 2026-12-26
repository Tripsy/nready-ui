import { z } from 'zod';
import { DataTableValue } from '@/app/(dashboard)/_components/data-table-value';
import {
	FormCreateSubscription,
	type SubscriptionCreateFormValuesType,
} from '@/app/(dashboard)/dashboard/subscription/form-create-subscription.component';
import {
	FormManageSubscription,
	type SubscriptionFormValuesType,
} from '@/app/(dashboard)/dashboard/subscription/form-manage-subscription.component';
import { StatusTransitionSubscription } from '@/app/(dashboard)/dashboard/subscription/status-transition-subscription.component';
import { UsageGuideSubscription } from '@/app/(dashboard)/dashboard/subscription/usage-guide-subscription.component';
import { ViewSubscription } from '@/app/(dashboard)/dashboard/subscription/view-subscription.component';
import { Icons } from '@/components/icon.component';
import { translateBatch } from '@/config/translate.setup';
import { formatDate } from '@/helpers/date.helper';
import {
	getFormDataAsBoolean,
	getFormDataAsNumber,
	getFormDataAsString,
} from '@/helpers/form.helper';
import {
	requestCreate,
	requestDelete,
	requestFind,
	requestRestore,
	requestUpdate,
} from '@/helpers/services.helper';
import {
	enumTranslationKeys,
	replaceVars,
	translateEnumLabel,
} from '@/helpers/string.helper';
import {
	BaseValidator,
	resolveValidatorMessages,
	sharedValidatorMessages,
} from '@/helpers/validator.helper';
import { type AccountModel, hasPermission } from '@/models/account.model';
import { displayOrderReference } from '@/models/order.model';
import {
	displaySubscriptionLabel,
	displaySubscriptionReference,
	isSubscriptionEnded,
	SUBSCRIPTION_COUNT_MAX,
	SUBSCRIPTION_NOTES_MAX,
	SubscriptionIntervalUnitEnum,
	type SubscriptionModel,
	type SubscriptionStatus,
} from '@/models/subscription.model';
import type { FindFunctionParamsType } from '@/types/action.type';
import type {
	DataSourceConfigType,
	DataTableValueOptionsType,
} from '@/types/data-source.type';
import type { EntityId } from '@/types/entity-id.type';
import type { FormStateType } from '@/types/form.type';

// `numeric(12,2)` / `numeric(5,2)` on the row - mirrors `subscription.validator.ts`
const AMOUNT_MAX = 9_999_999_999.99;
const VAT_RATE_MAX = 100;

const validatorMessages = [
	...sharedValidatorMessages,
	'invalid_order_id',
	'invalid_order_line_id',
	'invalid_start_at',
	'invalid_price',
	'invalid_vat_rate',
	'invalid_quantity',
	'invalid_grace_period',
	'invalid_retry_count',
	'invalid_retry_interval',
	'invalid_auto_renew',
	'invalid_notes',
] as const;

type CountMessage =
	| 'invalid_grace_period'
	| 'invalid_retry_count'
	| 'invalid_retry_interval';

type AmountMessage = 'invalid_price' | 'invalid_vat_rate' | 'invalid_quantity';

class SubscriptionValidator extends BaseValidator<typeof validatorMessages> {
	private count(key: CountMessage, positive: boolean) {
		const message = this.getMessage(key, {
			max: String(SUBSCRIPTION_COUNT_MAX),
		});

		return this.validateNumber(
			{ invalid: message, only_positive: message, no_decimals: message },
			{ onlyPositive: positive },
		).refine((value) => value >= 0 && value <= SUBSCRIPTION_COUNT_MAX, {
			message: message,
		});
	}

	private amount(key: AmountMessage, max: number, allowZero: boolean) {
		const message = this.getMessage(key);

		return this.validateNumber(
			{ invalid: message, only_positive: message, max_decimals: message },
			{ onlyPositive: false, allowDecimals: 2 },
		).refine(
			(value) => (allowZero ? value >= 0 : value > 0) && value <= max,
			{
				message: message,
			},
		);
	}

	private notes() {
		return this.validateString(this.getMessage('invalid_notes'), {
			required: false,
			maxChars: SUBSCRIPTION_NOTES_MAX,
		});
	}

	create = z.object({
		order_id: this.validateId(this.getMessage('invalid_order_id')),
		order_line_id: this.validateId(
			this.getMessage('invalid_order_line_id'),
		),
		start_at: this.validateDate(this.getMessage('invalid_start_at'), {
			required: false,
		}),
		auto_renew: this.validateBoolean(
			this.getMessage('invalid_auto_renew'),
			{
				required: false,
			},
		),
		notes: this.notes(),
	});

	update = z.object({
		price: this.amount('invalid_price', AMOUNT_MAX, true),
		vat_rate: this.amount('invalid_vat_rate', VAT_RATE_MAX, true),
		quantity: this.amount('invalid_quantity', AMOUNT_MAX, false),
		grace_period: this.count('invalid_grace_period', false),
		retry_count: this.count('invalid_retry_count', false),
		retry_interval: this.count('invalid_retry_interval', true),
		auto_renew: this.validateBoolean(
			this.getMessage('invalid_auto_renew'),
			{
				required: false,
			},
		),
		notes: this.notes(),
	});

	/** An ended subscription takes its notes alone - the backend answers 409 to the rest. */
	updateEnded = z.object({
		notes: this.notes(),
	});
}

async function buildValidator() {
	const translations = await resolveValidatorMessages(
		validatorMessages,
		'subscription',
	);

	return new SubscriptionValidator(translations);
}

async function validateFormCreate(values: SubscriptionCreateFormValuesType) {
	return (await buildValidator()).create.safeParse(values);
}

async function validateFormUpdate(values: SubscriptionFormValuesType) {
	const validator = await buildValidator();

	return values.is_ended
		? validator.updateEnded.safeParse(values)
		: validator.update.safeParse(values);
}

function getCreateFormValues(
	formData: FormData,
): SubscriptionCreateFormValuesType {
	return {
		order_id: getFormDataAsString(formData, 'order_id'),
		order_line_id: getFormDataAsString(formData, 'order_line_id'),
		start_at: getFormDataAsString(formData, 'start_at'),
		auto_renew: getFormDataAsBoolean(formData, 'auto_renew'),
		notes: getFormDataAsString(formData, 'notes'),
		order: getFormDataAsString(formData, 'order_label'),
	};
}

function getCreateFormState(): FormStateType<SubscriptionCreateFormValuesType> {
	return {
		errors: {},
		message: null,
		situation: null,
		values: {
			order_id: null,
			order_line_id: null,
			start_at: null,
			auto_renew: true,
			notes: null,
			order: null,
		},
	};
}

function getFormValues(formData: FormData): SubscriptionFormValuesType {
	return {
		price: getFormDataAsNumber(formData, 'price'),
		vat_rate: getFormDataAsNumber(formData, 'vat_rate'),
		quantity: getFormDataAsNumber(formData, 'quantity'),
		grace_period: getFormDataAsNumber(formData, 'grace_period'),
		retry_count: getFormDataAsNumber(formData, 'retry_count'),
		retry_interval: getFormDataAsNumber(formData, 'retry_interval'),
		auto_renew: getFormDataAsBoolean(formData, 'auto_renew'),
		notes: getFormDataAsString(formData, 'notes'),
		currency: getFormDataAsString(formData, 'currency'),
		is_ended: getFormDataAsString(formData, 'is_ended') === '1',
	};
}

function getFormState(
	data?: SubscriptionModel,
): FormStateType<SubscriptionFormValuesType> {
	return {
		errors: {},
		message: null,
		situation: null,
		values: {
			price: data?.price ?? null,
			vat_rate: data?.vat_rate ?? null,
			quantity: data?.quantity ?? null,
			grace_period: data?.grace_period ?? null,
			retry_count: data?.retry_count ?? null,
			retry_interval: data?.retry_interval ?? null,
			auto_renew: data?.auto_renew ?? true,
			notes: data?.notes ?? null,
			currency: data?.currency ?? null,
			is_ended: data ? isSubscriptionEnded(data) : false,
		},
	};
}

type SubscriptionCreateParamsType = {
	order_line_id: EntityId | null;
	start_at?: string;
	auto_renew: boolean;
	notes: string | null;
};

function prepareCreateParams(
	values: SubscriptionCreateFormValuesType,
): SubscriptionCreateParamsType {
	return {
		order_line_id: values.order_line_id,
		// Left out, the backend starts the period now
		...(values.start_at ? { start_at: values.start_at } : {}),
		auto_renew: values.auto_renew,
		notes: values.notes,
	};
}

type SubscriptionUpdateParamsType = Partial<
	Omit<SubscriptionFormValuesType, 'currency' | 'is_ended'>
>;

function prepareUpdateParams(
	values: SubscriptionFormValuesType,
): SubscriptionUpdateParamsType {
	if (values.is_ended) {
		return { notes: values.notes };
	}

	const { currency: _currency, is_ended: _isEnded, ...params } = values;

	return params;
}

/** Whether a manual move is left - pause, resume or cancel. Expiry is the cron's alone. */
const canMoveSubscription = (entry: SubscriptionModel): boolean =>
	!isSubscriptionEnded(entry);

export type SubscriptionDataTableFiltersType = {
	global: { value: string | null; matchMode: 'contains' };
	status: { value: SubscriptionStatus | null; matchMode: 'equals' };
	auto_renew: { value: boolean | null; matchMode: 'equals' };
	period_end_start: { value: string | null; matchMode: 'equals' };
	period_end_end: { value: string | null; matchMode: 'equals' };
	is_deleted: { value: boolean; matchMode: 'equals' };
};

export default async function dataSourceConfig(): Promise<
	DataSourceConfigType<SubscriptionModel>
> {
	const [translations, labels] = await Promise.all([
		translateBatch(
			[
				'create.title',
				'update.title',
				'view.title',
				'delete.title',
				'restore.title',
				'statusTransition.title',
				'guide.title',
			] as const,
			'subscription.action',
		),
		translateBatch(
			[
				'field.reference',
				'field.order',
				'field.variant',
				'field.price',
				'field.interval',
				'field.current_period_end',
				'field.next_billing_at',
				'field.status',
				'field.created_at',
				'text.every',
				'text.ends_with_period',
				...enumTranslationKeys(
					'enum.interval_unit',
					SubscriptionIntervalUnitEnum,
				),
			] as const,
			'subscription',
		),
	]);

	function displayButtonView(
		auth: AccountModel | null,
	): DataTableValueOptionsType<SubscriptionModel>['displayButton'] {
		return {
			action: () =>
				hasPermission(auth, 'subscription', 'read')
					? 'view'
					: undefined,
			dataSource: 'subscription',
		};
	}

	/** The listing joins the order's reference only - the window re-reads the order. */
	function displayButtonViewOrder(
		auth: AccountModel | null,
		entry: SubscriptionModel,
	): DataTableValueOptionsType<SubscriptionModel>['displayButton'] {
		return {
			action: () =>
				hasPermission(auth, 'order', 'read') ? 'view' : undefined,
			dataSource: 'order',
			alternateEntryId: entry.order_id,
		};
	}

	/** The badge opens the status window while a move is left, and a restore on a deleted row. */
	function displayButtonStatus(
		auth: AccountModel | null,
	): DataTableValueOptionsType<SubscriptionModel>['displayButton'] {
		return {
			action: (entry: SubscriptionModel) => {
				if (entry.deleted_at) {
					return hasPermission(auth, 'subscription', 'delete')
						? 'restore'
						: undefined;
				}

				return hasPermission(auth, 'subscription', 'update') &&
					canMoveSubscription(entry)
					? 'statusTransition'
					: undefined;
			},
		};
	}

	return {
		dataTable: {
			state: {
				first: 0,
				rows: 10,
				sortField: 'id',
				sortOrder: -1 as const,
				filters: {
					global: { value: null, matchMode: 'contains' },
					status: { value: null, matchMode: 'equals' },
					auto_renew: { value: null, matchMode: 'equals' },
					period_end_start: { value: null, matchMode: 'equals' },
					period_end_end: { value: null, matchMode: 'equals' },
					is_deleted: { value: false, matchMode: 'equals' },
				} satisfies SubscriptionDataTableFiltersType,
			},
			// Sortable by the columns the backend's `OrderByEnum` names
			columns: [
				{
					field: 'ref_number',
					header: labels['field.reference'],
					sortable: true,
					body: (entry, column, auth) =>
						DataTableValue(entry, column, {
							markDeleted: true,
							displayButton: displayButtonView(auth),
							customValue: displaySubscriptionReference(entry),
						}),
				},
				{
					field: 'order_id',
					header: labels['field.order'],
					body: (entry, column, auth) =>
						DataTableValue(entry, column, {
							customValue: entry.order
								? displayOrderReference(entry.order)
								: '-',
							displayButton: displayButtonViewOrder(auth, entry),
						}),
				},
				{
					field: 'order_line_id',
					header: labels['field.variant'],
					body: (entry, column) =>
						DataTableValue(entry, column, {
							customValue: entry.order_line?.variant?.sku ?? '-',
						}),
				},
				{
					field: 'price',
					header: labels['field.price'],
					body: (entry, column) =>
						DataTableValue(entry, column, {
							customValue: `${entry.price} ${entry.currency}`,
						}),
				},
				{
					field: 'interval_unit',
					header: labels['field.interval'],
					body: (entry, column) =>
						DataTableValue(entry, column, {
							customValue: replaceVars(labels['text.every'], {
								count: entry.interval_count,
								unit: translateEnumLabel(
									labels,
									'enum.interval_unit',
									entry.interval_unit,
								),
							}),
						}),
				},
				{
					field: 'current_period_end',
					header: labels['field.current_period_end'],
					sortable: true,
					body: (entry, column) =>
						DataTableValue(entry, column, {
							customValue:
								formatDate(entry.current_period_end) ?? '-',
						}),
				},
				{
					field: 'next_billing_at',
					header: labels['field.next_billing_at'],
					sortable: true,
					body: (entry, column) =>
						DataTableValue(entry, column, {
							customValue: entry.next_billing_at
								? (formatDate(entry.next_billing_at) ?? '-')
								: entry.status === 'active' && !entry.auto_renew
									? labels['text.ends_with_period']
									: '-',
						}),
				},
				{
					field: 'status',
					header: labels['field.status'],
					sortable: true,
					body: (entry, column, auth) =>
						DataTableValue(entry, column, {
							dataSource: 'subscription',
							isStatus: true,
							markDeleted: true,
							displayButton: displayButtonStatus(auth),
						}),
					minWidth: 128,
					maxWidth: 128,
				},
				{
					field: 'created_at',
					header: labels['field.created_at'],
					sortable: true,
					body: (entry, column) =>
						DataTableValue(entry, column, {
							displayDate: true,
						}),
				},
			],
			find: (params: FindFunctionParamsType) =>
				requestFind<SubscriptionModel>('subscription', params),
		},
		displayEntryLabel: (entry: SubscriptionModel) =>
			displaySubscriptionLabel(entry),
		actions: {
			create: {
				windowType: 'form',
				windowTitle: translations['create.title'],
				windowComponent: FormCreateSubscription,
				windowConfigProps: {
					size: 'lg',
				},
				permission: ['subscription', 'create'],
				entriesSelection: 'free',
				operationFunction: (params: SubscriptionCreateFormValuesType) =>
					requestCreate<
						SubscriptionModel,
						SubscriptionCreateParamsType
					>('subscription', prepareCreateParams(params)),
				buttonPosition: 'right',
				button: {
					variant: 'default',
				},
				getFormValues: getCreateFormValues,
				validateForm: validateFormCreate,
				getFormState: getCreateFormState,
			},
			update: {
				windowType: 'form',
				windowTitle: translations['update.title'],
				windowComponent: FormManageSubscription,
				windowConfigProps: {
					size: 'lg',
				},
				permission: ['subscription', 'update'],
				entriesSelection: 'single',
				customEntryCheck: (entry: SubscriptionModel) =>
					!entry.deleted_at,
				operationFunction: (
					params: SubscriptionFormValuesType,
					id: EntityId,
				) =>
					requestUpdate<
						SubscriptionModel,
						SubscriptionUpdateParamsType
					>('subscription', prepareUpdateParams(params), id),
				buttonPosition: 'left',
				button: {
					variant: 'outline',
					hover: 'success',
				},
				getFormValues: getFormValues,
				validateForm: validateFormUpdate,
				getFormState: getFormState,
			},
			statusTransition: {
				windowType: 'other',
				windowTitle: translations['statusTransition.title'],
				windowComponent: StatusTransitionSubscription,
				permission: ['subscription', 'update'],
				entriesSelection: 'single',
				customEntryCheck: (entry: SubscriptionModel) =>
					!entry.deleted_at && canMoveSubscription(entry),
				buttonPosition: 'left',
				button: {
					variant: 'outline',
					hover: 'info',
					icon: Icons.Action.StatusTransition,
				},
			},
			delete: {
				windowType: 'action',
				windowTitle: translations['delete.title'],
				permission: ['subscription', 'delete'],
				entriesSelection: 'single',
				// A running subscription is canceled first; the backend refuses its delete
				customEntryCheck: (entry: SubscriptionModel) =>
					!entry.deleted_at && isSubscriptionEnded(entry),
				operationFunction: (entry: SubscriptionModel) =>
					requestDelete('subscription', entry),
				buttonPosition: 'left',
				button: {
					variant: 'outline',
					hover: 'error',
				},
			},
			restore: {
				windowType: 'action',
				windowTitle: translations['restore.title'],
				permission: ['subscription', 'delete'],
				entriesSelection: 'single',
				customEntryCheck: (entry: SubscriptionModel) =>
					!!entry.deleted_at,
				operationFunction: (entry: SubscriptionModel) =>
					requestRestore('subscription', entry),
				buttonPosition: 'left',
				button: {
					variant: 'outline',
					hover: 'default',
				},
			},
			// The listing row carries every field the window shows, the variant's SKU included,
			// which the cached read does not join - so the view works from the row
			view: {
				windowType: 'view',
				windowTitle: translations['view.title'],
				windowComponent: ViewSubscription,
				windowConfigProps: {
					size: 'xl2',
				},
				permission: ['subscription', 'read'],
				entriesSelection: 'single',
				buttonPosition: 'hidden',
			},
			guide: {
				windowType: 'other',
				windowTitle: translations['guide.title'],
				windowComponent: UsageGuideSubscription,
				windowConfigProps: {
					size: 'xl2',
					closeOnBackdrop: true,
					closeOnEscape: true,
				},
				permission: ['subscription', 'read'],
				entriesSelection: 'free',
				buttonPosition: 'right',
				button: {
					variant: 'outline',
					hover: 'info',
					icon: Icons.Info,
				},
			},
		},
	};
}
