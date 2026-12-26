import {
	type EmailConfirmResultType,
	type EmailConfirmStateType,
	getEmailConfirmFormValues,
	validateFormEmailConfirm,
} from '@/app/(public)/account/email-confirm/[token]/email-confirm.definition';
import { translate } from '@/config/translate.setup';
import { processForm } from '@/helpers/form-process.helper';
import {
	requestCreateSession,
	requestEmailConfirm,
} from '@/services/account.service';

/**
 * Confirms the address and, when the API hands back a session token (a fresh registration
 * link opened while signed out), writes the session cookie. The confirmation has already
 * happened by then, so a failed cookie write still reports success - just not signed in;
 * the user signs in as usual.
 */
async function emailConfirmOperation(token: string) {
	const requestResponse = await requestEmailConfirm(token);

	const sessionToken = requestResponse?.data?.token;

	let signedIn = false;

	if (requestResponse?.success && sessionToken) {
		const sessionResponse = await requestCreateSession(sessionToken);

		signedIn = !!sessionResponse?.success;
	}

	const result: EmailConfirmResultType = { signed_in: signedIn };

	return {
		success: !!requestResponse?.success,
		message: requestResponse?.message ?? '',
		data: result,
	};
}

export async function emailConfirmAction(
	formState: EmailConfirmStateType,
	formData: FormData,
): Promise<EmailConfirmStateType> {
	return processForm(formState, formData, {
		getFormValues: getEmailConfirmFormValues,
		validateForm: validateFormEmailConfirm,
		// The confirmation token is carried on the form state, not the form values.
		operationFunction: () => emailConfirmOperation(formState.token),
		fallbackErrorKey: 'email-confirm.message.failed',
		mapApiError: async (error) => {
			switch (error.status) {
				case 429:
					return {
						message: await translate('app.error.rate_limited'),
					};
				default:
					return { message: error.message };
			}
		},
	});
}
