'use client';

import { UsageGuide } from '@/app/(dashboard)/_components/usage-guide.component';

const DOCS_TABS = [
	{ id: 'api', labelKey: 'tab_api', feature: 'subscription-plan' },
] as const;

export function UsageGuideSubscriptionPlan() {
	return (
		<UsageGuide
			entity="subscription-plan"
			stepCount={3}
			docsTabs={[...DOCS_TABS]}
		/>
	);
}
