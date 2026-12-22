import { z } from 'zod';
import { DataTableValue } from '@/app/(dashboard)/_components/data-table-value';
import {
	FormManageUser,
	type UserFormValuesType,
} from '@/app/(dashboard)/dashboard/user/form-manage-user.component';
import { SetupUserPermissions } from '@/app/(dashboard)/dashboard/user/setup-user-permissions.component';
import { UsageGuideUser } from '@/app/(dashboard)/dashboard/user/usage-guide-user.component';
import { ViewUser } from '@/app/(dashboard)/dashboard/user/view-user.component';
import { Icons } from '@/components/icon.component';
import { Configuration } from '@/config/settings.config';
import { getLanguageClient, translateBatch } from '@/config/translate.setup';
import { getFormDataAsEnum, getFormDataAsString } from '@/helpers/form.helper';
import { arrayHasValue } from '@/helpers/objects.helper';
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
	translateEnumLabel,
} from '@/helpers/string.helper';
import {
	BaseValidator,
	resolveValidatorMessages,
	sharedValidatorMessages,
} from '@/helpers/validator.helper';
import {
	type AccountModel,
	hasPermission,
	isAdmin,
} from '@/models/account.model';
import {
	type UserModel,
	UserOperatorTypeEnum,
	type UserRole,
	UserRoleEnum,
	type UserStatus,
	UserStatusEnum,
} from '@/models/user.model';
import type { FindFunctionParamsType } from '@/types/action.type';
import { LanguageEnum } from '@/types/common.type';
import type {
	DataSourceConfigType,
	DataTableValueOptionsType,
} from '@/types/data-source.type';
import type { EntityId } from '@/types/entity-id.type';
import type { FormStateType } from '@/types/form.type';

const validatorMessages = [
	...sharedValidatorMessages,
	'invalid_name',
	'invalid_email',
	'invalid_language',
	'invalid_role',
	'invalid_password',
	'password_confirm_required',
	'invalid_operator_type',
	'invalid_password_expire_at',
] as const;

class UserValidator extends BaseValidator<typeof validatorMessages> {
	baseSchema = z.object({
		name: this.validateString(
			{
				invalid: this.getMessage('invalid_name'),
				min_chars: this.getMessage('name_min', {
					min: Configuration.get('user.nameMinChars'),
				}),
			},
			{
				minChars: Configuration.get('user.nameMinChars'),
			},
		),
		email: this.validateEmail(this.getMessage('invalid_email')),
		language: this.validateLanguage(this.getMessage('invalid_language')),
		role: this.validateEnum(UserRoleEnum, this.getMessage('invalid_role')),
		operator_type: this.validateEnum(
			UserOperatorTypeEnum,
			this.getMessage('invalid_operator_type'),
			{ required: false },
		),
		// Any date the input can hold; the API checks it again
		password_expire_at: this.validateString(
			this.getMessage('invalid_password_expire_at'),
			{ required: false },
		),
	});

	create = this.baseSchema
		.extend({
			password: this.validatePassword(
				{
					invalid_password: this.getMessage('invalid_password'),
					password_min: this.getMessage('password_min', {
						min: Configuration.get('user.passwordMinChars'),
					}),
					password_condition_capital_letter: this.getMessage(
						'password_condition_capital_letter',
					),
					password_condition_number: this.getMessage(
						'password_condition_number',
					),
					password_condition_special_character: this.getMessage(
						'password_condition_special_character',
					),
				},
				{
					minLength: Configuration.get('user.passwordMinChars'),
				},
			),
			password_confirm: this.validateString(
				this.getMessage('password_confirm_required'),
			),
		})
		.superRefine(({ password, password_confirm }, ctx) => {
			if (password !== password_confirm) {
				ctx.addIssue({
					code: 'custom',
					path: ['password_confirm'],
					message: this.getMessage('password_confirm_mismatch'),
				});
			}
		})
		.superRefine(({ role, operator_type }, ctx) => {
			if (role === UserRoleEnum.OPERATOR && !operator_type) {
				ctx.addIssue({
					code: 'custom',
					path: ['operator_type'],
					message: this.getMessage('invalid_operator_type'),
				});
			}
		});

	update = this.baseSchema
		.extend({
			password: this.validatePassword(
				{
					invalid_password: this.getMessage('invalid_password'),
					password_min: this.getMessage('password_min', {
						min: Configuration.get('user.passwordMinChars'),
					}),
					password_condition_capital_letter: this.getMessage(
						'password_condition_capital_letter',
					),
					password_condition_number: this.getMessage(
						'password_condition_number',
					),
					password_condition_special_character: this.getMessage(
						'password_condition_special_character',
					),
				},
				{
					required: false,
					minLength: Configuration.get('user.passwordMinChars'),
				},
			),
			password_confirm: this.validateString(
				this.getMessage('password_confirm_required'),
				{ required: false },
			),
		})
		.superRefine(({ password, password_confirm }, ctx) => {
			if (password || password_confirm) {
				if (!password_confirm) {
					ctx.addIssue({
						code: 'custom',
						path: ['password_confirm'],
						message: this.getMessage('password_confirm_required'),
					});
				} else if (password !== password_confirm) {
					ctx.addIssue({
						code: 'custom',
						path: ['password_confirm'],
						message: this.getMessage('password_confirm_mismatch'),
					});
				}
			}
		})
		.superRefine(({ role, operator_type }, ctx) => {
			if (role === UserRoleEnum.OPERATOR && !operator_type) {
				ctx.addIssue({
					code: 'custom',
					path: ['operator_type'],
					message: this.getMessage('invalid_operator_type'),
				});
			}
		});
}

async function validateFormCreate(values: UserFormValuesType) {
	const translations = await resolveValidatorMessages(
		validatorMessages,
		'user',
	);

	const validator = new UserValidator(translations);

	return validator.create.safeParse(values);
}

async function validateFormUpdate(values: UserFormValuesType) {
	const translations = await resolveValidatorMessages(
		validatorMessages,
		'user',
	);

	const validator = new UserValidator(translations);

	return validator.update.safeParse(values);
}

/** `YYYY-MM-DDTHH:mm` for a `datetime-local` input, in the device's zone. */
function toLocalInput(value: Date | string | null | undefined): string | null {
	if (!value) {
		return null;
	}

	const date = new Date(value);
	const offset = date.getTimezoneOffset() * 60_000;

	return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

/**
 * The form values as the API takes them: the deadline as an ISO instant, or `null` - which on
 * an update clears it, so an emptied field removes the deadline rather than keeping it.
 */
function toUserPayload(values: UserFormValuesType): UserFormValuesType {
	return {
		...values,
		password_expire_at: values.password_expire_at
			? new Date(values.password_expire_at).toISOString()
			: null,
	};
}

function getFormValues(formData: FormData): UserFormValuesType {
	return {
		name: getFormDataAsString(formData, 'name'),
		email: getFormDataAsString(formData, 'email'),
		password: getFormDataAsString(formData, 'password'),
		password_confirm: getFormDataAsString(formData, 'password_confirm'),
		language:
			getFormDataAsEnum(formData, 'language', LanguageEnum) ||
			getLanguageClient(),
		role:
			getFormDataAsEnum(formData, 'role', UserRoleEnum) ||
			UserRoleEnum.MEMBER,
		operator_type: getFormDataAsEnum(
			formData,
			'operator_type',
			UserOperatorTypeEnum,
		),
		password_expire_at: getFormDataAsString(formData, 'password_expire_at'),
	};
}

function getFormState(data?: UserModel): FormStateType<UserFormValuesType> {
	return {
		errors: {},
		message: null,
		situation: null,
		values: {
			name: data?.name ?? null,
			email: data?.email ?? null,
			password: null,
			password_confirm: null,
			language: data?.language ?? LanguageEnum.EN,
			role: data?.role ?? UserRoleEnum.MEMBER,
			operator_type: data?.operator_type ?? null,
			password_expire_at: toLocalInput(data?.password_expire_at),
		},
	};
}

export type UserDataTableFiltersType = {
	global: { value: string | null; matchMode: 'contains' };
	role: { value: UserRole | null; matchMode: 'equals' };
	status: { value: UserStatus | null; matchMode: 'equals' };
	create_at_start: { value: string | null; matchMode: 'equals' };
	create_at_end: { value: string | null; matchMode: 'equals' };
	is_deleted: { value: boolean; matchMode: 'equals' };
};

/**
 * Whether the viewer may write to this user's row - only an admin touches a staff account
 * (admin or operator), anyone else is limited to members (`UserPolicy.canManageTarget` in the
 * API). Gates update, status, delete and restore, so an operator is not offered actions that
 * end in a 403.
 */
function canManageTarget(entry: UserModel, auth: AccountModel | null): boolean {
	return isAdmin(auth) || entry.role === UserRoleEnum.MEMBER;
}

export default async function dataSourceConfig(): Promise<
	DataSourceConfigType<UserModel>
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
				'setupPermissions.title',
				'guide.title',
			] as const,
			'user.action',
		),
		translateBatch(
			[
				'field.created_at',
				'field.email',
				'field.id',
				'field.name',
				'field.role',
				'field.status',
				...enumTranslationKeys('enum.role', UserRoleEnum),
			] as const,
			'user',
		),
	]);

	function displayButtonView(
		auth: AccountModel | null,
	): DataTableValueOptionsType<UserModel>['displayButton'] {
		return {
			action: () =>
				hasPermission(auth, 'user', 'read') ? 'view' : undefined,
			dataSource: 'user',
		};
	}

	function displayButtonStatus(
		auth: AccountModel | null,
	): DataTableValueOptionsType<UserModel>['displayButton'] {
		return {
			action: (entry: UserModel) => {
				if (!canManageTarget(entry, auth)) {
					return undefined;
				}

				if (entry.deleted_at) {
					return hasPermission(auth, 'user', 'delete')
						? 'restore'
						: undefined;
				}

				if (!hasPermission(auth, 'user', 'update')) {
					return undefined;
				}

				return entry.status === UserStatusEnum.ACTIVE
					? 'disable'
					: 'enable';
			},
		};
	}

	function displayButtonSetupPermissions(
		auth: AccountModel | null,
		entry: UserModel,
	): DataTableValueOptionsType<UserModel>['displayButton'] {
		return {
			action: () =>
				entry.role === UserRoleEnum.OPERATOR && isAdmin(auth)
					? 'setupPermissions'
					: undefined,
			dataSource: 'user',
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
					role: { value: null, matchMode: 'equals' },
					status: { value: null, matchMode: 'equals' },
					create_at_start: { value: null, matchMode: 'equals' },
					create_at_end: { value: null, matchMode: 'equals' },
					is_deleted: { value: false, matchMode: 'equals' },
				} satisfies UserDataTableFiltersType,
			},
			columns: [
				{
					field: 'name',
					header: labels['field.name'],
					sortable: true,
					body: (entry, column, auth) =>
						DataTableValue(entry, column, {
							markDeleted: true,
							displayButton: displayButtonView(auth),
						}),
				},
				{
					field: 'email',
					header: labels['field.email'],
				},
				{
					field: 'role',
					header: labels['field.role'],
					body: (entry, column, auth) =>
						DataTableValue(entry, column, {
							customValue: translateEnumLabel(
								labels,
								'enum.role',
								entry.role,
							),
							displayButton: displayButtonSetupPermissions(
								auth,
								entry,
							),
						}),
				},
				{
					field: 'status',
					header: labels['field.status'],
					body: (entry, column, auth) =>
						DataTableValue(entry, column, {
							dataSource: 'user',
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
				requestFind<UserModel>('user', params),
		},
		displayEntryLabel: (entry: UserModel) => {
			return entry.name;
		},
		actions: {
			create: {
				windowType: 'form',
				windowTitle: translations['create.title'],
				windowComponent: FormManageUser,
				permission: ['user', 'create'],
				entriesSelection: 'free',
				operationFunction: (params: UserFormValuesType) =>
					requestCreate<UserModel, UserFormValuesType>(
						'user',
						toUserPayload(params),
					),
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
				windowComponent: FormManageUser,
				permission: ['user', 'update'],
				entriesSelection: 'single',
				customEntryCheck: (entry: UserModel, auth) =>
					!entry.deleted_at && canManageTarget(entry, auth),
				operationFunction: (params: UserFormValuesType, id: EntityId) =>
					requestUpdate<UserModel, UserFormValuesType>(
						'user',
						toUserPayload(params),
						id,
					),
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
				permission: ['user', 'delete'],
				entriesSelection: 'single',
				customEntryCheck: (entry: UserModel, auth) =>
					!entry.deleted_at && canManageTarget(entry, auth),
				operationFunction: (entry: UserModel) =>
					requestDelete('user', entry),
				buttonPosition: 'left',
				button: {
					variant: 'outline',
					hover: 'error',
				},
			},
			restore: {
				windowType: 'action',
				windowTitle: translations['restore.title'],
				permission: ['user', 'delete'],
				entriesSelection: 'single',
				customEntryCheck: (entry: UserModel, auth) =>
					!!entry.deleted_at && canManageTarget(entry, auth),
				operationFunction: (entry: UserModel) =>
					requestRestore('user', entry),
				buttonPosition: 'left',
				button: {
					variant: 'outline',
					hover: 'default',
				},
			},
			enable: {
				windowType: 'action',
				windowTitle: translations['enable.title'],
				permission: ['user', 'update'],
				entriesSelection: 'single',
				customEntryCheck: (entry: UserModel, auth) =>
					!entry.deleted_at &&
					canManageTarget(entry, auth) &&
					arrayHasValue(entry.status, [
						UserStatusEnum.PENDING,
						UserStatusEnum.INACTIVE,
					]),
				operationFunction: (entry: UserModel) =>
					requestUpdateStatus('user', entry, 'active'),
				buttonPosition: 'left',
				button: {
					variant: 'outline',
					hover: 'default',
				},
			},
			disable: {
				windowType: 'action',
				windowTitle: translations['disable.title'],
				permission: ['user', 'update'],
				entriesSelection: 'single',
				customEntryCheck: (entry: UserModel, auth) =>
					!entry.deleted_at &&
					canManageTarget(entry, auth) &&
					arrayHasValue(entry.status, [
						UserStatusEnum.PENDING,
						UserStatusEnum.ACTIVE,
					]),
				operationFunction: (entry: UserModel) =>
					requestUpdateStatus('user', entry, 'inactive'),
				buttonPosition: 'left',
				button: {
					variant: 'outline',
					hover: 'error',
				},
			},
			view: {
				windowType: 'view',
				windowTitle: translations['view.title'],
				windowComponent: ViewUser,
				windowConfigProps: {
					size: 'xl',
				},
				permission: ['user', 'read'],
				entriesSelection: 'single',
				buttonPosition: 'hidden',
			},
			setupPermissions: {
				windowType: 'other',
				windowTitle: translations['setupPermissions.title'],
				windowComponent: SetupUserPermissions,
				windowConfigProps: {
					size: 'lg',
				},
				// Granting permissions is reserved to admins by the backend (`PermissionPolicy.canGrant`)
				permission: 'admin',
				entriesSelection: 'single',
				customEntryCheck: (entry: UserModel) =>
					!entry.deleted_at && entry.role === UserRoleEnum.OPERATOR,
				buttonPosition: 'left',
				button: {
					variant: 'outline',
					hover: 'success',
				},
			},
			guide: {
				windowType: 'other',
				windowTitle: translations['guide.title'],
				windowComponent: UsageGuideUser,
				windowConfigProps: {
					size: 'xl2',
					closeOnBackdrop: true,
					closeOnEscape: true,
				},
				permission: ['user', 'read'],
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
