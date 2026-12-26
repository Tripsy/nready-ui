'use client';

import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import {
	FormComponentAutoComplete,
	FormComponentCalendar,
	FormComponentCheckbox,
	FormComponentSelect,
	FormComponentTextarea,
} from '@/components/form/form-element.component';
import { Icons } from '@/components/icon.component';
import { requestFind, requestView } from '@/helpers/services.helper';
import { useElementIds } from '@/hooks/use-element-ids.hook';
import { useRemoteAutocomplete } from '@/hooks/use-remote-autocomplete';
import { useTranslation } from '@/hooks/use-translation.hook';
import {
	displayOrderReference,
	type OrderModel,
	OrderStatusEnum,
} from '@/models/order.model';
import { useWindowForm } from '@/providers/window-form.provider';
import type { FindFunctionResponseType } from '@/types/action.type';
import type { EntityId } from '@/types/entity-id.type';

const TRANSLATION_KEYS = [
	'subscription.field.order',
	'subscription.field.order_line',
	'subscription.field.start_at',
	'subscription.field.auto_renew',
	'subscription.field.notes',
	'subscription.text.create_hint',
	'subscription.text.pick_order_first',
	'subscription.text.loading_lines',
	'subscription.text.no_lines',
	'subscription.text.placeholder_start_at',
	'subscription.text.placeholder_notes',
	'app.form.placeholder_select',
] as const;

export type SubscriptionCreateFormValuesType = {
	order_id: EntityId | null;
	order_line_id: EntityId | null;
	start_at: string | null;
	auto_renew: boolean;
	notes: string | null;
	// display-only fields, not part of validation
	/** The order autocomplete's visible text. Submitted as `order_label` and never sent on. */
	order: string | null;
};

/** Only an accepted order can start a subscription - the backend answers 409 otherwise. */
const ORDER_FILTER = {
	status: [OrderStatusEnum.CONFIRMED, OrderStatusEnum.COMPLETED],
};

/**
 * Starts a subscription by hand from one line of an accepted order. The variant needs a plan -
 * active or not - and the line no subscription yet; the backend answers 409 to either, so the
 * form offers every priced line and leaves those checks to it.
 */
export function FormCreateSubscription() {
	const { translations } = useTranslation(TRANSLATION_KEYS);

	const { formValues, errors, handleChange, pending } =
		useWindowForm<SubscriptionCreateFormValuesType>();

	const elementIds = useElementIds([
		'order',
		'orderLine',
		'startAt',
		'autoRenew',
		'notes',
	] as const);

	const [searchOrder, setSearchOrder] = useState('');

	const { suggestions: orderSuggestions, isFetching: isOrderFetching } =
		useRemoteAutocomplete<OrderModel>({
			query: searchOrder,
			queryKey: ['s-subscription-order'],
			queryFn: async (term) => {
				const response:
					| FindFunctionResponseType<OrderModel>
					| undefined = await requestFind('order', {
					filter: { ...ORDER_FILTER, term: term },
					limit: 10,
				});

				return response?.entries ?? [];
			},
			// The backend refuses a shorter term (`filter.termMinLength`) with a 422
			minLength: 3,
		});

	const orderId = formValues.order_id;

	// The listing carries no lines; the order's read does, each with its SKU and product name
	const { data: order, isLoading: isLinesLoading } = useQuery({
		queryKey: ['subscription', 'order-lines', orderId],
		queryFn: async () =>
			(await requestView<OrderModel>('order', orderId as EntityId)) ??
			null,
		enabled: !!orderId,
	});

	// A bundle's header carries no price and its components belong to it - neither is sold alone
	const lineOptions = useMemo(
		() =>
			(order?.lines ?? [])
				.filter((line) => line.parent_id === null && line.price > 0)
				.map((line) => ({
					value: line.id,
					label: [line.variant?.sku, line.label, `x ${line.quantity}`]
						.filter(Boolean)
						.join(' - '),
				})),
		[order],
	);

	const renderLines = () => {
		if (!orderId) {
			return (
				<p className="text-sm text-muted">
					{translations['subscription.text.pick_order_first']}
				</p>
			);
		}

		if (isLinesLoading) {
			return (
				<p className="text-sm text-muted">
					{translations['subscription.text.loading_lines']}
				</p>
			);
		}

		if (lineOptions.length === 0) {
			return (
				<p className="text-sm text-muted">
					{translations['subscription.text.no_lines']}
				</p>
			);
		}

		return (
			<FormComponentSelect<SubscriptionCreateFormValuesType>
				labelText={translations['subscription.field.order_line']}
				id={elementIds.orderLine}
				fieldName="order_line_id"
				fieldValue={formValues.order_line_id}
				options={lineOptions}
				isRequired={true}
				disabled={pending}
				onChange={(value) =>
					handleChange('order_line_id', (value as EntityId) || null)
				}
				error={errors.order_line_id}
			/>
		);
	};

	return (
		<div className="form-section">
			<input type="hidden" name="order_id" value={orderId ?? ''} />
			<input
				type="hidden"
				name="order_label"
				value={formValues.order ?? ''}
			/>

			<p className="text-sm text-muted">
				{translations['subscription.text.create_hint']}
			</p>

			<FormComponentAutoComplete<
				SubscriptionCreateFormValuesType,
				OrderModel
			>
				labelText={translations['subscription.field.order']}
				id={elementIds.order}
				fieldName="order"
				fieldValue={formValues.order ?? ''}
				className="pl-8"
				isRequired={true}
				disabled={pending}
				error={errors.order_id}
				onInputChange={(value) => {
					handleChange('order', value);
					handleChange('order_id', null);
					handleChange('order_line_id', null);
					setSearchOrder(value);
				}}
				autoCompleteProps={{
					suggestions: orderSuggestions,
					isLoading: isOrderFetching,
					onSelect: (selected) => {
						handleChange('order', displayOrderReference(selected));
						handleChange('order_id', selected.id);
						handleChange('order_line_id', null);
					},
					getOptionLabel: (selected) =>
						displayOrderReference(selected),
					getOptionKey: (selected) => selected.id,
				}}
				icons={{
					left: <Icons.Order className="opacity-40 h-4.5 w-4.5" />,
				}}
			/>

			{renderLines()}

			{/* Left empty, the first period starts now */}
			<FormComponentCalendar<SubscriptionCreateFormValuesType>
				labelText={translations['subscription.field.start_at']}
				id={elementIds.startAt}
				fieldName="start_at"
				fieldValue={formValues.start_at ?? ''}
				isRequired={false}
				placeholderText={
					translations['subscription.text.placeholder_start_at']
				}
				disabled={pending}
				onSelect={(value) =>
					handleChange('start_at', value === '' ? null : value)
				}
				error={errors.start_at}
			/>

			<FormComponentCheckbox<SubscriptionCreateFormValuesType>
				id={elementIds.autoRenew}
				fieldName="auto_renew"
				checked={formValues.auto_renew}
				disabled={pending}
				error={errors.auto_renew}
				onCheckedChange={(value) => handleChange('auto_renew', value)}
			>
				{translations['subscription.field.auto_renew']}
			</FormComponentCheckbox>

			<FormComponentTextarea<SubscriptionCreateFormValuesType>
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
