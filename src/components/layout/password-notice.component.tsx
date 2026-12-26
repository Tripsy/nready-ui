'use client';

import NextLink from 'next/link';
import Routes from '@/config/routes.setup';
import { getLanguageClient } from '@/config/translate.setup';
import { formatDate } from '@/helpers/date.helper';
import { replaceVars } from '@/helpers/string.helper';
import { useDocumentLanguage } from '@/hooks/use-document-language.hook';
import { useTranslation } from '@/hooks/use-translation.hook';
import { passwordNotice } from '@/models/account.model';
import { useAuth } from '@/providers/auth.provider';

const TRANSLATION_KEYS = [
	'account.notice.password_set',
	'account.notice.password_change',
	'account.notice.password_expired',
	'account.notice.password_link',
] as const;

/**
 * The strip above the header asking a signed-in account to set or change its password, from
 * `PASSWORD_NOTICE_WINDOW_MS` before `password_expire_at` and until a password is saved (the
 * save clears the date). Scrolls away with the page - only the header below it is sticky.
 *
 * Rendered client-side only: a signed-in page is also rendered on the server, which has no
 * `html[lang]` for `getLanguageClient` to read nor the device zone the date is shown in, so it
 * renders nothing until `useDocumentLanguage` reports the document mounted. A visitor or an
 * account with nothing to do renders nothing either. Not dismissible on purpose - past
 * the date the password stops signing in.
 */
export function PasswordNotice() {
	const { auth } = useAuth();
	const { translations } = useTranslation(TRANSLATION_KEYS);
	const documentLanguage = useDocumentLanguage();

	if (!documentLanguage) {
		return null;
	}

	const notice = passwordNotice(auth);

	if (!notice) {
		return null;
	}

	const text = notice.expired
		? translations['account.notice.password_expired']
		: notice.action === 'set'
			? translations['account.notice.password_set']
			: translations['account.notice.password_change'];

	return (
		<div
			role="status"
			className="bg-amber-100 text-amber-950 text-sm dark:bg-amber-950 dark:text-amber-50"
		>
			<div className="px-4 py-2.5 text-center sm:flex sm:flex-wrap sm:items-center sm:justify-center sm:gap-3.5">
				<b className="font-semibold">
					{replaceVars(text, {
						date:
							formatDate(notice.deadline, undefined, {
								customFormat: 'D MMMM YYYY',
								language: getLanguageClient(),
							}) ?? '',
					})}
				</b>{' '}
				<NextLink
					href={Routes.get('account-me')}
					className="whitespace-nowrap underline underline-offset-2 font-medium"
				>
					{translations['account.notice.password_link']}
				</NextLink>
			</div>
		</div>
	);
}
