'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useActionState, useEffect } from 'react';
import { emailConfirmAction } from '@/app/(public)/account/email-confirm/[token]/email-confirm.action';
import {
	type EmailConfirmResultType,
	EmailConfirmState,
	type EmailConfirmTranslations,
} from '@/app/(public)/account/email-confirm/[token]/email-confirm.definition';
import { FormComponentSubmit } from '@/components/form/form-element.component';
import { FormWrapperComponent } from '@/components/form/form-wrapper';
import {
	ErrorComponent,
	SuccessComponent,
} from '@/components/status.component';
import Routes from '@/config/routes.setup';

type EmailConfirmProps = {
	translations: EmailConfirmTranslations;
};

/**
 * Confirms on a click, never on load. Mail scanners open every link in a message before the
 * user does; a page that confirmed while rendering would let the scanner spend the single-use
 * activation - and the session it opens - leaving the user with "already active".
 */
export default function EmailConfirm({ translations }: EmailConfirmProps) {
	const params = useParams<{ token: string }>();

	const [state, action, pending] = useActionState(emailConfirmAction, {
		...EmailConfirmState,
		token: params.token,
	});

	const signedIn =
		state.situation === 'success' &&
		(state.resultData as EmailConfirmResultType | undefined)?.signed_in ===
			true;

	useEffect(() => {
		if (signedIn) {
			// A full load, not a router push, so the app picks up the new session cookie.
			window.location.replace(Routes.get('account-me'));
		}
	}, [signedIn]);

	if (signedIn) {
		return (
			<SuccessComponent
				title={translations['email-confirm.form.title']}
				description={translations['email-confirm.message.signed_in']}
			/>
		);
	}

	if (state.situation === 'success') {
		return (
			<SuccessComponent
				title={translations['email-confirm.form.title']}
				description={state.message ?? ''}
			>
				<div className="text-center mt-6">
					{translations['email-confirm.link.success_prompt']}{' '}
					<Link
						href={Routes.get('account-me')}
						className="text-accent font-medium hover:underline"
						title={translations['email-confirm.link.account_title']}
					>
						{translations['email-confirm.link.account']}
					</Link>{' '}
					{translations['email-confirm.link.or_navigate']}{' '}
					<Link
						href={Routes.get('home')}
						className="text-accent font-medium hover:underline"
					>
						{translations['email-confirm.link.home']}
					</Link>
				</div>
			</SuccessComponent>
		);
	}

	if (state.situation === 'serverError' || state.situation === 'csrfError') {
		return (
			<ErrorComponent
				title={translations['email-confirm.form.title']}
				description={state.message ?? ''}
			>
				<div className="text-center mt-6">
					{translations['email-confirm.link.error_prompt']}{' '}
					<Link
						href={Routes.get('register')}
						className="text-accent font-medium hover:underline"
						title={translations['email-confirm.link.register_title']}
					>
						{translations['email-confirm.link.register']}
					</Link>{' '}
					{translations['email-confirm.link.or_request']}{' '}
					<Link
						href={Routes.get('email-confirm-send')}
						className="text-accent font-medium hover:underline"
						title={
							translations['email-confirm.link.confirm_again_title']
						}
					>
						{translations['email-confirm.link.confirm_again']}
					</Link>
				</div>
			</ErrorComponent>
		);
	}

	return (
		<FormWrapperComponent
			title={translations['email-confirm.form.title']}
			description={translations['email-confirm.form.description']}
		>
			<form action={action} className="form-section">
				<FormComponentSubmit
					pending={pending}
					submitted={false}
					error={false}
					button={{
						label: translations['email-confirm.action.submit'],
					}}
				/>
			</form>
		</FormWrapperComponent>
	);
}
