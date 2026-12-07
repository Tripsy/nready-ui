import { z } from 'zod';
import { DataTableValue } from '@/app/(dashboard)/_components/data-table-value';
import {
	FormManagePlace,
	type PlaceFormValuesType,
} from '@/app/(dashboard)/dashboard/place/form-manage-place.component';
import {
	FormReplacePlace,
	type PlaceReplaceFormValuesType,
} from '@/app/(dashboard)/dashboard/place/form-replace-place.component';
import { UsageGuidePlace } from '@/app/(dashboard)/dashboard/place/usage-guide-place.component';
import { ViewPlace } from '@/app/(dashboard)/dashboard/place/view-place.component';
import { Icons } from '@/components/icon.component';
import { getLanguageClient, translateBatch } from '@/config/translate.setup';
import { getFormDataAsEnum, getFormDataAsString } from '@/helpers/form.helper';
import { mapReplaceApiError } from '@/helpers/form-process.helper';
import {
	requestCreate,
	requestDelete,
	requestFind,
	requestReplace,
	requestRestore,
	requestUpdate,
	requestView,
} from '@/helpers/services.helper';
import {
	enumTranslationKeys,
	translateEnumLabel,
} from '@/helpers/string.helper';
import {
	BaseValidator,
	resolveValidatorMessages,
	sharedValidatorMessages,
} from '@/helpers/validator.helper';
import { type AccountModel, hasPermission } from '@/models/account.model';
import {
	displayPlaceLabel,
	getPlaceContentProp,
	PLACE_CODE_MAX_CHARS,
	type PlaceContent,
	type PlaceModel,
	type PlaceType,
	PlaceTypeEnum,
} from '@/models/place.model';
import type { FindFunctionParamsType } from '@/types/action.type';
import type { Language } from '@/types/common.type';
import type {
	DataSourceConfigType,
	DataTableValueOptionsType,
} from '@/types/data-source.type';
import type { EntityId } from '@/types/entity-id.type';
import type { FormStateType, ValidatorOutput } from '@/types/form.type';

const validatorMessages = [
	...sharedValidatorMessages,
	'invalid_place_type',
	'invalid_code',
	'invalid_parent',
	'invalid_parent_id',
	'required_parent_id',
	'invalid_language',
	'invalid_name',
	'invalid_type_label',
] as const;

class PlaceValidator extends BaseValidator<typeof validatorMessages> {
	contentsSchema() {
		return z.object({
			language: this.validateLanguage(
				this.getMessage('invalid_language'),
			),
			name: this.validateString(this.getMessage('invalid_name')),
			type_label: this.validateString(
				this.getMessage('invalid_type_label'),
			),
		});
	}

	manage = (isSubmit: boolean = true) =>
		z
			.object({
				place_type: this.validateEnum(
					PlaceTypeEnum,
					this.getMessage('invalid_place_type'),
				),
				/*
				 * Both constraints carry the same message: the helper falls back to its own
				 * English default for any key left unset, which would leak untranslated text
				 * into a form the user is reading in their own language.
				 */
				code: this.validateString(
					{
						invalid: this.getMessage('invalid_code', {
							max: PLACE_CODE_MAX_CHARS,
						}),
						max_chars: this.getMessage('invalid_code', {
							max: PLACE_CODE_MAX_CHARS,
						}),
					},
					{ required: false, maxChars: PLACE_CODE_MAX_CHARS },
				),
				parent_id: this.validateId(
					this.getMessage('invalid_parent_id'),
					{
						required: false,
					},
				),
				parent: this.validateString(this.getMessage('invalid_parent'), {
					required: false,
				}),
				contents: this.contentsSchema().array(),
			})
			.superRefine((data, ctx) => {
				if (isSubmit && data.parent && !data.parent_id) {
					ctx.addIssue({
						path: ['parent'],
						message: this.getMessage('invalid_parent_id'),
						code: 'custom',
					});
				}
			})
			/*
			 * Mirrors the backend's rule: only a country stands on its own. Without it a missing
			 * parent came back as a generic request failure with nothing marking the field.
			 *
			 * Deliberately not gated on `isSubmit`, unlike the rule above: the live pass runs
			 * with `isSubmit` false, so a gated rule blocks the `submit` without ever rendering a
			 * message on the field. It fires only when the input is empty, leaving the
			 * typed-but-unselected case to that rule rather than stacking two messages on one
			 * field.
			 */
			.superRefine((data, ctx) => {
				const needsParent =
					data.place_type === PlaceTypeEnum.REGION ||
					data.place_type === PlaceTypeEnum.CITY;

				if (needsParent && !data.parent_id && !data.parent) {
					ctx.addIssue({
						path: ['parent'],
						message: this.getMessage('required_parent_id'),
						code: 'custom',
					});
				}
			})
			.superRefine((data, ctx) => {
				if (data.contents.length === 0) {
					ctx.addIssue({
						path: ['contents', 0, 'name'],
						message: this.getMessage('invalid_contents'),
						code: 'custom',
					});
				}
			});
}

async function validateForm(
	values: PlaceFormValuesType,
	isSubmit: boolean = true,
) {
	const translations = await resolveValidatorMessages(
		validatorMessages,
		'place',
	);

	const validator = new PlaceValidator(translations);

	const normalizedValues = {
		...values,
		contents: Object.values(values.contents).filter(
			(c): c is PlaceContent => !!c,
		),
	};

	return validator.manage(isSubmit).safeParse(normalizedValues);
}

function getFormValues(formData: FormData): PlaceFormValuesType {
	const contentsRaw = formData.get('contents');

	let contents: PlaceContent[] = [];

	if (typeof contentsRaw === 'string' && contentsRaw.length > 0) {
		try {
			contents = JSON.parse(contentsRaw) as PlaceContent[];
		} catch {
			contents = [];
		}
	}

	return {
		place_type:
			getFormDataAsEnum(formData, 'place_type', PlaceTypeEnum) ||
			PlaceTypeEnum.CITY,
		code: getFormDataAsString(formData, 'code'),
		parent_id: getFormDataAsString(formData, 'parent_id'),
		parent: getFormDataAsString(formData, 'parent'),
		contents: contents,
	};
}

function getFormState(data?: PlaceModel): FormStateType<PlaceFormValuesType> {
	return {
		errors: {},
		message: null,
		situation: null,
		values: {
			place_type: data?.place_type ?? PlaceTypeEnum.CITY,
			code: data?.code ?? null,
			/*
			 * `parent_id` is read from the column rather than the relation: it is always on the
			 * entry, while `parent` is only there when the caller joined it. Losing it silently
			 * dropped the parent from the payload, and the backend rejects a region or city
			 * submitted without one.
			 */
			parent_id: data?.parent_id ?? null,
			parent: data?.parent
				? getPlaceContentProp(data.parent, getLanguageClient(), 'name')
				: null,
			contents: data?.contents ?? [],
		},
	};
}

const replaceValidatorMessages = ['invalid_replacement'] as const;

class PlaceReplaceValidator extends BaseValidator<
	typeof replaceValidatorMessages
> {
	manage = () =>
		z.object({
			replacement_id: this.validateId(
				this.getMessage('invalid_replacement'),
			),
		});
}

type PlaceReplaceOutput = ValidatorOutput<PlaceReplaceValidator, 'manage'>;

async function validateReplaceForm(values: PlaceReplaceFormValuesType) {
	const translations = await translateBatch(
		replaceValidatorMessages,
		'place.validation',
	);

	const validator = new PlaceReplaceValidator(translations);

	return validator.manage().safeParse(values);
}

function getReplaceFormValues(formData: FormData): PlaceReplaceFormValuesType {
	return {
		replacement_id: getFormDataAsString(formData, 'replacement_id'),
		replacement: getFormDataAsString(formData, 'replacement'),
		replaced_id: getFormDataAsString(formData, 'replaced_id'),
		replaced_type: getFormDataAsEnum(
			formData,
			'replaced_type',
			PlaceTypeEnum,
		),
	};
}

// The window opens on the place being replaced; the replacement always starts empty
function getReplaceFormState(
	data?: PlaceModel,
): FormStateType<PlaceReplaceFormValuesType> {
	return {
		errors: {},
		message: null,
		situation: null,
		values: {
			replacement_id: null,
			replacement: null,
			replaced_id: data?.id ?? null,
			replaced_type: data?.place_type ?? null,
		},
	};
}

export type PlaceDataTableFiltersType = {
	global: { value: string | null; matchMode: 'contains' };
	place_type: { value: PlaceType | null; matchMode: 'equals' };
	language: { value: Language | null; matchMode: 'equals' };
	is_deleted: { value: boolean; matchMode: 'equals' };
};

export default async function dataSourceConfig(): Promise<
	DataSourceConfigType<PlaceModel>
> {
	const [translations, labels] = await Promise.all([
		translateBatch(
			[
				'create.title',
				'update.title',
				'view.title',
				'delete.title',
				'restore.title',
				'replace.title',
				'guide.title',
			] as const,
			'place.action',
		),
		translateBatch(
			[
				'field.code',
				'field.created_at',
				'field.id',
				'field.name',
				'field.place_type',
				...enumTranslationKeys('enum.type', PlaceTypeEnum),
			] as const,
			'place',
		),
	]);

	function displayButtonView(
		auth: AccountModel | null,
	): DataTableValueOptionsType<PlaceModel>['displayButton'] {
		return {
			action: () =>
				hasPermission(auth, 'place', 'read') ? 'view' : undefined,
			dataSource: 'place',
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
					place_type: { value: null, matchMode: 'equals' },
					language: { value: null, matchMode: 'equals' },
					is_deleted: { value: false, matchMode: 'equals' },
				} satisfies PlaceDataTableFiltersType,
			},
			columns: [
				{
					field: 'place_type',
					header: labels['field.place_type'],
					sortable: true,
					body: (entry, column) =>
						DataTableValue(entry, column, {
							customValue: translateEnumLabel(
								labels,
								'enum.type',
								entry.place_type,
							),
						}),
				},
				{
					field: 'code',
					header: labels['field.code'],
					sortable: true,
				},
				{
					field: 'name',
					header: labels['field.name'],
					body: (entry, column, auth) =>
						DataTableValue(entry, column, {
							markDeleted: true,
							displayButton: displayButtonView(auth),
							customValue: getPlaceContentProp(
								entry,
								getLanguageClient(),
								'name',
							),
						}),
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
				requestFind<PlaceModel>('place', params),
		},
		displayEntryLabel: (entry: PlaceModel) => {
			return displayPlaceLabel(entry, getLanguageClient());
		},
		actions: {
			create: {
				windowType: 'form',
				windowTitle: translations['create.title'],
				windowComponent: FormManagePlace,
				permission: ['place', 'create'],
				entriesSelection: 'free',
				operationFunction: (params: PlaceFormValuesType) =>
					requestCreate<PlaceModel, PlaceFormValuesType>(
						'place',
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
				windowComponent: FormManagePlace,
				permission: ['place', 'update'],
				entriesSelection: 'single',
				customEntryCheck: (entry: PlaceModel) => !entry.deleted_at, // Return true if the entry is not deleted
				operationFunction: (
					params: PlaceFormValuesType,
					id: EntityId,
				) =>
					requestUpdate<PlaceModel, PlaceFormValuesType>(
						'place',
						params,
						id,
					),
				reloadEntry: (id: EntityId) =>
					requestView<PlaceModel>('place', id),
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
				permission: ['place', 'delete'],
				entriesSelection: 'single',
				customEntryCheck: (entry: PlaceModel) => !entry.deleted_at, // Return true if the entry is not deleted
				operationFunction: (entry: PlaceModel) =>
					requestDelete('place', entry),
				buttonPosition: 'left',
				button: {
					variant: 'outline',
					hover: 'error',
				},
			},
			restore: {
				windowType: 'action',
				windowTitle: translations['restore.title'],
				permission: ['place', 'delete'],
				entriesSelection: 'single',
				customEntryCheck: (entry: PlaceModel) => !!entry.deleted_at, // Return true if the entry is deleted
				operationFunction: (entry: PlaceModel) =>
					requestRestore('place', entry),
				buttonPosition: 'left',
				button: {
					variant: 'outline',
					hover: 'default',
				},
			},
			replace: {
				windowType: 'form',
				windowTitle: translations['replace.title'],
				windowComponent: FormReplacePlace,
				// The policy asks for both: a replace re-points rows and deletes this one
				permission: ['place', 'delete'],
				entriesSelection: 'single',
				customEntryCheck: (entry: PlaceModel) => !entry.deleted_at,
				operationFunction: (params: PlaceReplaceOutput, id: EntityId) =>
					requestReplace<PlaceModel>(
						'place',
						id,
						params.replacement_id,
					),
				buttonPosition: 'left',
				button: {
					variant: 'outline',
					hover: 'error',
				},
				getFormValues: getReplaceFormValues,
				validateForm: validateReplaceForm,
				getFormState: getReplaceFormState,
				mapApiError: mapReplaceApiError(
					'place.action.replace.not_found',
				),
			},
			view: {
				windowType: 'view',
				windowTitle: translations['view.title'],
				windowComponent: ViewPlace,
				windowConfigProps: {
					size: 'xl',
				},
				permission: ['place', 'read'],
				entriesSelection: 'single',
				buttonPosition: 'hidden',
				reloadEntry: (id: EntityId) =>
					requestView<PlaceModel>('place', id),
			},
			guide: {
				windowType: 'other',
				windowTitle: translations['guide.title'],
				windowComponent: UsageGuidePlace,
				windowConfigProps: {
					size: 'xl2',
					closeOnBackdrop: true,
					closeOnEscape: true,
				},
				permission: ['place', 'read'],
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
