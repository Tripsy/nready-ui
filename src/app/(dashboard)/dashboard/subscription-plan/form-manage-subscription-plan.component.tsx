'use client';

import { useMemo, useState } from 'react';
import {
	FormComponentAutoComplete,
	FormComponentInput,
	FormComponentSelect,
} from '@/components/form/form-element.component';
import { Icons } from '@/components/icon.component';
import { toOptionsFromEnum } from '@/helpers/form.helper';
import { requestFind } from '@/helpers/services.helper';
import {
	enumTranslationKeys,
	replaceVars,
	translateEnumLabel,
} from '@/helpers/string.helper';
import { useElementIds } from '@/hooks/use-element-ids.hook';
import { useRemoteAutocomplete } from '@/hooks/use-remote-autocomplete';
import { useTranslation } from '@/hooks/use-translation.hook';
import {
	displayProductVariantLabel,
	type ProductVariantModel,
} from '@/models/product-variant.model';
import {
	SUBSCRIPTION_COUNT_MAX,
	type SubscriptionIntervalUnit,
	SubscriptionIntervalUnitEnum,
} from '@/models/subscription.model';
import { useWindowForm } from '@/providers/window-form.provider';
import type { FindFunctionResponseType } from '@/types/action.type';
import type { EntityId } from '@/types/entity-id.type';

const TRANSLATION_KEYS = [
	'subscription-plan.field.variant',
	'subscription-plan.field.interval_unit',
	'subscription-plan.field.interval_count',
	'subscription-plan.field.grace_period',
	'subscription-plan.field.retry_count',
	'subscription-plan.field.retry_interval',
	'subscription-plan.text.placeholder_variant',
	'subscription-plan.text.variant_locked',
	'subscription-plan.text.counts_hint',
	'subscription-plan.text.terms_copied',
	...enumTranslationKeys(
		'subscription-plan.enum.interval_unit',
		SubscriptionIntervalUnitEnum,
	),
] as const;

export type SubscriptionPlanFormValuesType = {
	variant_id: EntityId | null;
	interval_unit: SubscriptionIntervalUnit | null;
	interval_count: number | null;
	grace_period: number | null;
	retry_count: number | null;
	retry_interval: number | null;
	// display-only fields, not part of validation
	/** The variant autocomplete's visible text. Submitted as `variant_label` and never sent on. */
	variant: string | null;
};

// The backend refuses a shorter term (`filter.termMinLength`) with a 422
const SEARCH_MIN_LENGTH = 3;

export function FormManageSubscriptionPlan() {
	const { translations } = useTranslation(TRANSLATION_KEYS);

	const { formOperation, formValues, errors, handleChange, pending } =
		useWindowForm<SubscriptionPlanFormValuesType>();

	const elementIds = useElementIds([
		'variant',
		'intervalUnit',
		'intervalCount',
		'gracePeriod',
		'retryCount',
		'retryInterval',
	] as const);

	const units = useMemo(
		() =>
			toOptionsFromEnum(SubscriptionIntervalUnitEnum, {
				formatter: (value) =>
					translateEnumLabel(
						translations,
						'subscription-plan.enum.interval_unit',
						value,
					),
			}),
		[translations],
	);

	const [searchVariant, setSearchVariant] = useState('');

	const { suggestions: variantSuggestions, isFetching: isVariantFetching } =
		useRemoteAutocomplete<ProductVariantModel>({
			query: searchVariant,
			queryKey: ['s-subscription-plan-variant'],
			queryFn: async (term) => {
				const response:
					| FindFunctionResponseType<ProductVariantModel>
					| undefined = await requestFind('product-variant', {
					filter: { term: term },
					limit: 10,
				});

				return response?.entries ?? [];
			},
			minLength: SEARCH_MIN_LENGTH,
		});

	/*
	 * A plan stays with its variant: the subscriptions started on it name the plan, so moving it
	 * would rewrite what they were bought as. The backend's update payload has no slot for it.
	 */
	const isCreate = formOperation === 'create';

	const countLabel = (key: (typeof TRANSLATION_KEYS)[number]): string =>
		`${translations[key]} (${replaceVars(
			translations['subscription-plan.text.counts_hint'],
			{ max: SUBSCRIPTION_COUNT_MAX },
		)})`;

	const numberChange =
		(field: keyof SubscriptionPlanFormValuesType) =>
		(e: React.ChangeEvent<HTMLInputElement>) =>
			handleChange(
				field,
				e.target.value === '' ? null : Number(e.target.value),
			);

	return (
		<div className="form-section">
			<input
				type="hidden"
				name="variant_id"
				value={formValues.variant_id ?? ''}
			/>
			<input
				type="hidden"
				name="variant_label"
				value={formValues.variant ?? ''}
			/>

			<p className="text-sm text-muted">
				{translations['subscription-plan.text.terms_copied']}
			</p>

			<FormComponentAutoComplete<
				SubscriptionPlanFormValuesType,
				ProductVariantModel
			>
				labelText={translations['subscription-plan.field.variant']}
				id={elementIds.variant}
				fieldName="variant"
				fieldValue={formValues.variant ?? ''}
				className="pl-8"
				isRequired={true}
				disabled={pending || !isCreate}
				placeholderText={
					translations['subscription-plan.text.placeholder_variant']
				}
				error={errors.variant_id}
				onInputChange={(value) => {
					handleChange('variant', value);
					handleChange('variant_id', null);
					setSearchVariant(value);
				}}
				autoCompleteProps={{
					suggestions: variantSuggestions,
					isLoading: isVariantFetching,
					onSelect: (variant) => {
						handleChange(
							'variant',
							displayProductVariantLabel(variant),
						);
						handleChange('variant_id', variant.id);
					},
					getOptionLabel: (variant) =>
						displayProductVariantLabel(variant),
					getOptionKey: (variant) => variant.id,
				}}
				icons={{
					left: <Icons.Product className="opacity-40 h-4.5 w-4.5" />,
				}}
			/>
			{!isCreate && (
				<p className="text-sm text-muted">
					{translations['subscription-plan.text.variant_locked']}
				</p>
			)}

			<div className="flex flex-wrap gap-4">
				<FormComponentInput<SubscriptionPlanFormValuesType>
					labelText={
						translations['subscription-plan.field.interval_count']
					}
					id={elementIds.intervalCount}
					fieldName="interval_count"
					fieldType="number"
					fieldValue={formValues.interval_count ?? null}
					isRequired={true}
					disabled={pending}
					className="w-32"
					onChange={numberChange('interval_count')}
					error={errors.interval_count}
				/>

				<FormComponentSelect<SubscriptionPlanFormValuesType>
					labelText={
						translations['subscription-plan.field.interval_unit']
					}
					id={elementIds.intervalUnit}
					fieldName="interval_unit"
					fieldValue={formValues.interval_unit}
					options={units}
					isRequired={true}
					disabled={pending}
					className="w-48"
					onChange={(value) =>
						handleChange(
							'interval_unit',
							value as SubscriptionIntervalUnit,
						)
					}
					error={errors.interval_unit}
				/>
			</div>

			<FormComponentInput<SubscriptionPlanFormValuesType>
				labelText={countLabel('subscription-plan.field.retry_count')}
				id={elementIds.retryCount}
				fieldName="retry_count"
				fieldType="number"
				fieldValue={formValues.retry_count ?? null}
				isRequired={true}
				disabled={pending}
				onChange={numberChange('retry_count')}
				error={errors.retry_count}
			/>

			<FormComponentInput<SubscriptionPlanFormValuesType>
				labelText={countLabel('subscription-plan.field.retry_interval')}
				id={elementIds.retryInterval}
				fieldName="retry_interval"
				fieldType="number"
				fieldValue={formValues.retry_interval ?? null}
				isRequired={true}
				disabled={pending}
				onChange={numberChange('retry_interval')}
				error={errors.retry_interval}
			/>

			<FormComponentInput<SubscriptionPlanFormValuesType>
				labelText={countLabel('subscription-plan.field.grace_period')}
				id={elementIds.gracePeriod}
				fieldName="grace_period"
				fieldType="number"
				fieldValue={formValues.grace_period ?? null}
				isRequired={true}
				disabled={pending}
				onChange={numberChange('grace_period')}
				error={errors.grace_period}
			/>
		</div>
	);
}
