'use client';

import { type JSX, useMemo } from 'react';
import { useStore } from 'zustand/react';
import {
	FormFiltersDateRange,
	FormFiltersReset,
	FormFiltersSearch,
	FormFiltersSelect,
	FormFiltersShowDeleted,
} from '@/app/(dashboard)/_components/form-filters.component';
import { useDataTable } from '@/app/(dashboard)/_providers/data-table.provider';
import type { SubscriptionDataTableFiltersType } from '@/app/(dashboard)/dashboard/subscription/subscription.definition';
import { toOptionsFromEnum } from '@/helpers/form.helper';
import {
	enumTranslationKeys,
	translateEnumLabel,
} from '@/helpers/string.helper';
import { useDataTableFilterReset } from '@/hooks/use-data-table-filter-reset.hook';
import { useSearchFilter } from '@/hooks/use-search-filter.hook';
import { useSetFilterValues } from '@/hooks/use-set-filter-values.hook';
import { useTranslation } from '@/hooks/use-translation.hook';
import {
	type SubscriptionStatus,
	SubscriptionStatusEnum,
} from '@/models/subscription.model';

const TRANSLATION_KEYS = [
	'subscription.field.search',
	'subscription.field.status',
	'subscription.field.auto_renew',
	'subscription.field.current_period_end',
	'subscription.text.renewing',
	'subscription.text.not_renewing',
	...enumTranslationKeys('subscription.status', SubscriptionStatusEnum),
] as const;

export const DataTableFiltersSubscription = (): JSX.Element => {
	const { translations } = useTranslation(TRANSLATION_KEYS);

	const statuses = useMemo(
		() =>
			toOptionsFromEnum(SubscriptionStatusEnum, {
				formatter: (value) =>
					translateEnumLabel(
						translations,
						'subscription.status',
						value,
					),
			}),
		[translations],
	);

	const renewOptions = useMemo(
		() => [
			{
				label: translations['subscription.text.renewing'],
				value: 'true',
			},
			{
				label: translations['subscription.text.not_renewing'],
				value: 'false',
			},
		],
		[translations],
	);

	const { dataSource, dataTableStateDefault, dataTableStore } =
		useDataTable<'subscription'>();

	const filters = useStore(
		dataTableStore,
		(state) => state.tableState.filters,
	) as SubscriptionDataTableFiltersType;

	const updateTableState = useStore(
		dataTableStore,
		(state) => state.updateTableState,
	);

	const { setFilterValues } =
		useSetFilterValues<SubscriptionDataTableFiltersType>(
			dataTableStore,
			updateTableState,
		);

	/*
	 * The backend reads an all-digit term as the subscription number, and a written reference
	 * (`S-7`) as series plus number. Nothing else on a subscription is searchable.
	 */
	const searchGlobal = useSearchFilter({
		initialValue: filters.global.value ?? '',
		debounceDelay: 1000,
		minLength: 1,
		onSearch: (value) => setFilterValues({ global: value }),
	});

	const resetCallbacks = useMemo(
		() => [searchGlobal.onReset],
		[searchGlobal.onReset],
	);

	useDataTableFilterReset({
		dataSource,
		defaultFilters: dataTableStateDefault.filters,
		updateTableState,
		onReset: resetCallbacks,
	});

	return (
		<div className="form-section flex-row flex-wrap gap-4 border-b border-line pb-4">
			<FormFiltersSearch<SubscriptionDataTableFiltersType>
				labelText={translations['subscription.field.search']}
				search={searchGlobal}
			/>

			<FormFiltersSelect<SubscriptionDataTableFiltersType>
				labelText={translations['subscription.field.status']}
				fieldName="status"
				fieldValue={filters.status.value}
				options={statuses}
				onChange={(value) =>
					setFilterValues({ status: value as SubscriptionStatus })
				}
			/>

			<FormFiltersSelect<SubscriptionDataTableFiltersType>
				labelText={translations['subscription.field.auto_renew']}
				fieldName="auto_renew"
				fieldValue={
					filters.auto_renew.value === null
						? null
						: String(filters.auto_renew.value)
				}
				options={renewOptions}
				onChange={(value) =>
					setFilterValues({
						auto_renew: value === null ? null : value === 'true',
					})
				}
			/>

			<FormFiltersDateRange<SubscriptionDataTableFiltersType>
				labelText={
					translations['subscription.field.current_period_end']
				}
				start={{
					fieldName: 'period_end_start',
					fieldValue: filters.period_end_start.value,
					onSelect: (value) =>
						setFilterValues({ period_end_start: value }),
				}}
				end={{
					fieldName: 'period_end_end',
					fieldValue: filters.period_end_end.value,
					onSelect: (value) =>
						setFilterValues({ period_end_end: value }),
				}}
			/>

			<FormFiltersShowDeleted
				dataSource="subscription"
				checked={filters.is_deleted.value ?? false}
				onCheckedChange={(value) =>
					setFilterValues({ is_deleted: value })
				}
			/>

			<FormFiltersReset dataSource="subscription" />
		</div>
	);
};
