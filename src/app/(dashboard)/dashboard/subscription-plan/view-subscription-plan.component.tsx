'use client';

import {
	ViewField,
	ViewSection,
} from '@/app/(dashboard)/_components/view-detail';
import { formatDate } from '@/helpers/date.helper';
import { DisplayStatus } from '@/helpers/display.helper';
import {
	enumTranslationKeys,
	replaceVars,
	translateEnumLabel,
} from '@/helpers/string.helper';
import { useTranslation } from '@/hooks/use-translation.hook';
import {
	displaySubscriptionPlanLabel,
	SubscriptionIntervalUnitEnum,
	type SubscriptionPlanModel,
} from '@/models/subscription.model';

const TRANSLATION_KEYS = [
	'subscription-plan.field.id',
	'subscription-plan.field.variant',
	'subscription-plan.field.interval',
	'subscription-plan.field.retry_count',
	'subscription-plan.field.retry_interval',
	'subscription-plan.field.grace_period',
	'subscription-plan.field.created_at',
	'subscription-plan.field.updated_at',
	'subscription-plan.field.deleted_at',
	'subscription-plan.section.terms',
	'subscription-plan.section.renewal',
	'subscription-plan.section.timestamps',
	'subscription-plan.text.every',
	'subscription-plan.text.days_value',
	...enumTranslationKeys(
		'subscription-plan.enum.interval_unit',
		SubscriptionIntervalUnitEnum,
	),
] as const;

export function ViewSubscriptionPlan({
	entry,
}: {
	entry: SubscriptionPlanModel;
}) {
	const { translations } = useTranslation(TRANSLATION_KEYS);

	const days = (value: number): string =>
		replaceVars(translations['subscription-plan.text.days_value'], {
			days: value,
		});

	return (
		<div className="space-y-6">
			<div className="flex items-center gap-2 border-b border-line pb-4">
				<span className="font-semibold">
					{translations['subscription-plan.field.id']}
				</span>{' '}
				{entry.id}
				<div className="max-w-60 ml-2">
					<DisplayStatus
						status={entry.deleted_at ? 'deleted' : entry.status}
						dataSource="subscription-plan"
					/>
				</div>
			</div>

			<ViewSection
				title={translations['subscription-plan.section.terms']}
			>
				<ViewField
					label={translations['subscription-plan.field.variant']}
					value={displaySubscriptionPlanLabel(entry)}
				/>
				<ViewField
					label={translations['subscription-plan.field.interval']}
					value={replaceVars(
						translations['subscription-plan.text.every'],
						{
							count: entry.interval_count,
							unit: translateEnumLabel(
								translations,
								'subscription-plan.enum.interval_unit',
								entry.interval_unit,
							),
						},
					)}
				/>
			</ViewSection>

			<ViewSection
				title={translations['subscription-plan.section.renewal']}
			>
				<ViewField
					label={translations['subscription-plan.field.retry_count']}
					value={String(entry.retry_count)}
				/>
				<ViewField
					label={
						translations['subscription-plan.field.retry_interval']
					}
					value={days(entry.retry_interval)}
				/>
				<ViewField
					label={translations['subscription-plan.field.grace_period']}
					value={days(entry.grace_period)}
				/>
			</ViewSection>

			<ViewSection
				title={translations['subscription-plan.section.timestamps']}
			>
				<ViewField
					label={translations['subscription-plan.field.created_at']}
					value={formatDate(entry.created_at, 'date-time')}
				/>
				<ViewField
					label={translations['subscription-plan.field.updated_at']}
					value={formatDate(entry.updated_at, 'date-time')}
				/>
				{entry.deleted_at && (
					<ViewField
						label={
							translations['subscription-plan.field.deleted_at']
						}
						value={formatDate(entry.deleted_at, 'date-time')}
					/>
				)}
			</ViewSection>
		</div>
	);
}
