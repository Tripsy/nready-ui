import type { Metadata } from 'next';
import EmailConfirm from '@/app/(public)/account/email-confirm/[token]/email-confirm.component';
import { EMAIL_CONFIRM_TRANSLATION_KEYS } from '@/app/(public)/account/email-confirm/[token]/email-confirm.definition';
import { Configuration } from '@/config/settings.config';
import { translate, translateBatch } from '@/config/translate.setup';

export async function generateMetadata(): Promise<Metadata> {
	return {
		title: await translate('email-confirm.meta.title', {
			app_name: Configuration.get('app.name'),
		}),
		robots: 'noindex, nofollow',
	};
}

/**
 * Not gated to signed-out visitors: the same link confirms an email update, which a signed-in
 * user opens. The page sends nothing on render - see `EmailConfirm`.
 */
export default async function Page() {
	const translations = await translateBatch(EMAIL_CONFIRM_TRANSLATION_KEYS);

	return (
		<div className="bg-gradient-hero">
			<EmailConfirm translations={translations} />
		</div>
	);
}
