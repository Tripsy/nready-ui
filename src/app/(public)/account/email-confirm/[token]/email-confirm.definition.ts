import { z } from 'zod';
import type { FormErrorsType, FormSituationType } from '@/types/form.type';

export const EMAIL_CONFIRM_TRANSLATION_KEYS = [
	'email-confirm.form.title',
	'email-confirm.form.description',
	'email-confirm.action.submit',
	'email-confirm.message.signed_in',
	'email-confirm.link.success_prompt',
	'email-confirm.link.account',
	'email-confirm.link.account_title',
	'email-confirm.link.or_navigate',
	'email-confirm.link.home',
	'email-confirm.link.error_prompt',
	'email-confirm.link.register',
	'email-confirm.link.register_title',
	'email-confirm.link.or_request',
	'email-confirm.link.confirm_again',
	'email-confirm.link.confirm_again_title',
] as const;

export type EmailConfirmTranslations = Record<
	(typeof EMAIL_CONFIRM_TRANSLATION_KEYS)[number],
	string
>;

/** The form has no fields - the button only proves a person, not a link scanner, is here. */
export type EmailConfirmFormValuesType = Record<string, never>;

export type EmailConfirmSituationType = FormSituationType;

export type EmailConfirmResultType = {
	/** A session cookie was written - the registration confirmation signed the user in. */
	signed_in: boolean;
};

export type EmailConfirmStateType = {
	token: string;
	values: EmailConfirmFormValuesType;
	errors: FormErrorsType<EmailConfirmFormValuesType>;
	message: string | null;
	situation: EmailConfirmSituationType;
	resultData?: unknown;
};

export const EmailConfirmState: EmailConfirmStateType = {
	token: '',
	values: {},
	errors: {},
	message: null,
	situation: null,
};

const emailConfirmSchema = z.object({});

export async function validateFormEmailConfirm(
	values: EmailConfirmFormValuesType,
) {
	return emailConfirmSchema.safeParse(values) as z.ZodSafeParseResult<
		EmailConfirmFormValuesType
	>;
}

export function getEmailConfirmFormValues(): EmailConfirmFormValuesType {
	return {};
}
