'use client';

import { useQuery } from '@tanstack/react-query';
import {
	ViewField,
	ViewSection,
} from '@/app/(dashboard)/_components/view-detail';
import { getResponseData } from '@/helpers/api.helper';
import { formatDate } from '@/helpers/date.helper';
import { DisplayAmount, DisplayStatus } from '@/helpers/display.helper';
import {
	enumTranslationKeys,
	replaceVars,
	translateEnumLabel,
} from '@/helpers/string.helper';
import { useTranslation } from '@/hooks/use-translation.hook';
import { displayOrderReference } from '@/models/order.model';
import {
	displaySubscriptionReference,
	isSubscriptionEnding,
	SubscriptionIntervalUnitEnum,
	type SubscriptionModel,
} from '@/models/subscription.model';
import { requestSubscriptionEvidence } from '@/services/subscription.service';

const TRANSLATION_KEYS = [
	'subscription.field.reference',
	'subscription.field.order',
	'subscription.field.variant',
	'subscription.field.user_id',
	'subscription.field.status',
	'subscription.field.price',
	'subscription.field.vat_rate',
	'subscription.field.quantity',
	'subscription.field.interval',
	'subscription.field.current_period_start',
	'subscription.field.current_period_end',
	'subscription.field.next_billing_at',
	'subscription.field.canceled_at',
	'subscription.field.ended_at',
	'subscription.field.auto_renew',
	'subscription.field.renewal_invoice_id',
	'subscription.field.retry_attempts',
	'subscription.field.retry_count',
	'subscription.field.retry_interval',
	'subscription.field.grace_period',
	'subscription.field.notes',
	'subscription.field.created_at',
	'subscription.field.updated_at',
	'subscription.field.deleted_at',
	'subscription.field.attempt',
	'subscription.field.period_end',
	'subscription.field.recorded_at',
	'subscription.field.invoice',
	'subscription.field.fail_reason',
	'subscription.section.info',
	'subscription.section.terms',
	'subscription.section.period',
	'subscription.section.renewal',
	'subscription.section.evidence',
	'subscription.section.timestamps',
	'subscription.text.every',
	'subscription.text.days_value',
	'subscription.text.attempts_value',
	'subscription.text.ends_with_period',
	'subscription.text.no_account',
	'subscription.text.no_renewal',
	'subscription.text.loading_evidence',
	'subscription.text.no_evidence',
	'subscription.text.yes',
	'subscription.text.no',
	...enumTranslationKeys(
		'subscription.enum.interval_unit',
		SubscriptionIntervalUnitEnum,
	),
] as const;

type TranslationsType = Record<(typeof TRANSLATION_KEYS)[number], string>;

/** Every collection attempt, newest first - written by the renewal cron, never edited. */
function SubscriptionEvidence({
	entry,
	translations,
}: {
	readonly entry: SubscriptionModel;
	readonly translations: TranslationsType;
}) {
	const { data: evidence, isLoading } = useQuery({
		queryKey: ['subscription', 'evidence', entry.id],
		queryFn: async () =>
			getResponseData(
				await requestSubscriptionEvidence(entry.id, { limit: 50 }),
			)?.entries ?? [],
	});

	if (isLoading) {
		return (
			<p className="text-sm text-muted">
				{translations['subscription.text.loading_evidence']}
			</p>
		);
	}

	if (!evidence?.length) {
		return (
			<p className="text-sm text-muted">
				{translations['subscription.text.no_evidence']}
			</p>
		);
	}

	return (
		<table className="w-full text-sm">
			<thead>
				<tr className="border-b border-line text-left text-muted">
					<th className="py-2 pr-4">
						{translations['subscription.field.recorded_at']}
					</th>
					<th className="py-2 pr-4">
						{translations['subscription.field.attempt']}
					</th>
					<th className="py-2 pr-4">
						{translations['subscription.field.period_end']}
					</th>
					<th className="py-2 pr-4">
						{translations['subscription.field.status']}
					</th>
					<th className="py-2 pr-4">
						{translations['subscription.field.fail_reason']}
					</th>
				</tr>
			</thead>
			<tbody>
				{evidence.map((row) => (
					<tr key={row.id} className="border-b border-line">
						<td className="py-2 pr-4">
							{formatDate(row.recorded_at, 'date-time')}
						</td>
						<td className="py-2 pr-4">{row.attempt}</td>
						<td className="py-2 pr-4">
							{formatDate(row.period_end)}
						</td>
						<td className="py-2 pr-4">
							<DisplayStatus
								status={row.status}
								dataSource="subscription"
							/>
						</td>
						<td className="py-2 pr-4">{row.fail_reason ?? '-'}</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}

export function ViewSubscription({ entry }: { entry: SubscriptionModel }) {
	const { translations } = useTranslation(TRANSLATION_KEYS);

	const days = (value: number): string =>
		replaceVars(translations['subscription.text.days_value'], {
			days: value,
		});

	const nextBilling = entry.next_billing_at
		? formatDate(entry.next_billing_at, 'date-time')
		: isSubscriptionEnding(entry)
			? translations['subscription.text.ends_with_period']
			: null;

	return (
		<div className="space-y-6">
			<div className="flex items-center gap-4 border-b border-line pb-4">
				<span className="font-semibold">
					{displaySubscriptionReference(entry)}
				</span>
				<DisplayStatus
					status={entry.status}
					dataSource="subscription"
				/>
			</div>

			<ViewSection title={translations['subscription.section.info']}>
				<ViewField
					label={translations['subscription.field.order']}
					value={
						entry.order ? displayOrderReference(entry.order) : null
					}
				/>
				<ViewField
					label={translations['subscription.field.variant']}
					value={entry.order_line?.variant?.sku}
				/>
				<ViewField
					label={translations['subscription.field.user_id']}
					value={
						entry.user_id ??
						translations['subscription.text.no_account']
					}
				/>
			</ViewSection>

			<ViewSection title={translations['subscription.section.terms']}>
				<ViewField
					label={translations['subscription.field.price']}
					value={
						<DisplayAmount
							amount={entry.price}
							currencyCode={entry.currency}
						/>
					}
				/>
				<ViewField
					label={translations['subscription.field.vat_rate']}
					value={`${entry.vat_rate}%`}
				/>
				<ViewField
					label={translations['subscription.field.quantity']}
					value={String(entry.quantity)}
				/>
				<ViewField
					label={translations['subscription.field.interval']}
					value={replaceVars(
						translations['subscription.text.every'],
						{
							count: entry.interval_count,
							unit: translateEnumLabel(
								translations,
								'subscription.enum.interval_unit',
								entry.interval_unit,
							),
						},
					)}
				/>
			</ViewSection>

			<ViewSection title={translations['subscription.section.period']}>
				<ViewField
					label={
						translations['subscription.field.current_period_start']
					}
					value={formatDate(entry.current_period_start, 'date-time')}
				/>
				<ViewField
					label={
						translations['subscription.field.current_period_end']
					}
					value={formatDate(entry.current_period_end, 'date-time')}
				/>
				<ViewField
					label={translations['subscription.field.next_billing_at']}
					value={nextBilling}
				/>
				<ViewField
					label={translations['subscription.field.canceled_at']}
					value={formatDate(entry.canceled_at, 'date-time')}
				/>
				<ViewField
					label={translations['subscription.field.ended_at']}
					value={formatDate(entry.ended_at, 'date-time')}
				/>
			</ViewSection>

			<ViewSection title={translations['subscription.section.renewal']}>
				<ViewField
					label={translations['subscription.field.auto_renew']}
					value={
						entry.auto_renew
							? translations['subscription.text.yes']
							: translations['subscription.text.no']
					}
				/>
				<ViewField
					label={
						translations['subscription.field.renewal_invoice_id']
					}
					value={
						entry.renewal_invoice_id ??
						translations['subscription.text.no_renewal']
					}
				/>
				<ViewField
					label={translations['subscription.field.retry_attempts']}
					value={replaceVars(
						translations['subscription.text.attempts_value'],
						{
							attempts: entry.retry_attempts,
							count: entry.retry_count,
						},
					)}
				/>
				<ViewField
					label={translations['subscription.field.retry_interval']}
					value={days(entry.retry_interval)}
				/>
				<ViewField
					label={translations['subscription.field.grace_period']}
					value={days(entry.grace_period)}
				/>
				<ViewField
					label={translations['subscription.field.notes']}
					value={entry.notes}
					full
				/>
			</ViewSection>

			<ViewSection title={translations['subscription.section.evidence']}>
				<div className="sm:col-span-2 lg:col-span-3">
					<SubscriptionEvidence
						entry={entry}
						translations={translations}
					/>
				</div>
			</ViewSection>

			<ViewSection
				title={translations['subscription.section.timestamps']}
			>
				<ViewField
					label={translations['subscription.field.created_at']}
					value={formatDate(entry.created_at, 'date-time')}
				/>
				<ViewField
					label={translations['subscription.field.updated_at']}
					value={formatDate(entry.updated_at, 'date-time')}
				/>
				{entry.deleted_at && (
					<ViewField
						label={translations['subscription.field.deleted_at']}
						value={formatDate(entry.deleted_at, 'date-time')}
					/>
				)}
			</ViewSection>
		</div>
	);
}
