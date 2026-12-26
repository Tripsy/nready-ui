'use client';

import type { ChangeEvent } from 'react';
import {
	FormComponentCheckbox,
	FormComponentInput,
	FormComponentTextarea,
} from '@/components/form/form-element.component';
import { replaceVars } from '@/helpers/string.helper';
import { useElementIds } from '@/hooks/use-element-ids.hook';
import { useTranslation } from '@/hooks/use-translation.hook';
import { SUBSCRIPTION_COUNT_MAX } from '@/models/subscription.model';
import { useWindowForm } from '@/providers/window-form.provider';

const TRANSLATION_KEYS = [
	'subscription.field.price',
	'subscription.field.vat_rate',
	'subscription.field.quantity',
	'subscription.field.grace_period',
	'subscription.field.retry_count',
	'subscription.field.retry_interval',
	'subscription.field.auto_renew',
	'subscription.field.notes',
	'subscription.text.price_hint',
	'subscription.text.counts_hint',
	'subscription.text.ended_locked',
	'subscription.text.auto_renew_hint',
	'subscription.text.placeholder_notes',
] as const;

export type SubscriptionFormValuesType = {
	price: number | null;
	vat_rate: number | null;
	quantity: number | null;
	grace_period: number | null;
	retry_count: number | null;
	retry_interval: number | null;
	auto_renew: boolean;
	notes: string | null;
	// display-only fields, not part of validation
	/** The currency the price is in - fixed by the order. Submitted as `currency`, never sent on. */
	currency: string | null;
	/** Canceled or expired: only the notes still change. Submitted as `is_ended`, never sent on. */
	is_ended: boolean;
};

/**
 * Corrects the terms copied when the subscription started - what the next renewal bills - and its
 * renewal settings. The period moves only as renewals are paid, so it is not here; ending it is
 * the status window's job, though unticking auto-renew here has the same effect as canceling at
 * the end of the period.
 */
export function FormManageSubscription() {
	const { translations } = useTranslation(TRANSLATION_KEYS);

	const { formValues, errors, handleChange, pending } =
		useWindowForm<SubscriptionFormValuesType>();

	const elementIds = useElementIds([
		'price',
		'vatRate',
		'quantity',
		'gracePeriod',
		'retryCount',
		'retryInterval',
		'autoRenew',
		'notes',
	] as const);

	const locked = pending || formValues.is_ended;

	const numberChange =
		(field: keyof SubscriptionFormValuesType) =>
		(e: ChangeEvent<HTMLInputElement>) =>
			handleChange(
				field,
				e.target.value === '' ? null : Number(e.target.value),
			);

	const countLabel = (key: (typeof TRANSLATION_KEYS)[number]): string =>
		`${translations[key]} (${replaceVars(
			translations['subscription.text.counts_hint'],
			{ max: SUBSCRIPTION_COUNT_MAX },
		)})`;

	return (
		<div className="form-section">
			<input
				type="hidden"
				name="currency"
				value={formValues.currency ?? ''}
			/>
			<input
				type="hidden"
				name="is_ended"
				value={formValues.is_ended ? '1' : ''}
			/>

			{formValues.is_ended ? (
				<p className="text-sm text-muted">
					{translations['subscription.text.ended_locked']}
				</p>
			) : (
				<p className="text-sm text-muted">
					{translations['subscription.text.price_hint']}
				</p>
			)}

			<div className="flex flex-wrap gap-4">
				<FormComponentInput<SubscriptionFormValuesType>
					labelText={`${translations['subscription.field.price']}${
						formValues.currency ? ` (${formValues.currency})` : ''
					}`}
					id={elementIds.price}
					fieldName="price"
					fieldType="number"
					fieldValue={formValues.price ?? null}
					isRequired={true}
					disabled={locked}
					onChange={numberChange('price')}
					error={errors.price}
				/>

				<FormComponentInput<SubscriptionFormValuesType>
					labelText={translations['subscription.field.vat_rate']}
					id={elementIds.vatRate}
					fieldName="vat_rate"
					fieldType="number"
					fieldValue={formValues.vat_rate ?? null}
					isRequired={true}
					disabled={locked}
					onChange={numberChange('vat_rate')}
					error={errors.vat_rate}
				/>

				<FormComponentInput<SubscriptionFormValuesType>
					labelText={translations['subscription.field.quantity']}
					id={elementIds.quantity}
					fieldName="quantity"
					fieldType="number"
					fieldValue={formValues.quantity ?? null}
					isRequired={true}
					disabled={locked}
					onChange={numberChange('quantity')}
					error={errors.quantity}
				/>
			</div>

			<div className="flex flex-wrap gap-4">
				<FormComponentInput<SubscriptionFormValuesType>
					labelText={countLabel('subscription.field.retry_count')}
					id={elementIds.retryCount}
					fieldName="retry_count"
					fieldType="number"
					fieldValue={formValues.retry_count ?? null}
					isRequired={true}
					disabled={locked}
					onChange={numberChange('retry_count')}
					error={errors.retry_count}
				/>

				<FormComponentInput<SubscriptionFormValuesType>
					labelText={countLabel('subscription.field.retry_interval')}
					id={elementIds.retryInterval}
					fieldName="retry_interval"
					fieldType="number"
					fieldValue={formValues.retry_interval ?? null}
					isRequired={true}
					disabled={locked}
					onChange={numberChange('retry_interval')}
					error={errors.retry_interval}
				/>

				<FormComponentInput<SubscriptionFormValuesType>
					labelText={countLabel('subscription.field.grace_period')}
					id={elementIds.gracePeriod}
					fieldName="grace_period"
					fieldType="number"
					fieldValue={formValues.grace_period ?? null}
					isRequired={true}
					disabled={locked}
					onChange={numberChange('grace_period')}
					error={errors.grace_period}
				/>
			</div>

			<FormComponentCheckbox<SubscriptionFormValuesType>
				id={elementIds.autoRenew}
				fieldName="auto_renew"
				checked={formValues.auto_renew}
				disabled={locked}
				error={errors.auto_renew}
				onCheckedChange={(value) => handleChange('auto_renew', value)}
			>
				{translations['subscription.field.auto_renew']}
			</FormComponentCheckbox>
			{!formValues.is_ended && (
				<p className="text-sm text-muted">
					{translations['subscription.text.auto_renew_hint']}
				</p>
			)}

			<FormComponentTextarea<SubscriptionFormValuesType>
				labelText={translations['subscription.field.notes']}
				id={elementIds.notes}
				fieldName="notes"
				fieldValue={formValues.notes ?? ''}
				rows={3}
				disabled={pending}
				placeholderText={
					translations['subscription.text.placeholder_notes']
				}
				onChange={(e) => handleChange('notes', e.target.value)}
				error={errors.notes}
			/>
		</div>
	);
}
