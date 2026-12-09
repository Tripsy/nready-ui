import { z } from 'zod';
import { DataTableValue } from '@/app/(dashboard)/_components/data-table-value';
import {
	FormManageSubscriptionPlan,
	type SubscriptionPlanFormValuesType,
} from '@/app/(dashboard)/dashboard/subscription-plan/form-manage-subscription-plan.component';
import { UsageGuideSubscriptionPlan } from '@/app/(dashboard)/dashboard/subscription-plan/usage-guide-subscription-plan.component';
import { ViewSubscriptionPlan } from '@/app/(dashboard)/dashboard/subscription-plan/view-subscription-plan.component';
import { Icons } from '@/components/icon.component';
import { translateBatch } from '@/config/translate.setup';
import {
	getFormDataAsEnum,
	getFormDataAsNumber,
	getFormDataAsString,
} from '@/helpers/form.helper';
import {
	requestCreate,
	requestDelete,
	requestFind,
	requestRestore,
	requestUpdate,
	requestUpdateStatus,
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
import {
	displaySubscriptionPlanLabel,
	SUBSCRIPTION_COUNT_MAX,
	SUBSCRIPTION_PLAN_STATUS_TRANSITIONS,
	type SubscriptionIntervalUnit,
	SubscriptionIntervalUnitEnum,
	type SubscriptionPlanModel,
	type SubscriptionPlanStatus,
	SubscriptionPlanStatusEnum,
} from '@/models/subscription.model';
import type { FindFunctionParamsType } from '@/types/action.type';
import type {
	DataSourceConfigType,
	DataTableValueOptionsType,
} from '@/types/data-source.type';
import type { EntityId } from '@/types/entity-id.type';
import type { FormStateType } from '@/types/form.type';

const validatorMessages = [
	...sharedValidatorMessages,
	'invalid_variant_id',
	'invalid_interval_unit',
	'invalid_interval_count',
	'invalid_grace_period',
	'invalid_retry_count',
	'invalid_retry_interval',
] as const;

type CountMessage =
	| 'invalid_interval_count'
	| 'invalid_grace_period'
	| 'invalid_retry_count'
	| 'invalid_retry_interval';

/** Mirrors `subscription-plan.validator.ts` - whole numbers up to `SUBSCRIPTION_COUNT_MAX`. */
class SubscriptionPlanValidator extends BaseValidator<
	typeof validatorMessages
> {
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

	private terms = z.object({
		interval_unit: this.validateEnum(
			SubscriptionIntervalUnitEnum,
			this.getMessage('invalid_interval_unit'),
		),
		interval_count: this.count('invalid_interval_count', true),
		grace_period: this.count('invalid_grace_period', false),
		retry_count: this.count('invalid_retry_count', false),
		retry_interval: this.count('invalid_retry_interval', true),
	});

	create = this.terms.extend({
		variant_id: this.validateId(this.getMessage('invalid_variant_id')),
	});

	update = this.terms;
}

async function buildValidator() {
	const translations = await resolveValidatorMessages(
		validatorMessages,
		'subscription-plan',
	);

	return new SubscriptionPlanValidator(translations);
}

async function validateFormCreate(values: SubscriptionPlanFormValuesType) {
	return (await buildValidator()).create.safeParse(values);
}

async function validateFormUpdate(values: SubscriptionPlanFormValuesType) {
	return (await buildValidator()).update.safeParse(values);
}

function getFormValues(formData: FormData): SubscriptionPlanFormValuesType {
	return {
		// Empty on update: the variant field is disabled there, and the update schema drops it
		variant_id: getFormDataAsString(formData, 'variant_id'),
		interval_unit: getFormDataAsEnum(
			formData,
			'interval_unit',
			SubscriptionIntervalUnitEnum,
		),
		interval_count: getFormDataAsNumber(formData, 'interval_count'),
		grace_period: getFormDataAsNumber(formData, 'grace_period'),
		retry_count: getFormDataAsNumber(formData, 'retry_count'),
		retry_interval: getFormDataAsNumber(formData, 'retry_interval'),
		variant: getFormDataAsString(formData, 'variant_label'),
	};
}

/** A new plan starts with the backend's column defaults: monthly, 3 retries 2 days apart, no grace. */
function getFormState(
	data?: SubscriptionPlanModel,
): FormStateType<SubscriptionPlanFormValuesType> {
	return {
		errors: {},
		message: null,
		situation: null,
		values: {
			variant_id: data?.variant_id ?? null,
			interval_unit:
				data?.interval_unit ?? SubscriptionIntervalUnitEnum.MONTH,
			interval_count: data?.interval_count ?? 1,
			grace_period: data?.grace_period ?? 0,
			retry_count: data?.retry_count ?? 3,
			retry_interval: data?.retry_interval ?? 2,
			variant: data ? displaySubscriptionPlanLabel(data) : null,
		},
	};
}

type SubscriptionPlanParamsType = Omit<
	SubscriptionPlanFormValuesType,
	'variant'
>;

type SubscriptionPlanUpdateParamsType = Omit<
	SubscriptionPlanParamsType,
	'variant_id'
>;

function prepareCreateParams(
	values: SubscriptionPlanFormValuesType,
): SubscriptionPlanParamsType {
	const { variant: _variant, ...params } = values;

	return params;
}

function prepareUpdateParams(
	values: SubscriptionPlanFormValuesType,
): SubscriptionPlanUpdateParamsType {
	const { variant: _variant, variant_id: _variantId, ...params } = values;

	return params;
}

export type SubscriptionPlanDataTableFiltersType = {
	global: { value: string | null; matchMode: 'contains' };
	interval_unit: {
		value: SubscriptionIntervalUnit | null;
		matchMode: 'equals';
	};
	status: { value: SubscriptionPlanStatus | null; matchMode: 'equals' };
	is_deleted: { value: boolean; matchMode: 'equals' };
};

export default async function dataSourceConfig(): Promise<
	DataSourceConfigType<SubscriptionPlanModel>
> {
	const [translations, labels] = await Promise.all([
		translateBatch(
			[
				'create.title',
				'update.title',
				'view.title',
				'delete.title',
				'restore.title',
				'enable.title',
				'disable.title',
				'guide.title',
			] as const,
			'subscription-plan.action',
		),
		translateBatch(
			[
				'field.variant',
				'field.interval',
				'field.retries',
				'field.grace_period',
				'field.status',
				'field.created_at',
				'text.every',
				'text.retries_value',
				'text.days_value',
				...enumTranslationKeys(
					'enum.interval_unit',
					SubscriptionIntervalUnitEnum,
				),
			] as const,
			'subscription-plan',
		),
	]);

	function displayButtonView(
		auth: AccountModel | null,
	): DataTableValueOptionsType<SubscriptionPlanModel>['displayButton'] {
		return {
			action: () =>
				hasPermission(auth, 'subscription', 'read')
					? 'view'
					: undefined,
			dataSource: 'subscription-plan',
		};
	}

	/** Draft and inactive both offer `enable`; only an active plan offers `disable`. */
	function displayButtonStatus(
		auth: AccountModel | null,
	): DataTableValueOptionsType<SubscriptionPlanModel>['displayButton'] {
		return {
			action: (entry: SubscriptionPlanModel) => {
				if (entry.deleted_at) {
					return hasPermission(auth, 'subscription', 'delete')
						? 'restore'
						: undefined;
				}

				if (!hasPermission(auth, 'subscription', 'update')) {
					return undefined;
				}

				return entry.status === SubscriptionPlanStatusEnum.ACTIVE
					? 'disable'
					: 'enable';
			},
			dataSource: 'subscription-plan',
		};
	}

	const canMoveTo = (
		entry: SubscriptionPlanModel,
		status: SubscriptionPlanStatus,
	): boolean =>
		!entry.deleted_at &&
		SUBSCRIPTION_PLAN_STATUS_TRANSITIONS[entry.status].includes(status);

	return {
		dataTable: {
			state: {
				first: 0,
				rows: 10,
				sortField: 'id',
				sortOrder: -1 as const,
				filters: {
					global: { value: null, matchMode: 'contains' },
					interval_unit: { value: null, matchMode: 'equals' },
					status: { value: null, matchMode: 'equals' },
					is_deleted: { value: false, matchMode: 'equals' },
				} satisfies SubscriptionPlanDataTableFiltersType,
			},
			// Sortable by id, interval unit, status and creation only - the backend's `OrderByEnum`
			columns: [
				{
					field: 'variant_id',
					header: labels['field.variant'],
					body: (entry, column, auth) =>
						DataTableValue(entry, column, {
							markDeleted: true,
							displayButton: displayButtonView(auth),
							customValue: displaySubscriptionPlanLabel(entry),
						}),
				},
				{
					field: 'interval_unit',
					header: labels['field.interval'],
					sortable: true,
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
					field: 'retry_count',
					header: labels['field.retries'],
					body: (entry, column) =>
						DataTableValue(entry, column, {
							customValue: replaceVars(
								labels['text.retries_value'],
								{
									count: entry.retry_count,
									days: entry.retry_interval,
								},
							),
						}),
				},
				{
					field: 'grace_period',
					header: labels['field.grace_period'],
					body: (entry, column) =>
						DataTableValue(entry, column, {
							customValue: replaceVars(
								labels['text.days_value'],
								{
									days: entry.grace_period,
								},
							),
						}),
				},
				{
					field: 'status',
					header: labels['field.status'],
					sortable: true,
					body: (entry, column, auth) =>
						DataTableValue(entry, column, {
							dataSource: 'subscription-plan',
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
				requestFind<SubscriptionPlanModel>('subscription-plan', params),
		},
		displayEntryLabel: (entry: SubscriptionPlanModel) =>
			displaySubscriptionPlanLabel(entry),
		actions: {
			create: {
				windowType: 'form',
				windowTitle: translations['create.title'],
				windowComponent: FormManageSubscriptionPlan,
				permission: ['subscription', 'create'],
				entriesSelection: 'free',
				operationFunction: (params: SubscriptionPlanFormValuesType) =>
					requestCreate<
						SubscriptionPlanModel,
						SubscriptionPlanParamsType
					>('subscription-plan', prepareCreateParams(params)),
				buttonPosition: 'right',
				button: {
					variant: 'default',
				},
				getFormValues: getFormValues,
				validateForm: validateFormCreate,
				getFormState: getFormState,
			},
			update: {
				windowType: 'form',
				windowTitle: translations['update.title'],
				windowComponent: FormManageSubscriptionPlan,
				permission: ['subscription', 'update'],
				entriesSelection: 'single',
				customEntryCheck: (entry: SubscriptionPlanModel) =>
					!entry.deleted_at,
				operationFunction: (
					params: SubscriptionPlanFormValuesType,
					id: EntityId,
				) =>
					requestUpdate<
						SubscriptionPlanModel,
						SubscriptionPlanUpdateParamsType
					>('subscription-plan', prepareUpdateParams(params), id),
				buttonPosition: 'left',
				button: {
					variant: 'outline',
					hover: 'success',
				},
				getFormValues: getFormValues,
				validateForm: validateFormUpdate,
				getFormState: getFormState,
			},
			delete: {
				windowType: 'action',
				windowTitle: translations['delete.title'],
				permission: ['subscription', 'delete'],
				entriesSelection: 'single',
				customEntryCheck: (entry: SubscriptionPlanModel) =>
					!entry.deleted_at,
				operationFunction: (entry: SubscriptionPlanModel) =>
					requestDelete('subscription-plan', entry),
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
				customEntryCheck: (entry: SubscriptionPlanModel) =>
					!!entry.deleted_at,
				operationFunction: (entry: SubscriptionPlanModel) =>
					requestRestore('subscription-plan', entry),
				buttonPosition: 'left',
				button: {
					variant: 'outline',
					hover: 'default',
				},
			},
			enable: {
				windowType: 'action',
				windowTitle: translations['enable.title'],
				permission: ['subscription', 'update'],
				entriesSelection: 'single',
				customEntryCheck: (entry: SubscriptionPlanModel) =>
					canMoveTo(entry, SubscriptionPlanStatusEnum.ACTIVE),
				operationFunction: (entry: SubscriptionPlanModel) =>
					requestUpdateStatus(
						'subscription-plan',
						entry,
						SubscriptionPlanStatusEnum.ACTIVE,
					),
				buttonPosition: 'left',
				button: {
					variant: 'outline',
					hover: 'default',
				},
			},
			disable: {
				windowType: 'action',
				windowTitle: translations['disable.title'],
				permission: ['subscription', 'update'],
				entriesSelection: 'single',
				customEntryCheck: (entry: SubscriptionPlanModel) =>
					canMoveTo(entry, SubscriptionPlanStatusEnum.INACTIVE),
				operationFunction: (entry: SubscriptionPlanModel) =>
					requestUpdateStatus(
						'subscription-plan',
						entry,
						SubscriptionPlanStatusEnum.INACTIVE,
					),
				buttonPosition: 'left',
				button: {
					variant: 'outline',
					hover: 'error',
				},
			},
			// The listing row is the whole plan plus its variant; the read joins no variant
			view: {
				windowType: 'view',
				windowTitle: translations['view.title'],
				windowComponent: ViewSubscriptionPlan,
				windowConfigProps: {
					size: 'xl',
				},
				permission: ['subscription', 'read'],
				entriesSelection: 'single',
				buttonPosition: 'hidden',
			},
			guide: {
				windowType: 'other',
				windowTitle: translations['guide.title'],
				windowComponent: UsageGuideSubscriptionPlan,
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
