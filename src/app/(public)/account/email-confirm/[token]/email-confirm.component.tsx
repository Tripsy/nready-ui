'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { startTransition, useActionState, useEffect, useRef } from 'react';
import { emailConfirmAction } from '@/app/(public)/account/email-confirm/[token]/email-confirm.action';
import {
	type EmailConfirmResultType,
	EmailConfirmState,
	type EmailConfirmTranslations,
} from '@/app/(public)/account/email-confirm/[token]/email-confirm.definition';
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
 * Confirms as soon as the page has hydrated - no click. The request goes out from an effect in
 * the browser, never while the server renders: a mail scanner that only fetches the link's HTML
 * cannot spend the single-use activation (and the session it opens). One that runs the page's
 * JavaScript still can, and the user then lands on "already active" and signs in as usual.
 */
export default function EmailConfirm({ translations }: EmailConfirmProps) {
	const params = useParams<{ token: string }>();

	const [state, action, pending] = useActionState(emailConfirmAction, {
		...EmailConfirmState,
		token: params.token,
	});

	// Once per mount: React's development double-run of effects would otherwise send a second
	// request, which loses the single-use activation and reports "already active"
	const requested = useRef(false);

	useEffect(() => {
		if (requested.current) {
			return;
		}

		requested.current = true;

		startTransition(() => {
			action(new FormData());
		});
	}, [action]);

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
						title={
							translations['email-confirm.link.register_title']
						}
					>
						{translations['email-confirm.link.register']}
					</Link>{' '}
					{translations['email-confirm.link.or_request']}{' '}
					<Link
						href={Routes.get('email-confirm-send')}
						className="text-accent font-medium hover:underline"
						title={
							translations[
								'email-confirm.link.confirm_again_title'
							]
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
			<p className="text-center text-muted" aria-live="polite">
				{pending || state.situation === null
					? translations['email-confirm.message.confirming']
					: ''}
			</p>
		</FormWrapperComponent>
	);
}
