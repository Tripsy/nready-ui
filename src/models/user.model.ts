import type { Language } from '@/types/common.type';
import type { EntityId } from '@/types/entity-id.type';

export const UserRoleEnum = {
	ADMIN: 'admin',
	MEMBER: 'member',
	OPERATOR: 'operator',
} as const;

export type UserRole = (typeof UserRoleEnum)[keyof typeof UserRoleEnum];

export const UserStatusEnum = {
	ACTIVE: 'active',
	INACTIVE: 'inactive',
	PENDING: 'pending',
} as const;

export type UserStatus = (typeof UserStatusEnum)[keyof typeof UserStatusEnum];

export const UserOperatorTypeEnum = {
	SELLER: 'seller',
	PRODUCT_MANAGER: 'product_manager',
	CONTENT_EDITOR: 'content_editor',
};

export type UserOperatorType =
	(typeof UserOperatorTypeEnum)[keyof typeof UserOperatorTypeEnum];

export type UserModel<D = Date | string> = {
	id: EntityId;
	name: string;
	email: string;
	email_verified_at: D;
	password_updated_at: D;
	/*
	 * The date by which the user must set or change their password; null when nothing is asked
	 * of them. Past it the password no longer signs in (the API answers `password_expired`);
	 * `PasswordNotice` shows from `PASSWORD_NOTICE_WINDOW_MS` before. Set on the user form.
	 * Optional for a backend predating the field.
	 */
	password_expire_at?: D | null;
	status: UserStatus;
	language: Language;
	role: UserRole;
	operator_type: UserOperatorType | null;
	created_at: D;
	updated_at: D | null;
	deleted_at: D | null;
};

export const displayUserLabel = (entry: UserModel) => {
	return entry.name;
};
