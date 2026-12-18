import { z } from 'zod';
import { DataTableValue } from '@/app/(dashboard)/_components/data-table-value';
import {
	type AddressFormValuesType,
	FormManageAddress,
} from '@/app/(dashboard)/dashboard/address/form-manage-address.component';
import { UsageGuideAddress } from '@/app/(dashboard)/dashboard/address/usage-guide-address.component';
import { ViewAddress } from '@/app/(dashboard)/dashboard/address/view-address.component';
import { Icons } from '@/components/icon.component';
import { getLanguageClient, translateBatch } from '@/config/translate.setup';
import { getFormDataAsString } from '@/helpers/form.helper';
import {
	requestCreate,
	requestDelete,
	requestFind,
	requestRestore,
	requestUpdate,
} from '@/helpers/services.helper';
import { BaseValidator } from '@/helpers/validator.helper';
import { type AccountModel, hasPermission } from '@/models/account.model';
import { type AddressModel, displayAddressLabel } from '@/models/address.model';
import { displayPlaceLabel, getPlaceContentProp } from '@/models/place.model';
import type { FindFunctionParamsType } from '@/types/action.type';
import type {
	DataSourceConfigType,
	DataTableValueOptionsType,
} from '@/types/data-source.type';
import type { EntityId } from '@/types/entity-id.type';
import type { FormStateType } from '@/types/form.type';

const validatorMessages = [
	'invalid_city_id',
	'invalid_city',
	'invalid_details',
	'invalid_postal_code',
	'invalid_notes',
] as const;

class AddressValidator extends BaseValidator<typeof validatorMessages> {
	manage = (isSubmit: boolean = true) =>
		z
			.object({
				// Required on submit, checked in superRefine: while typing, the city is free text
				// with no id yet
				city_id: this.validateId(this.getMessage('invalid_city_id'), {
					required: false,
				}),
				city: this.validateString(this.getMessage('invalid_city'), {
					required: false,
				}),
				details: this.validateString(
					this.getMessage('invalid_details'),
				),
				postal_code: this.validatePostalCode(
					this.getMessage('invalid_postal_code'),
					{
						required: false,
					},
				),
				notes: this.validateString(this.getMessage('invalid_notes'), {
					required: false,
				}),
			})
			.superRefine((data, ctx) => {
				// Every address names its city - the API refuses one without (`address.city_id`
				// is NOT NULL). Reported on `city`, the field the reader sees
				if (isSubmit && !data.city_id) {
					ctx.addIssue({
						path: ['city'],
						message: this.getMessage('invalid_city_id'),
						code: 'custom',
					});
				}
			});
}

async function validateForm(
	values: AddressFormValuesType,
	isSubmit: boolean = true,
) {
	const translations = await translateBatch(
		validatorMessages,
		'address.validation',
	);

	const validator = new AddressValidator(translations);

	return validator.manage(isSubmit).safeParse(values);
}

function getFormValues(formData: FormData): AddressFormValuesType {
	return {
		city_id: getFormDataAsString(formData, 'city_id'),
		city: getFormDataAsString(formData, 'city'),
		details: getFormDataAsString(formData, 'details'),
		postal_code: getFormDataAsString(formData, 'postal_code'),
	};
}

function getFormState(
	data?: AddressModel,
): FormStateType<AddressFormValuesType> {
	return {
		errors: {},
		message: null,
		situation: null,
		values: {
			city_id: data?.city?.id ?? null,
			city: data?.city
				? displayPlaceLabel(data?.city, getLanguageClient())
				: null,
			details: data?.details ?? null,
			postal_code: data?.postal_code ?? null,
		},
	};
}

export type AddressDataTableFiltersType = {
	global: { value: string | null; matchMode: 'contains' };
	is_deleted: { value: boolean; matchMode: 'equals' };
};

export default async function dataSourceConfig(): Promise<
	DataSourceConfigType<AddressModel>
> {
	const [translations, labels] = await Promise.all([
		translateBatch(
			[
				'create.title',
				'update.title',
				'delete.title',
				'restore.title',
				'view.title',
				'guide.title',
			] as const,
			'address.action',
		),
		translateBatch(
			['field.city', 'field.details', 'field.id'] as const,
			'address',
		),
	]);

	function displayButtonView(
		auth: AccountModel | null,
	): DataTableValueOptionsType<AddressModel>['displayButton'] {
		return {
			action: () =>
				hasPermission(auth, 'address', 'read') ? 'view' : undefined,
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
					is_deleted: { value: false, matchMode: 'equals' },
				} satisfies AddressDataTableFiltersType,
			},
			columns: [
				{
					field: 'city',
					header: labels['field.city'],
					body: (entry, column) =>
						DataTableValue(entry, column, {
							customValue: entry.city
								? getPlaceContentProp(
										entry.city,
										getLanguageClient(),
										'name',
									)
								: undefined,
						}),
				},
				{
					field: 'details',
					header: labels['field.details'],
					sortable: true,
					body: (entry, column, auth) =>
						DataTableValue(entry, column, {
							dataSource: 'address',
							markDeleted: true,
							displayButton: displayButtonView(auth),
						}),
				},
			],
			find: (params: FindFunctionParamsType) =>
				requestFind<AddressModel>('address', params),
		},
		displayEntryLabel: (entry: AddressModel) =>
			displayAddressLabel(entry, getLanguageClient()),
		actions: {
			create: {
				windowType: 'form',
				windowTitle: translations['create.title'],
				windowComponent: FormManageAddress,
				permission: ['address', 'create'],
				entriesSelection: 'free',
				operationFunction: (params: AddressFormValuesType) =>
					requestCreate<AddressModel, AddressFormValuesType>(
						'address',
						params,
					),
				buttonPosition: 'right',
				button: {
					variant: 'default',
				},
				getFormValues: getFormValues,
				validateForm: validateForm,
				getFormState: getFormState,
			},
			update: {
				windowType: 'form',
				windowTitle: translations['update.title'],
				windowComponent: FormManageAddress,
				permission: ['address', 'update'],
				entriesSelection: 'single',
				customEntryCheck: (entry: AddressModel) => !entry.deleted_at, // Return true if the entry is not deleted
				operationFunction: (
					params: AddressFormValuesType,
					id: EntityId,
				) =>
					requestUpdate<AddressModel, AddressFormValuesType>(
						'address',
						params,
						id,
					),
				buttonPosition: 'left',
				button: {
					variant: 'outline',
					hover: 'success',
				},
				getFormValues: getFormValues,
				validateForm: validateForm,
				getFormState: getFormState,
			},
			delete: {
				windowType: 'action',
				windowTitle: translations['delete.title'],
				permission: ['address', 'delete'],
				entriesSelection: 'single',
				customEntryCheck: (entry: AddressModel) => !entry.deleted_at, // Return true if the entry is not deleted
				operationFunction: (entry: AddressModel) =>
					requestDelete('address', entry),
				buttonPosition: 'left',
				button: {
					variant: 'outline',
					hover: 'error',
				},
			},
			restore: {
				windowType: 'action',
				windowTitle: translations['restore.title'],
				permission: ['address', 'delete'],
				entriesSelection: 'single',
				customEntryCheck: (entry: AddressModel) => !!entry.deleted_at, // Return true if the entry is deleted
				operationFunction: (entry: AddressModel) =>
					requestRestore('address', entry),
				buttonPosition: 'left',
				button: {
					variant: 'outline',
					hover: 'default',
				},
			},
			view: {
				windowType: 'view',
				windowTitle: translations['view.title'],
				windowComponent: ViewAddress,
				windowConfigProps: {
					closeOnBackdrop: true,
					closeOnEscape: true,
				},
				permission: ['address', 'read'],
				entriesSelection: 'single',
				buttonPosition: 'hidden',
			},
			guide: {
				windowType: 'other',
				windowTitle: translations['guide.title'],
				windowComponent: UsageGuideAddress,
				windowConfigProps: {
					size: 'xl2',
					closeOnBackdrop: true,
					closeOnEscape: true,
				},
				permission: ['address', 'read'],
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
