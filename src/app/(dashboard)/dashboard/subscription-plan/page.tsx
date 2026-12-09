import type { Metadata } from 'next';
import BreadcrumbSetter from '@/app/(dashboard)/_components/breadcrumb.setter';
import type { BreadcrumbType } from '@/app/(dashboard)/_providers/breadcrumb.provider';
import { DataTableSubscriptionPlan } from '@/app/(dashboard)/dashboard/subscription-plan/data-table-subscription-plan.component';
import { Configuration } from '@/config/settings.config';
import { translate } from '@/config/translate.setup';

export async function generateMetadata(): Promise<Metadata> {
	return {
		title: await translate('subscription-plan.meta.title', {
			app_name: Configuration.get('app.name'),
		}),
	};
}

export default async function Page() {
	const items: BreadcrumbType[] = [
		{ label: await translate('dashboard.labels.subscription-plan') },
	];

	return (
		<>
			<BreadcrumbSetter page="subscription-plan" items={items} />
			<DataTableSubscriptionPlan />
		</>
	);
}
