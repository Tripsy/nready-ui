'use client';

import { UsageGuide } from '@/app/(dashboard)/_components/usage-guide.component';

const DOCS_TABS = [
	{ id: 'api', labelKey: 'tab_api', feature: 'subscription' },
] as const;

export function UsageGuideSubscription() {
	return (
		<UsageGuide
			entity="subscription"
			stepCount={4}
			docsTabs={[...DOCS_TABS]}
		/>
	);
}
