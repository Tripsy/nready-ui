'use client';

import { type JSX, useMemo } from 'react';
import { useStore } from 'zustand/react';
import {
	FormFiltersReset,
	FormFiltersSearch,
	FormFiltersSelect,
	FormFiltersShowDeleted,
} from '@/app/(dashboard)/_components/form-filters.component';
import { useDataTable } from '@/app/(dashboard)/_providers/data-table.provider';
import type { SubscriptionPlanDataTableFiltersType } from '@/app/(dashboard)/dashboard/subscription-plan/subscription-plan.definition';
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
	type SubscriptionIntervalUnit,
	SubscriptionIntervalUnitEnum,
	type SubscriptionPlanStatus,
	SubscriptionPlanStatusEnum,
} from '@/models/subscription.model';

const TRANSLATION_KEYS = [
	'subscription-plan.field.search',
	'subscription-plan.field.interval_unit',
	'subscription-plan.field.status',
	...enumTranslationKeys(
		'subscription-plan.status',
		SubscriptionPlanStatusEnum,
	),
	...enumTranslationKeys(
		'subscription-plan.enum.interval_unit',
		SubscriptionIntervalUnitEnum,
	),
] as const;

export const DataTableFiltersSubscriptionPlan = (): JSX.Element => {
	const { translations } = useTranslation(TRANSLATION_KEYS);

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

	const statuses = useMemo(
		() =>
			toOptionsFromEnum(SubscriptionPlanStatusEnum, {
				formatter: (value) =>
					translateEnumLabel(
						translations,
						'subscription-plan.status',
						value,
					),
			}),
		[translations],
	);

	const { dataSource, dataTableStateDefault, dataTableStore } =
		useDataTable<'subscription-plan'>();

	const filters = useStore(
		dataTableStore,
		(state) => state.tableState.filters,
	) as SubscriptionPlanDataTableFiltersType;

	const updateTableState = useStore(
		dataTableStore,
		(state) => state.updateTableState,
	);

	const { setFilterValues } =
		useSetFilterValues<SubscriptionPlanDataTableFiltersType>(
			dataTableStore,
			updateTableState,
		);

	// The backend matches the term against the variant's SKU
	const searchGlobal = useSearchFilter({
		initialValue: filters.global.value ?? '',
		debounceDelay: 1000,
		minLength: 3,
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
			<FormFiltersSearch<SubscriptionPlanDataTableFiltersType>
				labelText={translations['subscription-plan.field.search']}
				search={searchGlobal}
			/>

			<FormFiltersSelect<SubscriptionPlanDataTableFiltersType>
				labelText={
					translations['subscription-plan.field.interval_unit']
				}
				fieldName="interval_unit"
				fieldValue={filters.interval_unit.value}
				options={units}
				onChange={(value) =>
					setFilterValues({
						interval_unit: value as SubscriptionIntervalUnit,
					})
				}
			/>

			<FormFiltersSelect<SubscriptionPlanDataTableFiltersType>
				labelText={translations['subscription-plan.field.status']}
				fieldName="status"
				fieldValue={filters.status.value}
				options={statuses}
				onChange={(value) =>
					setFilterValues({
						status: value as SubscriptionPlanStatus,
					})
				}
			/>

			{/* Gated on the `subscription` delete permission, which is what restores a plan */}
			<FormFiltersShowDeleted
				dataSource="subscription"
				checked={filters.is_deleted.value ?? false}
				onCheckedChange={(value) =>
					setFilterValues({ is_deleted: value })
				}
			/>

			<FormFiltersReset dataSource="subscription-plan" />
		</div>
	);
};
